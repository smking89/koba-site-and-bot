import { EmbedBuilder } from 'discord.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { createLogger } from '../core/logger.js';

/**
 * Death and event messages, one per cause, like the Business dashboard's "Kill feed by cause" page.
 *
 * Rust Console log wording is not documented. The matchers below accept the spellings seen in console tools
 * (entity ids such as "landmine (entity)", "autoturret_deployed", "bradleyapc (entity)" and plain words such as
 * "landmine"); anything a kill line names that no cause matches is remembered, so it can be shown on the
 * dashboard and added. Each cause has an in-game message (sent with `say`), a Discord message, a colour, a
 * Discord channel (PvE, PvP or Events) and optional pictures, all set per Discord server.
 */

const log = createLogger('death-messages');

const cause = (id, group, label, match, inGame, discord, color = '#e11d2e') => ({ id, group, label, match, inGame, discord, color });

export const CAUSE_GROUPS = Object.freeze([
  { id: 'trap', label: 'Traps', channel: 'pve' },
  { id: 'vehicle', label: 'Vehicles', channel: 'pve' },
  { id: 'npc', label: 'NPCs', channel: 'pve' },
  { id: 'scientist', label: 'Scientists', channel: 'pve' },
  { id: 'natural', label: 'Natural deaths', channel: 'pve' },
  { id: 'server', label: 'Server events', channel: 'events' },
  { id: 'monument', label: 'Monument events', channel: 'events' },
]);

