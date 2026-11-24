import { getDb } from '../index.js';

/** Xbox / PlayStation identity links used by /link, /unlink and killfeed attribution. */

export function getLink(guildId, userId) {
  return (
    getDb()
      .prepare('SELECT * FROM player_links WHERE guild_id = ? AND user_id = ? ORDER BY verified_at DESC, rowid DESC LIMIT 1')
      .get(guildId, userId) ?? null
  );
}

/** Every verified console for one Discord user, newest first. */
export function listLinksForUser(guildId, userId) {
  return getDb()
    .prepare('SELECT * FROM player_links WHERE guild_id = ? AND user_id = ? ORDER BY verified_at DESC')
    .all(guildId, userId);
}

export function getLinkByGamertag(guildId, gamertag) {
  return (
    getDb()
      .prepare('SELECT * FROM player_links WHERE guild_id = ? AND LOWER(gamertag) = LOWER(?) ORDER BY verified_at DESC, rowid DESC LIMIT 1')
      .get(guildId, gamertag) ?? null
  );
}

export function upsertLink({ guildId, userId, platform, gamertag, externalId = null, kobaId = null, region = null, console: consoleType = null }) {
  getDb()
    .prepare(
      `INSERT INTO player_links (guild_id, user_id, platform, gamertag, external_id, verified_at, koba_id, region, console)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(guild_id, user_id, platform) DO UPDATE SET
         gamertag = excluded.gamertag,
         external_id = excluded.external_id,
         verified_at = excluded.verified_at,
         koba_id = excluded.koba_id,
         region = excluded.region,
         console = excluded.console`,
    )
    .run(guildId, userId, platform, gamertag, externalId, Date.now(), kobaId, region, consoleType);
  return getDb()
    .prepare('SELECT * FROM player_links WHERE guild_id = ? AND user_id = ? AND platform = ?')
    .get(guildId, userId, platform);
}

export function getLinkByKobaId(guildId, kobaId) {
  return getDb()    .prepare('SELECT * FROM player_links WHERE guild_id = ? AND koba_id = ? ORDER BY verified_at DESC, rowid DESC LIMIT 1')
    .get(guildId, kobaId) ?? null;
}

export function removeLink(guildId, userId, platform = null) {
  const result = platform
    ? getDb().prepare('DELETE FROM player_links WHERE guild_id = ? AND user_id = ? AND platform = ?').run(guildId, userId, platform)
    : getDb().prepare('DELETE FROM player_links WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
  return result.changes > 0;
}

/** All linked players in a guild — used by the playtime coin loop. */
export function listLinks(guildId) {
  return getDb().prepare('SELECT * FROM player_links WHERE guild_id = ?').all(guildId);
}
