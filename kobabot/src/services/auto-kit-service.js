import { getGuildSettings } from '../db/repositories/guilds.js';
import { buildKitCommand } from './kit-service.js';

/**
 * Auto-kits: a kit bound to a quick-chat phrase (or a typed word) is delivered
 * in game as soon as a player sends it. Delivery goes straight to the gamertag
 * that spoke, so nothing needs a Discord link; the cooldown is per player and
 * per kit, and the messages are posted in game chat with `say`.
 */

export const AUTO_KIT_DEFAULTS = Object.freeze({
  deliveredMessage: '{user}, your {kit} kit has been delivered.',
  cooldownMessage: '{user}, {kit} is on cooldown for another {minutes} min.',
  cooldownMinutes: 30,
  // Server-wide command used when a kit has no command of its own. A kit's own
  // template still wins; blank falls back to the built-in Console Edition gift.
  commandTemplate: '',
});

const MAX_COOLDOWN_MINUTES = 10_080; // one week
const MINUTE = 60_000;
const cooldowns = new Map(); // guild:server:gamertag:kit -> at

const key = (...parts) => parts.map((part) => String(part ?? '').toLowerCase()).join(':');
const normalise = (value) => String(value ?? '').trim().toLowerCase();

function text(value, fallback) {
  const cleaned = String(value ?? '').trim();
  return cleaned || fallback;
}

/** A cooldown in whole minutes, 0 to a week; anything else falls back to the default. */
export function clampCooldown(value) {
  const minutes = Math.trunc(Number(value));
  return Number.isFinite(minutes) ? Math.min(MAX_COOLDOWN_MINUTES, Math.max(0, minutes)) : AUTO_KIT_DEFAULTS.cooldownMinutes;
}

/** The server's auto-kit switch, default cooldown and the two in-game messages. */
export function autoKitSettings(guildId) {
  const settings = getGuildSettings(guildId);
  const saved = settings.misc?.autoKit ?? {};
  return {
    enabled: settings.misc?.autoKitsEnabled !== false,
    deliveredMessage: text(saved.deliveredMessage, AUTO_KIT_DEFAULTS.deliveredMessage).slice(0, 200),
    cooldownMessage: text(saved.cooldownMessage, AUTO_KIT_DEFAULTS.cooldownMessage).slice(0, 200),
    cooldownMinutes: clampCooldown(saved.cooldownMinutes ?? AUTO_KIT_DEFAULTS.cooldownMinutes),
    commandTemplate: text(saved.commandTemplate, AUTO_KIT_DEFAULTS.commandTemplate).slice(0, 200),
  };
}

/** A kit's own cooldown wins over the server default; blank uses the default. */
export function kitCooldownMinutes(kit, settings) {
  const own = kit?.cooldownMinutes;
  if (own === null || own === undefined || own === '') return settings.cooldownMinutes;
  return clampCooldown(own);
}

/**
 * The kit whose bind matches a chat line, or null. Quick-chat codes match
 * anywhere in the message (the console prefixes them), while a typed word has
 * to be the whole message, so ordinary chat cannot trigger a kit.
 */
export function autoKitFor(guildId, message) {
  const line = normalise(message);
  if (!line) return null;
  const kits = getGuildSettings(guildId).misc?.kits ?? [];
  for (const kit of kits) {
    const bind = normalise(kit?.bind);
    if (!bind || !kit?.name) continue;
    const matched = bind.includes('_quick_chat_') ? line.includes(bind) : line === bind;
    if (matched) return kit;
  }
  return null;
}

/** Fills the message tokens and keeps the line safe for one `say` command. */
export function renderAutoKitMessage(template, { user, kit, minutes }) {
  return String(template ?? '')
    .replaceAll('{user}', String(user ?? ''))
    .replaceAll('{player}', String(user ?? ''))
    .replaceAll('{kit}', String(kit ?? ''))
    .replaceAll('{minutes}', String(Math.max(0, Math.trunc(Number(minutes) || 0))))
    .replaceAll(/[\r\n;"\\]/g, ' ')
    .replaceAll(/\s{2,}/g, ' ')
    .trim()
    .slice(0, 200);
}

async function say(connection, message) {
  const line = String(message ?? '').trim();
  if (!line || typeof connection?.send !== 'function') return;
  await connection.send(`say ${line}`).catch(() => null);
}

/**
 * Delivers the kit bound to a chat line, or answers with the cooldown message.
 * Returns null when nothing is bound, and `{ kit, delivered }` when it acted.
 */
export async function handleAutoKit({ guildId, serverId = null, gamertag, message, connection, now = Date.now() }) {
  const settings = autoKitSettings(guildId);
  if (!settings.enabled) return null;
  const kit = autoKitFor(guildId, message);
  if (!kit) return null;
  const player = String(gamertag ?? '').trim();
  if (!player || typeof connection?.send !== 'function') return null;

  const minutes = kitCooldownMinutes(kit, settings);
  const cooldownKey = key(guildId, serverId, player, kit.name);
  const until = (cooldowns.get(cooldownKey) ?? 0) + minutes * MINUTE;
  if (minutes > 0 && until > now) {
    const minutesLeft = Math.max(1, Math.ceil((until - now) / MINUTE));
    await say(connection, renderAutoKitMessage(settings.cooldownMessage, { user: player, kit: kit.name, minutes: minutesLeft }));
    return { kit: kit.name, delivered: false, minutesLeft };
  }

  await connection.send(
    buildKitCommand({ kitName: kit.name, gamertag: player, template: kit.rconCommand || settings.commandTemplate }),
  );
  cooldowns.set(cooldownKey, now);
  if (cooldowns.size > 20_000) cooldowns.clear();
  await say(connection, renderAutoKitMessage(settings.deliveredMessage, { user: player, kit: kit.name, minutes }));
  return { kit: kit.name, delivered: true, minutesLeft: minutes };
}

/** Test hook: forget every cooldown. */
export function resetAutoKitCooldowns() {
  cooldowns.clear();
}
