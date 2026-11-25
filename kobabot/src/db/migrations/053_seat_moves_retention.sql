-- Seat moves are now pruned by age, not by owner, so the retention sweep needs
-- an index that starts at created_at; the existing (user_id, created_at) index
-- only helps the per-owner rate-limit lookups.
CREATE INDEX IF NOT EXISTS idx_seat_moves_created ON seat_moves (created_at);
