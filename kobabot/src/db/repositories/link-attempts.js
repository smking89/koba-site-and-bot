import { getDb } from '../index.js';

/** In-progress /link verifications. Ten minutes each, so they are kept on disk. */

const toAttempt = (row) =>
  row
    ? {
        userId: row.user_id,
        guildId: row.guild_id,
        platform: row.platform,
        gamertag: row.gamertag,
        region: row.region ?? null,
        console: row.console ?? null,
        serverId: row.server_id ?? null,
        stage: row.stage,
        emote: row.emote,
        emoteId: row.emote_id ?? null,
        expiresAt: Number(row.expires_at),
        tries: Number(row.tries ?? 0),
      }
    : null;

export function getStoredAttempt(userId) {
  return toAttempt(getDb().prepare('SELECT * FROM link_attempts WHERE user_id = ?').get(String(userId)));
}

export function listStoredAttempts() {
  return getDb().prepare('SELECT * FROM link_attempts ORDER BY updated_at DESC').all().map(toAttempt);
}

export function saveStoredAttempt(attempt) {
  getDb()
    .prepare(
      `INSERT INTO link_attempts (user_id, guild_id, platform, gamertag, region, console, server_id, stage, emote, emote_id, expires_at, tries, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         guild_id = excluded.guild_id,
         platform = excluded.platform,
         gamertag = excluded.gamertag,
         region = excluded.region,
         console = excluded.console,
         server_id = excluded.server_id,
         stage = excluded.stage,
         emote = excluded.emote,
         emote_id = excluded.emote_id,
         expires_at = excluded.expires_at,
         tries = excluded.tries,
         updated_at = excluded.updated_at`,
    )
    .run(
      String(attempt.userId),
      attempt.guildId,
      attempt.platform,
      attempt.gamertag,
      attempt.region ?? null,
      attempt.console ?? null,
      attempt.serverId ?? null,
      attempt.stage,
      attempt.emote,
      attempt.emoteId ?? null,
      Math.trunc(attempt.expiresAt),
      Math.trunc(attempt.tries ?? 0),
      Date.now(),
    );
  return attempt;
}

export function deleteStoredAttempt(userId) {
  return getDb().prepare('DELETE FROM link_attempts WHERE user_id = ?').run(String(userId)).changes > 0;
}

/** Drops attempts that expired while the bot was down. */
export function pruneStoredAttempts(now = Date.now()) {
  return getDb().prepare('DELETE FROM link_attempts WHERE expires_at <= ?').run(Math.trunc(now)).changes;
}
