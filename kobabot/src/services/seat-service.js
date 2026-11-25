import { getDb } from '../db/index.js';
import { ValidationError } from '../core/errors.js';
import { getGuild } from '../db/repositories/guilds.js';
import { baseSeatLimit } from '../db/repositories/memberships.js';
import { seatSummary } from './plan-service.js';

/**
 * Dashboard seat moves are self-serve, so they are rate limited: one move every
 * few minutes and a daily ceiling. A genuine "my Discord server is gone, attach
 * the new one" fix never hits either, while a stuck client cannot loop.
 */
export const SEAT_MOVE_COOLDOWN_MS = 5 * 60_000;
export const SEAT_MOVES_PER_DAY = 10;

/**
 * Rows only back the dashboard's "recent seat moves" line once they are past the
 * daily rate-limit window, so they are dropped after a quarter instead of
 * growing the table forever.
 */
export const SEAT_MOVE_RETENTION_DAYS = 90;

function recentMoves(userId, since) {
  return getDb()
    .prepare('SELECT COUNT(*) AS n FROM seat_moves WHERE user_id = ? AND created_at > ?')
    .get(String(userId), since).n;
}

export function assertSeatMoveAllowed(userId, now = Date.now()) {
  const last = getDb()
    .prepare('SELECT created_at FROM seat_moves WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(String(userId));
  if (last && now - Number(last.created_at) < SEAT_MOVE_COOLDOWN_MS) {
    const wait = Math.ceil((SEAT_MOVE_COOLDOWN_MS - (now - Number(last.created_at))) / 1000);
    throw new ValidationError(`Seats can move once every ${Math.round(SEAT_MOVE_COOLDOWN_MS / 60_000)} minutes. Try again in ${wait}s.`);
  }
  if (recentMoves(userId, now - 86_400_000) >= SEAT_MOVES_PER_DAY) {
    throw new ValidationError(`That is ${SEAT_MOVES_PER_DAY} seat moves today. Contact support if you need more.`);
  }
}

export function recordSeatMove({ userId, guildId, action, now = Date.now() }) {
  getDb()
    .prepare('INSERT INTO seat_moves (user_id, guild_id, action, created_at) VALUES (?, ?, ?, ?)')
    .run(String(userId), String(guildId), String(action), now);
}

/** Drops audit rows past the retention window. Returns how many were removed. */
export function pruneSeatMoves(before = Date.now() - SEAT_MOVE_RETENTION_DAYS * 86_400_000) {
  return Number(getDb().prepare('DELETE FROM seat_moves WHERE created_at < ?').run(Math.trunc(before)).changes) || 0;
}

/** The last few moves, for the dashboard's audit line. */
export function seatHistory(userId, limit = 8) {
  return getDb()
    .prepare('SELECT guild_id, action, created_at FROM seat_moves WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(String(userId), Math.max(1, Math.trunc(Number(limit) || 8)));
}

/** What the dashboard shows: seats in use, the allowance, and the recent audit trail. */
export function seatView(userId) {
  const summary = seatSummary(userId);
  const membership = summary.membership;
  return {
    active: summary.active,
    tier: summary.tier,
    label: summary.label,
    used: summary.used,
    limit: summary.seatLimit,
    included: membership ? Math.max(1, Number(membership.server_limit) || baseSeatLimit(summary.tier)) : 0,
    expiresAt: summary.expiresAt,
    servers: summary.seats.map((seat) => ({ id: String(seat.id), name: seat.name || null, plan: seat.plan })),
    history: seatHistory(userId).map((row) => ({
      guildId: String(row.guild_id),
      name: getGuild(row.guild_id)?.name || null,
      action: String(row.action),
      at: Number(row.created_at),
    })),
  };
}
