import { getDb } from '../db/index.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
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

export async function economyRoute({ guild, method, area, itemId, action, body }) {
  if (area === 'economy' && method === 'GET') return economyOverview(guild);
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
