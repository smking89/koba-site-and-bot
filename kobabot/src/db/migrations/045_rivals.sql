-- Rivals: matchmaking and 1v1 kill races inside the bot (no website app needed).
CREATE TABLE IF NOT EXISTS rival_cards (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  region TEXT,
  windows TEXT NOT NULL DEFAULT '',
  looking INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);
CREATE TABLE IF NOT EXISTS rival_callouts (
  guild_id TEXT NOT NULL,
  from_id TEXT NOT NULL,
  to_id TEXT NOT NULL,
  target INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, from_id, to_id)
);
CREATE INDEX IF NOT EXISTS idx_rival_callouts_to ON rival_callouts (guild_id, to_id, status);
CREATE TABLE IF NOT EXISTS rival_matches (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  a_id TEXT NOT NULL,
  b_id TEXT NOT NULL,
  target INTEGER NOT NULL,
  a_kills INTEGER NOT NULL DEFAULT 0,
  b_kills INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  winner_id TEXT,
  how TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  settled_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_rival_matches_guild ON rival_matches (guild_id, status);
