import { isKitCommand } from './kit-commands.js';
import http from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { createLogger } from '../core/logger.js';
import { runtime } from '../core/runtime.js';
import { ValidationError } from '../core/errors.js';
import { getGuild, getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import {
  createGiveaway,
  finishGiveaway,
  getGiveaway,
  giveawayTicketWeights,
  listGiveawayEntries,
  listGiveaways,
  setGiveawayMessage,
} from '../db/repositories/onboarding.js';
import { giveawayButton, giveawayPayload } from './onboarding-service.js';
import { announceGiveawayWinners } from './giveaway-service.js';
import {
  assertPlanLimit,
  attachGuildSeat,
  countActiveGiveaways,
  detachGuildSeat,
  guildPlan,
  startTrial,
  transferGuildSeat,
  trialForGuild,
} from './plan-service.js';
import { assertSeatMoveAllowed, recordSeatMove, seatView } from './seat-service.js';
import { weightedDraw } from '../utils/random.js';
import { moderationRoute } from './bridge-mod.js';
import { shopRoute } from './bridge-shop.js';
import { wipesRoute } from './bridge-wipes.js';
import { toolsRoute } from './bridge-tools.js';
import { configView, saveSection, serversView } from './bridge-config.js';
import { dashboardRoute } from './bridge-dashboard.js';
import { liveRoute } from './bridge-live.js';
import { listServers } from '../db/repositories/servers.js';
import { liveStats } from './server-live-service.js';
import { cleanUpdate, postOfficialUpdate } from './official-updates.js';
import { grantPremiumPass } from './premium-service.js';
import { formatKillfeed } from './rcon/killfeed.js';
import { claimDailyForPlayer, playerServers } from './bridge-player.js';
import {
  adminBattlePassView,
  claimPassForKobaId,
  passForKobaId,
  saveBattlePassConfig,
} from './battle-pass-service.js';
import { cancelAttempt, getAttempt, startAttempt } from './link-flow.js';
import { getLink, listLinksForUser } from '../db/repositories/links.js';
import { economyRoute } from './bridge-economy.js';
import { listWipeProfiles } from '../db/repositories/wipes.js';
import { applyFix, runHealthChecks } from './health-service.js';
import { LAYOUTS, STYLES, previewSetup, setupJob, setupRunning, startSetupJob } from './setup-service.js';
import { createPollMessage, endPoll } from './poll-service.js';
import { getPollForGuild, listPolls, listPollVoters, uniqueVoterCount, voteCounts } from '../db/repositories/polls.js';
import {
  applyClanTemplate,
  clanRankMode,
  clanRankTemplate,
  clanRanks,
  clanTemplateName,
  listClanPresets,
  setClanRankMode,
  setTierPermission,
  updateClanRank,
} from './clan-service.js';
import { addClanRankIcon } from './badge-service.js';
import { CLAN_RANK_TEMPLATES, CLAN_RANK_TIERS, RANK_PERMISSIONS } from '../config/clan-ranks.js';
import { getRankIconForGuild } from '../db/repositories/clan-ranks.js';

// The dashboard's Entity Tools may only run these command families through the
// bridge; the endpoint is not a general-purpose console.
/** Every currency name this server has set up in KOBAbot, main one first, for the Kit Builder's price dropdown. */
function guildCurrencies(guildId) {
  const settings = getGuildSettings(guildId);
  const names = [
    settings.economy?.currency,
    ...(Array.isArray(settings.economy?.currencies) ? settings.economy.currencies.map((entry) => (typeof entry === 'string' ? entry : entry?.name)) : []),
    settings.marketplace?.currency,
    settings.marketplace?.vip?.currency,
  ];
  const seen = new Set();
  return names
    .map((name) => String(name ?? '').trim().slice(0, 40))
    .filter((name) => name && !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()))
    .map((name, index) => ({ name, main: index === 0 }));
}

const SITE_CONSOLE_PREFIXES = [
  'spawnentity ',
  'build.bridge ',
  'build.house ',
  'build.apache ',
  'build.colosseum ',
  'nodesign ',
  'teleport ',
  'entity.delete ',
];

const log = createLogger('bridge');

