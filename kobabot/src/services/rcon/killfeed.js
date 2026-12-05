import { getGuildSettings } from '../../db/repositories/guilds.js';
import { ChannelType } from 'discord.js';
import { getLinkByGamertag } from '../../db/repositories/links.js';
import { getTeam, getTeamForUser } from '../../db/repositories/teams.js';
import { escapeDiscordText, gridRef, stripRichText, truncate } from '../../utils/format.js';
import { COLORS } from '../../config/constants.js';
import { buildEmbed } from '../../ui/embeds.js';
import { iconAttachment, iconUrl } from '../../ui/badge-assets.js';
import { rankIconAttachment, rankIconUrl } from '../../ui/rank-badges.js';
import { createLogger } from '../../core/logger.js';
import { applyPlaceholders, buildPlaceholders, rankForPlayer } from './placeholders.js';
import { clanRankForMember } from '../clan-service.js';

const log = createLogger('killfeed');

const REGIONAL_THREAD_ARCHIVE_MINUTES = 1440;
const regionalThreads = new Map();
const regionalCreations = new Map();
const PLAYER_REGION_LABELS = {
  na: 'North America',
  eu: 'Europe',
  oce: 'Oceania',
  'asia-sa': 'Asia & South America',
};

/** Keeps site account regions (na, eu, oce, asia-sa) readable in Discord. */
function regionLabel(value) {
  const raw = String(value ?? '').trim();
  return PLAYER_REGION_LABELS[raw.toLowerCase()] || raw || 'Unknown region';
}

function regionalThreadName(region) {
  return truncate(regionLabel(region).replace(/\s+/g, ' '), 90);
}

function regionalThreadKey(channel, region) {
  return `${channel.guildId ?? channel.guild?.id ?? 'guild'}:${channel.id}:${regionLabel(region).toLowerCase()}`;
}

/** Finds the thread for a region after a restart, including one that auto-archived. */
async function findRegionalThread(channel, name) {
  const active = await channel.threads.fetchActive().catch(() => null);
  const current = active?.threads?.find?.((thread) => thread.name === name);
  if (current) return current;

  const archived = await channel.threads.fetchArchived({ limit: 100 }).catch(() => null);
  const old = archived?.threads?.find?.((thread) => thread.name === name);
  if (!old) return null;
  if (old.archived) await old.setArchived(false, 'KOBAbot regional killfeed').catch(() => null);
  return old;
}

async function getRegionalThread(channel, region) {
  const key = regionalThreadKey(channel, region);
  const cached = regionalThreads.get(key);
  if (cached) {
    const thread = await channel.threads.fetch(cached).catch(() => null);
    if (thread) {
      if (thread.archived) await thread.setArchived(false, 'KOBAbot regional killfeed').catch(() => null);
      return thread;
    }
    regionalThreads.delete(key);
  }

  const pending = regionalCreations.get(key);
  if (pending) return pending;

  const name = regionalThreadName(region);
  const task = (async () => {
    const existing = await findRegionalThread(channel, name);
    const thread =
      existing ??
      (await channel.threads.create({
        name,
        type: ChannelType.PublicThread,
        autoArchiveDuration: REGIONAL_THREAD_ARCHIVE_MINUTES,
        reason: 'KOBAbot regional killfeed',
      }));
    regionalThreads.set(key, thread.id);
    return thread;
  })().finally(() => regionalCreations.delete(key));

  regionalCreations.set(key, task);
  return task;
}

function renderKillfeed(event, { settings, serverLabel, identity, layout = null, killerCoords = null }) {
  const content = formatKillfeed(event, { settings, serverLabel, identity, layout, killerCoords });
  if (!content) return null;

  const personalRank = settings.killfeed.embed ? rankForPlayer(event.guildId, identity.killer?.userId) : null;
  const clanTeam = settings.killfeed.embed && identity.killer?.teamId ? getTeam(identity.killer.teamId) : null;
  const clanRank = clanTeam && identity.killer?.userId ? clanRankForMember(event.guildId, clanTeam, identity.killer.userId, settings) : null;
  const rank = clanRank ?? personalRank;
  return {
    content,
    payload: settings.killfeed.embed
      ? {
          embeds: [
            buildEmbed({
              description: content,
              color: COLORS.brand,
              thumbnail: rank ? (clanRank ? rankIconUrl(event.guildId, rank.icon) : iconUrl(rank.icon)) : null,
            }),
          ],
          files: rank ? [clanRank ? rankIconAttachment(event.guildId, rank.icon) : iconAttachment(rank.icon)] : [],
          allowedMentions: { parse: [] },
        }
      : { content: truncate(content, 2000), allowedMentions: { parse: [] } },
  };
}

async function dispatchRegionalKillfeed({ client, event, serverLabel, identity, killerCoords, settings }) {
  const channelId = settings.channels?.regionalKillfeed;
  if (!channelId) return null;

  const channel = await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased?.() || !channel.threads?.create) return null;

  const rendered = renderKillfeed(event, {
    settings,
    serverLabel,
    identity,
    layout: settings.killfeed.regionalLayout || settings.killfeed.layout,
    killerCoords,
  });
  if (!rendered) return null;

  const region = regionLabel(identity.killer?.region || identity.victim?.region);
  const thread = await getRegionalThread(channel, region);
  return thread.send(rendered.payload).catch((error) => {
    log.warn(`Regional killfeed send failed for ${event.guildId}/${region}`, error);
    return null;
  });
}

