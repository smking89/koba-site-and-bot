import { ChannelType } from 'discord.js';
import { ValidationError } from '../core/errors.js';
import { runtime } from '../core/runtime.js';
import { getDb } from '../db/index.js';
import { getGuildSettings, patchGuildSetting, recordSettingsAudit } from '../db/repositories/guilds.js';
import { listServers } from '../db/repositories/servers.js';
import { economyScopeKey } from './economy-service.js';
import { FEED_TYPES, feedSince, healthSamples, lastFeedId, recordLine } from './live-feed.js';
import { LEADERBOARD_METRICS, leaderboardBoard } from './leaderboard-service.js';
import { isStaffMember } from './staff-service.js';
import { ALL_CAUSES, CAUSE_GROUPS, CHANNEL_KINDS, PLACEHOLDERS, deathMessageSettings, deliverCause, unmatchedFor } from './death-messages.js';
import { activeEvents, countdownSettings } from './events-countdown.js';
import { HOME_DEFAULTS, deleteHome, homeSettings, listHomes } from './homes-service.js';
import { SKIP_NIGHT_DEFAULTS, skipNightSettings } from './skip-night.js';
import { SCALE_MAX, SCALE_MIN, boostSettings, desiredRates } from './boosts.js';
import { getTask, listTasks, removeTask, setTaskEnabled, upsertTask } from '../db/repositories/tasks.js';
import { dropLines, runTask, singleLine } from './task-runner.js';
import { assertPlanLimit, countScheduledTasks } from './plan-service.js';

/**
 * Business dashboard phase 2 routes on the bot bridge:
 *   live            console and chat lines from the game servers, filterable by type, polled by the page
 *   live/command    one console command on one server, answered with the server's reply and written to the audit log
 *   sensor          players, frame rate, entities and memory over time, from the 5-minute samples
 *   stats           player statistics for this Discord, with a staff filter
 *   stats/print     posts a leaderboard picture to a Discord channel
 */

const RANGES = { '6h': 6 * 3_600_000, '24h': 86_400_000, '7d': 7 * 86_400_000, '30d': 30 * 86_400_000 };
const COMMAND_MAX = 400;

function serversFor(guildId, manager) {
  return listServers(guildId).map((server) => ({
    id: server.id,
    label: server.label,
    enabled: Boolean(server.enabled),
    connected: Boolean(manager?.connections?.get?.(server.id)?.connected),
  }));
}

function pickServer(guildId, serverId) {
  const servers = listServers(guildId);
  if (!serverId || serverId === 'all') return servers;
  const server = servers.find((entry) => entry.id === serverId);
  if (!server) throw new ValidationError('That game server is not part of this Discord.');
  return [server];
}

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

