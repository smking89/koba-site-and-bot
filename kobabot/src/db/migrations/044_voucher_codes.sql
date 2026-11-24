-- Redeemable voucher codes an owner creates and hands out (or sells): coins, a role and/or a kit.
CREATE TABLE IF NOT EXISTS voucher_codes (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  code TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 0,
  role_id TEXT,
  kit TEXT,
  max_uses INTEGER NOT NULL DEFAULT 1,
  per_user INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  note TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_voucher_codes_code ON voucher_codes (guild_id, code);
CREATE TABLE IF NOT EXISTS voucher_redemptions (
  voucher_id TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  redeemed_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_voucher_redemptions ON voucher_redemptions (voucher_id, user_id);
