import { getGuildSettings } from '../db/repositories/guilds.js';
import { WORLD_EVENTS } from './death-messages.js';

/**
 * Server events countdown: KOBAbot remembers when each world event was last seen on each game server.
 * When a player types the trigger word (or uses the chosen quick-chat phrase) in game, the bot answers in
 * game chat with the events running and how long ago each started. One answer per player every 5 minutes;
 * a player on cooldown simply gets no answer.
 */

export const COOLDOWN_MS = 5 * 60_000;
/** How long an event counts as running after its line, when the log never says it ended. */
export const EVENT_WINDOWS = Object.freeze({
  heli_spawn: 20 * 60_000,
  airdrop: 15 * 60_000,
  chinook: 25 * 60_000,
  cargo_ship: 50 * 60_000,
  bradley_respawn: 60 * 60_000,
  bradley_destroyed: 15 * 60_000,
  large_oil_rig: 15 * 60_000,
  small_oil_rig: 15 * 60_000,
});

const seen = new Map(); // serverId -> Map(eventId -> at)
const cooldowns = new Map(); // `${serverId}:${player}` -> at

export function recordEvent(serverId, eventId, at = Date.now()) {
  if (!serverId || !eventId) return;
  const map = seen.get(serverId) ?? new Map();
  map.set(eventId, at);
  // A destroyed Bradley is no longer roaming.
  if (eventId === 'bradley_destroyed') map.delete('bradley_respawn');
  seen.set(serverId, map);
}

export function activeEvents(serverId, now = Date.now()) {
  const map = seen.get(serverId) ?? new Map();
  return WORLD_EVENTS.filter((entry) => map.has(entry.id) && now - map.get(entry.id) < (EVENT_WINDOWS[entry.id] ?? 15 * 60_000)).map((entry) => ({
    id: entry.id,
    label: entry.label,
    minutesAgo: Math.max(0, Math.floor((now - map.get(entry.id)) / 60_000)),
  }));
}

export function countdownSettings(guildId) {
  const saved = getGuildSettings(guildId).eventsCountdown ?? {};
  return {
    enabled: saved.enabled === true,
    trigger: String(saved.trigger ?? '!events').slice(0, 60),
    quickChat: String(saved.quickChat ?? '').slice(0, 80),
    chatType: ['any', 'local', 'team', 'server'].includes(saved.chatType) ? saved.chatType : 'any',
  };
}

/** The in-game answer for a chat line, or null when the line is not the trigger or the player is on cooldown. */
export function countdownReply({ guildId, serverId, player, message, channel = null, now = Date.now() }) {
  const settings = countdownSettings(guildId);
  if (!settings.enabled) return null;
  const text = String(message ?? '').trim().toLowerCase();
  const triggered =
    (settings.trigger && text === settings.trigger.toLowerCase()) ||
    (settings.quickChat && text.includes(settings.quickChat.toLowerCase()));
  if (!triggered) return null;
  if (settings.chatType !== 'any' && channel && channel !== settings.chatType) return null;
  const key = `${serverId}:${String(player ?? '').toLowerCase()}`;
  if (now - (cooldowns.get(key) ?? 0) < COOLDOWN_MS) return null;
  cooldowns.set(key, now);
  if (cooldowns.size > 5000) cooldowns.clear();
  const events = activeEvents(serverId, now);
  if (!events.length) return 'No server events are running right now.';
  return `Events running: ${events.map((event) => `${event.label} (${event.minutesAgo ? `${event.minutesAgo}m ago` : 'just now'})`).join(', ')}`;
}
