import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { buildKitCommand } from './kit-service.js';
import { CONFLICTING_KITS, QUICK_CHAT_KIT_MAP } from '../config/auto-kit-map.js';
import { quickChatPhrase } from '../config/quick-chat.js';

/**
 * Auto-kits: kits bound to a quick-chat phrase (or a typed word) are delivered
 * in game as soon as a player sends it. Delivery goes straight to the gamertag
 * that spoke, so nothing needs a Discord link; the cooldown is per player and
 * per kit, and the messages are posted in game chat with `say`.
 *
 * A phrase can carry several kits, and a kit can be bound to the "ammo" variant:
 * those only fire when the player sent "I'm outta ammo" shortly before, which is
 * how one quick chat hands out both its 1-22 and 23-44 kit.
 */

export const AUTO_KIT_DEFAULTS = Object.freeze({
  deliveredMessage: '{user}, your {kit} kit has been delivered.',
  cooldownMessage: '{user}, {kit} is on cooldown for another {minutes} min.',
  cooldownMinutes: 30,
  // Server-wide command used when a kit has no command of its own. A kit's own
  // template still wins; blank falls back to the built-in Console Edition gift.
  commandTemplate: '',
});

/** How long "I'm outta ammo" arms the next quick chat. */
export const SENTINEL_WINDOW_MS = 5_000;

const MAX_COOLDOWN_MINUTES = 10_080; // one week
const MINUTE = 60_000;
const cooldowns = new Map(); // guild:server:gamertag:kit -> at
const armed = new Map(); // guild:server:gamertag -> at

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

/** The server's auto-kit switch, default cooldown, messages and gift command. */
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

/** `ammo` fires only after "I'm outta ammo"; everything else is a direct quick chat. */
export function kitVariant(kit) {
  return normalise(kit?.bindVariant) === 'ammo' ? 'ammo' : 'direct';
}

/**
 * The "I'm outta ammo" sentinel. The phrase list calls it "Out of ammo"
 * (combat slot 6); players and the KAOSBOT chart call it "I'm outta ammo", and a
 * typed chat line carries the words rather than the slot code, so both match.
 */
export function isAmmoSentinel(message) {
  const line = normalise(message);
  if (!line) return false;
  return line.includes('quick_chat_combat_slot_6') || /out(?:ta)?\s+(?:of\s+)?ammo\b/.test(line);
}

function matchesBind(kit, line) {
  const bind = normalise(kit?.bind);
  if (!bind || !kit?.name) return false;
  return bind.includes('_quick_chat_') ? line.includes(bind) : line === bind;
}

/**
 * Every kit whose bind matches a chat line. Quick-chat codes match anywhere in
 * the message (the console prefixes them), while a typed word has to be the
 * whole message, so ordinary chat cannot trigger a kit.
 */
export function autoKitsFor(guildId, message) {
  const line = normalise(message);
  if (!line) return [];
  return (getGuildSettings(guildId).misc?.kits ?? []).filter((kit) => matchesBind(kit, line));
}

/** The first kit whose bind matches, or null. */
export function autoKitFor(guildId, message) {
  return autoKitsFor(guildId, message)[0] ?? null;
}