export async function liveRoute({ guild, method, area, itemId, body = {}, query, actorId, manager = runtime.rconManager }) {
  if (area === 'live' && method === 'GET' && !itemId) {
    const servers = pickServer(guild.id, query?.get?.('server'));
    const types = String(query?.get?.('types') ?? '').split(',').map((type) => type.trim()).filter((type) => FEED_TYPES.includes(type));
    const since = Math.max(0, Math.trunc(Number(query?.get?.('since')) || 0));
    return {
      entries: feedSince(servers.map((server) => server.id), { since, types }),
      lastId: lastFeedId(),
      types: FEED_TYPES,
      servers: serversFor(guild.id, manager),
    };
  }

  if (area === 'live' && method === 'POST' && itemId === 'command') {
    const [server] = pickServer(guild.id, clean(body.serverId, 40) || null);
    if (!server || body.serverId === 'all') throw new ValidationError('Choose one game server for the command.');
    const command = String(body.command ?? '').trim();
    // One command per send: a line break or separator would run a second command nobody saw.
    if (!command || command.length > COMMAND_MAX) throw new ValidationError(`Enter a console command (${COMMAND_MAX} characters at most).`);
    if (/[;\u0000-\u001f\u007f]/.test(command)) throw new ValidationError('Send one command at a time, without line breaks or semicolons.');
    const connection = manager?.connections?.get?.(server.id);
    if (!connection?.connected) throw new ValidationError(`${server.label} is not connected right now.`);
    recordSettingsAudit(guild.id, actorId, 'console', null, { serverId: server.id, label: server.label, command });
    recordLine({ serverId: server.id, guildId: guild.id, text: `> ${command}`, type: 'command' });
    let reply = '';
    try {
      reply = await connection.request(command, 8000);
    } catch {
      reply = '';
    }
    for (const line of String(reply).split(/\r?\n/).filter((entry) => entry.trim()).slice(0, 60)) recordLine({ serverId: server.id, guildId: guild.id, text: line, type: 'command' });
    return { ok: true, command, reply: String(reply).slice(0, 4000), answered: Boolean(String(reply).trim()) };
  }

  if (area === 'sensor' && method === 'GET' && !itemId) {
    const servers = listServers(guild.id);
    const serverId = clean(query?.get?.('server'), 40) || servers[0]?.id;
    if (!serverId) return { servers: [], samples: [], range: '24h' };
    const [server] = pickServer(guild.id, serverId);
    const range = RANGES[query?.get?.('range')] ? query.get('range') : '24h';
    const now = Date.now();
    const samples = healthSamples(server.id, { from: now - RANGES[range], to: now });
    const live = manager?.serverInfo?.(server.id) ?? null;
    return {
      servers: serversFor(guild.id, manager),
      serverId: server.id,
      range,
      samples,
      latest: live && now - Number(live.at || 0) < 60_000 ? { players: live.players, maxPlayers: live.maxPlayers, queue: live.queue, fps: live.fps, entities: live.entities, memory: live.memory } : null,
    };
  }

  if (area === 'schedules') return schedulesRoute({ guild, method, itemId, body, actorId, manager });
  if (area === 'boosts') return boostsRoute({ guild, method, itemId, body, actorId, manager });
  if (area === 'skip-night') return skipNightRoute({ guild, method, itemId, body, actorId });
  if (area === 'homes') return homesRoute({ guild, method, itemId, body, actorId });
  if (area === 'death-messages') return deathMessagesRoute({ guild, method, itemId, body, actorId, manager });
  if (area === 'countdown') return countdownRoute({ guild, method, itemId, body, actorId, manager });

  if (area === 'stats' && method === 'GET' && !itemId) return statsView(guild, query);

  if (area === 'stats' && method === 'PUT' && itemId === 'settings') {
    if (typeof body.hideStaff !== 'boolean') throw new ValidationError('Say whether staff are hidden.');
    patchGuildSetting(guild.id, 'leaderboards.hideStaff', body.hideStaff, { actorId });
    return { hideStaff: body.hideStaff, message: body.hideStaff ? 'Staff are hidden from stats and leaderboards.' : 'Staff now show in stats and leaderboards.' };
  }

  if (area === 'stats' && method === 'POST' && itemId === 'print') {
    const metric = LEADERBOARD_METRICS.some((entry) => entry.id === body.metric) ? body.metric : 'kills';
    const channelId = clean(body.channelId, 25);
    if (!/^\d{15,25}$/.test(channelId)) throw new ValidationError('Choose a channel.');
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel || channel.guildId && channel.guildId !== guild.id) throw new ValidationError('That channel is not in this Discord.');
    if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type) || typeof channel.send !== 'function') throw new ValidationError('Choose a text channel.');
    const board = await leaderboardBoard({ guild, guildId: guild.id, metric, limit: 15 });
    await channel.send({ files: [board.attachment] });
    recordSettingsAudit(guild.id, actorId, 'leaderboardPost', null, { metric, label: board.label, channel: channel.name });
    return { message: `${board.label} leaderboard posted in #${channel.name}.` };
  }

  return null;
}

