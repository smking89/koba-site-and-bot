import { ValidationError } from '../core/errors.js';
import { runtime } from '../core/runtime.js';
import { getDb } from '../db/index.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { getLink } from '../db/repositories/links.js';
import { listServers } from '../db/repositories/servers.js';
import { getTeamForUser } from '../db/repositories/teams.js';
import { recordSettingsAudit } from '../db/repositories/guilds.js';

/**
 * Home teleports.
 *
 * A player saves where they stand as their home (and a team can save one shared team home), then teleports back
 * from Discord (panel buttons or /home), from in-game chat (!sethome, !home, !teamhome) or with a quick-chat phrase
 * the admins choose. Uses the documented Rust Console commands `server.printpos "<player>"` and
 * `global.teleportpos (x,y,z) "<player>"`.
 *
 * Limits, all in minutes: a cooldown between teleports, and an optional combat lock. The console reports no damage
 * events for players, so the combat lock starts when KOBAbot sees the player in a fight: a kill line where they are
 * the killer, or a damage line where they are the attacker.
 */

export const HOME_DEFAULTS = Object.freeze({
  enabled: false,
  cooldownMinutes: 10,
  combatLockEnabled: true,
  combatLockMinutes: 2,
  teamHomes: true,
  teamHomeSetters: 'officers', // leader | officers | everyone
  chatCommands: true,
  setCommand: '!sethome',
  homeCommand: '!home',
  teamSetCommand: '!setteamhome',
  teamHomeCommand: '!teamhome',
  quickChatSetHome: '',
  quickChatHome: '',
  quickChatTeamHome: '',
});

export function homeSettings(guildId) {
  const saved = getGuildSettings(guildId).homes ?? {};
  const out = { ...HOME_DEFAULTS };
  for (const key of Object.keys(HOME_DEFAULTS)) if (saved[key] !== undefined && saved[key] !== null) out[key] = saved[key];
  out.cooldownMinutes = Math.max(0, Math.min(1440, Math.trunc(Number(out.cooldownMinutes) || 0)));
  out.combatLockMinutes = Math.max(0, Math.min(120, Math.trunc(Number(out.combatLockMinutes) || 0)));
  return out;
}

const MINUTE = 60_000;
const cooldowns = new Map(); // guild:server:gamertag -> at
const combat = new Map(); // guild:gamertag -> at
const key = (...parts) => parts.map((part) => String(part ?? '').toLowerCase()).join(':');

/** Called from the RCON event handler when a player is seen fighting. */
export function recordCombat(guildId, gamertag, at = Date.now()) {
  if (!guildId || !gamertag) return;
  combat.set(key(guildId, gamertag), at);
  if (combat.size > 20000) combat.clear();
}

const minutesLeft = (until, now) => Math.max(1, Math.ceil((until - now) / MINUTE));

/**
 * Reads coordinates from a printpos reply: "(x, y, z)", "x, y, z" or "x y z".
 * The player's own name is removed first and the last coordinates in the reply win, so a player cannot name
 * themselves "(0, 0, 0)" and have that saved as their home.
 */
export function parsePosition(text, gamertag = '') {
  let raw = String(text ?? '');
  if (gamertag) raw = raw.split(String(gamertag)).join(' ');
  const pattern = /\(?\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*\)?/g;
  const matches = [...raw.matchAll(pattern)];
  const match = matches.at(-1);
  if (!match) return null;
  const [x, y, z] = match.slice(1, 4).map(Number);
  if (![x, y, z].every(Number.isFinite) || Math.abs(x) > 8000 || Math.abs(z) > 8000 || Math.abs(y) > 3000) return null;
  return { x, y, z };
}

