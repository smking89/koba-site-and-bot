import { getDb } from '../db/index.js';
import { createLogger } from '../core/logger.js';

/**
 * The Business dashboard's live view of each game server:
 *   - a short in-memory feed of console and chat lines, sorted into types the page can filter
 *   - a health sample (players, frame rate, entities, memory) saved every 5 minutes for the graphs
 *
 * Lines are kept only in memory (the last FEED_SIZE per server) and IP addresses are hidden before they are kept.
 */

const log = createLogger('live-feed');
export const FEED_SIZE = 400;
export const FEED_TYPES = Object.freeze(['chat', 'team', 'kill', 'event', 'join', 'leave', 'server', 'command', 'other']);
const MAX_LINE = 500;

const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d{1,5})?\b/g;
const IPV6 = /(?<![\w:])(?:[A-Fa-f0-9]{1,4}:){2,7}[A-Fa-f0-9]{0,4}(?![\w:])|(?<![\w:])(?:[A-Fa-f0-9]{0,4}:){1,7}(?::[A-Fa-f0-9]{1,4}){1,7}(?![\w:])/g;
const COLOR_TAGS = /<\/?(?:color|size|b|i)(?:=[^>]*)?>/gi;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** One console line made safe to show: colour tags and control characters gone, IP addresses hidden, length capped. */
export function cleanLine(value) {
  return String(value ?? '')
    .replace(COLOR_TAGS, '')
    .replace(CONTROL, '')
    .replace(IPV4, '[ip hidden]')
    .replace(IPV6, '[ip hidden]')
    .slice(0, MAX_LINE)
    .trimEnd();
}