/** Totals, top players and a searchable page of players for this Discord. */
async function statsView(guild, query) {
  const db = getDb();
  const hideStaff = getGuildSettings(guild.id).leaderboards?.hideStaff !== false;
  const scope = economyScopeKey(guild.id);
  const rows = db.prepare('SELECT user_id, kills, deaths, pve_kills, xp, level, playtime_seconds FROM players WHERE guild_id = ?').all(guild.id);
  const money = new Map(db.prepare('SELECT user_id, wallet, bank FROM players WHERE guild_id = ?').all(scope).map((row) => [row.user_id, Number(row.wallet) + Number(row.bank)]));
  const tags = new Map();
  for (const link of db.prepare('SELECT user_id, gamertag, platform FROM player_links WHERE guild_id = ? ORDER BY verified_at DESC').all(guild.id)) {
    if (!tags.has(link.user_id)) tags.set(link.user_id, { gamertag: link.gamertag, platform: link.platform });
  }
  const players = [];
  for (const row of rows) {
    const member = guild.members?.cache?.get?.(String(row.user_id)) ?? null;
    const staff = member ? isStaffMember(member, guild.id) : false;
    if (hideStaff && staff) continue;
    players.push({
      id: String(row.user_id),
      name: member?.displayName ?? member?.user?.username ?? tags.get(row.user_id)?.gamertag ?? `Player ${String(row.user_id).slice(-4)}`,
      gamertag: tags.get(row.user_id)?.gamertag ?? null,
      platform: tags.get(row.user_id)?.platform ?? null,
      staff,
      kills: Number(row.kills) || 0,
      deaths: Number(row.deaths) || 0,
      pveKills: Number(row.pve_kills) || 0,
      xp: Number(row.xp) || 0,
      level: Number(row.level) || 1,
      playtimeHours: Math.round((Number(row.playtime_seconds) || 0) / 360) / 10,
      currency: money.get(row.user_id) ?? 0,
    });
  }
  const top = (key) => {
    const best = players.reduce((leader, player) => (player[key] > (leader?.[key] ?? 0) ? player : leader), null);
    return best ? { name: best.name, value: best[key] } : null;
  };
  const sum = (key) => players.reduce((total, player) => total + player[key], 0);
  const q = clean(query?.get?.('q'), 40).toLowerCase();
  const sortKey = ['kills', 'deaths', 'xp', 'currency', 'playtimeHours', 'pveKills'].includes(query?.get?.('sort')) ? query.get('sort') : 'kills';
  const listed = players
    .filter((player) => !q || player.name.toLowerCase().includes(q) || String(player.gamertag ?? '').toLowerCase().includes(q))
    .sort((a, b) => b[sortKey] - a[sortKey] || a.name.localeCompare(b.name));
  const page = Math.max(1, Math.trunc(Number(query?.get?.('page')) || 1));
  return {
    hideStaff,
    totals: { players: players.length, kills: sum('kills'), deaths: sum('deaths'), pveKills: sum('pveKills'), currency: sum('currency'), xp: sum('xp') },
    top: { killer: top('kills'), earner: top('currency'), grinder: top('xp'), player: top('playtimeHours') },
    players: listed.slice((page - 1) * 25, page * 25),
    total: listed.length,
    page,
    pages: Math.max(1, Math.ceil(listed.length / 25)),
    metrics: LEADERBOARD_METRICS,
  };
}

/* ── kill feed by cause and event messages ──────────────────────────────── */

const HTTPS = /^https:\/\/[^\s"'<>]{4,500}$/i;
const SNOWFLAKE = /^\d{15,25}$/;

async function textChannel(guild, id) {
  if (id === null || id === '' || id === undefined) return null;
  if (!SNOWFLAKE.test(String(id))) throw new ValidationError('Choose a channel from the list.');
  const channel = await guild.channels.fetch(String(id)).catch(() => null);
  if (!channel || (channel.guildId && channel.guildId !== guild.id)) throw new ValidationError('That channel is not in this Discord.');
  if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) throw new ValidationError(`#${channel.name} is not a text channel.`);
  return String(id);
}

