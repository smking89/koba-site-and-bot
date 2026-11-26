import { ValidationError } from '../core/errors.js';
import { runtime } from '../core/runtime.js';
import { getGuildSettings, patchGuildSetting, recordSettingsAudit, searchSettingsAudit } from '../db/repositories/guilds.js';
import { getServer, listServers, removeServer, updateServer } from '../db/repositories/servers.js';
import { getPath } from '../utils/object.js';
import { planLimits } from './plan-service.js';
import { probeRcon } from './rcon/probe.js';
import { saveGameServer } from './setup-service.js';
import { serversView } from './bridge-config.js';
import { liveStats } from './server-live-service.js';
import { listWipeProfiles } from '../db/repositories/wipes.js';

/**
 * The Business dashboard's own routes on the bot bridge:
 *   tools         the on/off switch beside each tool in the sidebar (real bot feature switches only)
 *   game-servers  add, test, edit, switch off and remove the game servers this Discord runs, plus map details
 *   audit         every settings change and server change, searchable, for this Discord only
 */

/** Sidebar switches. Each one is a real switch the bot already obeys; nothing here is cosmetic. */
export const DASHBOARD_TOOLS = Object.freeze([
  { id: 'shop', label: 'Shop', path: 'shop.enabled' },
  { id: 'marketplace', label: 'Player marketplace', path: 'marketplace.enabled' },
  { id: 'minigames', label: 'Minigames', path: 'games.enabled' },
  { id: 'battlepass', label: 'Battle pass', path: 'battlePass.enabled' },
  { id: 'daily', label: 'Daily rewards', path: 'streak.enabled' },
  { id: 'teams', label: 'Teams and clans', path: 'clan.enabled' },
  { id: 'bounties', label: 'Bounties', path: 'bounties.enabled' },
  { id: 'events', label: 'Events', path: 'events.enabled' },
  { id: 'leaderboards', label: 'Leaderboards', path: 'leaderboards.enabled' },
  { id: 'tickets', label: 'Support tickets', path: 'tickets.enabled' },
  { id: 'killfeed', label: 'Kill feed', path: 'killfeed.enabled' },
  { id: 'protection', label: 'Offline raid protection', path: 'orp.zorpEnabled' },
  { id: 'moderation', label: 'Moderation', path: 'moderation.enabled' },
  { id: 'homes', label: 'Home teleports', path: 'homes.enabled' },
]);

const toolsView = (guildId) => {
  const settings = getGuildSettings(guildId);
  return DASHBOARD_TOOLS.map((tool) => ({ ...tool, enabled: getPath(settings, tool.path) !== false }));
};

const MAP_SIZE_MIN = 1000;
const MAP_SIZE_MAX = 6000;
const HOST = /^[a-z0-9.-]{1,253}$|^\[?[0-9a-f:]{2,39}\]?$/i;

function cleanText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

