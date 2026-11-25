-- Self-serve Discord-server seat moves from the dashboard are rate limited so a
-- leaked session cannot shuffle a subscription across servers in a loop.
CREATE TABLE IF NOT EXISTS seat_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_seat_moves_user ON seat_moves (user_id, created_at);