function deathMessagesView(guildId) {
  const settings = deathMessageSettings(guildId);
  return {
    enabled: settings.enabled,
    channels: settings.channels,
    groups: CAUSE_GROUPS,
    causes: ALL_CAUSES.map((entry) => ({ id: entry.id, group: entry.group, label: entry.label, defaults: { inGame: entry.inGame, discord: entry.discord, color: entry.color }, ...settings.causes[entry.id] })),
    placeholders: PLACEHOLDERS,
    unmatched: unmatchedFor(guildId),
  };
}

async function deathMessagesRoute({ guild, method, itemId, body, actorId }) {
  if (method === 'GET' && !itemId) return deathMessagesView(guild.id);
  if (method === 'PUT' && !itemId) {
    const current = getGuildSettings(guild.id).deathMessages ?? {};
    const next = { enabled: body.enabled !== false, channels: { ...(current.channels ?? {}) }, causes: { ...(current.causes ?? {}) } };
    for (const kind of CHANNEL_KINDS) if (body.channels && kind in body.channels) next.channels[kind] = await textChannel(guild, body.channels[kind]);
    for (const [id, raw] of Object.entries(body.causes && typeof body.causes === 'object' ? body.causes : {})) {
      const entry = ALL_CAUSES.find((item) => item.id === id);
      if (!entry) throw new ValidationError('Unknown message.');
      const inGame = clean(raw.inGame, 240);
      const discord = String(raw.discord ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 1500);
      const color = String(raw.color ?? '').trim();
      if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw new ValidationError(`${entry.label}: the colour must look like #e11d2e.`);
      for (const key of ['thumbnail', 'image']) if (raw[key] && !HTTPS.test(String(raw[key]).trim())) throw new ValidationError(`${entry.label}: pictures must be https:// links.`);
      next.causes[id] = {
        enabled: raw.enabled !== false,
        inGameEnabled: raw.inGameEnabled !== false,
        inGame: inGame || entry.inGame,
        discord: (discord || entry.discord).replaceAll('@everyone', '@\u200beveryone').replaceAll('@here', '@\u200bhere'),
        color: color || entry.color,
        channel: CHANNEL_KINDS.includes(raw.channel) ? raw.channel : CAUSE_GROUPS.find((group) => group.id === entry.group)?.channel ?? 'pve',
        thumbnail: String(raw.thumbnail ?? '').trim(),
        image: String(raw.image ?? '').trim(),
      };
    }
    patchGuildSetting(guild.id, 'deathMessages', next, { actorId });
    return { ...deathMessagesView(guild.id), message: 'Kill feed messages saved.' };
  }
  if (method === 'POST' && itemId === 'test') {
    const entry = ALL_CAUSES.find((item) => item.id === body.causeId);
    if (!entry) throw new ValidationError('Unknown message.');
    const settings = deathMessageSettings(guild.id);
    const own = settings.causes[entry.id];
    if (!settings.channels[own.channel]) throw new ValidationError(`Choose a Discord channel for ${own.channel === 'events' ? 'Events' : own.channel.toUpperCase()} messages first, and save.`);
    const resolveChannel = async (_guildId, id) => guild.channels.fetch(id).catch(() => null);
    // The test goes to Discord only, so players in game are not spammed.
    const result = await deliverCause({ guildId: guild.id, causeId: entry.id, values: { name: 'TestPlayer', victim: 'TestPlayer', killer: 'Scientist', server: 'Test message', grid: 'G12', time: '12:00' }, connection: null, resolveChannel });
    if (!result.discord) throw new ValidationError('The test could not be posted. Check the channel and that KOBAbot can send messages there.');
    return { message: `Test sent for "${entry.label}".` };
  }
  return null;
}

