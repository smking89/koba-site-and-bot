import { getDb } from '../db/index.js';
import { getGuild, getGuildSettings } from '../db/repositories/guilds.js';
import { getProgress } from '../db/repositories/battlepass.js';
import { totalBounty } from '../db/repositories/bounties.js';
import { getTeamForUser } from '../db/repositories/teams.js';
import { ValidationError } from '../core/errors.js';
import { runtime } from '../core/runtime.js';
import { provideKit } from './kit-service.js';
import { balances, claimDaily } from './economy-service.js';
import { summary } from './progression-service.js';
import { battlePassConfig, rankForXp } from './battle-pass-service.js';

/**
 * What the koba.games player dashboard shows about one player: every Discord server whose bot the player linked
 * with their KOBAid. The site never sends a Discord id; the KOBAid, verified when the player ran /link, is the key.
 */
const KOBA_ID = /^[A-Za-z0-9_-]{4,40}$/;
const DAY_MS = 86_400_000;

export function assertKobaId(value) {
  const id = String(value ?? '').trim();
  if (!KOBA_ID.test(id)) throw new ValidationError('That KOBAid is not valid.');
  return id;
}

// One row per guild: a player may have both consoles linked, but the dashboard
// server list should show that server once (using the newest verified console).
const linksFor = (kobaId) =>
  getDb()
    .prepare(
      `SELECT l.* FROM player_links l
       WHERE l.koba_id = ?
         AND l.rowid = (
           SELECT x.rowid FROM player_links x
           WHERE x.guild_id = l.guild_id AND x.koba_id = l.koba_id
           ORDER BY x.verified_at DESC, x.rowid DESC LIMIT 1
         )
       ORDER BY l.verified_at DESC`,
    )
    .all(kobaId);

function serverView(link) {
  const guildId = link.guild_id;
  const userId = link.user_id;
  const guild = getGuild(guildId);
  const settings = getGuildSettings(guildId);
  const wallet = balances(guildId, userId);
  const progress = summary(guildId, userId);
  const account = progress.account;
  const pass = getProgress(guildId, userId);
  const passConfig = battlePassConfig(settings);
  const passRank = rankForXp(passConfig.ranks, pass?.xp ?? 0);
  const last = account.last_daily ? Number(account.last_daily) : 0;
  const streakOn = settings.streak?.enabled !== false;
  const kills = Number(account.kills) || 0;
  const deaths = Number(account.deaths) || 0;
  const claimed = (() => { try { return JSON.parse(pass?.claimed || '[]'); } catch { return []; } })();
  const team = getTeamForUser(guildId, userId);
  const tier = Number(pass?.tier) || 0;
  return {
    guildId,
    guildName: guild?.name || 'Discord server',
    gamertag: link.gamertag,
    platform: link.platform,
    currency: wallet.currency,
    wallet: wallet.wallet,
    bank: wallet.bank,
    level: progress.level,
    xpIntoLevel: progress.intoLevel,
    xpNeeded: progress.needed,
    prestige: Number(account.prestige) || 0,
    kobaScore: Number(account.astro_score) || 0,
    levelRank: progress.rank,
    walletRank: progress.walletRank,
    kills,
    deaths,
    kd: deaths > 0 ? Math.round((kills / deaths) * 100) / 100 : kills,
    playtimeHours: Math.round(((Number(account.playtime_seconds) || 0) / 3600) * 10) / 10,
    streak: Number(account.streak) || 0,
    streakEnabled: streakOn,
    canClaim: streakOn && (!last || Date.now() - last >= DAY_MS),
    nextClaimAt: last && Date.now() - last < DAY_MS ? last + DAY_MS : null,
    battlePass: settings.battlePass?.enabled === false ? null : {
      tier,
      tiers: progress.passTiers,
      rank: passRank ? { position: passRank.position, name: passRank.name } : null,
      premium: Boolean(pass?.premium),
      xp: Number(pass?.xp) || 0,
      xpPerTier: progress.xpPerTier,
      unclaimed: Math.max(0, tier - claimed.length),
    },
    bountyOnMe: totalBounty(guildId, userId),
    team: team ? { name: team.name, tag: team.tag } : null,
  };
}

/** All the servers this KOBAid is linked in. An empty list means the player has not run /link yet. */
export function playerServers(kobaIdInput) {
  const kobaId = assertKobaId(kobaIdInput);
  return { kobaId, servers: linksFor(kobaId).map(serverView) };
}

/** Claims the daily streak reward in one of the player's servers. The server must be one linked to this KOBAid. */
export async function claimDailyForPlayer(kobaIdInput, guildIdInput) {
  const kobaId = assertKobaId(kobaIdInput);
  const guildId = String(guildIdInput ?? '');
  const link = linksFor(kobaId).find((row) => row.guild_id === guildId);
  if (!link) throw new ValidationError('That server is not linked to your KOBAid.');
  const result = claimDaily(guildId, link.user_id);
  if (result.disabled) throw new ValidationError('Daily rewards are turned off on that server.');
  if (result.blocked === 'level') throw new ValidationError(`You need level ${result.minLevel} to claim daily rewards on that server.`);
  if (result.blocked === 'role') throw new ValidationError('You need a role on that server to claim daily rewards.');
  if (!result.claimed) return { claimed: false, nextAt: result.nextAt ?? null, streak: result.streak };
  // The same extras the Discord claim button gives: the day's role and kit, when the server set them up.
  const extras = [];
  if (result.roleId) {
    try {
      const member = await runtime.client?.guilds?.cache?.get(guildId)?.members?.fetch?.(link.user_id);
      if (member && !member.roles.cache.has(result.roleId)) await member.roles.add(result.roleId);
      if (member) extras.push('role');
    } catch { /* the coins were paid; a missing role permission must not undo them */ }
  }
  if (result.kit) {
    try {
      await provideKit({ guildId, userId: link.user_id, kit: { name: result.kit, price: 0 }, gamertag: link.gamertag });
      extras.push(`kit ${result.kit}`);
    } catch { extras.push(`kit ${result.kit} queued`); }
  }
  return { claimed: true, amount: result.amount, streak: result.streak, day: result.day, label: result.label, bonusXp: result.bonusXp, nextAt: result.nextAt, extras };
}