/**
 * Local-only HTTP bridge so the koba.games dashboard can run bot features. It listens on 127.0.0.1,
 * requires a shared secret, and only acts on servers a business owner has proven they control
 * (the website checks that with a one-time code run through /site-link in Discord).
 */

const CODE_TTL_MS = 15 * 60_000;
const linkCodes = new Map(); // code -> { accountId, createdAt, guildId?, userId?, claimedAt? }

export function registerLinkCode(accountId) {
  for (const [code, entry] of linkCodes) if (Date.now() - entry.createdAt > CODE_TTL_MS) linkCodes.delete(code);
  for (const [code, entry] of linkCodes) if (entry.accountId === accountId && !entry.guildId) linkCodes.delete(code);
  const code = randomBytes(4).toString('hex').toUpperCase();
  linkCodes.set(code, { accountId, createdAt: Date.now() });
  return { code, expiresAt: Date.now() + CODE_TTL_MS };
}

/** Called by /site-link in Discord once a server manager enters the code. */
export function claimLinkCode(code, { guildId, userId }) {
  const entry = linkCodes.get(String(code || '').trim().toUpperCase());
  if (!entry || Date.now() - entry.createdAt > CODE_TTL_MS) return false;
  if (entry.guildId) return false;
  entry.guildId = guildId;
  entry.userId = userId;
  entry.claimedAt = Date.now();
  return true;
}

const sameSecret = (given, expected) => {
  const a = Buffer.from(String(given));
  const b = Buffer.from(String(expected));
  return a.length === b.length && timingSafeEqual(a, b);
};

const siteActor = (body) => `site:${String(body?.actor || 'dashboard').slice(0, 60)}`;
const iso = (ms) => (ms ? new Date(Number(ms)).toISOString() : null);
const linkView = (link) =>
  link
    ? { platform: link.platform, gamertag: link.gamertag, kobaId: link.koba_id ?? null, verifiedAt: link.verified_at ?? null }
    : null;

function guildOrThrow(id) {
  const guild = runtime.client?.guilds?.cache?.get(String(id));
  if (!guild) throw new ValidationError('KOBAbot is not in that Discord server. Invite it first.');
  return guild;
}

const giveawayView = (row) => {
  const entries = listGiveawayEntries(row.id).length;
  return {
    id: row.id,
    prize: row.prize,
    winners: row.winners,
    status: row.status,
    channelId: row.channel_id,
    endsAt: iso(row.ends_at),
    createdAt: iso(row.created_at),
    entries,
    winnerIds: (() => {
      try {
        return JSON.parse(row.winner_ids || '[]');
      } catch {
        return [];
      }
    })(),
  };
};

const pollView = (poll) => {
  const counts = voteCounts(poll.id);
  const byIndex = new Map(counts.map((row) => [Number(row.option_index), Number(row.votes ?? row.count ?? 0)]));
  return {
    id: poll.id,
    question: poll.question,
    options: poll.options.map((label, index) => ({ label, votes: byIndex.get(index) || 0 })),
    voters: uniqueVoterCount(poll.id),
    multiple: poll.allow_multiple,
    status: poll.status === 'open' && Number(poll.ends_at) > Date.now() ? 'open' : 'closed',
    endsAt: iso(poll.ends_at),
    channelId: poll.channel_id,
  };
};