async function countdownRoute({ guild, method, itemId, body, actorId }) {
  const view = () => ({ ...countdownSettings(guild.id), active: listServers(guild.id).map((server) => ({ id: server.id, label: server.label, events: activeEvents(server.id) })) });
  if (method === 'GET' && !itemId) return view();
  if (method === 'PUT' && !itemId) {
    const trigger = clean(body.trigger, 60);
    const quickChat = clean(body.quickChat, 80);
    if (body.enabled === true && !trigger && !quickChat) throw new ValidationError('Set a trigger word or a quick-chat phrase.');
    patchGuildSetting(guild.id, 'eventsCountdown', {
      enabled: body.enabled === true,
      trigger,
      quickChat,
      chatType: ['any', 'local', 'team', 'server'].includes(body.chatType) ? body.chatType : 'any',
    }, { actorId });
    return { ...view(), message: 'Events countdown saved.' };
  }
  return null;
}

/* ── home teleports ─────────────────────────────────────────────────────── */

function homesView(guild) {
  const servers = new Map(listServers(guild.id).map((server) => [server.id, server.label]));
  return {
    settings: homeSettings(guild.id),
    homes: listHomes(guild.id).map((home) => ({
      serverId: home.server_id,
      server: servers.get(home.server_id) ?? 'Removed server',
      ownerType: home.owner_type,
      ownerId: home.owner_id,
      label: home.label,
      position: { x: home.x, y: home.y, z: home.z },
      setAt: Number(home.set_at),
    })),
  };
}

async function homesRoute({ guild, method, itemId, body, actorId }) {
  if (method === 'GET' && !itemId) return homesView(guild);
  if (method === 'PUT' && !itemId) {
    const next = {};
    for (const [field, fallback] of Object.entries(HOME_DEFAULTS)) {
      const raw = body?.[field];
      if (raw === undefined) continue;
      if (typeof fallback === 'boolean') next[field] = raw === true;
      else if (typeof fallback === 'number') {
        const value = Math.trunc(Number(raw));
        const max = field === 'cooldownMinutes' ? 1440 : 120;
        if (!Number.isInteger(value) || value < 0 || value > max) throw new ValidationError(`${field === 'cooldownMinutes' ? 'Cooldown' : 'Combat lock'} must be a whole number of minutes from 0 to ${max}.`);
        next[field] = value;
      } else if (field === 'teamHomeSetters') {
        if (!['leader', 'officers', 'everyone'].includes(raw)) throw new ValidationError('Choose who can set the team home.');
        next[field] = raw;
      } else {
        const text = clean(raw, 80);
        if (/\s/.test(text)) throw new ValidationError('Chat commands and quick-chat phrases cannot contain spaces.');
        next[field] = text;
      }
    }
    const merged = { ...homeSettings(guild.id), ...next };
    const commands = [merged.setCommand, merged.homeCommand, merged.teamSetCommand, merged.teamHomeCommand].filter(Boolean).map((value) => value.toLowerCase());
    if (new Set(commands).size !== commands.length) throw new ValidationError('Each chat command must be different.');
    patchGuildSetting(guild.id, 'homes', merged, { actorId });
    return { ...homesView(guild), message: 'Home teleport settings saved.' };
  }
  if (method === 'POST' && itemId === 'delete') {
    const serverId = clean(body.serverId, 40);
    const ownerType = body.ownerType === 'team' ? 'team' : 'player';
    const ownerId = clean(body.ownerId, 40);
    if (!listServers(guild.id).some((server) => server.id === serverId) && !listHomes(guild.id).some((home) => home.server_id === serverId)) throw new ValidationError('That home is not part of this Discord.');
    if (!deleteHome(guild.id, serverId, ownerType, ownerId)) throw new ValidationError('That home was already removed.');
    recordSettingsAudit(guild.id, actorId, 'homes', null, { action: 'deleted', serverId, ownerType, ownerId });
    return { ...homesView(guild), message: 'Home removed.' };
  }
  return null;
}

/* ── skip night ─────────────────────────────────────────────────────────── */

