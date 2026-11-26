-- Home teleports: one home per player and one per team on each game server.
CREATE TABLE IF NOT EXISTS player_homes (
  guild_id    TEXT NOT NULL,
  server_id   TEXT NOT NULL,
  owner_type  TEXT NOT NULL CHECK (owner_type IN ('player', 'team')),
  owner_id    TEXT NOT NULL,
  label       TEXT NOT NULL,
  x           REAL NOT NULL,
  y           REAL NOT NULL,
  z           REAL NOT NULL,
  set_by      TEXT,
  set_at      INTEGER NOT NULL,
  PRIMARY KEY (guild_id, server_id, owner_type, owner_id)
);
CREATE INDEX IF NOT EXISTS idx_player_homes_guild ON player_homes (guild_id, set_at);
