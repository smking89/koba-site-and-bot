import { getDb } from '../index.js';

export function getProgress(guildId, userId) {
  return getDb().prepare('SELECT * FROM battle_pass WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? null;
}

export function ensureProgress(guildId, userId) {
  const existing = getProgress(guildId, userId);
  if (existing) return existing;

  getDb()
    .prepare('INSERT OR IGNORE INTO battle_pass (guild_id, user_id, tier, xp, premium, claimed, updated_at) VALUES (?, ?, 0, 0, 0, ?, ?)')
    .run(guildId, userId, '[]', Date.now());
  return getProgress(guildId, userId);
}

function tierFromRanks(totalXp, ranks, xpPerTier) {
  const list = Array.isArray(ranks) ? ranks : [];
  if (!list.length) return Math.floor(totalXp / Math.max(1, xpPerTier));
  return list.filter((rank) => totalXp >= Math.max(0, Number(rank.xp) || 0)).length;
}

export function addPassXp(guildId, userId, xp, xpPerTier, ranks = null) {
  const current = ensureProgress(guildId, userId);
  const totalXp = Number(current.xp) + xp;
  const tier = tierFromRanks(totalXp, ranks, xpPerTier);

  getDb()
    .prepare('UPDATE battle_pass SET xp = ?, tier = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
    .run(totalXp, tier, Date.now(), guildId, userId);

  return { progress: getProgress(guildId, userId), tierUp: tier > Number(current.tier) };
}

export function setPremium(guildId, userId, premium) {
  ensureProgress(guildId, userId);
  getDb()
    .prepare('UPDATE battle_pass SET premium = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
    .run(premium ? 1 : 0, Date.now(), guildId, userId);
  return getProgress(guildId, userId);
}

export function recordClaim(guildId, userId, key) {
  const current = ensureProgress(guildId, userId);
  const claimed = new Set(JSON.parse(current.claimed || '[]').map(String));
  claimed.add(String(key));
  getDb()
    .prepare('UPDATE battle_pass SET claimed = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
    .run(JSON.stringify([...claimed]), Date.now(), guildId, userId);
  return getProgress(guildId, userId);
}

export function listProgress(guildId) {
  return getDb().prepare('SELECT * FROM battle_pass WHERE guild_id = ?').all(guildId);
}

export function claimedSet(progress) {
  try {
    return new Set(JSON.parse(progress?.claimed || '[]').map(String));
  } catch {
    return new Set();
  }
}

export function recordDropClaim({ guildId, dropId, userId, reward }) {
  const result = getDb()
    .prepare(
      `INSERT OR IGNORE INTO battle_pass_drop_claims (guild_id, drop_id, user_id, reward, claimed_at)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(guildId, dropId, userId, JSON.stringify(reward ?? null), Date.now());
  return result.changes > 0;
}

export function dropClaimCount(guildId, dropId) {
  const row = getDb()
    .prepare('SELECT COUNT(*) AS count FROM battle_pass_drop_claims WHERE guild_id = ? AND drop_id = ?')
    .get(guildId, dropId);
  return Number(row?.count) || 0;
}

export function hasDropClaim(guildId, dropId, userId) {
  return Boolean(
    getDb()
      .prepare('SELECT 1 FROM battle_pass_drop_claims WHERE guild_id = ? AND drop_id = ? AND user_id = ?')
      .get(guildId, dropId, userId),
  );
}