async function skipNightRoute({ guild, method, itemId, body, actorId }) {
  if (method === 'GET' && !itemId) return { settings: skipNightSettings(guild.id) };
  if (method === 'PUT' && !itemId) {
    const next = {};
    const limits = { percent: [1, 100], minVotes: [1, 50], hours: [1, 23], voteWindowMinutes: [1, 30], cooldownMinutes: [0, 720] };
    for (const [field, fallback] of Object.entries(SKIP_NIGHT_DEFAULTS)) {
      if (body?.[field] === undefined) continue;
      if (typeof fallback === 'boolean') next[field] = body[field] === true;
      else if (typeof fallback === 'number') {
        const value = Math.trunc(Number(body[field]));
        const [min, max] = limits[field];
        if (!Number.isInteger(value) || value < min || value > max) throw new ValidationError(`${field} must be a whole number from ${min} to ${max}.`);
        next[field] = value;
      } else {
        const text = clean(body[field], 80);
        if (/\s/.test(text)) throw new ValidationError('The vote word and quick-chat phrase cannot contain spaces.');
        next[field] = text;
      }
    }
    const merged = { ...skipNightSettings(guild.id), ...next };
    if (merged.enabled && !merged.trigger && !merged.quickChat) throw new ValidationError('Set a vote word or a quick-chat phrase.');
    patchGuildSetting(guild.id, 'skipNight', merged, { actorId });
    return { settings: skipNightSettings(guild.id), message: 'Skip night saved.' };
  }
  return null;
}

/* ── scheduled messages and command groups ──────────────────────────────── */

const TASK_KINDS = ['say', 'command', 'broadcast', 'drop'];
const MAX_COMMANDS = 20;

function taskView(task, servers) {
  let payload = {};
  try {
    payload = task.payload ? JSON.parse(task.payload) : {};
  } catch {
    payload = {};
  }
  return {
    id: task.id,
    name: task.name,
    kind: task.kind,
    manual: payload.manual === true,
    everyMinutes: Math.round(Number(task.interval_seconds) / 60),
    enabled: Boolean(task.enabled),
    serverId: payload.serverId ?? null,
    server: payload.serverId === 'all' ? 'All servers' : servers.get(payload.serverId) ?? (payload.serverId ? 'Removed server' : 'First connected server'),
    message: task.kind === 'say' ? payload.message ?? task.command ?? '' : task.kind === 'broadcast' ? payload.content ?? '' : task.kind === 'drop' ? payload.announce ?? '' : '',
    commands: task.kind === 'command' ? (Array.isArray(payload.commands) ? payload.commands : [task.command].filter(Boolean)) : [],
    drop: task.kind === 'drop' ? { kind: payload.dropKind, kit: payload.kit ?? '', item: payload.item ?? '', amount: payload.amount ?? 1, announce: payload.announce ?? '' } : null,
    channelId: payload.channelId ?? null,
    lastRunAt: task.last_run_at ? Number(task.last_run_at) : null,
    nextRunAt: task.enabled && !payload.manual && task.next_run_at ? Number(task.next_run_at) : null,
  };
}

function schedulesView(guild, manager) {
  const servers = new Map(listServers(guild.id).map((server) => [server.id, server.label]));
  return {
    tasks: listTasks(guild.id).map((task) => taskView(task, servers)),
    servers: serversFor(guild.id, manager),
  };
}

function ownTask(guildId, id) {
  const task = getTask(String(id ?? ''));
  if (!task || task.guild_id !== guildId) throw new ValidationError('That task is not part of this Discord.');
  return task;
}

