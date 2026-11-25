import { getDb } from '../index.js';
import { PLAN_CATALOG, normalizePlanId } from '../../config/plans.js';

/** KOBA Pro/Max membership, including the Discord-server seat allowance. */

export function baseSeatLimit(tier) {
  return PLAN_CATALOG[normalizePlanId(tier)].limits.discordServers;
}

/** Existing rows may predate server_limit; the plan's base allowance is the fallback. */
export function membershipSeatLimit(membership) {
  if (!membership) return 0;
  return Math.max(1, Number(membership.server_limit) || baseSeatLimit(membership.tier));
}

export function getMembership(userId) {
  return getDb().prepare('SELECT * FROM memberships WHERE user_id = ?').get(userId) ?? null;
}

export function grantMembership({ userId, tier = 'pro', grantedBy = 'system', expiresAt = null, serverLimit = null, renew = true }) {
  const now = Date.now();
  const current = getMembership(userId);
  const tierId = normalizePlanId(tier);
  const requestedSeats = Number(serverLimit);
  const sameTier = current && normalizePlanId(current.tier) === tierId;
  const seats =
    Number.isFinite(requestedSeats) && requestedSeats > 0
      ? Math.trunc(requestedSeats)
      : sameTier
        ? membershipSeatLimit(current)
        : baseSeatLimit(tier);

  // Renewing the same tier extends the remaining time instead of throwing it
  // away, so a subscriber never loses unused days at checkout.
  let nextExpiry = expiresAt;
  if (
    renew &&
    expiresAt &&
    current &&
    String(current.tier) === String(tier) &&
    (!current.expires_at || Number(current.expires_at) > now)
  ) {
    // A lifetime membership stays lifetime; a timed membership gets the new
    // days added on top of whatever it had left.
    nextExpiry = current.expires_at ? Number(current.expires_at) + (Number(expiresAt) - now) : null;
  }

  getDb()
    .prepare(
      `INSERT INTO memberships (user_id, tier, granted_by, granted_at, expires_at, server_limit)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET tier = excluded.tier, granted_by = excluded.granted_by,
         granted_at = excluded.granted_at, expires_at = excluded.expires_at, server_limit = excluded.server_limit`,
    )
    .run(userId, tier, grantedBy, now, nextExpiry, seats);
  return getMembership(userId);
}

/**
 * Adds seats to an active membership without changing its tier or expiry. A
 * purchase made without a membership starts the plan named by `tier` with the
 * plan's base seats plus this add-on.
 */
export function addMembershipSeats({ userId, seats = 1, tier = 'pro', expiresAt = null, grantedBy = 'tip4serv' }) {
  const increment = Math.max(1, Math.trunc(Number(seats) || 1));
  const current = getMembership(userId);
  if (!current) {
    return grantMembership({
      userId,
      tier,
      grantedBy,
      expiresAt,
      serverLimit: baseSeatLimit(tier) + increment,
    });
  }

  const now = Date.now();
  const active = !current.expires_at || Number(current.expires_at) > now;
  const nextTier = active && normalizePlanId(current.tier) !== 'basic' ? current.tier : tier;
  const currentSeats = active ? membershipSeatLimit(current) : baseSeatLimit(tier);

  let nextExpiry;
  if (active) {
    // A lifetime membership stays lifetime. Otherwise keep the later expiry so
    // an add-on never cuts an existing subscription short.
    nextExpiry = current.expires_at ? Math.max(Number(current.expires_at), Number(expiresAt) || 0) : null;
  } else {
    nextExpiry = expiresAt;
  }

  getDb()
    .prepare('UPDATE memberships SET tier = ?, server_limit = ?, expires_at = ? WHERE user_id = ?')
    .run(nextTier, currentSeats + increment, nextExpiry, userId);
  return getMembership(userId);
}

const TIER_RANK = { basic: 0, pro: 1, max: 2 };

/**
 * Mirrors a koba.games subscription onto the buyer's membership, so the plan's
 * included Discord seats exist for `/plan` without anyone buying a seat. Extra
 * game servers do not change this allowance.
 */
export function syncSiteMembership({ userId, tier = 'pro', expiresAt = null, grantedBy = 'site' }) {
  if (!userId) return null;
  const tierId = normalizePlanId(tier);
  const current = getMembership(userId);
  if (!current) {
    getDb()
      .prepare(
        `INSERT INTO memberships (user_id, tier, granted_by, granted_at, expires_at, server_limit)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(userId, tierId, grantedBy, Date.now(), expiresAt, baseSeatLimit(tierId));
    return getMembership(userId);
  }

  const currentTier = normalizePlanId(current.tier);
  const nextTier = (TIER_RANK[tierId] ?? 0) >= (TIER_RANK[currentTier] ?? 0) ? tierId : currentTier;
  // A lifetime row stays lifetime, and another channel's longer expiry wins.
  const currentExpiry = current.expires_at ? Number(current.expires_at) : null;
  const nextExpiry = currentExpiry === null ? null : Math.max(currentExpiry, Number(expiresAt) || 0) || null;
  // When the site granted the row, it also owns the base allowance, so a Pro to Max
  // upgrade has to move server_limit from 1 to 2. Seats granted by a license stay.
  const siteOwned = String(current.granted_by) === 'site';
  const nextServerLimit = siteOwned
    ? baseSeatLimit(nextTier)
    : Math.max(1, Number(current.server_limit) || baseSeatLimit(currentTier));
  getDb()
    .prepare('UPDATE memberships SET tier = ?, expires_at = ?, server_limit = ? WHERE user_id = ?')
    .run(nextTier, nextExpiry, nextServerLimit, userId);
  return getMembership(userId);
}

/** The site no longer entitles this account: drop the membership it created. */
export function releaseSiteMembership(userId) {
  const current = getMembership(userId);
  if (!current) return null;
  if (String(current.granted_by) !== 'site') return current;
  revokeMembership(userId);
  return null;
}

export function revokeMembership(userId) {
  return getDb().prepare('DELETE FROM memberships WHERE user_id = ?').run(userId).changes > 0;
}

export function listMemberships(limit = 25) {
  return getDb().prepare('SELECT * FROM memberships ORDER BY granted_at DESC LIMIT ?').all(limit);
}

export function isActive(userId) {
  const membership = getMembership(userId);
  if (!membership) return false;
  return !membership.expires_at || Number(membership.expires_at) > Date.now();
}