/** Sorts a console line into a type from its wording (vanilla Rust and common plugins). Unknown lines are "other". */
export function categorize(text, frameType = 'Generic') {
  const line = String(text ?? '');
  if (frameType === 'Chat') return /^\s*\[team\]|\bteam chat\b/i.test(line) ? 'team' : 'chat';
  if (/^\s*\[team\]/i.test(line)) return 'team';
  if (/\bwas killed by\b|\bkilled by\b|\bkilled\b.+\bwith\b|\bsuicide\b|\bdied\b|\bwas found dead\b|\[kill\]/i.test(line)) return 'kill';
  if (/^\s*\[event\]|\bair ?drop\b|\bcargo ?(ship|plane)\b|\bpatrol ?heli|\bchinook\b|\bbradley\b|\boil ?rig\b|\bsupply (drop|signal)\b|\bcrate (spawned|unlocked)\b|\bevent (started|ended|spawned)\b/i.test(line)) return 'event';
  if (/\bdisconnect(ed|ing)\b|\bleft the (game|server)\b|\bhas left\b|\bwas kicked\b|\bconnection (lost|closed)\b/i.test(line)) return 'leave';
  if (/\bjoined the (game|server)\b|\bhas (entered|joined)\b|^client connected\b/i.test(line)) return 'join';
  if (/^\s*\[chat\]|^chat:/i.test(line)) return 'chat';
  if (frameType === 'Warning' || frameType === 'Error') return 'server';
  if (/^\s*\[(server|rcon|fps|network)\b|\bserver (started|running|shutting|restart|saved?)\b|\bsaving\b|\bworld (size|seed)\b|\bhostname\b|\bmax ?players\b/i.test(line)) return 'server';
  return 'other';
}

const feeds = new Map(); // serverId -> entries
let seq = 0;

/** Keeps one line for the live feed. Returns the stored entry, or null for an empty line. */
export function recordLine({ serverId, guildId, text, frameType = 'Generic', type = null, at = Date.now() }) {
  const clean = cleanLine(text);
  if (!clean.trim() || !serverId) return null;
  const entry = { id: ++seq, at, serverId, guildId, type: type ?? categorize(clean, frameType), text: clean };
  const list = feeds.get(serverId) ?? [];
  list.push(entry);
  if (list.length > FEED_SIZE) list.splice(0, list.length - FEED_SIZE);
  feeds.set(serverId, list);
  return entry;
}

/** Splits a WebRCON frame (as the RCON client emits it) into feed lines. */
export function recordFrame(connection, frame) {
  const frameType = String(frame?.raw?.Type ?? (frame?.type === 'chat' ? 'Chat' : 'Generic'));
  let text = String(frame?.message ?? '');
  // Chat frames carry JSON with the speaker and message.
  if (frameType === 'Chat' && text.trim().startsWith('{')) {
    try {
      const chat = JSON.parse(text);
      const channel = Number(chat.Channel) === 1 ? '[TEAM] ' : '';
      text = `${channel}${chat.Username ?? chat.UserId ?? 'Player'}: ${chat.Message ?? ''}`;
    } catch {
      /* keep the raw text */
    }
  }
  for (const line of text.split(/\r?\n/)) recordLine({ serverId: connection.serverId, guildId: connection.guildId, text: line, frameType });
}

/** Lines newer than `since` for the given servers, oldest first, optionally limited to some types. */
export function feedSince(serverIds, { since = 0, types = null, limit = 200 } = {}) {
  const wanted = types?.length ? new Set(types) : null;
  const out = [];
  for (const id of serverIds) for (const entry of feeds.get(id) ?? []) if (entry.id > since && (!wanted || wanted.has(entry.type))) out.push(entry);
  out.sort((a, b) => a.id - b.id);
  return out.slice(-limit);
}

export const lastFeedId = () => seq;

/* ── health samples ─────────────────────────────────────────────────────── */

export const SAMPLE_EVERY_MS = 5 * 60_000;
export const SAMPLE_KEEP_MS = 30 * 86_400_000;

/** Saves one health sample per connected server from the latest serverinfo the manager polled. */
export function recordHealthSamples(manager, now = Date.now()) {
  const db = getDb();
  const insert = db.prepare(
    `INSERT INTO server_samples (server_id, guild_id, at, players, max_players, queue, fps, entities, memory)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let saved = 0;
  for (const connection of manager?.connections?.values?.() ?? []) {
    if (!connection.connected) continue;
    const info = manager.serverInfo?.(connection.serverId);
    if (!info || now - Number(info.at || 0) > SAMPLE_EVERY_MS) continue;
    const num = (value) => (Number.isFinite(Number(value)) && value !== null ? Number(value) : null);
    insert.run(connection.serverId, connection.guildId, now, num(info.players), num(info.maxPlayers), num(info.queue), num(info.fps), num(info.entities), num(info.memory));
    saved += 1;
  }
  db.prepare('DELETE FROM server_samples WHERE at < ?').run(now - SAMPLE_KEEP_MS);
  return saved;
}

/** Samples for one server over a time range, thinned to at most `points` by averaging neighbours. */
export function healthSamples(serverId, { from, to = Date.now(), points = 288 } = {}) {
  const rows = getDb()
    .prepare('SELECT at, players, max_players, queue, fps, entities, memory FROM server_samples WHERE server_id = ? AND at >= ? AND at <= ? ORDER BY at ASC')
    .all(serverId, from, to);
  if (rows.length <= points) return rows;
  const size = Math.ceil(rows.length / points);
  const out = [];
  for (let index = 0; index < rows.length; index += size) {
    const chunk = rows.slice(index, index + size);
    const avg = (key) => {
      const values = chunk.map((row) => row[key]).filter((value) => value !== null && value !== undefined);
      return values.length ? Math.round((values.reduce((sum, value) => sum + Number(value), 0) / values.length) * 10) / 10 : null;
    };
    out.push({ at: chunk[chunk.length - 1].at, players: avg('players'), max_players: avg('max_players'), queue: avg('queue'), fps: avg('fps'), entities: avg('entities'), memory: avg('memory') });
  }
  return out;
}

export function startHealthSampler(manager, intervalMs = SAMPLE_EVERY_MS) {
  const run = () => {
    try {
      recordHealthSamples(manager);
    } catch (error) {
      log.warn('Health sample failed', error);
    }
  };
  const timer = setInterval(run, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