/** Checks the connection fields shared by add and edit. The password is optional on an edit (blank keeps it). */
function connectionFields(body, { requirePassword }) {
  const label = cleanText(body?.label, 60);
  const host = cleanText(body?.host, 253).replace(/^wss?:\/\//i, '').replace(/\/.*$/, '');
  const port = Math.trunc(Number(body?.port));
  const password = String(body?.password ?? '');
  if (!label) throw new ValidationError('Give the server a name.');
  if (!host || !HOST.test(host)) throw new ValidationError('Enter the server IP address or host name.');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ValidationError('Enter the RCON port (1 to 65535).');
  if (password.length > 128 || /[\u0000-\u001f\u007f]/.test(password)) throw new ValidationError('That RCON password is not valid.');
  if (requirePassword && !password) throw new ValidationError('Enter the RCON password.');
  return { label, host, port, password };
}

function ownServer(guildId, serverId) {
  const server = listServers(guildId).find((entry) => entry.id === serverId);
  if (!server) throw new ValidationError('That game server is not part of this Discord.');
  return server;
}

/** Map details kept with each server, used by the map tools in later dashboard pages. */
function profileFor(settings, serverId) {
  const profile = settings.serverProfiles?.[serverId] ?? {};
  return { mapSize: Number(profile.mapSize) || null, mapSeed: profile.mapSeed ?? null, iconUrl: profile.iconUrl || null };
}

function gameServersView(guild, manager) {
  const settings = getGuildSettings(guild.id);
  const rows = listServers(guild.id);
  const live = new Map(serversView(guild, { servers: rows, live: liveStats(guild.id), wipes: listWipeProfiles(guild.id), manager }).map((row) => [row.id, row]));
  const limit = planLimits(guild.id)?.rconServers;
  return {
    servers: rows.map((row) => ({
      id: row.id,
      label: row.label,
      host: row.host,
      port: Number(row.port),
      enabled: Boolean(row.enabled),
      hasPassword: Boolean(row.hasPassword),
      connected: Boolean(live.get(row.id)?.connected),
      players: live.get(row.id)?.players ?? null,
      maxPlayers: live.get(row.id)?.maxPlayers ?? null,
      createdAt: row.created_at,
      ...profileFor(settings, row.id),
    })),
    limit: limit === null || limit === undefined ? null : Number(limit),
  };
}

async function test(server, probe) {
  const result = await probe({ host: server.host, port: server.port, password: server.password });
  if (result.ok) return { ok: true, hostname: result.hostname || null, players: result.players, maxPlayers: result.maxPlayers };
  return { ok: false, reason: result.reason ?? 'unknown', error: result.text ?? 'The connection failed. Check the host, RCON port and password.' };
}

const audit = (guildId, actorId, action, details) => recordSettingsAudit(guildId, actorId, 'gameServers', null, { action, ...details });

export async function dashboardRoute({ guild, method, area, itemId, action, body = {}, query, actorId, manager = runtime.rconManager, probe = probeRcon }) {
  if (area === 'tools') {
    if (method === 'GET' && !itemId) return { tools: toolsView(guild.id) };
    if (method === 'PUT' && itemId) {
      const tool = DASHBOARD_TOOLS.find((entry) => entry.id === itemId);
      if (!tool) throw new ValidationError('That tool has no switch.');
      if (typeof body.enabled !== 'boolean') throw new ValidationError('Say whether the tool is on or off.');
      patchGuildSetting(guild.id, tool.path, body.enabled, { actorId });
      return { tools: toolsView(guild.id), message: `${tool.label} is now ${body.enabled ? 'on' : 'off'}.` };
    }
    return null;
  }

  if (area === 'game-servers') {
    if (method === 'GET' && !itemId) return gameServersView(guild, manager);

    // Test before saving, so a typo never leaves a dead server in the list.
    if (method === 'POST' && !itemId) {
      const fields = connectionFields(body, { requirePassword: true });
      const result = await test(fields, probe);
      if (!result.ok) return { ...gameServersView(guild, manager), test: result };
      const saved = saveGameServer(guild.id, fields, { manager });
      audit(guild.id, actorId, 'added', { serverId: saved.id, label: fields.label, host: fields.host, port: fields.port });
      return { ...gameServersView(guild, manager), test: result, message: `${fields.label} is connected.` };
    }

    if (!itemId) return null;
    const existing = ownServer(guild.id, itemId);

    if (method === 'POST' && action === 'test') {
      const secret = getServer(itemId, { withSecret: true });
      return { test: await test(secret, probe) };
    }

    if (method === 'PUT' && !action) {
      const fields = connectionFields(body, { requirePassword: false });
      const saved = getServer(itemId, { withSecret: true });
      // The saved password only ever goes to the address it was saved for.
      const moved = saved && (String(saved.host).toLowerCase() !== fields.host.toLowerCase() || Number(saved.port) !== fields.port);
      if (!fields.password && moved) throw new ValidationError('Enter the RCON password again when you change the IP, host or port.');
      const password = fields.password || saved?.password || '';
      const result = await test({ ...fields, password }, probe);
      if (!result.ok) return { ...gameServersView(guild, manager), test: result };
      saveGameServer(guild.id, { serverId: itemId, label: fields.label, host: fields.host, port: fields.port, password }, { manager });
      audit(guild.id, actorId, 'edited', { serverId: itemId, label: fields.label, host: fields.host, port: fields.port, passwordChanged: Boolean(fields.password) });
      return { ...gameServersView(guild, manager), test: result, message: `${fields.label} saved.` };
    }

    if (method === 'POST' && action === 'toggle') {
      if (typeof body.enabled !== 'boolean') throw new ValidationError('Say whether the server is on or off.');
      updateServer(itemId, { enabled: body.enabled ? 1 : 0 });
      manager?.syncServers?.();
      audit(guild.id, actorId, body.enabled ? 'switched on' : 'switched off', { serverId: itemId, label: existing.label });
      return { ...gameServersView(guild, manager), message: `${existing.label} is now ${body.enabled ? 'on' : 'off'}.` };
    }

    if (method === 'PUT' && action === 'profile') {
      const rawSize = body.mapSize === '' || body.mapSize === null || body.mapSize === undefined ? null : Math.trunc(Number(body.mapSize));
      if (rawSize !== null && (!Number.isInteger(rawSize) || rawSize < MAP_SIZE_MIN || rawSize > MAP_SIZE_MAX)) {
        throw new ValidationError(`Map size must be a whole number from ${MAP_SIZE_MIN} to ${MAP_SIZE_MAX}.`);
      }
      const seedText = cleanText(body.mapSeed, 12);
      if (seedText && !/^\d{1,10}$/.test(seedText)) throw new ValidationError('The map seed must be numbers only.');
      const iconUrl = cleanText(body.iconUrl, 500);
      if (iconUrl && !/^https:\/\/[^\s"'<>]+$/i.test(iconUrl)) throw new ValidationError('The server icon must be an https:// address.');
      const profile = { mapSize: rawSize, mapSeed: seedText || null, iconUrl: iconUrl || null };
      patchGuildSetting(guild.id, `serverProfiles.${itemId}`, profile, { actorId });
      return { ...gameServersView(guild, manager), message: `${existing.label} map details saved.` };
    }

    if (method === 'DELETE' && !action) {
      if (cleanText(body.confirm, 60) !== existing.label) throw new ValidationError(`Type the server name (${existing.label}) to remove it.`);
      removeServer(itemId);
      manager?.syncServers?.();
      const settings = getGuildSettings(guild.id);
      if (settings.serverProfiles?.[itemId]) {
        const { [itemId]: _gone, ...rest } = settings.serverProfiles;
        patchGuildSetting(guild.id, 'serverProfiles', rest, { actorId });
      }
      audit(guild.id, actorId, 'removed', { serverId: itemId, label: existing.label, host: existing.host });
      return { ...gameServersView(guild, manager), message: `${existing.label} removed.` };
    }
    return null;
  }

  if (area === 'audit' && method === 'GET' && !itemId) {
    const page = Math.max(1, Math.trunc(Number(query?.get?.('page')) || 1));
    const day = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? '')) ? Date.parse(`${value}T00:00:00Z`) : null);
    const from = day(query?.get?.('from'));
    const toDay = day(query?.get?.('to'));
    const result = searchSettingsAudit(guild.id, {
      text: cleanText(query?.get?.('q'), 80),
      area: cleanText(query?.get?.('area'), 40),
      from,
      to: toDay === null ? null : toDay + 86_400_000,
      limit: 25,
      offset: (page - 1) * 25,
    });
    return {
      entries: result.rows.map((row) => describeAudit(row, guild)),
      total: result.total,
      page,
      pages: Math.max(1, Math.ceil(result.total / 25)),
      areas: result.areas,
    };
  }

  return null;
}