/**
 * Advanced killfeed layout with placeholders.
 *
 * Legacy tokens:
 *   {killer} {victim} {weapon} {distance} {grid} {killer_clan} {victim_clan}
 *   {killer_id} {victim_id} {server} {region} {time}
 *
 * Helios stat tokens (see placeholders.js):
 *   {KillerPlayerName} {KillerKills} {KillerDeaths} {KillerKD}
 *   {KillerCurrentStreak} {KillerBestStreak} {KillerStreak}
 *   {KillerWallet} {VictimWallet} {Currency} {Stolen} {Distance}
 *   {KillerPvPKills} {KillerPvPDeaths} {KillerPvPKD} and victim equivalents
 *   {KillerPvEKills} {KillerPvEDeaths} {KillerPvEKD} and victim equivalents
 */
export function formatKillfeed(event, { settings, serverLabel = 'server', identity = {}, layout = null, killerCoords = null }) {
  const config = settings ?? getGuildSettings(event.guildId);
  const killerClan = identity.killer?.teamTag ? `[${escapeDiscordText(identity.killer.teamTag)}]` : '';
  const victimClan = identity.victim?.teamTag ? `[${escapeDiscordText(identity.victim.teamTag)}]` : '';

  const coords = event.coordinates;
  const tracked = killerCoords ?? identity.killer?.lastCoords ?? null;
  const storedDistance = event.distance == null ? NaN : Number(event.distance);
  // Queued global rows have no live killer position, so keep the distance that
  // telemetry measured when the kill happened instead of rendering "?".
  const distance = Number.isFinite(storedDistance)
    ? Math.round(storedDistance)
    : coords && tracked
      ? Math.round(distanceBetween(tracked, coords))
      : null;

  const replacements = {
    ...buildPlaceholders({ guildId: event.guildId, event, settings: config, identity, killerCoords: tracked, serverLabel }),
    killer: escapeDiscordText(truncate(event.killer?.name ?? 'Unknown', 40)),
    victim: escapeDiscordText(truncate(event.victim?.name ?? 'Unknown', 40)),
    weapon: escapeDiscordText(event.weapon ?? 'Unknown'),
    distance: distance ?? '?',
    grid: coords?.grid ?? gridRef(coords?.x, coords?.z),
    killer_clan: killerClan,
    victim_clan: victimClan,
    killer_id: event.killer?.externalId ?? '',
    victim_id: event.victim?.externalId ?? '',
    server: escapeDiscordText(serverLabel),
    region: escapeDiscordText(regionLabel(identity.killer?.region || identity.victim?.region)),
    time: `<t:${Math.floor((event.at ?? Date.now()) / 1000)}:t>`,
  };

  // Owners often paste a game-chat death message, colour tags and all. Discord
  // shows those tags literally, so they are removed from the layout itself.
  let template = stripRichText(layout ?? config.killfeed.layout ?? '{killer} killed {victim}');

  // Accept {clan}, [clan] and [{clan}] styles, but never leave an empty "[]"
  // behind when a player has no team.
  template = template.replaceAll('[{killer_clan}]', '{killer_clan}').replaceAll('[{victim_clan}]', '{victim_clan}');
  if (!killerClan) template = template.replaceAll('[killer_clan]', '');
  if (!victimClan) template = template.replaceAll('[victim_clan]', '');

  return stripRichText(
    applyPlaceholders(template, replacements)
      // A player without a clan must never leave a stray "[]" behind, whichever
      // token style the template used.
      .replaceAll('[]', '')
      .replaceAll(/\s{2,}/g, ' ')
      .trim(),
  );
}

export function distanceBetween(a, b) {
  if (!a || !b) return 0;
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Resolves a gamertag to { userId, teamTag, teamId } using the link table, so
 * killfeeds can show clan tags without trusting in-game names.
 */
export function resolveIdentity(guildId, gamertag) {
  try {
    const link = getLinkByGamertag(guildId, gamertag);
    if (!link) return null;
    const team = getTeamForUser(guildId, link.user_id);
    return {
      userId: link.user_id,
      gamertag: link.gamertag,
      platform: link.platform,
      region: link.region ?? null,
      teamId: team?.id ?? null,
      teamTag: team?.tag ?? null,
      teamName: team?.name ?? null,
    };
  } catch (error) {
    log.warn(`Identity lookup failed for ${gamertag}`, error);
    return null;
  }
}

/** Sends the guild and regional lines, tolerating deleted or unwritable channels. */
export async function dispatchKillfeed({ client, event, serverLabel, killerCoords = null }) {
  const settings = getGuildSettings(event.guildId);
  const localChannelId = settings.killfeed.enabled ? settings.channels.killfeed : null;
  const regionalChannelId = settings.killfeed.regionalEnabled ? settings.channels.regionalKillfeed : null;
  if (!localChannelId && !regionalChannelId) return null;

  const identity = {
    killer: resolveIdentity(event.guildId, event.killer?.name),
    victim: resolveIdentity(event.guildId, event.victim?.name),
  };

  let sent = null;

  if (localChannelId) {
    const channel = await client.channels.fetch(localChannelId).catch(() => null);
    if (channel?.isTextBased()) {
      const rendered = renderKillfeed(event, { settings, serverLabel, identity, killerCoords });
      if (rendered) {
        sent = await channel.send(rendered.payload).catch((error) => {
          log.warn(`Killfeed send failed for ${event.guildId}`, error);
          return null;
        });
      }
    }
  }

  if (regionalChannelId) {
    await dispatchRegionalKillfeed({ client, event, serverLabel, identity, killerCoords, settings }).catch((error) => {
      log.warn(`Regional killfeed dispatch failed for ${event.guildId}`, error);
    });
  }

  return sent;
}
