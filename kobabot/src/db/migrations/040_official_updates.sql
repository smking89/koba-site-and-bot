-- Updates already posted to the official guild's updates channel, so a restart never posts the same entry twice.
CREATE TABLE IF NOT EXISTS official_updates (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  title TEXT NOT NULL,
  message_id TEXT,
  posted_at INTEGER NOT NULL
);
