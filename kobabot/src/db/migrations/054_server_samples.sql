-- Server health for the Business dashboard graphs: one row per connected server every 5 minutes, kept 30 days.
CREATE TABLE IF NOT EXISTS server_samples (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  server_id   TEXT NOT NULL,
  guild_id    TEXT NOT NULL,
  at          INTEGER NOT NULL,
  players     INTEGER,
  max_players INTEGER,
  queue       INTEGER,
  fps         REAL,
  entities    INTEGER,
  memory      REAL
);
CREATE INDEX IF NOT EXISTS idx_server_samples_server_at ON server_samples (server_id, at);
CREATE INDEX IF NOT EXISTS idx_server_samples_at ON server_samples (at);