/** Deaths. Order matters: the first match wins (heavy scientists before scientists). */
export const DEATH_CAUSES = Object.freeze([
  cause('floor_spikes', 'trap', 'Died to floor spikes', /spikes?\b|floor\s*spikes|spikes\.floor/, '{name} fell victim to a well placed spike trap!', '{name} fell victim to a well placed spike trap!'),
  cause('landmine', 'trap', 'Died to a landmine', /landmine/, '{name} just got blown apart by a sneaky landmine!', '{name} just got blown apart by a sneaky landmine!'),
  cause('bear_trap', 'trap', 'Died to a bear trap', /beartrap|bear\s*trap/, '{name} got trapped in a bear trap!', '{name} got trapped in a bear trap!'),
  cause('flame_turret', 'trap', 'Died to a flame turret', /flameturret|flame\s*turret/, '{name} just got roasted alive by a flame turret!', '{name} just got roasted alive by a flame turret!'),
  cause('shotgun_trap', 'trap', 'Died to a shotgun trap', /guntrap|shotgun\s*trap/, '{name} walked into a shotgun trap!', '{name} walked into a shotgun trap!'),
  cause('auto_turret', 'trap', 'Died to an auto turret', /autoturret|auto\s*turret/, '{name} was shredded by an auto turret!', '{name} was shredded by an auto turret!'),
  cause('sam_site', 'trap', 'Died to a SAM site', /sam_?site|sam\s*site/, '{name} was just blown out of the sky by a SAM site!', '{name} was just blown out of the sky by a SAM site!'),
  cause('car_shredder', 'vehicle', 'Died to the car shredder', /shredder/, '{name} fell into the shredder and didn\'t make it!', '{name} fell into the shredder and didn\'t make it!'),
  cause('magnet_crane', 'vehicle', 'Died to the magnet crane', /magnet\s*crane|magnetcrane|crane/, '{name} was just smashed by the magnet crane!', '{name} was just smashed by the magnet crane!'),
  cause('minicopter', 'vehicle', 'Minicopter crash', /minicopter/, '{name} just crashed a minicopter and didn\'t make it!', '{name} just crashed a minicopter and didn\'t make it!'),
  cause('scrap_heli', 'vehicle', 'Scrap helicopter crash', /scraptransport|scrap\s*(transport\s*)?heli/, '{name} just crashed a scrap helicopter and didn\'t make it!', '{name} just crashed a scrap helicopter and didn\'t make it!'),
  cause('attack_heli', 'vehicle', 'Attack helicopter crash', /attackhelicopter|attack\s*heli/, '{name} just crashed an attack helicopter and didn\'t make it!', '{name} just crashed an attack helicopter and didn\'t make it!'),
  cause('balloon', 'vehicle', 'Hot air balloon crash', /hotairballoon|hot\s*air\s*balloon|balloon/, '{name} crashed a hot air balloon and died!', '{name} crashed a hot air balloon and died!'),
  cause('patrol_heli', 'npc', 'Died to the patrol helicopter', /patrolhelicopter|patrol\s*heli/, '{name} was just annihilated by the patrol helicopter!', '{name} was just annihilated by the patrol helicopter!'),
  cause('chinook_guards', 'npc', 'Died to Chinook guards', /ch47|chinook/, '{name} was just mowed down by the Chinook guards!', '{name} was just mowed down by the Chinook guards!'),
  cause('bradley', 'npc', 'Died to Bradley APC', /bradley/, '{name} lost the fight with the Bradley APC!', '{name} lost the fight with the Bradley APC!'),
  cause('animal', 'npc', 'Killed by an animal', /^(?:polar\s*)?bear\b|^wolf\b|^boar\b|^stag\b|^chicken\b|^shark\b|^crocodile\b|^panther\b|^tiger\b|^snake\b/, '{name} was mauled by a {killer}!', '{name} was mauled by a {killer}!'),
  cause('heavy_scientist', 'scientist', 'Killed by a heavy scientist', /heavy\s*scientist|heavyscientist/, '{name} was just killed by a heavy scientist!', '{name} was just killed by a heavy scientist!'),
  cause('scientist', 'scientist', 'Killed by a scientist', /scientist|^\d{1,12}$/, '{name} was just killed by a scientist!', '{name} was just killed by a scientist!'),
  cause('fall', 'natural', 'Fell to their death', /^fall!?$|\bfall\b/, '{name} forgot gravity exists.', '{name} fell to their death.', '#6b7280'),
  cause('drowned', 'natural', 'Drowned', /drown/, '{name} drowned.', '{name} drowned.', '#2563eb'),
  cause('cold', 'natural', 'Froze to death', /^cold$|freez|hypothermia/, '{name} froze to death.', '{name} froze to death.', '#60a5fa'),
  cause('radiation', 'natural', 'Died to radiation', /radiation/, '{name} soaked up too much radiation.', '{name} died of radiation.', '#16a34a'),
  cause('bleeding', 'natural', 'Bled out', /bleed/, '{name} bled out.', '{name} bled out.'),
  cause('hunger', 'natural', 'Starved or died of thirst', /hunger|starv|thirst/, '{name} forgot to eat and drink.', '{name} starved.', '#b45309'),
]);

/** A player killing a scientist is its own message. */
export const PLAYER_KILLED_SCIENTIST = cause('player_killed_scientist', 'scientist', 'Player killed a scientist', null, '{name} has just killed a scientist!', '{name} has just killed a scientist!', '#16a34a');

