-- Retention sweeps filter completed rows by age. The pending indexes lead with
-- next_attempt_at, so give the hourly prune its own covering-leading indexes.
CREATE INDEX IF NOT EXISTS idx_killfeed_retention
  ON killfeed_events (status, occurred_at);
CREATE INDEX IF NOT EXISTS idx_killfeed_global_deliveries_retention
  ON killfeed_global_deliveries (status, created_at);