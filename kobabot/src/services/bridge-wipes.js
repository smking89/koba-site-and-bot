import { ValidationError } from '../core/errors.js';
import { runtime } from '../core/runtime.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { listServers, getServer } from '../db/repositories/servers.js';
import { createWipeProfile, deleteWipeProfile, getWipeProfile, listWipeProfiles, updateWipeProfile } from '../db/repositories/wipes.js';
import { formatTimeZone, zonedParts, zonedTimeToUtc } from '../utils/timezone.js';
import {
  WIPE_TYPES,
  executeWipe,
  minutesUntil,
  nextWipeAt,
  parseCountdowns,
  parseMapRotation,
  parseWipeMessages,
  restartDelayFor,
} from './wipe-service.js';

/**
 * The Wipes panel for the site dashboard: the same profiles, schedules, countdown messages, restart and map setup as
 * the Wipe Controller in Discord. Times are shown and entered in the server's own timezone, like the Discord panel.
 */

const SNOWFLAKE = /^\d{17,20}$/;
const pad = (n) => String(n).padStart(2, '0');

const zoneOf = (guildId) => formatTimeZone(getGuildSettings(guildId).announcements?.timezone);

/** "YYYY-MM-DDTHH:MM" for a datetime-local input, in the guild's timezone. */
function localInput(timestamp, zone) {
  const p = zonedParts(timestamp, zone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

function parseWipeDate(value, zone) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) throw new ValidationError('Pick a date and time for the wipe.');
  const wall = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]), hour: Number(match[4]), minute: Number(match[5]) };
  if (wall.hour > 23 || wall.minute > 59) throw new ValidationError('That clock time is not valid.');
  const timestamp = zonedTimeToUtc(wall, zone);
  const back = zonedParts(timestamp, zone);
  if (back.year !== wall.year || back.month !== wall.month || back.day !== wall.day || back.hour !== wall.hour || back.minute !== wall.minute) {
    throw new ValidationError('That date and time do not exist in this timezone.');
  }
  if (timestamp <= Date.now()) throw new ValidationError('Pick a wipe time in the future.');
  return timestamp;
}

function view(profile, zone) {
  const server = getServer(profile.server_id);
  const rotation = parseMapRotation(profile.map_rotation);
  const first = rotation[0] ?? null;
  const left = minutesUntil(profile);
  return {
    id: profile.id,
    name: profile.name,
    serverId: profile.server_id,
    serverLabel: server?.label ?? 'A server that was removed',
    type: profile.wipe_type,
    typeLabel: WIPE_TYPES[profile.wipe_type] ?? profile.wipe_type,
    intervalHours: Number(profile.interval_hours),
    nextWipeAt: Number(profile.next_wipe_at),
    nextWipeLocal: localInput(Number(profile.next_wipe_at), zone),
    minutesLeft: left,
    countdowns: parseCountdowns(profile.countdowns),
    messages: parseWipeMessages(profile.wipe_messages),
    announceInGame: Boolean(Number(profile.announce_in_game)),
    autoRestart: Boolean(Number(profile.auto_restart)),
    restartCommand: String(profile.restart_command ?? 'restart').trim().replace(/\s+\d{1,4}$/, '') || 'restart',
    restartDelay: restartDelayFor(profile),
    map: first ? { seed: first.seed || null, worldsize: first.worldsize || null, levelurl: first.levelurl || null } : null,
    channelId: profile.channel_id || null,
    status: Number(profile.awaiting_online) ? 'waiting' : profile.online_announced_at ? 'back-online' : Number(profile.auto_restart) ? 'scheduled' : 'restart-off',
    lastWipeAt: profile.last_wipe_at ? Number(profile.last_wipe_at) : null,
  };
}

const own = (guild, id) => {
  const profile = getWipeProfile(String(id ?? ''));
  if (!profile || profile.guild_id !== guild.id) throw new ValidationError('That wipe profile no longer exists.');
  return profile;
};

