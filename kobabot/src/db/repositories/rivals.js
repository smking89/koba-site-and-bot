import { getDb } from '../index.js';

/** Rival cards, callouts and matches. The rules live in services/rivals-service.js. */

export const getCard = (guildId, userId) => getDb().prepare('SELECT * FROM rival_cards WHERE guild_id = ? AND user_id = ?').get(guildId, userId) ?? null;

export function saveCard({ guildId, userId, region, windows, looking = 1 }) {
  getDb().prepare(
    `INSERT INTO rival_cards (guild_id, user_id, region, windows, looking, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, user_id) DO UPDATE SET region = excluded.region, windows = excluded.windows, looking = excluded.looking, updated_at = excluded.updated_at`,
  ).run(guildId, userId, region ?? null, windows ?? '', looking ? 1 : 0, Date.now());
  return getCard(guildId, userId);
}

export const listCards = (guildId) => getDb().prepare('SELECT * FROM rival_cards WHERE guild_id = ? AND looking = 1').all(guildId);

export const getCallout = (guildId, fromId, toId) => getDb().prepare('SELECT * FROM rival_callouts WHERE guild_id = ? AND from_id = ? AND to_id = ?').get(guildId, fromId, toId) ?? null;

export function setCallout({ guildId, fromId, toId, target, status }) {
  getDb().prepare(
    `INSERT INTO rival_callouts (guild_id, from_id, to_id, target, status, created_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(guild_id, from_id, to_id) DO UPDATE SET target = excluded.target, status = excluded.status, created_at = excluded.created_at`,
  ).run(guildId, fromId, toId, target, status, Date.now());
}

export const incomingCallouts = (guildId, userId) =>
  getDb().prepare("SELECT * FROM rival_callouts WHERE guild_id = ? AND to_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 10").all(guildId, userId);

export const calloutsFrom = (guildId, userId) =>
  getDb().prepare('SELECT * FROM rival_callouts WHERE guild_id = ? AND from_id = ?').all(guildId, userId);

export function insertMatch(match) {
  getDb().prepare(
    `INSERT INTO rival_matches (id, guild_id, a_id, b_id, target, status, created_at, expires_at) VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
  ).run(match.id, match.guildId, match.aId, match.bId, match.target, match.createdAt, match.expiresAt);
  return getMatch(match.id);
}

export const getMatch = (id) => getDb().prepare('SELECT * FROM rival_matches WHERE id = ?').get(id) ?? null;

export const activeMatchOf = (guildId, userId) =>
  getDb().prepare("SELECT * FROM rival_matches WHERE guild_id = ? AND status = 'active' AND (a_id = ? OR b_id = ?) ORDER BY created_at DESC LIMIT 1").get(guildId, userId, userId) ?? null;

export const activeMatchBetween = (guildId, one, two) =>
  getDb().prepare("SELECT * FROM rival_matches WHERE guild_id = ? AND status = 'active' AND ((a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?)) LIMIT 1").get(guildId, one, two, two, one) ?? null;

export const updateMatch = (id, patch) => {
  const keys = Object.keys(patch);
  if (!keys.length) return getMatch(id);
  getDb().prepare(`UPDATE rival_matches SET ${keys.map((key) => `${key} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((key) => patch[key]), id);
  return getMatch(id);
};

export const expiredMatches = (now) => getDb().prepare("SELECT * FROM rival_matches WHERE status = 'active' AND expires_at <= ?").all(now);

export const recentMatches = (guildId, userId, limit = 5) =>
  getDb().prepare("SELECT * FROM rival_matches WHERE guild_id = ? AND status = 'settled' AND (a_id = ? OR b_id = ?) ORDER BY settled_at DESC LIMIT ?").all(guildId, userId, userId, limit);