/* ── audit wording ──────────────────────────────────────────────────────── */

const parse = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** The leaf settings that differ between two values, as "path: old → new". */
export function changedLeaves(before, after, prefix = '', out = []) {
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
  if (isObject(before) || isObject(after)) {
    const keys = new Set([...Object.keys(isObject(before) ? before : {}), ...Object.keys(isObject(after) ? after : {})]);
    for (const key of keys) changedLeaves(isObject(before) ? before[key] : undefined, isObject(after) ? after[key] : undefined, prefix ? `${prefix}.${key}` : key, out);
    return out;
  }
  if (JSON.stringify(before ?? null) !== JSON.stringify(after ?? null)) out.push({ path: prefix, from: before ?? null, to: after ?? null });
  return out;
}

const SECRET_PATH = /token|secret|password|webhook|checkoutUrl|tip4serv/i;
const shownValue = (path, value) => {
  if (SECRET_PATH.test(path)) return '(hidden)';
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
};

function actorName(actorId, guild) {
  const id = String(actorId ?? '');
  if (!id) return 'KOBAbot';
  if (id.startsWith('site:')) return `${id.slice(5)} (website)`;
  const member = guild.members?.cache?.get?.(id);
  return member?.displayName ?? member?.user?.username ?? id;
}

function describeAudit(row, guild) {
  const base = { id: row.id, at: Number(row.created_at), actor: actorName(row.actor_id, guild), area: row.key };
  if (row.key === 'console') {
    const info = parse(row.new_value) ?? {};
    return { ...base, area: 'Console', action: 'Console command', detail: `${info.label ?? 'A server'}: ${String(info.command ?? '').slice(0, 200)}` };
  }
  if (row.key === 'leaderboardPost') {
    const info = parse(row.new_value) ?? {};
    return { ...base, area: 'Leaderboards', action: 'Leaderboard posted', detail: `${info.label ?? 'Leaderboard'} in #${info.channel ?? 'a channel'}` };
  }
  if (row.key === 'gameServers') {
    const info = parse(row.new_value) ?? {};
    const target = info.host ? ` (${info.host}${info.port ? `:${info.port}` : ''})` : '';
    return { ...base, area: 'Game servers', action: `Server ${info.action ?? 'changed'}`, detail: `${info.label ?? 'A server'}${target}${info.passwordChanged ? ' · new RCON password' : ''}` };
  }
  const changes = changedLeaves(parse(row.old_value), parse(row.new_value), row.key);
  if (row.key === 'serverProfiles') {
    const names = new Map(listServers(guild.id).map((server) => [server.id, server.label]));
    const FIELD = { mapSize: 'map size', mapSeed: 'map seed', iconUrl: 'icon' };
    const byServer = new Map();
    for (const change of changes) {
      const [, serverId, field] = change.path.split('.');
      if (!byServer.has(serverId)) byServer.set(serverId, []);
      byServer.get(serverId).push(field ? `${FIELD[field] ?? field} ${shownValue(field, change.to)}` : 'removed');
    }
    const detail = [...byServer].map(([serverId, parts]) => `${names.get(serverId) ?? 'A removed server'}: ${parts.join(', ')}`).join(' · ');
    return { ...base, action: 'Map details changed', detail: detail || 'No visible change' };
  }
  const detail = changes.length
    ? changes.slice(0, 4).map((change) => `${change.path}: ${shownValue(change.path, change.from)} → ${shownValue(change.path, change.to)}`).join(' · ') + (changes.length > 4 ? ` · and ${changes.length - 4} more` : '')
    : 'No visible change';
  return { ...base, action: 'Settings changed', detail };
}
