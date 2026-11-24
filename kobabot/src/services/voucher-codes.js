import { randomBytes } from 'node:crypto';
import { transaction, getDb } from '../db/index.js';
import { ValidationError } from '../core/errors.js';
import { assertManualMintAllowed, credit } from './economy-service.js';

/**
 * Voucher codes: an owner makes a code worth coins, a role and/or a kit; a player redeems it with /redeem (or on
 * the dashboard). A code can be limited by total uses, uses per player and an expiry, and revoked at any time.
 * Redemption is one database transaction, so two players cannot both take the last use.
 */

const CODE = /^[A-Z0-9][A-Z0-9-]{3,23}$/;
const SNOWFLAKE = /^\d{15,25}$/;
const MAX_ACTIVE = 500;
const MAX_COINS = 1_000_000;
const attempts = new Map();

const newId = () => randomBytes(6).toString('base64url');
const generateCode = () => `KOBA-${randomBytes(4).toString('hex').toUpperCase()}`;
export const normalizeCode = (value) => String(value ?? '').trim().toUpperCase().replace(/\s+/g, '');

export function voucherView(row) {
  return {
    id: row.id, code: row.code, coins: Number(row.coins), roleId: row.role_id || null, kit: row.kit || null, maxUses: Number(row.max_uses), perUser: Number(row.per_user),
    used: Number(row.used_count), expiresAt: row.expires_at ? Number(row.expires_at) : null, note: row.note || '', active: Boolean(row.active), createdAt: Number(row.created_at),
  };
}

export function listVouchers(guildId) {
  return getDb().prepare('SELECT * FROM voucher_codes WHERE guild_id = ? ORDER BY created_at DESC LIMIT 200').all(guildId).map(voucherView);
}

export function createVoucher({ guildId, code = '', coins = 0, roleId = null, kit = null, maxUses = 1, perUser = 1, expiresAt = null, note = '', createdBy = null }) {
  const amount = Math.trunc(Number(coins) || 0);
  if (amount < 0 || amount > MAX_COINS) throw new ValidationError(`Coins must be from 0 to ${MAX_COINS.toLocaleString('en-US')}.`);
  const role = roleId ? String(roleId) : null;
  if (role && !SNOWFLAKE.test(role)) throw new ValidationError('Choose a valid role.');
  const kitName = String(kit ?? '').trim().slice(0, 60) || null;
  if (amount === 0 && !role && !kitName) throw new ValidationError('A voucher needs a reward: coins, a role or a kit.');
  if (amount > 0) assertManualMintAllowed(guildId);
  const uses = Math.trunc(Number(maxUses));
  const each = Math.trunc(Number(perUser));
  if (!(uses >= 1 && uses <= 100_000)) throw new ValidationError('Total uses must be from 1 to 100,000.');
  if (!(each >= 1 && each <= uses)) throw new ValidationError('Uses per player must be at least 1 and no more than the total.');
  const end = expiresAt ? Math.trunc(Number(expiresAt)) : null;
  if (end !== null && !(end > Date.now())) throw new ValidationError('The expiry must be in the future.');
  const wanted = normalizeCode(code) || generateCode();
  if (!CODE.test(wanted)) throw new ValidationError('A code is 4 to 24 letters, numbers or dashes.');
  const db = getDb();
  if (db.prepare('SELECT COUNT(*) AS n FROM voucher_codes WHERE guild_id = ? AND active = 1').get(guildId).n >= MAX_ACTIVE) throw new ValidationError(`A server can have ${MAX_ACTIVE} active vouchers. Revoke some first.`);
  if (db.prepare('SELECT 1 FROM voucher_codes WHERE guild_id = ? AND code = ?').get(guildId, wanted)) throw new ValidationError('That code already exists on this server.');
  const id = newId();
  db.prepare('INSERT INTO voucher_codes (id, guild_id, code, coins, role_id, kit, max_uses, per_user, expires_at, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, guildId, wanted, amount, role, kitName, uses, each, end, String(note ?? '').trim().slice(0, 100) || null, createdBy, Date.now());
  return voucherView(db.prepare('SELECT * FROM voucher_codes WHERE id = ?').get(id));
}

export function revokeVoucher(guildId, id) {
  const result = getDb().prepare('UPDATE voucher_codes SET active = 0 WHERE guild_id = ? AND id = ?').run(guildId, String(id));
  if (!result.changes) throw new ValidationError('That voucher no longer exists.');
  return { revoked: String(id) };
}

/**
 * Takes one use and pays the coins. Role and kit are handed out by the caller afterwards, because they need Discord
 * or the game server; the result says which ones to give.
 */
export function redeemVoucher({ guildId, userId, code }) {
  const key = `${guildId}:${userId}`;
  const now = Date.now();
  const recent = (attempts.get(key) || []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 8) throw new ValidationError('Too many wrong codes. Try again in a few minutes.');
  const wanted = normalizeCode(code);
  const result = transaction((db) => {
    const row = CODE.test(wanted) ? db.prepare('SELECT * FROM voucher_codes WHERE guild_id = ? AND code = ?').get(guildId, wanted) : null;
    if (!row || !row.active) return { fail: 'That code is not valid.' };
    if (row.expires_at && Number(row.expires_at) <= now) return { fail: 'That code has expired.' };
    if (Number(row.used_count) >= Number(row.max_uses)) return { fail: 'That code has been used up.' };
    const mine = db.prepare('SELECT COUNT(*) AS n FROM voucher_redemptions WHERE voucher_id = ? AND user_id = ?').get(row.id, userId).n;
    if (mine >= Number(row.per_user)) return { fail: 'You already used that code.' };
    db.prepare('UPDATE voucher_codes SET used_count = used_count + 1 WHERE id = ?').run(row.id);
    db.prepare('INSERT INTO voucher_redemptions (voucher_id, guild_id, user_id, redeemed_at) VALUES (?, ?, ?, ?)').run(row.id, guildId, userId, now);
    let credited = 0;
    if (Number(row.coins) > 0) credited = credit({ guildId, userId, amount: Number(row.coins), kind: 'voucher_code', respectCap: false, metadata: { voucher: row.id } }).credited;
    return { ok: true, coins: credited, roleId: row.role_id || null, kit: row.kit || null, code: row.code };
  });
  if (result.fail) {
    attempts.set(key, [...recent, now]);
    throw new ValidationError(result.fail);
  }
  return result;
}
