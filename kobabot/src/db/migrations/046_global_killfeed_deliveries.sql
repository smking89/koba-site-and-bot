-- One published kill can fan out to every guild that subscribes to the global
-- feed. Delivery state is per guild so a channel failure cannot cause a retry
-- to duplicate the message in channels that already received it.
CREATE TABLE IF NOT EXISTS killfeed_global_deliveries (
  event_id TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER,
  posted_at INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, guild_id)
);
CREATE INDEX IF NOT EXISTS idx_killfeed_global_deliveries_pending
  ON killfeed_global_deliveries (status, next_attempt_at);