async function schedulesRoute({ guild, method, itemId, body, actorId, manager }) {
  if (method === 'GET' && !itemId) return schedulesView(guild, manager);

  if (method === 'POST' && (!itemId || itemId === 'save')) {
    const existing = body.id ? ownTask(guild.id, body.id) : null;
    if (!existing) assertPlanLimit(guild.id, 'scheduledTasks', countScheduledTasks(guild.id), 'scheduled tasks');
    const name = clean(body.name, 60);
    if (!name) throw new ValidationError('Give the task a name.');
    const kind = TASK_KINDS.includes(body.kind) ? body.kind : null;
    if (!kind) throw new ValidationError('Choose what the task does.');
    const manual = kind === 'command' && body.manual === true;
    const everyMinutes = Math.trunc(Number(body.everyMinutes));
    if (!manual && (!Number.isInteger(everyMinutes) || everyMinutes < 1 || everyMinutes > 10080)) throw new ValidationError('Run it every 1 to 10080 minutes (one week).');
    const payload = { manual };
    if (kind !== 'broadcast') {
      const serverId = clean(body.serverId, 40) || 'all';
      if (serverId !== 'all' && !listServers(guild.id).some((server) => server.id === serverId)) throw new ValidationError('That game server is not part of this Discord.');
      payload.serverId = serverId;
    }
    let command = null;
    if (kind === 'say') {
      const message = singleLine(body.message, 240);
      if (!message) throw new ValidationError('Write the message players will see.');
      payload.message = message;
      command = `say ${message}`;
    } else if (kind === 'command') {
      const commands = (Array.isArray(body.commands) ? body.commands : String(body.commands ?? '').split(/\r?\n/)).map((line) => String(line ?? '').trim()).filter(Boolean);
      if (!commands.length) throw new ValidationError('Add at least one console command, one per line.');
      if (commands.length > MAX_COMMANDS) throw new ValidationError(`A group can hold up to ${MAX_COMMANDS} commands.`);
      for (const line of commands) {
        if (line.length > 400) throw new ValidationError('Each command can be at most 400 characters.');
        if (line.includes(';')) throw new ValidationError('Put each command on its own line instead of using semicolons.');
      }
      payload.commands = commands;
      command = commands[0];
    } else if (kind === 'drop') {
      const dropKind = body.dropKind === 'item' ? 'item' : body.dropKind === 'kit' ? 'kit' : null;
      if (!dropKind) throw new ValidationError('Choose whether the drop is a kit or an item.');
      payload.dropKind = dropKind;
      if (dropKind === 'kit') {
        const kit = String(body.kit ?? '').trim();
        if (!/^[^"\\;\u0000-\u001f\u007f]{1,48}$/.test(kit)) throw new ValidationError('Enter the kit name as it is on your server (no quotes or semicolons).');
        payload.kit = kit;
      } else {
        const item = String(body.item ?? '').trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9._-]{0,47}$/.test(item)) throw new ValidationError('Enter the item shortname, like rifle.ak or scrap.');
        const amount = Math.trunc(Number(body.amount));
        if (!Number.isInteger(amount) || amount < 1 || amount > 10000) throw new ValidationError('The amount must be from 1 to 10000.');
        payload.item = item;
        payload.amount = amount;
      }
      payload.announce = singleLine(body.message, 240);
      command = dropLines(payload)[0];
    } else {
      const content = String(body.message ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 2000);
      if (!content) throw new ValidationError('Write the Discord message.');
      payload.content = content.replaceAll('@everyone', '@\u200beveryone').replaceAll('@here', '@\u200bhere');
      payload.channelId = await textChannel(guild, body.channelId);
      if (!payload.channelId) throw new ValidationError('Choose a Discord channel.');
    }
    const task = upsertTask({
      id: existing?.id ?? null,
      guildId: guild.id,
      name,
      kind,
      intervalSeconds: manual ? 365 * 86_400 : everyMinutes * 60,
      command,
      payload,
      enabled: manual ? false : body.enabled !== false,
    });
    recordSettingsAudit(guild.id, actorId, 'schedules', null, { action: existing ? 'edited' : 'added', name, kind });
    return { ...schedulesView(guild, manager), savedId: task.id, message: `${name} saved.` };
  }

  if (!itemId) return null;
  const task = ownTask(guild.id, itemId);
  if (method === 'POST' && body.action === 'run') {
    const result = await runTask(task, { client: runtime.client, manager });
    recordSettingsAudit(guild.id, actorId, 'schedules', null, { action: 'ran', name: task.name, kind: task.kind });
    if (!result.ok) throw new ValidationError(result.problem ?? 'Nothing was sent.');
    return { ...schedulesView(guild, manager), message: `${task.name} ran (${result.sent} sent).` };
  }
  if (method === 'POST' && body.action === 'toggle') {
    if (taskView(task, new Map()).manual) throw new ValidationError('Manual command groups run only when you press Run now.');
    setTaskEnabled(task.id, body.enabled === true);
    return { ...schedulesView(guild, manager), message: `${task.name} is ${body.enabled ? 'on' : 'off'}.` };
  }
  if (method === 'DELETE') {
    removeTask(task.id);
    recordSettingsAudit(guild.id, actorId, 'schedules', null, { action: 'deleted', name: task.name, kind: task.kind });
    return { ...schedulesView(guild, manager), message: `${task.name} deleted.` };
  }
  return null;
}

