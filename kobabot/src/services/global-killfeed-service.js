import { getGuildSettings, listGuilds } from '../db/repositories/guilds.js';
import {
  claimPendingKillfeedEvents,
  ensureGlobalKillfeedDeliveries,
  listGlobalKillfeedDeliveries,
  markGlobalKillfeedDeliveryPosted,
  markGlobalKillfeedDeliveryRetry,
  markGlobalKillfeedDeliverySkipped,
  markKillfeedEventFailed,
  markKillfeedEventPosted,
  markKillfeedEventRetry,
  markKillfeedEventSkipped,
  pruneKillfeedTables,
} from '../db/repositories/killfeed.js';
import { formatKillfeed, resolveIdentity } from './rcon/killfeed.js';
import { rankForPlayer } from './rcon/placeholders.js';
import { getTeam } from '../db/repositories/teams.js';
import { clanRankForMember } from './clan-service.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { iconAttachment, iconUrl } from '../ui/badge-assets.js';
import { rankIconAttachment, rankIconUrl } from '../ui/rank-badges.js';
import { truncate } from '../utils/format.js';
import { createLogger } from '../core/logger.js';

const log = createLogger('global-killfeed');

export const GLOBAL_KILLFEED_INTERVAL_MS = 5_000;
/** Per tick ceiling so a large network cannot turn one kill into an unbounded burst. */
export const GLOBAL_FANOUT_MAX_PER_TICK = 200;
export const GLOBAL_FEED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const FEED_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
let lastFeedPruneAt = 0;

/** Returns a reason when a queued row is not safe to publish. */
export function validateKillfeedEvent(row, { now = Date.now() } = {}) {
  if (!row?.guild_id) return 'missing guild id';
  if (!String(row.killer_name ?? '').trim()) return 'missing killer name';
  if (!String(row.victim_name ?? '').trim()) return 'missing victim name';
  if (String(row.killer_name).toLowerCase() === String(row.victim_name).toLowerCase() && !Number(row.npc)) {
    return 'killer and victim are the same player';
  }

  const occurredAt = Number(row.occurred_at);
  if (!Number.isFinite(occurredAt) || occurredAt > now + 60_000) return 'invalid kill timestamp';
  if (occurredAt < now - MAX_AGE_MS) return 'kill is older than the 24 hour replay window';
  return null;
}

function eventFromRow(row) {
  const coordinates =
    row.grid || row.x != null || row.y != null || row.z != null
      ? {
          x: row.x == null ? 0 : Number(row.x),
          y: row.y == null ? 0 : Number(row.y),
          z: row.z == null ? 0 : Number(row.z),
          grid: row.grid ?? undefined,
        }
      : null;

  return {
    kind: 'kill',
    guildId: row.guild_id,
    serverId: row.server_id,
    killer: { name: row.killer_name, externalId: row.killer_external_id },
    victim: { name: row.victim_name, externalId: row.victim_external_id },
    weapon: row.weapon ?? 'Unknown',
    coordinates,
    npc: Boolean(row.npc),
    stolen: Number(row.stolen) || 0,
    distance: row.distance == null ? null : Number(row.distance),
    raw: row.raw ?? '',
    at: Number(row.occurred_at),
  };
}

/**
 * Guilds that subscribe to the network-wide feed. Enabling the global feed is
 * both a receive and a publish opt-in; disabling it keeps the guild's kills off
 * every other subscriber's channel too.
 */
export function globalKillfeedSubscribers(client) {
  // The live cache is the membership source of truth: it includes every server
  // the bot is in now and excludes guild rows left behind after a kick. Fall
  // back to the database while the cache is still warming up (or in tests).
  const cached = [...(client?.guilds?.cache?.keys?.() ?? [])].map(String);
  const guildIds = new Set(
    cached.length > 0 ? cached : listGuilds({ limit: null }).map((guild) => String(guild.id)),
  );

  const subscribers = [];
  for (const guildId of guildIds) {
    const settings = getGuildSettings(guildId);
    const channelId = settings?.channels?.globalKillfeed;
    if (!settings?.killfeed?.globalEnabled || !channelId) continue;
    subscribers.push({ guildId, channelId: String(channelId), settings });
  }
  return subscribers;
}