async function route({ method, parts, body, query }) {
  // parts: ['v1', 'guilds', ':id', ...]
  const [v, kind, guildId, area, itemId, action] = parts;
  if (v !== 'v1') return null;

  // Unauthenticated callers still need the shared secret to reach this route;
  // the bridge checks the bearer token before routing.
  if (kind === 'health' && method === 'GET') {
    const client = runtime.client;
    return {
      status: client?.isReady?.() ? 'ok' : 'starting',
      discordReady: Boolean(client?.isReady?.()),
      botTag: client?.user?.tag ?? null,
      botId: client?.user?.id ?? null,
      guilds: client?.guilds?.cache?.size ?? 0,
      ping: Number.isFinite(client?.ws?.ping) ? client.ws.ping : null,
      uptimeSec: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
      catalog: existsSync(process.env.KOBA_ENTITY_CATALOG || fileURLToPath(new URL('../../data/entity-catalog.json', import.meta.url))),
    };
  }

  if (kind === 'link-codes') {
    if (method === 'POST' && !guildId) {
      const accountId = String(body.accountId || '');
      if (!accountId) throw new ValidationError('accountId is required.');
      return registerLinkCode(accountId);
    }
    if (method === 'GET' && guildId) {
      const entry = linkCodes.get(String(guildId).toUpperCase());
      if (!entry) return { status: 'unknown' };
      if (!entry.guildId) return { status: 'waiting' };
      const guild = runtime.client?.guilds?.cache?.get(entry.guildId);
      linkCodes.delete(String(guildId).toUpperCase());
      return { status: 'claimed', guildId: entry.guildId, guildName: guild?.name || null, userId: entry.userId };
    }
    return null;
  }
  if (kind === 'official-updates') {
    // The website (or a deploy script) pushes a release note; it lands in the official guild's updates channel once per id.
    if (method !== 'POST' || guildId) return null;
    const posted = await postOfficialUpdate(runtime.client, cleanUpdate(body));
    return { posted };
  }
  // The player dashboard on koba.games: a player's linked servers (found by KOBAid), their daily claim, and their
  // battle pass. The KOBAid is the verified link key, never a client-supplied Discord id.
  if (kind === 'players' && guildId) {
    if (method === 'GET' && !area) return playerServers(guildId);
    if (method === 'POST' && area === 'daily' && itemId) return claimDailyForPlayer(guildId, itemId);
    if (area === 'pass' && itemId) {
      const passGuild = guildOrThrow(itemId);
      if (method === 'GET' && !action) return passForKobaId(passGuild, guildId);
      if (method === 'POST' && action === 'claim') {
        return claimPassForKobaId(passGuild, guildId, { dropId: body?.dropId ? String(body.dropId) : null });
      }
    }
    return null;
  }
  if (kind !== 'guilds' || !guildId) return null;

  const guild = guildOrThrow(guildId);

  // Entity Tools can read the catalog the server plugin writes, instead of the
  // site's bundled list. The file is optional; without it the site falls back.
  if (area === 'entity-catalog' && method === 'GET') {
    const file = process.env.KOBA_ENTITY_CATALOG || fileURLToPath(new URL('../../data/entity-catalog.json', import.meta.url));
    if (!existsSync(file)) {
      return { available: false, hint: 'Write the plugin catalog to data/entity-catalog.json or set KOBA_ENTITY_CATALOG.' };
    }
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8'));
      const entities = (Array.isArray(raw?.entities) ? raw.entities : [])
        .map((entry) => ({ name: String(entry?.name ?? '').trim().slice(0, 80), group: String(entry?.group ?? 'Plugin').trim().slice(0, 40) || 'Plugin' }))
        .filter((entry) => entry.name)
        .slice(0, 500);
      const vehicles = (Array.isArray(raw?.vehicles) ? raw.vehicles : [])
        .map((vehicle) => String(vehicle ?? '').trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 200);
      if (!entities.length) return { available: false, hint: 'The catalog file has no entities.' };
      return { available: true, source: 'plugin', syncedAt: Number(raw?.syncedAt) || Date.now(), entities, vehicles };
    } catch {
      return { available: false, hint: 'The catalog file is not valid JSON.' };
    }
  }

  // The site asks this before it lets an account read or change this server, so a
  // signed-in stranger cannot drive a server they do not manage.
  if (area === 'access' && method === 'GET' && /^\d{17,20}$/.test(String(itemId ?? ''))) {
    const member = await guild.members.fetch(String(itemId)).catch(() => null);
    const owner = guild.ownerId === String(itemId);
    // Role IDs let the site's staff dashboard work out a staff level without its own copy of the bot token.
    const roles = member ? [...(member.roles?.cache?.keys?.() ?? [])].filter((id) => id !== guild.id) : [];
    return { member: Boolean(member), owner, canManage: owner || Boolean(member?.permissions?.has?.(PermissionFlagsBits.ManageGuild)), roles };
  }

  // The Kit Builder on koba.games: this server's game servers and currencies, and kit-manager commands on one server or all.
  if (area === 'kits') {
    const manager = runtime.rconManager;
    const servers = listServers(guild.id);
    if (method === 'GET' && !itemId) {
      return {
        servers: servers.map((server) => ({ id: server.id, label: server.label, connected: Boolean(manager?.connections?.get?.(server.id)?.connected) })),
        currencies: guildCurrencies(guild.id),
      };
    }
    if (method === 'POST' && itemId === 'command') {
      const command = String(body?.command ?? '').trim();
      if (!isKitCommand(command)) throw new ValidationError('Only Rust Console kit commands can be sent from the Kit Builder.');
      const target = String(body?.serverId ?? '');
      const chosen = target === 'all' ? servers : servers.filter((server) => String(server.id) === target);
      if (!chosen.length) throw new ValidationError('Choose a game server connected to this Discord server.');
      const results = [];
      for (const server of chosen) {
        const connection = manager?.connections?.get?.(server.id);
        if (!connection?.connected) {
          results.push({ serverId: server.id, label: server.label, ok: false, error: 'Not connected right now.' });
          continue;
        }
        try {
          results.push({ serverId: server.id, label: server.label, ok: true, output: String(await connection.request(command, 8000)).slice(0, 20_000) });
        } catch (error) {
          results.push({ serverId: server.id, label: server.label, ok: false, error: error.message });
        }
      }
      return { command, results };
    }
    return null;
  }

  if (area === 'console' && method === 'POST') {
    const command = String(body?.command ?? '').trim();
    // One command per call: a separator would carry a second, unlisted command past the prefix check.
    if (/[;\u0000-\u001f\u007f]/.test(command)) throw new ValidationError('Console commands cannot contain line breaks or semicolons.');
    if (!command || command.length > 400) throw new ValidationError('A console command is required (400 characters at most).');
    if (!SITE_CONSOLE_PREFIXES.some((prefix) => command.startsWith(prefix))) {
      throw new ValidationError('That console command is not allowed from the site.');
    }
    const connection = runtime.rconManager?.connectionFor?.(guild.id);
    if (!connection) throw new ValidationError('No game server is connected to this Discord server.');
    await connection.send(command);
    return { command, serverId: connection.serverId };
  }

  if (!area && method === 'GET') {
    return {
      id: guild.id,
      name: guild.name,
      icon: guild.iconURL?.({ size: 128 }) || null,
      members: guild.memberCount,
      plan: getGuild(guild.id)?.plan || 'basic',
    };
  }

  if (area === 'channels' && method === 'GET') {
    await guild.channels.fetch().catch(() => null);
    return {
      channels: [...guild.channels.cache.values()]
        .filter((channel) => channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement)
        .sort((a, b) => a.rawPosition - b.rawPosition)
        .map((channel) => ({ id: channel.id, name: channel.name })),
    };
  }

  // A pass payment confirmed on the site unlocks the premium battle pass track for that player.
  if (area === 'premium' && method === 'POST' && itemId && /^\d{17,20}$/.test(itemId)) {
    return grantPremiumPass({ guildId: guild.id, userId: itemId });
  }

  if (area === 'giveaways') {
    if (method === 'GET' && !itemId) return { giveaways: listGiveaways(guild.id, 50).map(giveawayView) };
    if (method === 'POST' && !itemId) {
      const prize = String(body.prize || '').trim().slice(0, 200);
      if (!prize) throw new ValidationError('Prize is required.');
      const winners = Math.min(25, Math.max(1, Math.trunc(Number(body.winners) || 1)));
      const hours = Math.min(720, Math.max(1, Math.trunc(Number(body.hours) || 24)));
      assertPlanLimit(guild.id, 'activeGiveaways', countActiveGiveaways(guild.id), 'Active Discord giveaways');
      const channel = await guild.channels.fetch(String(body.channelId || '')).catch(() => null);
      if (!channel?.isTextBased?.()) throw new ValidationError('Choose a text channel for the giveaway.');
      const giveaway = createGiveaway({ guildId: guild.id, channelId: channel.id, hostId: `site:${body.actor || 'dashboard'}`.slice(0, 80), prize, winners, endsAt: Date.now() + hours * 3_600_000 });
      const message = await channel.send({ embeds: [giveawayPayload(giveaway, 0)], components: [giveawayButton(giveaway.id)], allowedMentions: { parse: [] } });
      if (message) setGiveawayMessage(giveaway.id, message.id);
      return { giveaway: giveawayView(giveaway) };
    }
    if (method === 'POST' && itemId && action === 'end') {
      const giveaway = getGiveaway(itemId);
      if (!giveaway || giveaway.guild_id !== guild.id) throw new ValidationError('That giveaway no longer exists.');
      if (giveaway.status !== 'active') throw new ValidationError('That giveaway has already ended.');
      const weights = giveawayTicketWeights(giveaway.id);
      const winners = weightedDraw(weights.map((entry) => ({ id: entry.userId, weight: entry.weight })), Math.min(Math.max(1, Number(giveaway.winners) || 1), Math.max(1, weights.length)));
      const finished = finishGiveaway(giveaway.id, 'ended', winners);
      await announceGiveawayWinners({ client: runtime.client, rconManager: runtime.rconManager, giveaway: finished ?? giveaway, winners });
      return { giveaway: giveawayView(finished ?? giveaway), winners };
    }
  }

  if (area === 'polls') {
    if (method === 'GET' && !itemId) return { polls: listPolls(guild.id, 50).map(pollView) };
    if (method === 'GET' && itemId && action === 'voters') {
      const poll = getPollForGuild(itemId, guild.id);
      if (!poll) throw new ValidationError('That poll no longer exists.');
      return { voters: poll.anonymous ? [] : listPollVoters(poll.id, guild.id) };
    }
    if (method === 'POST' && !itemId) {
      const poll = await createPollMessage({
        client: runtime.client,
        guildId: guild.id,
        channelId: String(body.channelId || ''),
        creatorId: `site:${body.actor || 'dashboard'}`.slice(0, 80),
        question: body.question,
        options: Array.isArray(body.options) ? body.options.join('\n') : body.options,
        hours: body.hours ?? 24,
        allowMultiple: Boolean(body.multiple),
      });
      return { poll: pollView(getPollForGuild(poll.id, guild.id)) };
    }
    if (method === 'POST' && itemId && action === 'end') {
      await endPoll({ client: runtime.client, guildId: guild.id, pollId: itemId });
      return { poll: pollView(getPollForGuild(itemId, guild.id)) };
    }
  }
  // Console linking started by the dashboard uses the same proof as KOBAbot's /link:
  // both consoles send the quick chat the bot watches for in game, then confirm the KOBAid by DM.
  // The site starts the one-time trial from the Business dashboard. The actor
  // must prove they manage this Discord server; the bridge secret alone is not
  // enough to spend an owner's trial.
  if (area === 'plan') {
    // Changes only trust the actor in the body, which the site always sets to the signed-in owner. A query value may only
    // select whose seats are shown.
    const seatActor = String((method === 'GET' ? body?.actorId ?? query?.get('actor') : body?.actorId) ?? '').trim();
    const hasSeatActor = /^\d{17,20}$/.test(seatActor);
    if (method === 'GET' && !itemId) {
      return { plan: guildPlan(guild.id), trial: trialForGuild(guild.id), seats: hasSeatActor ? seatView(seatActor) : null };
    }
    if (method === 'POST' && ['attach', 'detach', 'transfer'].includes(itemId)) {
      // Same proof the trial uses: the caller must own or manage this Discord server.
      if (!hasSeatActor) throw new ValidationError('Link Discord before moving seats.');
      const member = await guild.members.fetch(seatActor).catch(() => null);
      const canManage = guild.ownerId === seatActor || Boolean(member?.permissions?.has(PermissionFlagsBits.ManageGuild));
      if (!canManage) throw new ValidationError('Only the server owner or a manager can move seats.');
      assertSeatMoveAllowed(seatActor);
      if (itemId === 'attach') attachGuildSeat({ guildId: guild.id, userId: seatActor });
      else if (itemId === 'detach') detachGuildSeat({ guildId: guild.id, userId: seatActor });
      else {
        const fromGuildId = String(body?.fromGuildId ?? '').trim();
        if (!/^\d{17,20}$/.test(fromGuildId)) throw new ValidationError('Choose the server to move the seat from.');
        transferGuildSeat({ guildId: guild.id, userId: seatActor, fromGuildId });
      }
      recordSeatMove({ userId: seatActor, guildId: guild.id, action: itemId });
      return { plan: guildPlan(guild.id), seats: seatView(seatActor) };
    }
    if (method === 'POST' && itemId === 'trial') {
      const actorId = String(body.actorId ?? '').trim();
      if (!/^\d{17,20}$/.test(actorId)) throw new ValidationError('A Discord account is required to start a trial.');
      const member = await guild.members.fetch(actorId).catch(() => null);
      if (!member) throw new ValidationError('Join the Discord server before starting a trial.');
      const canManage = guild.ownerId === actorId || member.permissions.has(PermissionFlagsBits.ManageGuild);
      if (!canManage) throw new ValidationError('Only the server owner or a manager can start a trial.');
      const tier = body.tier === 'max' ? 'max' : body.tier === 'pro' ? 'pro' : null;
      if (!tier) throw new ValidationError('Choose Pro or Max for the trial.');
      return { plan: startTrial({ guildId: guild.id, tier, actorId, ownerId: guild.ownerId }) };
    }
    return null;
  }

  // Send the current editor template to the guild killfeed channel without
  // waiting for a real PvP event. Useful while an owner is editing tokens.
  if (area === 'killfeed' && method === 'POST' && itemId === 'test') {
    const settings = getGuildSettings(guild.id);
    const channelId = String(body.channelId || settings.channels?.killfeed || '').trim();
    if (!channelId) throw new ValidationError('Choose a guild killfeed channel first.');
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (!channel?.isTextBased?.() || typeof channel.send !== 'function') throw new ValidationError('That killfeed channel is not available.');
    const layout = String(body.layout || settings.killfeed.layout || '').trim();
    const sample = {
      guildId: guild.id,
      killer: { name: 'KOBAbot Test' },
      victim: { name: 'Test Dummy' },
      weapon: 'Test Rifle',
      distance: 42,
      coordinates: { x: 0, y: 0, z: 0, grid: 'H14' },
      at: Date.now(),
    };
    const content = formatKillfeed(sample, { settings, serverLabel: guild.name, layout: layout || null });
    if (!content) throw new ValidationError('The killfeed template is empty.');
    const sent = await channel.send({ content: content.slice(0, 2000), allowedMentions: { parse: [] } });
    return { message: `Test kill sent to #${channel.name}.`, channelId: channel.id, messageId: sent.id };
  }

  if (area === 'links') {
    const userId = String(itemId ?? body.userId ?? '');
    if (!/^\d{17,20}$/.test(userId)) throw new ValidationError('A Discord user is required.');
    if (method === 'POST' && !itemId) {
      const platform = body.platform === 'playstation' ? 'playstation' : body.platform === 'xbox' ? 'xbox' : null;
      if (!platform) throw new ValidationError('Choose Xbox or PlayStation.');
      const gamertag = String(body.gamertag ?? '').trim();
      if (!/^[\w .\-\[\]]{2,32}$/.test(gamertag)) throw new ValidationError('Enter the exact Xbox gamertag or PSN online ID.');
      const member = await guild.members.fetch(userId).catch(() => null);
      if (!member) throw new ValidationError('Join the Discord server before linking a console.');
      const started = startAttempt({ guildId: guild.id, userId, platform, gamertag });
      if (started.error) throw new ValidationError(started.error);
      const attempt = started.attempt;
      return { attempt: { platform, gamertag, stage: attempt.stage, emote: attempt.stage === 'emote' ? attempt.emote : null, expiresAt: attempt.expiresAt } };
    }
    if (method === 'GET') {
      const attempt = getAttempt(userId);
      const link = getLink(guild.id, userId);
      const links = listLinksForUser(guild.id, userId).map(linkView).filter(Boolean);
      return {
        attempt: attempt ? { platform: attempt.platform, gamertag: attempt.gamertag, stage: attempt.stage, emote: attempt.stage === 'emote' ? attempt.emote : null, expiresAt: attempt.expiresAt } : null,
        link: linkView(link),
        links,
      };
    }
    if (method === 'DELETE') {
      cancelAttempt(userId);
      return { cancelled: true };
    }
    return null;
  }
  if (area === 'moderation' || area === 'staff') {
    const sub = area === 'staff' ? 'staff' : itemId;
    const rest = area === 'staff' ? [] : parts.slice(5);
    return moderationRoute({ guild, method, sub, itemId: area === 'staff' ? null : rest[0], action: rest[1], body, query });
  }
  if (area === 'economy' || area === 'vouchers') {
    const rest = parts.slice(4);
    return economyRoute({ guild, method, area, itemId: rest[0], action: rest[1], body });
  }
  if (area === 'wipes') {
    return wipesRoute({ guild, method, itemId: parts[4], action: parts[5], body });
  }
  if (area === 'shop' || area === 'coins' || area === 'bounties') {
    const rest = parts.slice(4); // after /guilds/:id
    return shopRoute({ guild, method, sub: area, itemId: rest[0], action: rest[1], body, query });
  }
  if (['roles', 'announcements', 'onboarding'].includes(area)) {
    const rest = parts.slice(4);
    return toolsRoute({ guild, method, area, itemId: rest[0], action: rest[1], body });
  }
  if (area === 'live' || area === 'sensor' || area === 'stats' || area === 'death-messages' || area === 'countdown' || area === 'homes' || area === 'schedules' || area === 'skip-night' || area === 'boosts') {
    const rest = parts.slice(4);
    return liveRoute({ guild, method, area, itemId: rest[0], action: rest[1], body, query, actorId: siteActor(body) });
  }
  if (area === 'tools' || area === 'game-servers' || area === 'audit') {
    const rest = parts.slice(4);
    return dashboardRoute({ guild, method, area, itemId: rest[0], action: rest[1], body, query, actorId: siteActor(body) });
  }
  if (area === 'servers' && method === 'GET') {
    return { servers: serversView(guild, { servers: listServers(guild.id), live: liveStats(guild.id), wipes: listWipeProfiles(guild.id), manager: runtime.rconManager }) };
  }
  // Server check and guided setup on the dashboard: the same services /doctor and /setup use.
  if (area === 'health') {
    if (method === 'GET' && !itemId) return { report: await runHealthChecks(guild) };
    if (method === 'POST' && itemId === 'fix') {
      const message = await applyFix(guild, String(body.fix || ''), { actorId: siteActor(body) });
      return { message, report: await runHealthChecks(guild) };
    }
    return null;
  }
  if (area === 'setup') {
    const brief = (entry) => ({ id: entry.id, label: entry.label, description: entry.description });
    if (method === 'GET' && !itemId) return { layouts: LAYOUTS.map(brief), styles: STYLES.map(brief), job: setupJob(guild.id), running: setupRunning(guild.id) };
    const choice = { layout: String(body.layout || ''), style: String(body.style || '') };
    if (method === 'POST' && itemId === 'preview') return { preview: previewSetup(guild, choice) };
    if (method === 'POST' && itemId === 'apply') return { job: startSetupJob(guild, { ...choice, actorId: siteActor(body) }) };
    return null;
  }
  if (area === 'config') {
    if (method === 'GET' && !itemId) return { sections: configView(guild.id) };
    if (method === 'PUT' && itemId) return saveSection({ guild, sectionId: itemId, values: body.values, actorId: `site:${String(body.actor || 'dashboard').slice(0, 60)}` });
  }
  if (area === 'battle-pass') {
    if (method === 'GET' && !itemId) return adminBattlePassView(guild);
    if (method === 'PUT' && !itemId) return saveBattlePassConfig(guild, body, { actorId: siteActor(body) });
    return null;
  }
  if (area === 'clan-ranks') {
    if (method === 'GET' && !itemId) return clanRankStudio(guild.id);
    if (method === 'PUT' && !itemId) {
      const actorId = siteActor(body);
      if (body.syncDiscordRoles !== undefined && typeof body.syncDiscordRoles !== 'boolean') {
        throw new ValidationError('Choose whether clan rank roles should sync to Discord.');
      }
      if (body.template && String(body.template) !== 'custom') {
        applyClanTemplate(guild.id, Number(body.template), { actorId });
      }
      if (body.mode) setClanRankMode(guild.id, String(body.mode), { actorId });
      for (const entry of Array.isArray(body.permissions) ? body.permissions : []) {
        setTierPermission(guild.id, Number(entry.tier), String(entry.key), Boolean(entry.enabled), { actorId });
      }
      for (const entry of Array.isArray(body.ranks) ? body.ranks : []) {
        const position = Math.min(25, Math.max(1, Number(entry.position) || 1));
        if (entry.dataUrl) {
          const match = /^data:image\/(png|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(String(entry.dataUrl));
          if (!match) throw new ValidationError('Uploaded rank badges must be PNG or WebP.');
          await addClanRankIcon({
            guildId: guild.id,
            teamId: '',
            position,
            buffer: Buffer.from(match[2], 'base64'),
            contentType: `image/${match[1].toLowerCase()}`,
            actorId,
            requireApproval: false,
          });
        }
        if (entry.label || entry.icon) {
          updateClanRank(
            guild.id,
            null,
            position,
            { label: entry.label || undefined, icon: entry.icon || undefined, server: true, actorId },
            getGuildSettings(guild.id),
          );
        }
      }
      if (typeof body.syncDiscordRoles === 'boolean') {
        patchGuildSetting(guild.id, 'clan.syncDiscordRoles', body.syncDiscordRoles, { actorId });
      }
      return clanRankStudio(guild.id);
    }
    return null;
  }
  return null;
}

