-- A /link attempt lasts ten minutes on each step. Keeping it in the database
-- means a bot restart mid-window does not silently lose the player's link.
CREATE TABLE IF NOT EXISTS link_attempts (
  user_id    TEXT PRIMARY KEY,
  guild_id   TEXT NOT NULL,
  platform   TEXT NOT NULL,
  gamertag   TEXT NOT NULL,
  region     TEXT,
  console    TEXT,
  server_id  TEXT,
  stage      TEXT NOT NULL,
  emote      TEXT NOT NULL,
  emote_id   TEXT,
  expires_at INTEGER NOT NULL,
  tries      INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_link_attempts_expires ON link_attempts (expires_at);