async function publishToSubscriber({ client, row, event, identity, sourceSettings, subscriber }) {
  if (row.npc && !subscriber.settings.killfeed.showNpc) return 'skipped';

  const content = formatKillfeed(event, {
    settings: sourceSettings,
    serverLabel: row.server_label || 'server',
    identity,
    layout: subscriber.settings.killfeed.globalLayout || subscriber.settings.killfeed.layout,
  });
  if (!content) return 'skipped';

  const channel = await client.channels.fetch(subscriber.channelId).catch(() => null);
  if (!channel?.isTextBased?.()) throw new Error(`global killfeed channel ${subscriber.channelId} is missing or not text based`);
  if (channel.guildId && String(channel.guildId) !== subscriber.guildId) {
    throw new Error(`global killfeed channel ${subscriber.channelId} does not belong to guild ${subscriber.guildId}`);
  }

  const embed = Boolean(subscriber.settings.killfeed.embed);
  const personalRank = embed ? rankForPlayer(row.guild_id, identity.killer?.userId) : null;
  const clanTeam = embed && identity.killer?.teamId ? getTeam(identity.killer.teamId) : null;
  const clanRank =
    clanTeam && identity.killer?.userId
      ? clanRankForMember(row.guild_id, clanTeam, identity.killer.userId, sourceSettings)
      : null;
  const rank = clanRank ?? personalRank;
  const payload = embed
    ? {
        embeds: [
          buildEmbed({
            description: content,
            color: COLORS.brand,
            thumbnail: rank ? (clanRank ? rankIconUrl(row.guild_id, rank.icon) : iconUrl(rank.icon)) : null,
          }),
        ],
        files: rank ? [clanRank ? rankIconAttachment(row.guild_id, rank.icon) : iconAttachment(rank.icon)] : [],
        allowedMentions: { parse: [] },
      }
    : { content: truncate(content, 2000), allowedMentions: { parse: [] } };

  await channel.send(payload);
  return 'posted';
}

/**
 * Fans a kill out to every subscribed guild. Delivery rows are created before
 * the first send, so a restart or a failed channel can retry only the missing
 * destinations. Partial delivery never blocks the rest of the network.
 */
async function publishEvent(client, row, subscribers, now, budget) {
  const sourceSettings = getGuildSettings(row.guild_id);
  if (!sourceSettings.killfeed.globalEnabled || !sourceSettings.channels?.globalKillfeed) {
    // The source guild has not opted in: do not publish its kills to the network.
    markKillfeedEventSkipped(row.id, 'global killfeed disabled for the source guild');
    return { outcome: 'skipped' };
  }

  const event = eventFromRow(row);
  const identity = {
    killer: resolveIdentity(row.guild_id, event.killer.name),
    victim: resolveIdentity(row.guild_id, event.victim.name),
  };

  ensureGlobalKillfeedDeliveries(row.id, subscribers, now);
  const current = new Map(subscribers.map((subscriber) => [subscriber.guildId, subscriber]));
  let fanoutDeferred = false;

  for (const delivery of listGlobalKillfeedDeliveries(row.id)) {
    if (delivery.status !== 'pending') continue;

    const subscriber = current.get(String(delivery.guild_id));
    if (!subscriber) {
      // The guild disabled the feed or moved its channel while this event waited.
      markGlobalKillfeedDeliverySkipped(row.id, delivery.guild_id, 'no longer subscribed');
      continue;
    }
    if (Number(delivery.next_attempt_at) > now) continue;
    if (budget.remaining <= 0) {
      fanoutDeferred = true;
      break;
    }

    try {
      budget.remaining -= 1;
      const outcome = await publishToSubscriber({
        client,
        row,
        event,
        identity,
        sourceSettings,
        subscriber: { ...subscriber, channelId: String(delivery.channel_id || subscriber.channelId) },
      });
      if (outcome === 'posted') markGlobalKillfeedDeliveryPosted(row.id, delivery.guild_id, now);
      else markGlobalKillfeedDeliverySkipped(row.id, delivery.guild_id, 'empty formatted killfeed');
    } catch (error) {
      markGlobalKillfeedDeliveryRetry({
        eventId: row.id,
        guildId: delivery.guild_id,
        error: error.message,
        nextAttemptAt: now + 5_000,
        maxAttempts: MAX_ATTEMPTS,
      });
    }
  }

  const deliveries = listGlobalKillfeedDeliveries(row.id);
  const posted = deliveries.filter((delivery) => delivery.status === 'posted');
  const failed = deliveries.filter((delivery) => delivery.status === 'failed');
  const pending = deliveries.filter((delivery) => delivery.status === 'pending');

  if (pending.length > 0) {
    const scheduled = pending
      .map((delivery) => Number(delivery.next_attempt_at))
      .filter((value) => Number.isFinite(value) && value > now)
      .sort((a, b) => a - b)[0];
    const nextAttemptAt = fanoutDeferred ? now + 1_000 : scheduled ?? now + 5_000;
    // Each destination has its own bounded retry budget. Keep the event pending
    // until those deliveries finish so a subscriber added mid-retry still gets it.
    markKillfeedEventRetry({
      id: row.id,
      error: `${pending.length} global delivery attempt(s) still pending`,
      nextAttemptAt,
      maxAttempts: Number.MAX_SAFE_INTEGER,
    });
    return { outcome: 'retried', deliveryFailures: failed.length, fanoutDeferred };
  }

  if (posted.length > 0) {
    // One reachable subscriber is enough to count the event as published. Any
    // unreachable channels are recorded per delivery and never retried forever.
    markKillfeedEventPosted(row.id, now);
    return { outcome: 'posted', deliveryFailures: failed.length };
  }

  if (failed.length > 0) {
    markKillfeedEventFailed(row.id, `all ${failed.length} global delivery attempt(s) failed`);
    return { outcome: 'failed', deliveryFailures: failed.length };
  }

  markKillfeedEventSkipped(row.id, 'no global killfeed subscribers');
  return { outcome: 'skipped' };
}