/** A name that could end or extend a console command is refused, never changed: changing it could target someone else. */
const UNSAFE_NAME = /["\\;\r\n\u0000-\u001f\u007f]/;
function quoted(name) {
  const text = String(name ?? '').trim();
  if (!text || text.length > 64 || UNSAFE_NAME.test(text)) throw new ValidationError('Your gamertag has characters KOBAbot cannot send to the game server, so home teleports are not available for it.');
  return `"${text}"`;
}
const num = (value) => (Math.round(Number(value) * 10) / 10).toString();

/** The connected game server the player is on: the one that lists them online, or the only connected one. */
function serverFor(guildId, gamertag, manager) {
  const connected = listServers(guildId)
    .map((server) => ({ server, connection: manager?.connections?.get?.(server.id) }))
    .filter((entry) => entry.connection?.connected);
  if (!connected.length) throw new ValidationError('None of this Discord\'s game servers is connected right now.');
  const name = String(gamertag).toLowerCase();
  const online = connected.filter((entry) => manager?.online?.get?.(entry.server.id)?.has?.(name));
  if (online.length) return online[0];
  if (connected.length === 1) return connected[0];
  throw new ValidationError(`KOBAbot cannot see ${gamertag} on any of your servers. Join a server, then try again.`);
}

/** The gamertag and team for a Discord member, from their verified console link. */
export function identityFor(guildId, userId) {
  const link = getLink(guildId, userId);
  if (!link?.gamertag) throw new ValidationError('Link your console account first, so KOBAbot knows which player you are.');
  return { gamertag: link.gamertag, userId, team: getTeamForUser(guildId, userId) };
}

const canSetTeamHome = (team, setters) => {
  const rank = String(team?.member_rank ?? '').toLowerCase();
  if (setters === 'everyone') return true;
  if (setters === 'leader') return rank === 'leader';
  return rank === 'leader' || rank === 'officer';
};

function saveHome({ guildId, serverId, ownerType, ownerId, label, position, setBy }) {
  getDb()
    .prepare(
      `INSERT INTO player_homes (guild_id, server_id, owner_type, owner_id, label, x, y, z, set_by, set_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (guild_id, server_id, owner_type, owner_id) DO UPDATE SET label = excluded.label, x = excluded.x, y = excluded.y, z = excluded.z, set_by = excluded.set_by, set_at = excluded.set_at`,
    )
    .run(guildId, serverId, ownerType, String(ownerId), label, position.x, position.y, position.z, setBy ?? null, Date.now());
}

export function getHome(guildId, serverId, ownerType, ownerId) {
  return getDb().prepare('SELECT * FROM player_homes WHERE guild_id = ? AND server_id = ? AND owner_type = ? AND owner_id = ?').get(guildId, serverId, ownerType, String(ownerId)) ?? null;
}

export function listHomes(guildId) {
  return getDb().prepare('SELECT * FROM player_homes WHERE guild_id = ? ORDER BY set_at DESC LIMIT 500').all(guildId);
}

export function deleteHome(guildId, serverId, ownerType, ownerId) {
  return getDb().prepare('DELETE FROM player_homes WHERE guild_id = ? AND server_id = ? AND owner_type = ? AND owner_id = ?').run(guildId, serverId, ownerType, String(ownerId)).changes > 0;
}

function assertEnabled(guildId) {
  const settings = homeSettings(guildId);
  if (!settings.enabled) throw new ValidationError('Home teleports are switched off on this server.');
  return settings;
}

/**
 * Saves the player's current position as their home, or as their team's home.
 * `who` is { gamertag, userId?, team? }; team homes need a linked Discord member in a team.
 */
export async function setHome({ guildId, who, team = false, manager = runtime.rconManager, actorId = null }) {
  const settings = assertEnabled(guildId);
  if (team) {
    if (!settings.teamHomes) throw new ValidationError('Team homes are switched off on this server.');
    if (!who.team) throw new ValidationError('You are not in a team.');
    if (!canSetTeamHome(who.team, settings.teamHomeSetters)) throw new ValidationError(settings.teamHomeSetters === 'leader' ? 'Only your team leader can set the team home.' : 'Only your team leader or officers can set the team home.');
  }
  const target = quoted(who.gamertag);
  const { server, connection } = serverFor(guildId, who.gamertag, manager);
  let reply = '';
  try {
    reply = await connection.request(`server.printpos ${target}`, 6000);
  } catch {
    reply = '';
  }
  const position = parsePosition(reply, who.gamertag);
  if (!position) throw new ValidationError(`${server.label} did not report ${who.gamertag}'s position. Make sure you are in game on that server.`);
  const ownerType = team ? 'team' : 'player';
  const ownerId = team ? who.team.id : String(who.userId ?? who.gamertag).toLowerCase();
  const label = team ? who.team.name : who.gamertag;
  saveHome({ guildId, serverId: server.id, ownerType, ownerId, label, position, setBy: actorId ?? who.userId ?? who.gamertag });
  return { server, position, message: team ? `Team home for ${who.team.name} saved on ${server.label}.` : `Home saved on ${server.label}.` };
}

/** Teleports the player to their home or their team's home, after the cooldown and combat-lock checks. */
export async function goHome({ guildId, who, team = false, manager = runtime.rconManager, now = Date.now() }) {
  const settings = assertEnabled(guildId);
  if (team && !settings.teamHomes) throw new ValidationError('Team homes are switched off on this server.');
  if (team && !who.team) throw new ValidationError('You are not in a team.');
  const target = quoted(who.gamertag);
  const { server, connection } = serverFor(guildId, who.gamertag, manager);
  const ownerType = team ? 'team' : 'player';
  const ownerId = team ? who.team.id : String(who.userId ?? who.gamertag).toLowerCase();
  const home = getHome(guildId, server.id, ownerType, ownerId) ?? (!team && who.userId ? getHome(guildId, server.id, 'player', String(who.gamertag).toLowerCase()) : null);
  if (!home) throw new ValidationError(team ? `Your team has no home on ${server.label} yet.` : `You have no home on ${server.label} yet. Set one first.`);
  if (settings.combatLockEnabled && settings.combatLockMinutes > 0) {
    const last = combat.get(key(guildId, who.gamertag)) ?? 0;
    const until = last + settings.combatLockMinutes * MINUTE;
    if (until > now) throw new ValidationError(`You were just in a fight. Teleports unlock in ${minutesLeft(until, now)} min.`);
  }
  const cooldownKey = key(guildId, server.id, who.gamertag);
  const until = (cooldowns.get(cooldownKey) ?? 0) + settings.cooldownMinutes * MINUTE;
  if (settings.cooldownMinutes > 0 && until > now) throw new ValidationError(`Teleport cooldown: ${minutesLeft(until, now)} min left.`);
  await connection.send(`global.teleportpos (${num(home.x)},${num(home.y)},${num(home.z)}) ${target}`);
  cooldowns.set(cooldownKey, now);
  if (cooldowns.size > 20000) cooldowns.clear();
  return { server, home, message: team ? `Teleporting to the ${home.label} team home on ${server.label}.` : `Teleporting home on ${server.label}.` };
}

/** In-game chat: the command or quick-chat phrase a line asks for, if any. */
export function chatAction(guildId, message) {
  const settings = homeSettings(guildId);
  if (!settings.enabled) return null;
  const text = String(message ?? '').trim().toLowerCase();
  if (!text) return null;
  const pairs = [
    ['setTeam', settings.chatCommands && settings.teamSetCommand],
    ['team', settings.chatCommands && settings.teamHomeCommand],
    ['set', settings.chatCommands && settings.setCommand],
    ['home', settings.chatCommands && settings.homeCommand],
    ['set', settings.quickChatSetHome],
    ['home', settings.quickChatHome],
    ['team', settings.quickChatTeamHome],
  ];
  for (const [action, trigger] of pairs) {
    if (!trigger) continue;
    const lower = String(trigger).toLowerCase();
    if (lower.startsWith('d') && lower.includes('_quick_chat_') ? text.includes(lower) : text === lower) return action;
  }
  return null;
}

export const auditHome = (guildId, actorId, detail) => recordSettingsAudit(guildId, actorId, 'homes', null, detail);
