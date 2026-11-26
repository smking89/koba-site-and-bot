import { getGuildSettings } from '../db/repositories/guilds.js';

/**
 * Skip night by vote. Players type the trigger (default !night) or the chosen quick-chat phrase in game chat.
 * When enough of the players online have voted within the vote window, KOBAbot moves the clock forward with
 * `env.addtime <hours>` (the documented Rust Console command) and announces it in game chat. Then votes reset
 * and a cooldown starts.
 */

export const SKIP_NIGHT_DEFAULTS = Object.freeze({
  enabled: false,
  trigger: '!night',
  quickChat: '',
  percent: 60,
  minVotes: 2,
  hours: 8,
  voteWindowMinutes: 5,
  cooldownMinutes: 30,
});

export function skipNightSettings(guildId) {
  const saved = getGuildSettings(guildId).skipNight ?? {};
  const out = { ...SKIP_NIGHT_DEFAULTS, ...Object.fromEntries(Object.entries(saved).filter(([, value]) => value !== undefined && value !== null)) };
  out.percent = Math.min(100, Math.max(1, Math.trunc(Number(out.percent) || 60)));
  out.minVotes = Math.min(50, Math.max(1, Math.trunc(Number(out.minVotes) || 1)));
  out.hours = Math.min(23, Math.max(1, Math.trunc(Number(out.hours) || 8)));
  out.voteWindowMinutes = Math.min(30, Math.max(1, Math.trunc(Number(out.voteWindowMinutes) || 5)));
  out.cooldownMinutes = Math.min(720, Math.max(0, Math.trunc(Number(out.cooldownMinutes) || 0)));
  return out;
}

const votes = new Map(); // serverId -> Map(voter -> at)
const lastSkip = new Map(); // serverId -> at

export function isSkipNightTrigger(guildId, message) {
  const settings = skipNightSettings(guildId);
  if (!settings.enabled) return false;
  const text = String(message ?? '').trim().toLowerCase();
  return Boolean((settings.trigger && text === settings.trigger.toLowerCase()) || (settings.quickChat && text.includes(settings.quickChat.toLowerCase())));
}

/**
 * Counts one vote. Returns what to say and whether to skip: { say, skip, votes, needed } or null when the line
 * is not a vote. `online` is the number of players on that server.
 */
export function castVote({ guildId, serverId, voter, online, now = Date.now() }) {
  const settings = skipNightSettings(guildId);
  if (!settings.enabled || !voter) return null;
  const cooldownUntil = (lastSkip.get(serverId) ?? 0) + settings.cooldownMinutes * 60_000;
  if (cooldownUntil > now) {
    return { skip: false, say: `Night was skipped recently. Next vote in ${Math.ceil((cooldownUntil - now) / 60_000)} min.`, votes: 0, needed: 0 };
  }
  const map = votes.get(serverId) ?? new Map();
  for (const [name, at] of map) if (now - at > settings.voteWindowMinutes * 60_000) map.delete(name);
  const key = String(voter).toLowerCase();
  const isNew = !map.has(key);
  map.set(key, now);
  votes.set(serverId, map);
  const needed = Math.max(settings.minVotes, Math.ceil(Math.max(1, Number(online) || 1) * (settings.percent / 100)));
  if (map.size >= needed) {
    votes.delete(serverId);
    lastSkip.set(serverId, now);
    return { skip: true, hours: settings.hours, votes: map.size, needed, say: `Vote passed (${map.size}/${needed}). Skipping the night!` };
  }
  if (!isNew) return null;
  return { skip: false, votes: map.size, needed, say: `${voter} voted to skip the night (${map.size}/${needed}). Type ${settings.trigger || 'the vote phrase'} to vote.` };
}

export function resetSkipNight() {
  votes.clear();
  lastSkip.clear();
}