/* ── gather and loot boosts ─────────────────────────────────────────────── */

const scale = (value, label) => {
  const number = Math.round(Number(value) * 10) / 10;
  if (!Number.isFinite(number) || number < SCALE_MIN || number > SCALE_MAX) throw new ValidationError(`${label} must be from ${SCALE_MIN} to ${SCALE_MAX}.`);
  return number;
};

function boostsView(guild, manager) {
  const settings = boostSettings(guild.id);
  const now = Date.now();
  return {
    settings,
    now: listServers(guild.id).map((server) => ({ id: server.id, name: server.label, connected: Boolean(manager?.connections?.get?.(server.id)?.connected), ...desiredRates(settings, server.id, now) })),
  };
}

async function boostsRoute({ guild, method, itemId, body, actorId, manager }) {
  if (method === 'GET' && !itemId) return boostsView(guild, manager);
  const current = boostSettings(guild.id);
  if (method === 'PUT' && !itemId) {
    const weekly = (Array.isArray(body.weekly) ? body.weekly : []).slice(0, 7).map((entry, index) => {
      const day = Math.trunc(Number(entry.day));
      const startHour = Math.trunc(Number(entry.startHour));
      const hours = Math.trunc(Number(entry.hours));
      if (!(day >= 0 && day <= 6)) throw new ValidationError('Choose a day for each weekly boost.');
      if (!(startHour >= 0 && startHour <= 23)) throw new ValidationError('Weekly boosts start on the hour, 0 to 23 (UTC).');
      if (!(hours >= 1 && hours <= 168)) throw new ValidationError('A weekly boost lasts 1 to 168 hours.');
      return { id: String(entry.id || `w${index}`).slice(0, 12), day, startHour, hours, gather: scale(entry.gather, 'Gather'), loot: scale(entry.loot, 'Loot'), enabled: entry.enabled !== false };
    });
    const next = { ...current, base: { gather: scale(body.base?.gather ?? 1, 'Normal gather'), loot: scale(body.base?.loot ?? 1, 'Normal loot') }, announce: body.announce !== false, weekly };
    patchGuildSetting(guild.id, 'boosts', next, { actorId });
    return { ...boostsView(guild, manager), message: 'Boost settings saved. Servers update within a minute.' };
  }
  if (method === 'POST' && itemId === 'start') {
    const hours = Number(body.hours);
    if (!(hours >= 0.5 && hours <= 168)) throw new ValidationError('A boost lasts from half an hour to 168 hours.');
    const serverId = clean(body.serverId, 40) || 'all';
    if (serverId !== 'all' && !listServers(guild.id).some((server) => server.id === serverId)) throw new ValidationError('That game server is not part of this Discord.');
    const active = { gather: scale(body.gather, 'Gather'), loot: scale(body.loot, 'Loot'), until: Date.now() + Math.round(hours * 3_600_000), serverId, startedBy: String(actorId ?? '').slice(0, 60) };
    patchGuildSetting(guild.id, 'boosts', { ...current, active }, { actorId });
    return { ...boostsView(guild, manager), message: `Boost started for ${hours} hour${hours === 1 ? '' : 's'}. Servers update within a minute.` };
  }
  if (method === 'POST' && itemId === 'stop') {
    patchGuildSetting(guild.id, 'boosts', { ...current, active: null }, { actorId });
    return { ...boostsView(guild, manager), message: 'Boost stopped. Servers go back to normal within a minute.' };
  }
  return null;
}
