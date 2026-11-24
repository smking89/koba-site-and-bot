-- The clan ladder becomes a fixed 25-slot, five-tier ladder. Server presets live
-- in clan_rank_slots with team_id = ''; clan overrides use the team's id.
CREATE TABLE IF NOT EXISTS clan_rank_slots (
  guild_id           TEXT NOT NULL,
  team_id            TEXT NOT NULL DEFAULT '',
  position           INTEGER NOT NULL,
  label              TEXT NOT NULL,
  icon               TEXT NOT NULL,
  updated_at         INTEGER NOT NULL,
  PRIMARY KEY (guild_id, team_id, position)
);
CREATE INDEX IF NOT EXISTS idx_clan_rank_slots_team ON clan_rank_slots (guild_id, team_id, position);

CREATE TABLE IF NOT EXISTS clan_rank_meta (
  guild_id           TEXT PRIMARY KEY,
  source             TEXT NOT NULL,
  synced_at          INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS clan_rank_presets (
  id                 TEXT PRIMARY KEY,
  guild_id           TEXT NOT NULL,
  name               TEXT NOT NULL,
  ranks_json         TEXT NOT NULL,
  created_by         TEXT,
  created_at         INTEGER NOT NULL,
  UNIQUE (guild_id, name)
);
CREATE INDEX IF NOT EXISTS idx_clan_rank_presets_guild ON clan_rank_presets (guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS clan_rank_icons (
  id                 TEXT PRIMARY KEY,
  guild_id           TEXT NOT NULL,
  team_id            TEXT NOT NULL,
  rank_position      INTEGER NOT NULL,
  file               TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'pending',
  uploaded_by        TEXT,
  created_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_clan_rank_icons_guild ON clan_rank_icons (guild_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS clan_rank_reports (
  id                 TEXT PRIMARY KEY,
  guild_id           TEXT NOT NULL,
  icon_id            TEXT NOT NULL,
  reporter_id        TEXT,
  reason             TEXT NOT NULL,
  created_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_clan_rank_reports_guild ON clan_rank_reports (guild_id, created_at DESC);

CREATE TABLE IF NOT EXISTS team_member_ranks (
  team_id            TEXT NOT NULL,
  user_id            TEXT NOT NULL,
  rank_position      INTEGER NOT NULL DEFAULT 1,
  updated_at         INTEGER NOT NULL,
  PRIMARY KEY (team_id, user_id)
);

CREATE TABLE IF NOT EXISTS team_rank_roles (
  team_id            TEXT NOT NULL,
  rank_position      INTEGER NOT NULL,
  role_id            TEXT NOT NULL,
  PRIMARY KEY (team_id, rank_position)
);

-- Preserve old custom labels. leader/officer/member move to their real slots;
-- other legacy ranks keep their order and are placed after Entry.
INSERT OR IGNORE INTO clan_rank_slots (guild_id, team_id, position, label, icon, updated_at)
SELECT
  guild_id,
  '',
  CASE LOWER(key)
    WHEN 'leader' THEN 25
    WHEN 'officer' THEN 13
    WHEN 'member' THEN 1
    ELSE MIN(25, MAX(1, COALESCE(position, 0) + 1))
  END,
  label,
  icon,
  created_at
FROM clan_ranks
ORDER BY
  CASE LOWER(key) WHEN 'leader' THEN 25 WHEN 'officer' THEN 13 WHEN 'member' THEN 1 ELSE MIN(25, MAX(1, COALESCE(position, 0) + 1)) END,
  created_at;

-- Mark these ladders as legacy so the first read keeps the preserved custom
-- labels instead of replacing them with the default template. An owner can
-- still apply a built-in preset explicitly at any time.
INSERT OR IGNORE INTO clan_rank_meta (guild_id, source, synced_at)
SELECT guild_id, 'legacy', MAX(created_at) FROM clan_ranks GROUP BY guild_id;

-- Seed rank positions for existing team members so the new permission checks
-- have a stable tier even before anyone is promoted.
INSERT OR IGNORE INTO team_member_ranks (team_id, user_id, rank_position, updated_at)
SELECT
  team_id,
  user_id,
  CASE LOWER(rank)
    WHEN 'leader' THEN 25
    WHEN 'officer' THEN 13
    ELSE 1
  END,
  joined_at
FROM team_members;