/** Bounded hourly cleanup; exported so tests can force a sweep. */
export function maybePruneFeedTables(now = Date.now(), { force = false } = {}) {
  if (!force && now - lastFeedPruneAt < FEED_PRUNE_INTERVAL_MS) return null;
  lastFeedPruneAt = now;
  try {
    const pruned = pruneKillfeedTables({ before: now - GLOBAL_FEED_RETENTION_MS });
    if (pruned.events > 0 || pruned.deliveries > 0) {
      log.info(`Pruned ${pruned.events} old killfeed event(s) and ${pruned.deliveries} delivery row(s).`);
    }
    return pruned;
  } catch (error) {
    // Cleanup must never stop the live feed; retry next hour.
    log.warn('Killfeed retention sweep failed', error);
    return null;
  }
}

/**
 * Claims, validates and publishes queued local kills to every subscribed
 * global feed. Retries are bounded so a deleted channel cannot create an
 * endless five-second retry loop.
 */
export async function processGlobalKillfeed({ client, limit = 50, now = Date.now(), maxSends = GLOBAL_FANOUT_MAX_PER_TICK } = {}) {
  maybePruneFeedTables(now);
  const subscribers = globalKillfeedSubscribers(client);
  const sendBudget = Math.max(1, Math.min(10_000, Math.trunc(Number(maxSends) || GLOBAL_FANOUT_MAX_PER_TICK)));
  // Do not claim more events than this tick can actually fan out. Remaining
  // events stay pending for the next five-second tick.
  const claimLimit =
    subscribers.length > 0
      ? Math.max(1, Math.min(limit, Math.floor(sendBudget / subscribers.length)))
      : limit;
  const rows = claimPendingKillfeedEvents({ limit: claimLimit, now });
  const summary = {
    scanned: rows.length,
    posted: 0,
    skipped: 0,
    retried: 0,
    failed: 0,
    deliveryFailures: 0,
    fanoutDeferred: 0,
    errors: [],
  };
  const budget = { remaining: sendBudget };

  for (const row of rows) {
    const invalid = validateKillfeedEvent(row, { now });
    if (invalid) {
      markKillfeedEventSkipped(row.id, `validation: ${invalid}`);
      summary.skipped += 1;
      continue;
    }

    try {
      const result = await publishEvent(client, row, subscribers, now, budget);
      if (result.outcome === 'posted') summary.posted += 1;
      else if (result.outcome === 'retried') summary.retried += 1;
      else if (result.outcome === 'failed') summary.failed += 1;
      else summary.skipped += 1;
      summary.deliveryFailures += Number(result.deliveryFailures) || 0;
      if (result.fanoutDeferred) summary.fanoutDeferred += 1;
    } catch (error) {
      const delay = Math.min(30_000, 5_000 * Math.max(1, Number(row.attempts) || 1));
      const status = markKillfeedEventRetry({
        id: row.id,
        error: error.message,
        nextAttemptAt: now + delay,
        maxAttempts: MAX_ATTEMPTS,
      });
      if (status === 'failed') summary.failed += 1;
      else summary.retried += 1;
      summary.errors.push(`${row.id}: ${error.message}`);
    }
  }

  return summary;
}

/** Starts the five-second global publisher and returns an idempotent stop(). */
export function startGlobalKillfeedLoop({ client, intervalMs = GLOBAL_KILLFEED_INTERVAL_MS } = {}) {
  if (!client) return () => {};
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const summary = await processGlobalKillfeed({ client });
      if (
        summary.posted > 0 ||
        summary.skipped > 0 ||
        summary.retried > 0 ||
        summary.failed > 0 ||
        summary.deliveryFailures > 0 ||
        summary.fanoutDeferred > 0
      ) {
        log.info(
          `Global killfeed tick: ${summary.scanned} scanned, ${summary.posted} posted, ${summary.skipped} skipped, ${summary.retried} retried, ${summary.failed} failed, ${summary.deliveryFailures} channel failure(s), ${summary.fanoutDeferred} deferred fan-out event(s).`,
        );
      }
    } catch (error) {
      log.error('Global killfeed tick failed', error);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  const first = setTimeout(tick, Math.min(1_000, intervalMs));
  first.unref?.();
  log.info(`Global killfeed loop started (every ${intervalMs}ms).`);

  return () => {
    clearInterval(timer);
    clearTimeout(first);
  };
}
