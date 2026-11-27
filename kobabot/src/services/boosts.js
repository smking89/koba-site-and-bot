import { createLogger } from '../core/logger.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { listEnabledServers } from '../db/repositories/servers.js';

/**
 * Gather and loot boosts. Uses the documented Rust Console settings `server.d11gatherscale` and
 * `server.d11lootscale` (1 to 3). A boost can be started now for some hours, or repeat weekly (for example
 * Friday 18:00 UTC for 54 hours). Every minute KOBAbot works out what each server should be on and sends the two
 * commands only when that changes, so normal rates come back by themselves when a boost ends.
 */

const log = createLogger('boosts');
export const SCALE_MIN = 1;
export const SCALE_MAX = 3;
const clampScale = (value, fallback = 1) => {
  const number = Math.round(Number(value) * 10) / 10;
  return Number.isFinite(number) ? Math.min(SCALE_MAX, Math.max(SCALE_MIN, number)) : fallback;
};

export function boostSettings(guildId) {
  const saved = getGuildSettings(guildId).boosts ?? {};
  return {
    base: { gather: clampScale(saved.base?.gather), loot: clampScale(saved.base?.loot) },
    announce: saved.announce !== false,
    active: saved.active && Number(saved.active.until) > 0 ? { ...saved.active, gather: clampScale(saved.active.gather), loot: clampScale(saved.active.loot) } : null,
    weekly: Array.isArray(saved.weekly) ? saved.weekly.slice(0, 7) : [],
  };
}

/** The weekly window covering `now` (UTC), if any. */
export function weeklyWindow(weekly, now = Date.now()) {
  const date = new Date(now);
  const weekStart = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - date.getUTCDay() * 86_400_000;
  for (const entry of weekly) {
    if (entry.enabled === false) continue;
    for (const offset of [0, -7]) {
      const start = weekStart + (offset + Number(entry.day)) * 86_400_000 + Number(entry.startHour) * 3_600_000;
      const end = start + Number(entry.hours) * 3_600_000;
      if (now >= start && now < end) return { ...entry, until: end };
    }
  }
  return null;
}

/** What a server should be on right now: { gather, loot, label, until }. */
export function desiredRates(settings, serverId, now = Date.now()) {
  const active = settings.active;
  if (active && Number(active.until) > now && (!active.serverId || active.serverId === 'all' || active.serverId === serverId)) {
    return { gather: active.gather, loot: active.loot, label: 'boost', until: Number(active.until) };
  }
  const weekly = weeklyWindow(settings.weekly, now);
  if (weekly) return { gather: clampScale(weekly.gather), loot: clampScale(weekly.loot), label: 'weekly', until: weekly.until };
  return { gather: settings.base.gather, loot: settings.base.loot, label: 'normal', until: null };
}

const applied = new Map(); // serverId -> "gather:loot"

export async function tickBoosts(manager, now = Date.now()) {
  let changed = 0;
  for (const server of listEnabledServers()) {
    const connection = manager?.connections?.get?.(server.id);
    if (!connection?.connected) continue;
    const settings = boostSettings(server.guild_id);
    const rates = desiredRates(settings, server.id, now);
    const key = `${rates.gather}:${rates.loot}`;
    const before = applied.get(server.id);
    if (before === key) continue;
    try {
      await connection.send(`server.d11gatherscale ${rates.gather}`);
      await connection.send(`server.d11lootscale ${rates.loot}`);
      applied.set(server.id, key);
      changed += 1;
      // Announce only real changes, not the first sync after KOBAbot starts.
      if (before !== undefined && settings.announce) {
        const text = rates.label === 'normal'
          ? 'The boost has ended. Gather and loot are back to normal.'
          : `Boost on: ${rates.gather}x gather, ${rates.loot}x loot${rates.until ? ` for ${Math.max(1, Math.round((rates.until - now) / 3_600_000))}h` : ''}!`;
        await connection.send(`say ${text}`).catch(() => null);
      }
    } catch (error) {
      log.warn(`Boost rates could not be set on ${server.label}`, error);
    }
  }
  return changed;
}

export function forgetApplied() {
  applied.clear();
}

export function startBoostLoop(manager, intervalMs = 60_000) {
  const run = () => tickBoosts(manager).catch((error) => log.warn('Boost tick failed', error));
  const first = setTimeout(run, 30_000);
  const timer = setInterval(run, intervalMs);
  first.unref?.();
  timer.unref?.();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