/** World events. Keys like event_helicopter come from the server's [EVENT] lines; the rest is wording seen in logs. */
export const WORLD_EVENTS = Object.freeze([
  cause('heli_spawn', 'server', 'Patrol helicopter spawned', /event_helicopter|patrol\s*heli\w*\s+(?:has\s+)?(?:spawned|inbound|entered|incoming)/, 'The patrol helicopter just entered the airspace. Watch out!', 'The patrol helicopter just entered the airspace. Watch out!', '#ef4444'),
  cause('airdrop', 'server', 'Cargo plane / airdrop', /event_airdrop|cargo\s*plane|air\s*drop|supply\s*drop/, 'A cargo plane has just been spotted! There is a supply drop inbound!', 'A cargo plane has just been spotted! There is a supply drop inbound!', '#f59e0b'),
  cause('chinook', 'server', 'Chinook spawned', /event_cargoheli|chinook|ch47/, 'The Chinook is on its way with a locked crate!', 'The Chinook is on its way with a locked crate!', '#f97316'),
  cause('cargo_ship', 'server', 'Cargo ship spawned', /event_cargoship|cargo\s*ship/, 'A cargo ship has just been spotted offshore carrying precious cargo!', 'A cargo ship has just been spotted offshore carrying precious cargo!', '#0ea5e9'),
  cause('bradley_destroyed', 'server', 'Bradley destroyed', /bradley(?:\s*apc)?\s+(?:has\s+been\s+|was\s+)?destroyed|bradleyapc.*debris/, 'Bradley APC has been destroyed! Loot it while you can!', 'Bradley APC has been destroyed on the server!', '#16a34a'),
  cause('bradley_respawn', 'server', 'Bradley respawned', /bradley(?:\s*apc)?\s+(?:has\s+)?(?:respawned|spawned)/, 'Bradley APC has respawned! Watch out out there!', 'Bradley APC has respawned on the server!', '#ef4444'),
  cause('large_oil_rig', 'monument', 'Large oil rig under attack', /large\s*oil\s*rig|oilrig_?large|large_oilrig/, 'Large oil rig is under attack!', 'Large oil rig is under attack!', '#8b5cf6'),
  cause('small_oil_rig', 'monument', 'Small oil rig under attack', /small\s*oil\s*rig|oilrig_?small|small_oilrig|oil\s*rig/, 'Small oil rig is under attack!', 'Small oil rig is under attack!', '#8b5cf6'),
]);

export const ALL_CAUSES = Object.freeze([...DEATH_CAUSES, PLAYER_KILLED_SCIENTIST, ...WORLD_EVENTS]);
export const CHANNEL_KINDS = Object.freeze(['pve', 'pvp', 'events']);
export const PLACEHOLDERS = Object.freeze(['{name}', '{victim}', '{killer}', '{server}', '{grid}', '{time}']);

/** The plain id a kill line used for the killer, without "(entity)" or "_deployed" and lower case. */
export function killerKey(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/\s*\((?:entity|[a-z]+)\)\s*$/, '')
    .replace(/[_.](?:deployed|entity)$/, '')
    .trim();
}

/** Looks like a player name rather than a game id (no "(entity)", underscores or dots, not a bare number). */
const looksLikeId = (raw) => /\(entity\)|[_.]|^\d+$/.test(String(raw ?? '').toLowerCase()) || /\b(?:fall|cold|drowned|radiation|bleeding|hunger|thirst|suicide)\b/i.test(String(raw ?? ''));

/** Which death cause a kill line is, or null for an ordinary player kill. */
export function classifyDeath(event, { knownPlayer = null } = {}) {
  const killerRaw = event?.killer?.name ?? event?.cause ?? '';
  const victimRaw = event?.victim?.name ?? '';
  const killer = killerKey(killerRaw);
  if (/scientist/.test(killerKey(victimRaw)) && killer && !/scientist/.test(killer)) return PLAYER_KILLED_SCIENTIST;
  // A linked player is a player, even if their name happens to contain a matching word.
  if (knownPlayer?.(killerRaw)) return null;
  return DEATH_CAUSES.find((entry) => entry.match.test(killer)) ?? null;
}

