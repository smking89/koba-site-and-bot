-- Automatic scheduled configuration backups (Max). The newest few per server are kept.
CREATE TABLE IF NOT EXISTS guild_backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_guild_backups_guild ON guild_backups (guild_id, created_at DESC);
