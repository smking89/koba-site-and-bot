import { env } from '../config/env.js';
import { createLogger } from '../core/logger.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { listLinks } from '../db/repositories/links.js';
import { credit } from './economy-service.js';
import { awardXp } from './progression-service.js';
import { claimPlaytimeMultiplier } from './voucher-service.js';
import { isStaffMember } from './staff-service.js';

const log = createLogger('playtime');

/**
 * Awards playtime coins to guild members with a verified console link, on each
 * server's own interval (settings.economy.playtimeIntervalMinutes; the .env value
 * is only the default). Nitro boosters earn settings.economy.boosterMultiplier times the reward.
 */
const DEFAULT_INTERVAL_MS = Math.max(60_000, env.economy.playtimeIntervalMs);

/** One server's payout interval in ms, never below a minute. */
export function playtimeIntervalMs(settings) {
  const minutes = Number(settings?.economy?.playtimeIntervalMinutes);
  return Number.isFinite(minutes) && minutes >= 1 ? Math.min(1440, Math.floor(minutes)) * 60_000 : DEFAULT_INTERVAL_MS;
}

/** True when a server is due a payout. The first check only starts its clock, so nobody is paid for time before the bot saw them. */
export function playtimeDue(lastPaid, guildId, intervalMs, now = Date.now()) {
  const last = lastPaid.get(guildId);
  if (last === undefined) {
    lastPaid.set(guildId, now);
    return false;
  }
  // A few seconds of slack so a 60 s check does not slip a whole minute late.
  if (now - last < intervalMs - 5_000) return false;
  lastPaid.set(guildId, now);
  return true;
}

export function startPlaytimeLoop(client, { checkEveryMs = 60_000 } = {}) {
  let running = false;
  const lastPaid = new Map();

  const tick = async () => {
    if (running) return;
    running = true;

    try {
      for (const guild of client.guilds.cache.values()) {
        const settings = getGuildSettings(guild.id);
        if (!settings.misc.playtimeCoinsEnabled) {
          lastPaid.delete(guild.id);
          continue;
        }
        const intervalMs = playtimeIntervalMs(settings);
        if (!playtimeDue(lastPaid, guild.id, intervalMs)) continue;

        const links = listLinks(guild.id);
        if (links.length === 0) continue;

        const members = await guild.members.fetch().catch(() => guild.members.cache);
        // A member may now have an Xbox and a PlayStation row. Reward the
        // Discord account once, using its newest verified link.
        const byUser = new Map();
        for (const link of links) if (!byUser.has(link.user_id)) byUser.set(link.user_id, link);

        for (const link of byUser.values()) {
          const member = members.get(link.user_id);
          if (!member || member.user.bot) continue;
          if (isStaffMember(member, guild.id)) continue;

          const booster = member.premiumSince ? Number(settings.economy.boosterMultiplier) || 1 : 1;
          // A held streak boost is consumed on the first payout and doubles it for 2h.
          const boost = claimPlaytimeMultiplier(guild.id, member.id);
          const multiplier = booster * boost;
          const reward = Math.max(0, Math.floor(Number(settings.economy.playtimeReward) * multiplier));
          const seconds = Math.floor(intervalMs / 1000);

          if (reward > 0) {
            credit({
              guildId: guild.id,
              userId: member.id,
              amount: reward,
              kind: 'playtime',
              metadata: { multiplier, intervalMs },
            });
          }

          awardXp({
            guildId: guild.id,
            userId: member.id,
            xp: Math.max(1, Math.floor(seconds / 600)),
            playtimeSeconds: seconds,
            member,
          });
        }
      }
    } catch (error) {
      log.error('Playtime cycle failed', error);
    } finally {
      running = false;
    }
  };

  const timer = setInterval(tick, checkEveryMs);
  timer.unref?.();
  log.info(`Playtime loop started (each server pays on its own interval; checked every ${Math.round(checkEveryMs / 1000)}s).`);

  return () => clearInterval(timer);
}