function conflictsWithDelivered(name, delivered) {
  if (delivered.length === 0) return false;
  const self = normalise(name);
  return CONFLICTING_KITS.some(([first, second]) => {
    const pair = [normalise(first), normalise(second)];
    return (pair[0] === self && delivered.includes(pair[1])) || (pair[1] === self && delivered.includes(pair[0]));
  });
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
 * Delivers every kit bound to a chat line, or answers with the cooldown message.
 * Returns null when nothing is bound, `{ sentinel: true }` for "I'm outta ammo",
 * and otherwise `{ kits, delivered, variant, kit, minutesLeft }`.
 */
export async function handleAutoKit({ guildId, serverId = null, gamertag, message, connection, now = Date.now() }) {
  const settings = autoKitSettings(guildId);
  if (!settings.enabled) return null;
  const player = String(gamertag ?? '').trim();
  if (!player || typeof connection?.send !== 'function') return null;

  const armKey = key(guildId, serverId, player);
  if (isAmmoSentinel(message)) {
    armed.set(armKey, now);
    if (armed.size > 20_000) armed.clear();
    return { sentinel: true, delivered: false, kits: [] };
  }

  const variant = (armed.get(armKey) ?? 0) + SENTINEL_WINDOW_MS > now ? 'ammo' : 'direct';
  const matches = autoKitsFor(guildId, message).filter((kit) => kitVariant(kit) === variant);
  if (matches.length === 0) return null;
  if (variant === 'ammo') armed.delete(armKey);

  const deliveredNames = [];
  const results = [];
  for (const kit of matches) {
    if (conflictsWithDelivered(kit.name, deliveredNames)) {
      results.push({ kit: kit.name, delivered: false, skipped: 'conflict' });
      continue;
    }

    const minutes = kitCooldownMinutes(kit, settings);
    const cooldownKey = key(guildId, serverId, player, kit.name);
    const until = (cooldowns.get(cooldownKey) ?? 0) + minutes * MINUTE;
    if (minutes > 0 && until > now) {
      const minutesLeft = Math.max(1, Math.ceil((until - now) / MINUTE));
      await say(connection, renderAutoKitMessage(settings.cooldownMessage, { user: player, kit: kit.name, minutes: minutesLeft }));
      results.push({ kit: kit.name, delivered: false, minutesLeft });
      continue;
    }

    await connection.send(
      buildKitCommand({ kitName: kit.name, gamertag: player, template: kit.rconCommand || settings.commandTemplate }),
    );
    cooldowns.set(cooldownKey, now);
    if (cooldowns.size > 20_000) cooldowns.clear();
    await say(connection, renderAutoKitMessage(settings.deliveredMessage, { user: player, kit: kit.name, minutes }));
    deliveredNames.push(normalise(kit.name));
    results.push({ kit: kit.name, delivered: true, minutesLeft: minutes });
  }

  const first = results[0] ?? null;
  return {
    kit: first?.kit ?? null,
    delivered: results.some((entry) => entry.delivered),
    minutesLeft: first?.minutesLeft ?? null,
    variant,
    kits: results,
  };
}

/**
 * Applies the KAOSBOT map to the kits registered on this server, matching kit
 * names case-insensitively. Kits the map does not know are left untouched, and
 * the names it expected but did not find are returned so the panel can say so.
 */
export function applyQuickChatMap(guildId, { actorId = null } = {}) {
  const kits = getGuildSettings(guildId).misc?.kits ?? [];
  const used = new Set();
  let bound = 0;

  const next = kits.map((kit) => {
    const name = normalise(kit.name);
    for (const [phraseId, entry] of Object.entries(QUICK_CHAT_KIT_MAP)) {
      if (entry.direct.some((kitName) => normalise(kitName) === name)) {
        used.add(name);
        bound += 1;
        return { ...kit, bind: phraseId, bindVariant: 'direct' };
      }
      if (entry.ammo.some((kitName) => normalise(kitName) === name)) {
        used.add(name);
        bound += 1;
        return { ...kit, bind: phraseId, bindVariant: 'ammo' };
      }
    }
    return kit;
  });

  const wanted = Object.values(QUICK_CHAT_KIT_MAP).flatMap((entry) => [...entry.direct, ...entry.ammo]);
  const missing = wanted.filter((kitName) => !used.has(normalise(kitName)));
  if (bound > 0) patchGuildSetting(guildId, 'misc.kits', next, { actorId });
  return { bound, missing };
}

/** Test hook: forget every cooldown and armed sentinel. */
export function resetAutoKitCooldowns() {
  cooldowns.clear();
  armed.clear();
}
