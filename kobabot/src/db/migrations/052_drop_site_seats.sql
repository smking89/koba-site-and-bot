-- Extra servers are sold as game servers only, so the website never adds Discord
-- seats. The column and the code that wrote it are gone; a site plan grants just
-- its included seats.
--
-- Guarded: a database that already lost `site_seats` (or never had it, if
-- 050 was skipped) records this migration without running the DROP, instead of
-- failing every later boot.
-- guard: column memberships.site_seats
ALTER TABLE memberships DROP COLUMN site_seats;
