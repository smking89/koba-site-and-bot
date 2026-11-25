-- Extra servers bought on koba.games grant a Discord-server seat as well as a
-- game server. The count is kept apart from server_limit so a plan sync can
-- recompute it on every poll without touching seats granted by another channel.
ALTER TABLE memberships ADD COLUMN site_seats INTEGER NOT NULL DEFAULT 0;