/** The owner-facing rank studio payload used by the website Teams view. */
function clanRankStudio(guildId) {
  const settings = getGuildSettings(guildId);
  const ranks = clanRanks(guildId).map((rank) => {
    const builtIn = /^rank-([1-6])-(\d{2})$/.exec(rank.icon);
    const upload = rank.icon.startsWith('upload:') ? getRankIconForGuild(guildId, rank.icon.slice(7)) : null;
    const uploadUrl = upload?.file && existsSync(upload.file) ? `data:image/png;base64,${readFileSync(upload.file).toString('base64')}` : null;
    return {
      ...rank,
      style: builtIn ? Number(builtIn[1]) : null,
      badge: builtIn ? Number(builtIn[2]) : rank.position,
      iconUrl: builtIn ? `/assets/clan-ranks/style-${builtIn[1]}/${builtIn[2]}.png` : uploadUrl,
    };
  });
  return {
    mode: clanRankMode(settings),
    template: clanRankTemplate(settings),
    templateName: clanTemplateName(settings),
    requireBadgeApproval: Boolean(settings.clan.requireBadgeApproval),
    syncDiscordRoles: Boolean(settings.clan.syncDiscordRoles),
    templates: CLAN_RANK_TEMPLATES.map((template) => ({
      id: template.id,
      name: template.name,
      theme: template.theme,
      style: template.style,
    })),
    tiers: CLAN_RANK_TIERS,
    permissions: RANK_PERMISSIONS,
    ranks,
    presets: listClanPresets(guildId).map((preset) => ({ id: preset.id, name: preset.name })),
  };
}