export async function wipesRoute({ guild, method, itemId, action, body }) {
  const zone = zoneOf(guild.id);

  if (method === 'GET' && !itemId) {
    return {
      timezone: zone,
      types: Object.entries(WIPE_TYPES).map(([id, label]) => ({ id, label })),
      servers: listServers(guild.id).map((s) => ({ id: s.id, label: s.label })),
      profiles: listWipeProfiles(guild.id).map((p) => view(p, zone)),
    };
  }

  if (method === 'POST' && !itemId) {
    const name = String(body.name ?? '').trim().slice(0, 60);
    if (!name) throw new ValidationError('Give the profile a name.');
    const server = listServers(guild.id).find((s) => s.id === String(body.serverId ?? ''));
    if (!server) throw new ValidationError('Choose one of your connected servers.');
    const wipeType = String(body.type ?? 'bp');
    if (!(wipeType in WIPE_TYPES)) throw new ValidationError('Wipe type must be a blueprint wipe or a full wipe.');
    const interval = Number(body.intervalHours);
    if (!Number.isInteger(interval) || interval < 1 || interval > 8760) throw new ValidationError('The interval must be between 1 and 8,760 hours.');
    const profile = createWipeProfile({
      guildId: guild.id, serverId: server.id, name, wipeType, intervalHours: interval,
      nextWipeAt: nextWipeAt(Date.now(), interval), channelId: null, countdowns: parseCountdowns('60,30,10'),
    });
    return { profile: view(profile, zone) };
  }

  const profile = own(guild, itemId);

  if (method === 'DELETE') {
    deleteWipeProfile(profile.id);
    return { removed: profile.id };
  }

  if (method === 'POST' && action === 'run') {
    if (body.confirm !== true) throw new ValidationError('Confirm that you want to run this wipe now.');
    const result = await executeWipe(profile, { client: runtime.client, rconManager: runtime.rconManager });
    return { ran: profile.name, commands: result.commands.length, awaitingOnline: Boolean(result.awaitingOnline), errors: result.errors.slice(0, 5), profile: view(getWipeProfile(profile.id), zone) };
  }

  if (method === 'PATCH') {
    const fields = {};
    const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
    if (has('name')) { const name = String(body.name ?? '').trim().slice(0, 60); if (!name) throw new ValidationError('Give the profile a name.'); fields.name = name; }
    if (has('type')) { if (!(String(body.type) in WIPE_TYPES)) throw new ValidationError('Wipe type must be a blueprint wipe or a full wipe.'); fields.wipe_type = String(body.type); }
    if (has('intervalHours')) { const n = Number(body.intervalHours); if (!Number.isInteger(n) || n < 1 || n > 8760) throw new ValidationError('The interval must be between 1 and 8,760 hours.'); fields.interval_hours = n; }
    if (has('datetime')) {
      fields.next_wipe_at = parseWipeDate(body.datetime, zone);
      Object.assign(fields, { announced_stages: '', awaiting_online: 0, online_after: null, online_announced_at: null });
    }
    if (has('countdowns')) { fields.countdowns = parseCountdowns(String(body.countdowns ?? '')).join(','); fields.announced_stages = ''; }
    if (has('messages') && body.messages && typeof body.messages === 'object') {
      fields.wipe_messages = JSON.stringify(parseWipeMessages({ ...parseWipeMessages(profile.wipe_messages), ...body.messages }));
      fields.announced_stages = '';
    }
    if (has('announceInGame')) fields.announce_in_game = body.announceInGame ? 1 : 0;
    if (has('autoRestart')) fields.auto_restart = body.autoRestart ? 1 : 0;
    if (has('restartCommand') || has('restartDelay')) {
      const command = String(has('restartCommand') ? body.restartCommand : profile.restart_command ?? 'restart').trim().replace(/\s+\d{1,4}$/, '');
      if (!command || command.length > 80) throw new ValidationError('The restart command is required (80 characters at most).');
      if (/[\r\n]/.test(command)) throw new ValidationError('The restart command must be one line.');
      const delay = has('restartDelay') ? Number(body.restartDelay) : restartDelayFor(profile);
      if (!Number.isInteger(delay) || delay < 0 || delay > 3600) throw new ValidationError('The restart delay must be a whole number from 0 to 3,600 seconds.');
      fields.restart_command = command; fields.restart_delay = delay;
    }
    if (has('map')) {
      const m = body.map;
      const seed = Number(m?.seed) || 0; const worldsize = Number(m?.worldsize) || 0; const levelurl = String(m?.levelurl ?? '').trim();
      if (levelurl && !/^https:\/\/[^\s]{4,190}$/.test(levelurl)) throw new ValidationError('A custom map link must be a web address starting with https://.');
      if (seed < 0 || seed > 2147483647) throw new ValidationError('The seed must be a number up to 2,147,483,647.');
      if (worldsize && (worldsize < 1000 || worldsize > 6000)) throw new ValidationError('World size must be between 1,000 and 6,000.');
      const rotation = seed > 0 || levelurl ? [{ seed, worldsize, levelurl: levelurl || null }] : [];
      fields.map_rotation = JSON.stringify(rotation); fields.rotate_map = rotation.length ? 1 : 0; fields.rotation_index = 0;
    }
    if (has('channelId')) {
      const id = body.channelId ? String(body.channelId) : null;
      if (id && (!SNOWFLAKE.test(id) || !guild.channels?.cache?.has?.(id))) throw new ValidationError('Choose a channel from the list.');
      fields.channel_id = id;
    }
    return { profile: view(updateWipeProfile(profile.id, fields), zone) };
  }

  throw new ValidationError('That is not available.');
}
