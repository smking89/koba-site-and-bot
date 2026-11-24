-- /link now also records the verified KOBAid plus the PlayStation region and console.
ALTER TABLE player_links ADD COLUMN koba_id TEXT;
ALTER TABLE player_links ADD COLUMN region TEXT;
ALTER TABLE player_links ADD COLUMN console TEXT;