export function startBridge({ port, secret, host = '127.0.0.1' }) {
  if (!secret || secret.length < 24) {
    log.info('Site bridge off: set BRIDGE_SECRET (24+ characters) to enable it.');
    return () => {};
  }
  const server = http.createServer(async (req, res) => {
    const send = (status, payload) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(payload));
    };
    try {
      if (!sameSecret((req.headers.authorization || '').replace(/^Bearer /i, ''), secret)) return send(401, { ok: false, error: 'Unauthorized.' });
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1_500_000) return send(413, { ok: false, error: 'Body too large.' });
        chunks.push(chunk);
      }
      let body = {};
      if (chunks.length) {
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          return send(400, { ok: false, error: 'Bad JSON.' });
        }
      }
      const url = new URL(req.url, 'http://x');
      const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      const result = await route({ method: req.method, parts, body, query: url.searchParams });
      if (result === null) return send(404, { ok: false, error: 'Not found.' });
      return send(200, { ok: true, ...result });
    } catch (error) {
      if (error instanceof ValidationError || error?.name === 'PlanLimitError' || error?.userMessage) return send(400, { ok: false, error: error.userMessage || error.message });
      log.error('Bridge request failed', error);
      return send(500, { ok: false, error: 'Bot error.' });
    }
  });
  server.on('error', (error) => {
    log.error(error.code === 'EADDRINUSE'
      ? `Site bridge could not start: port ${port} is already in use. Stop the other KOBAbot, or set BRIDGE_PORT.`
      : `Site bridge error: ${error.message}`);
  });
  server.listen(port, host, () => log.info(`Site bridge listening on ${host}:${port}`));
  return () => server.close();
}
