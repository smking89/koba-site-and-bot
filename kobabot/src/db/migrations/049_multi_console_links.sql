-- A player may now verify both consoles. Keep the old row as the primary until
-- they link the second platform; getLink() resolves the newest verified row.
CREATE TABLE IF NOT EXISTS player_links_multi (
  guild_id           TEXT NOT NULL,
  user_id            TEXT NOT NULL,
  platform           TEXT NOT NULL CHECK (platform IN ('xbox', 'playstation')),
  gamertag           TEXT NOT NULL,
  external_id        TEXT,
  verified_at        INTEGER NOT NULL,
  koba_id            TEXT,
  region             TEXT,
  console            TEXT,
  PRIMARY KEY (guild_id, user_id, platform)
);

INSERT OR IGNORE INTO player_links_multi
  (guild_id, user_id, platform, gamertag, external_id, verified_at, koba_id, region, console)
SELECT guild_id, user_id, platform, gamertag, external_id, verified_at, koba_id, region, console
FROM player_links;

DROP TABLE player_links;
ALTER TABLE player_links_multi RENAME TO player_links;
CREATE INDEX IF NOT EXISTS idx_player_links_koba ON player_links(guild_id, koba_id);
CREATE INDEX IF NOT EXISTS idx_player_links_gamertag ON player_links(guild_id, gamertag);