/** Which world event a console line announces, or null. */
export function classifyEvent(line) {
  const text = String(line ?? '').toLowerCase();
  if (!text.trim()) return null;
  // Only lines the server marks as events, or that clearly describe one; a player's chat about "cargo ship" is not an event.
  if (!/^\s*\[event|\b(?:spawned|inbound|incoming|entered|spotted|destroyed|respawned|under attack|has been called|landed)\b/.test(text)) return null;
  return WORLD_EVENTS.find((entry) => entry.match.test(text)) ?? null;
}

/* ── per-Discord settings ───────────────────────────────────────────────── */

/** Settings for every cause, with the defaults filled in. */
export function deathMessageSettings(guildId) {
  const saved = getGuildSettings(guildId).deathMessages ?? {};
  const causes = {};
  for (const entry of ALL_CAUSES) {
    const own = saved.causes?.[entry.id] ?? {};
    const group = CAUSE_GROUPS.find((item) => item.id === entry.group);
    causes[entry.id] = {
      enabled: own.enabled !== false,
      inGame: typeof own.inGame === 'string' ? own.inGame : entry.inGame,
      inGameEnabled: own.inGameEnabled !== false,
      discord: typeof own.discord === 'string' ? own.discord : entry.discord,
      color: /^#[0-9a-f]{6}$/i.test(own.color ?? '') ? own.color : entry.color,
      channel: CHANNEL_KINDS.includes(own.channel) ? own.channel : group?.channel ?? 'pve',
      thumbnail: own.thumbnail || '',
      image: own.image || '',
    };
  }
  return {
    enabled: saved.enabled !== false,
    channels: { pve: saved.channels?.pve ?? null, pvp: saved.channels?.pvp ?? null, events: saved.channels?.events ?? null },
    causes,
  };
}

export function fill(template, values) {
  return String(template ?? '').replace(/\{(name|victim|killer|server|grid|time)\}/g, (_, key) => String(values[key] ?? ''));
}

/* ── unmatched killers, so the dashboard can show what to add ───────────── */

const unmatched = new Map(); // guildId -> Map(key -> { key, raw, count, lastAt, line })
export function rememberUnmatched(guildId, raw, line) {
  if (!guildId || !raw || !looksLikeId(raw)) return;
  const key = killerKey(raw);
  const list = unmatched.get(guildId) ?? new Map();
  const entry = list.get(key) ?? { key, raw: String(raw).slice(0, 80), count: 0, lastAt: 0, line: '' };
  entry.count += 1;
  entry.lastAt = Date.now();
  entry.line = String(line ?? '').slice(0, 200);
  list.set(key, entry);
  if (list.size > 40) list.delete(list.keys().next().value);
  unmatched.set(guildId, list);
}
export const unmatchedFor = (guildId) => [...(unmatched.get(guildId)?.values() ?? [])].sort((a, b) => b.lastAt - a.lastAt);

/* ── delivery ───────────────────────────────────────────────────────────── */

/**
 * Sends one cause's in-game and Discord messages. `connection` sends `say`;
 * `resolveChannel` finds a Discord channel. `skipDiscord` keeps the in-game
 * announcement while leaving out the Discord post (repeat announcements).
 */
export async function deliverCause({ guildId, causeId, values, connection = null, resolveChannel, skipDiscord = false }) {
  const settings = deathMessageSettings(guildId);
  const own = settings.causes[causeId];
  if (!settings.enabled || !own?.enabled) return { sent: false };
  let inGame = false;
  let discord = false;
  const text = fill(own.inGame, values).replace(/[\r\n;]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240);
  if (own.inGameEnabled && text && connection?.send) {
    try {
      await connection.send(`say ${text}`);
      inGame = true;
    } catch (error) {
      log.warn(`In-game message for ${causeId} failed`, error);
    }
  }
  const channelId = settings.channels[own.channel];
  const body = fill(own.discord, values).trim().slice(0, 1900);
  if (channelId && body && !skipDiscord) {
    const channel = await resolveChannel(guildId, channelId);
    if (channel) {
      const embed = new EmbedBuilder().setDescription(body).setColor(parseInt(own.color.slice(1), 16));
      if (own.thumbnail) embed.setThumbnail(own.thumbnail);
      if (own.image) embed.setImage(own.image);
      if (values.server) embed.setFooter({ text: String(values.server).slice(0, 100) });
      discord = Boolean(await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => null));
    }
  }
  return { sent: inGame || discord, inGame, discord };
}
