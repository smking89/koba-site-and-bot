import { getDb } from '../db/index.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { getPath } from '../utils/object.js';
import { economyTotals, topPlayers } from '../db/repositories/players.js';
import { ValidationError } from '../core/errors.js';
import { economyScopeKey, economyScopeLabel } from './economy-service.js';
import { createVoucher, listVouchers, revokeVoucher } from './voucher-codes.js';

/** The economy overview and voucher codes for the site's Economy & vouchers page. */
const DAY = 86_400_000;
const KIND_LABEL = {
  daily_streak: 'Daily rewards', give: 'Staff grants', give_clan: 'Clan grants', burn: 'Staff removals', voucher_code: 'Voucher codes', kill: 'Kill rewards', playtime: 'Playtime',
  transfer_in: 'Transfers in', transfer_out: 'Transfers out', shop: 'Shop purchases', bounty: 'Bounties', game_win: 'Game wins', game_loss: 'Game losses',
};
const labelOf = (kind) => KIND_LABEL[kind] || String(kind).replace(/_/g, ' ');

async function nameOf(guild, userId) {
  const member = await guild.members.fetch(String(userId)).catch(() => null);
  return member?.displayName || null;
}

export async function economyOverview(guild) {
  const settings = getGuildSettings(guild.id);
  const scope = economyScopeKey(guild.id, settings);
  const totals = economyTotals(guild.id, scope);
  const top = topPlayers(guild.id, 'wallet', 8, scope);
  const since = Date.now() - 30 * DAY;
  const db = getDb();
  const flows = db.prepare('SELECT kind, SUM(CASE WHEN amount > 0 THEN amount ELSE 0 END) AS earned, SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END) AS spent, COUNT(*) AS n FROM transactions WHERE guild_id = ? AND created_at >= ? GROUP BY kind ORDER BY (earned + spent) DESC LIMIT 10').all(guild.id, since);
  const recent = db.prepare('SELECT user_id, kind, amount, created_at FROM transactions WHERE guild_id = ? ORDER BY id DESC LIMIT 12').all(guild.id);
  return {
    currency: settings.economy.currency, scope: settings.economy.scope ?? 'local', scopeLabel: economyScopeLabel(guild.id, settings), minted: Boolean(settings.economy.minted),
    walletCap: settings.economy.walletCap, bankCap: settings.economy.bankCap, transferFeePercent: settings.economy.transferFeePercent ?? 0, dailyBase: settings.economy.dailyStreakBase ?? 100,
    totals: { players: Number(totals.players), wallet: Number(totals.wallet), bank: Number(totals.bank), circulation: Number(totals.wallet) + Number(totals.bank) },
    top: await Promise.all(top.map(async (row) => ({ userId: row.user_id, name: await nameOf(guild, row.user_id), wallet: Number(row.wallet), bank: Number(row.bank), level: Number(row.level) }))),
    flows30d: flows.map((row) => ({ kind: row.kind, label: labelOf(row.kind), earned: Number(row.earned), spent: Number(row.spent), count: Number(row.n) })),
    recent: await Promise.all(recent.map(async (row) => ({ userId: row.user_id, name: await nameOf(guild, row.user_id), kind: row.kind, label: labelOf(row.kind), amount: Number(row.amount), at: Number(row.created_at) }))),
  };
}

/** What players earn and lose, set by each server owner. Paths are KOBAbot guild settings. */
export const RATE_FIELDS = [
  { path: 'misc.playtimeCoinsEnabled', label: 'Pay coins for time played', type: 'boolean' },
  { path: 'economy.playtimeReward', label: 'Coins per payout', type: 'number', min: 0, max: 100_000, group: 'playtime' },
  { path: 'economy.playtimeIntervalMinutes', label: 'Payout every (minutes)', type: 'number', min: 1, max: 1440, group: 'playtime' },
  { path: 'economy.boosterMultiplier', label: 'Nitro booster multiplier (×)', type: 'number', min: 1, max: 10, group: 'playtime' },
  { path: 'economy.killRewardPlayer', label: 'Coins per player kill', type: 'number', min: 0, max: 1_000_000, group: 'kills' },
  { path: 'economy.killRewardScientist', label: 'Coins per scientist kill', type: 'number', min: 0, max: 1_000_000, group: 'kills' },
  { path: 'economy.deathPenaltyPercent', label: 'Wallet lost on death (%)', type: 'number', min: 0, max: 100, group: 'kills' },
  { path: 'economy.dailyStreakBase', label: 'Daily reward base', type: 'number', min: 0, max: 1_000_000, group: 'other' },
  { path: 'economy.transferFeePercent', label: 'Transfer fee (%)', type: 'number', min: 0, max: 50, group: 'other' },
  { path: 'economy.bountyMinimum', label: 'Smallest bounty', type: 'number', min: 1, max: 1_000_000, group: 'other' },
];

export function ratesView(guildId) {
  const settings = getGuildSettings(guildId);
  return { currency: settings.economy.currency, fields: RATE_FIELDS.map((field) => ({ ...field, value: getPath(settings, field.path) ?? (field.type === 'boolean' ? false : field.min) })) };
}

/** Checks every value first, then saves them all, so one bad value changes nothing. */
export function saveRates(guildId, values, actorId) {
  const entries = Object.entries(values && typeof values === 'object' ? values : {});
  if (!entries.length) throw new ValidationError('Nothing to save.');
  const writes = entries.map(([path, raw]) => {
    const field = RATE_FIELDS.find((entry) => entry.path === path);
    if (!field) throw new ValidationError('Unknown setting.');
    if (field.type === 'boolean') return [path, raw === true || raw === 'true'];
    const n = Number(raw);
    if (!Number.isInteger(n) || n < field.min || n > field.max) throw new ValidationError(`${field.label} must be a whole number from ${field.min} to ${field.max}.`);
    return [path, n];
  });
  for (const [path, value] of writes) patchGuildSetting(guildId, path, value, { actorId });
  return { saved: writes.length, ...ratesView(guildId) };
}

export async function economyRoute({ guild, method, area, itemId, action, body }) {
  if (area === 'economy' && itemId === 'rates') {
    if (method === 'GET') return ratesView(guild.id);
    if (method === 'PUT') return saveRates(guild.id, body.values, `site:${String(body.actor || 'dashboard').slice(0, 60)}`);
  }
  if (area === 'economy' && method === 'GET' && !itemId) return economyOverview(guild);
  if (area === 'vouchers') {
    if (method === 'GET' && !itemId) return { vouchers: listVouchers(guild.id), currency: getGuildSettings(guild.id).economy.currency };
    if (method === 'POST' && !itemId) {
      const actor = `site:${String(body.actor || 'dashboard').slice(0, 60)}`;
      return { voucher: createVoucher({ guildId: guild.id, code: body.code, coins: body.coins, roleId: body.roleId, kit: body.kit, maxUses: body.maxUses ?? 1, perUser: body.perUser ?? 1, expiresAt: body.expiresAt ?? null, note: body.note, createdBy: actor }) };
    }
    if (method === 'POST' && itemId && action === 'revoke') return revokeVoucher(guild.id, itemId);
  }
  throw new ValidationError('That is not available.');
}
