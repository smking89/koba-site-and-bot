-- Colour Clash was stored under the game id "uno". Sessions live in memory, but
-- admin-uploaded game art is persisted, so move those rows to the new id. Stored
-- guild settings are read with a legacy-id fallback in game-config.js instead.
UPDATE game_assets SET game_id = 'colour-clash' WHERE game_id = 'uno';