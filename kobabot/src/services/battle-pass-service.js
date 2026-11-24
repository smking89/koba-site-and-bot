import { getGuildSettings, saveGuildSettings } from '../db/repositories/guilds.js';
import { getOrCreateAccount } from '../db/repositories/players.js';
import { getLink, getLinkByKobaId } from '../db/repositories/links.js';
import { listItems } from '../db/repositories/inventory.js';
import {
  claimedSet,
  dropClaimCount,
  ensureProgress,
  hasDropClaim,
  listProgress,
  recordClaim,
  recordDropClaim,
} from '../db/repositories/battlepass.js';
import { balances, credit } from './economy-service.js';
import { provideKit } from './kit-service.js';
import { queueClaim } from './inventory-claims.js';
import { runtime } from '../core/runtime.js';
import { ValidationError } from '../core/errors.js';
import { CLAN_RANK_TEMPLATES } from '../config/clan-ranks.js';
import {
  BATTLE_PASS_DROP_MODES,
  BATTLE_PASS_MAX_RANKS,
  BATTLE_PASS_MODES,
  BATTLE_PASS_POOL_MODES,
  defaultBattlePassRanks,
  normalizeRequirements,
  normalizeRewards,
  rewardLabel,
  requirementLabel,
} from '../config/battle-pass.js';

const SLUG = /^[a-z0-9][a-z0-9-]{0,31}$/;
const ROLE = /^\d{17,20}$/;
const ICON = /^rank-[1-6]-(0[1-9]|1[0-9]|2[0-5])$/;

const asNumber = (value, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};

function normalizeRank(entry, index, xpPerTier) {
  const position = index + 1;
  const fallback = defaultBattlePassRanks(xpPerTier)[index] ?? null;
  const name = String(entry?.name ?? fallback?.name ?? `Rank ${position}`).trim().slice(0, 40) || `Rank ${position}`;
  const icon = ICON.test(String(entry?.icon ?? '')) ? String(entry.icon) : fallback?.icon ?? `rank-2-${String(position).padStart(2, '0')}`;
  return {
    position,
    name,
    icon,
    xp: Math.max(0, Math.round(asNumber(entry?.xp, fallback?.xp ?? position * xpPerTier))),
    vipOnly: Boolean(entry?.vipOnly),
    freeMode: BATTLE_PASS_MODES.includes(entry?.freeMode) ? entry.freeMode : 'fixed',
    freePoolId: entry?.freePoolId ? String(entry.freePoolId).slice(0, 32) : null,
    freeRewards: normalizeRewards(entry?.freeRewards),
    vipMode: BATTLE_PASS_MODES.includes(entry?.vipMode) ? entry.vipMode : 'fixed',
    vipPoolId: entry?.vipPoolId ? String(entry.vipPoolId).slice(0, 32) : null,
    vipRewards: normalizeRewards(entry?.vipRewards),
    requirements: normalizeRequirements(entry?.requirements),
  };
}

function normalizePool(entry, index) {
  const id = SLUG.test(String(entry?.id ?? '')) ? String(entry.id) : `pool-${index + 1}`;
  return {
    id,
    name: String(entry?.name ?? `Reward pool ${index + 1}`).trim().slice(0, 40) || `Reward pool ${index + 1}`,
    mode: BATTLE_PASS_POOL_MODES.includes(entry?.mode) ? entry.mode : 'random',
    allRanks: Boolean(entry?.allRanks),
    ranks: Array.isArray(entry?.ranks)
      ? [...new Set(entry.ranks.map((value) => Math.min(BATTLE_PASS_MAX_RANKS, Math.max(1, Math.trunc(Number(value) || 0)))).filter(Boolean))].sort((a, b) => a - b)
      : [],
    rewards: normalizeRewards(entry?.rewards),
  };
}

function normalizeDrop(entry, index) {
  const startsAt = Math.max(0, asNumber(entry?.startsAt, 0));
  const endsAt = entry?.endsAt ? Math.max(startsAt, asNumber(entry.endsAt, 0)) : null;
  const mode = BATTLE_PASS_DROP_MODES.includes(entry?.mode) ? entry.mode : 'drop';
  const requestedMax = Math.min(10_000, Math.trunc(asNumber(entry?.maxClaims, 0)));
  return {
    id: SLUG.test(String(entry?.id ?? '')) ? String(entry.id) : `drop-${index + 1}`,
    name: String(entry?.name ?? `Drop ${index + 1}`).trim().slice(0, 40) || `Drop ${index + 1}`,
    enabled: entry?.enabled !== false,
    startsAt,
    endsAt,
    onlineOnly: entry?.onlineOnly !== false,
    mode,
    maxClaims: requestedMax > 0 ? requestedMax : mode === 'prize' ? 1 : 10_000,
    poolId: entry?.poolId ? String(entry.poolId).slice(0, 32) : null,
    rewards: normalizeRewards(entry?.rewards),
  };
}

/** The effective battle pass model, including guilds that predate the rank ladder. */
export function battlePassConfig(settings = getGuildSettings(null), xpPerTier = null) {
  const step = Math.max(10, asNumber(xpPerTier ?? settings?.battlePass?.xpPerTier, 1000));
  const rawRanks = Array.isArray(settings?.battlePass?.ranks) ? settings.battlePass.ranks : [];
  const legacyRewards = Array.isArray(settings?.battlePass?.rewards) ? settings.battlePass.rewards : [];
  const base = rawRanks.length ? rawRanks : defaultBattlePassRanks(step);

  const ranks = base.slice(0, BATTLE_PASS_MAX_RANKS).map((entry, index) => {
    const rank = normalizeRank(entry, index, step);
    // A guild that only has the old `rewards: [{ tier, coins }]` still sees those
    // coins on its matching free rank. Explicit rank rewards always win.
    if (!rank.freeRewards.length) {
      const legacy = legacyRewards.find((reward) => Number(reward.tier) === rank.position);
      if (legacy && Number(legacy.coins) > 0) {
        rank.freeRewards = [{ type: 'coins', amount: Math.trunc(Number(legacy.coins)), currency: settings?.economy?.currency ?? 'coins', minted: false }];
      }
    }
    return rank;
  });

  return {
    enabled: settings?.battlePass?.enabled !== false,
    xpPerTier: step,
    vipRoleId: ROLE.test(String(settings?.battlePass?.vipRoleId ?? '')) ? String(settings.battlePass.vipRoleId) : null,
    ranks,
    pools: (Array.isArray(settings?.battlePass?.pools) ? settings.battlePass.pools : []).slice(0, 20).map(normalizePool),
    drops: (Array.isArray(settings?.battlePass?.drops) ? settings.battlePass.drops : []).slice(0, 30).map(normalizeDrop),
  };
}

export function rankForXp(ranks, xp) {
  const value = Math.max(0, asNumber(xp, 0));
  return [...ranks].reverse().find((rank) => value >= rank.xp) ?? null;
}

export function tierForXp(ranks, xp) {
  const value = Math.max(0, asNumber(xp, 0));
  return ranks.filter((rank) => value >= rank.xp).length;
}

function findPool(pools, poolId, position, track) {
  const explicit = poolId ? pools.find((pool) => pool.id === poolId) : null;
  if (explicit) return explicit;
  return pools.find((pool) => pool.allRanks) ?? pools.find((pool) => pool.ranks.includes(position)) ?? null;
}

function chooseRewards({ rank, track, pools, random = Math.random }) {
  const mode = track === 'vip' ? rank.vipMode : rank.freeMode;
  const own = track === 'vip' ? rank.vipRewards : rank.freeRewards;
  const pool = mode === 'pool' ? findPool(pools, track === 'vip' ? rank.vipPoolId : rank.freePoolId, rank.position, track) : null;
  const rewards = pool?.rewards?.length ? pool.rewards : own;
  if (!rewards.length) return [];
  const poolMode = pool?.mode ?? mode;
  if (poolMode === 'all' || mode === 'fixed') return rewards;
  return [rewards[Math.min(rewards.length - 1, Math.floor(random() * rewards.length))]];
}

function hasKit(guildId, userId, name) {
  const wanted = String(name).toLowerCase();
  return listItems(guildId, userId).some((row) => {
    const key = String(row.item_key ?? '').toLowerCase();
    return key === `claim:kit:${wanted}` || key === `kit:${wanted}` || (key.includes('kit') && key.endsWith(wanted));
  });
}

function hasItem(guildId, userId, name) {
  const wanted = String(name).toLowerCase();
  return listItems(guildId, userId).some((row) => {
    const key = String(row.item_key ?? '').toLowerCase();
    return key === `claim:item:${wanted}` || key === `item:${wanted}` || key.endsWith(`:${wanted}`);
  });
}

export function checkRequirements({ guildId, userId, requirements = [], member = null, account = null }) {
  for (const requirement of requirements) {
    if (requirement.type === 'currency') {
      const wallet = balances(guildId, userId);
      if (wallet.total < requirement.amount) {
        return { ok: false, reason: `Needs ${requirementLabel(requirement, wallet.currency)} in the bank or wallet.` };
      }
    }
    if (requirement.type === 'level') {
      const row = account ?? getOrCreateAccount(guildId, userId);
      if (Number(row.level ?? 1) < requirement.amount) return { ok: false, reason: `Needs level ${requirement.amount}.` };
    }
    if (requirement.type === 'role') {
      if (!member?.roles?.cache?.has?.(requirement.roleId)) return { ok: false, reason: 'Needs the required Discord role.' };
    }
    if (requirement.type === 'kit' && !hasKit(guildId, userId, requirement.name)) {
      return { ok: false, reason: `Needs the ${requirement.name} kit.` };
    }
    if (requirement.type === 'item' && !hasItem(guildId, userId, requirement.name)) {
      return { ok: false, reason: `Needs ${requirement.name}.` };
    }
  }
  return { ok: true };
}

export function isVipEligible({ pass, member, settings }) {
  if (Boolean(pass?.premium)) return true;
  const roleId = settings?.battlePass?.vipRoleId || null;
  return Boolean(roleId && member?.roles?.cache?.has?.(roleId));
}

function connectionFor(guildId) {
  return runtime.rconManager?.connectionFor(guildId) ?? null;
}

export function isLinkedOnline(guildId, userId) {
  const link = getLink(guildId, userId);
  if (!link?.gamertag) return false;
  const gamertag = String(link.gamertag).toLowerCase();
  for (const connection of runtime.rconManager?.connectionsFor(guildId) ?? []) {
    if (runtime.rconManager?.online?.get?.(connection.serverId)?.has?.(gamertag)) return true;
  }
  return false;
}

async function deliverReward({ guild, guildId, userId, member, reward, currency }) {
  if (reward.type === 'coins') {
    const { credited } = credit({
      guildId,
      userId,
      amount: reward.amount,
      kind: reward.minted ? 'battlepass_mint' : 'battlepass_claim',
      respectCap: false,
    });
    return `${credited.toLocaleString('en-US')} ${reward.currency || currency}`;
  }

  if (reward.type === 'kit') {
    const link = getLink(guildId, userId);
    const result = await provideKit({
      guildId,
      userId,
      kit: { name: reward.name, price: 0 },
      gamertag: link?.gamertag ?? null,
    });
    return result.delivered ? `Kit ${reward.name} delivered` : `Kit ${reward.name} queued`;
  }

  if (reward.type === 'item') {
    queueClaim({ guildId, userId, type: 'item', name: reward.name, quantity: reward.quantity ?? 1, source: 'battlepass' });
    return `${reward.quantity ?? 1}x ${reward.name} queued`;
  }

  if (reward.type === 'role') {
    if (!member) throw new ValidationError('That reward needs a Discord member, but this account is not a member of the server.');
    if (!member.roles.cache.has(reward.roleId)) await member.roles.add(reward.roleId);
    return `Role <@&${reward.roleId}>`;
  }

  if (reward.type === 'command') {
    const connection = connectionFor(guildId);
    const link = getLink(guildId, userId);
    if (!connection || !link?.gamertag) throw new ValidationError('That reward needs a linked gamertag and a connected server.');
    const command = String(reward.command)
      .replaceAll('{user}', link.gamertag)
      .replaceAll('{steamid}', link.gamertag)
      .replaceAll('{guild}', guildId);
    await connection.send(command);
    return 'Server command sent';
  }

  throw new ValidationError('Unknown battle pass reward.');
}

/**
 * Claims every unlocked rank on both eligible tracks. Requirements are checked
 * per rank; blocked ranks are reported and left claimable. The claim is only
 * recorded after all of that rank's rewards were delivered or queued.
 */
export async function claimBattlePass({ guildId, userId, member = null, settings = null }) {
  const config = battlePassConfig(settings ?? getGuildSettings(guildId));
  if (!config.enabled) throw new ValidationError('The battle pass is turned off on this server.');
  if (!config.ranks.length) throw new ValidationError('The server owner has not configured any battle pass ranks yet.');

  const progress = ensureProgress(guildId, userId);
  const claimed = claimedSet(progress);
  const account = getOrCreateAccount(guildId, userId);
  const vip = isVipEligible({ pass: progress, member, settings: { battlePass: { vipRoleId: config.vipRoleId } } });
  const unlocked = config.ranks.filter((rank) => Number(progress.xp) >= rank.xp);
  const delivered = [];
  const skipped = [];
  let coins = 0;

  for (const rank of unlocked) {
    for (const track of ['free', 'vip']) {
      if (track === 'free' && rank.vipOnly) continue;
      const legacyFree = track === 'free' && claimed.has(String(rank.position));
      const key = `${rank.position}:${track}`;
      if (claimed.has(key) || legacyFree) continue;
      if (track === 'vip' && !vip) {
        if (rank.vipRewards.length) skipped.push(`Rank ${rank.position} VIP: VIP role or premium pass required.`);
        continue;
      }
      const requirement = checkRequirements({ guildId, userId, requirements: rank.requirements, member, account });
      if (!requirement.ok) {
        skipped.push(`Rank ${rank.position} ${track}: ${requirement.reason}`);
        continue;
      }
      const rewards = chooseRewards({ rank, track, pools: config.pools });
      if (!rewards.length) continue;

      const parts = [];
      try {
        // Currency goes last so a role or delivery failure cannot leave a rank
        // half-paid and endlessly re-claimable for its coins.
        for (const reward of [...rewards].sort((a, b) => (a.type === 'coins' ? 1 : 0) - (b.type === 'coins' ? 1 : 0))) {
          const label = await deliverReward({
            guild: null,
            guildId,
            userId,
            member,
            reward,
            currency: balances(guildId, userId).currency,
          });
          if (reward.type === 'coins') coins += reward.amount;
          parts.push(label);
        }
      } catch (error) {
        // Keep whatever was actually delivered from being claimable twice. If
        // nothing was delivered, leave the rank open so it can be retried.
        if (parts.length) {
          recordClaim(guildId, userId, key);
          claimed.add(key);
        }
        skipped.push(`Rank ${rank.position} ${track}: ${error?.message ?? 'reward delivery failed'}`);
        continue;
      }

      recordClaim(guildId, userId, key);
      claimed.add(key);
      delivered.push({ position: rank.position, name: rank.name, track, rewards: parts });
    }
  }

  return {
    tier: tierForXp(config.ranks, progress.xp),
    totalRanks: config.ranks.length,
    xp: Number(progress.xp) || 0,
    claimed: delivered,
    skipped,
    coins,
  };
}

function dropWindow(drop, now = Date.now()) {
  if (drop.enabled === false) return 'disabled';
  if (Number(drop.startsAt) > now) return 'scheduled';
  if (drop.endsAt && Number(drop.endsAt) <= now) return 'ended';
  return 'live';
}

function dropView(drop, guildId, now = Date.now()) {
  const status = dropWindow(drop, now);
  return {
    ...drop,
    status,
    claims: dropClaimCount(guildId, drop.id),
    opensAt: drop.startsAt || null,
    closesAt: drop.endsAt || null,
  };
}

export function availableDrops({ guildId, userId = null, onlineOnly = false, settings = null, now = Date.now() }) {
  const config = battlePassConfig(settings ?? getGuildSettings(guildId));
  if (!config.enabled) return [];
  return config.drops
    .filter((drop) => dropWindow(drop, now) === 'live')
    .filter((drop) => !onlineOnly || !drop.onlineOnly || (userId ? isLinkedOnline(guildId, userId) : false))
    .filter((drop) => !userId || !hasDropClaim(guildId, drop.id, userId))
    .map((drop) => dropView(drop, guildId, now));
}

export async function claimDrop({ guildId, userId, dropId, member = null, settings = null }) {
  const config = battlePassConfig(settings ?? getGuildSettings(guildId));
  if (!config.enabled) throw new ValidationError('The battle pass is turned off on this server.');
  const drop = config.drops.find((entry) => entry.id === String(dropId));
  if (!drop) throw new ValidationError('That drop does not exist.');
  const status = dropWindow(drop);
  if (status === 'scheduled') throw new ValidationError('That drop has not started yet.');
  if (status === 'ended') throw new ValidationError('That drop has already ended.');
  if (status === 'disabled') throw new ValidationError('That drop is turned off.');
  if (drop.onlineOnly && !isLinkedOnline(guildId, userId)) {
    throw new ValidationError('You must be linked and online in game to claim this drop.');
  }
  if (hasDropClaim(guildId, drop.id, userId)) throw new ValidationError('You already claimed that drop.');
  if (drop.mode === 'prize' && dropClaimCount(guildId, drop.id) >= 1) {
    throw new ValidationError('That prize drop has already been won.');
  }
  if (dropClaimCount(guildId, drop.id) >= drop.maxClaims) throw new ValidationError('That drop has no claims left.');

  const pool = drop.poolId ? config.pools.find((entry) => entry.id === drop.poolId) : null;
  const rewards = pool?.rewards?.length ? pool.rewards : drop.rewards;
  const chosen = drop.mode === 'prize' || pool?.mode === 'random'
    ? [rewards[Math.floor(Math.random() * Math.max(1, rewards.length))]].filter(Boolean)
    : rewards;
  if (!chosen.length) throw new ValidationError('That drop has no rewards configured.');

  const delivered = [];
  try {
    for (const reward of [...chosen].sort((a, b) => (a.type === 'coins' ? 1 : 0) - (b.type === 'coins' ? 1 : 0))) {
      delivered.push(
        await deliverReward({
          guild: null,
          guildId,
          userId,
          member,
          reward,
          currency: balances(guildId, userId).currency,
        }),
      );
    }
  } catch (error) {
    if (delivered.length) recordDropClaim({ guildId, dropId: drop.id, userId, reward: chosen });
    throw error;
  }
  if (!recordDropClaim({ guildId, dropId: drop.id, userId, reward: chosen })) {
    throw new ValidationError('You already claimed that drop.');
  }
  return { drop: drop.name, rewards: delivered };
}

function claimStats(guildId) {
  const rows = listProgress(guildId);
  let total = 0;
  let free = 0;
  let vip = 0;
  for (const row of rows) {
    for (const key of claimedSet(row)) {
      total += 1;
      if (String(key).endsWith(':vip')) vip += 1;
      else free += 1;
    }
  }
  return { participants: rows.length, total, free, vip };
}

export function playerPassView({ guild, user, member = null }) {
  const guildId = guild.id ?? guild;
  const settings = getGuildSettings(guildId);
  const config = battlePassConfig(settings);
  const progress = ensureProgress(guildId, user);
  const claimed = claimedSet(progress);
  const tier = tierForXp(config.ranks, progress.xp);
  const rank = rankForXp(config.ranks, progress.xp);
  const next = config.ranks.find((entry) => Number(entry.xp) > Number(progress.xp)) ?? null;
  const vip = isVipEligible({ pass: progress, member, settings });
  const currency = balances(guildId, user).currency;

  return {
    enabled: config.enabled,
    xp: Number(progress.xp) || 0,
    tier,
    totalRanks: config.ranks.length,
    rank: rank ? { position: rank.position, name: rank.name } : null,
    next: next ? { position: next.position, name: next.name, xp: next.xp } : null,
    premium: Boolean(progress.premium),
    vip,
    vipRoleId: config.vipRoleId,
    currency,
    ranks: config.ranks.map((entry) => ({
      position: entry.position,
      name: entry.name,
      icon: entry.icon,
      xp: entry.xp,
      vipOnly: entry.vipOnly,
      unlocked: Number(progress.xp) >= entry.xp,
      claimedFree: claimed.has(`${entry.position}:free`) || claimed.has(String(entry.position)),
      claimedVip: claimed.has(`${entry.position}:vip`),
      freeMode: entry.freeMode,
      vipMode: entry.vipMode,
      freeLabels: entry.freeRewards.map((reward) => rewardLabel(reward, currency)),
      vipLabels: entry.vipRewards.map((reward) => rewardLabel(reward, currency)),
      requirementLabels: entry.requirements.map((requirement) => requirementLabel(requirement, currency)),
    })),
    drops: availableDrops({ guildId, userId: user, settings }).map((drop) => ({
      ...drop,
      canClaim: !drop.onlineOnly || isLinkedOnline(guildId, user),
      rewardLabels: (drop.rewards ?? []).map((reward) => rewardLabel(reward, currency)),
    })),
  };
}

export function adminBattlePassView(guild) {
  const settings = getGuildSettings(guild.id);
  const config = battlePassConfig(settings);
  return {
    enabled: config.enabled,
    xpPerTier: config.xpPerTier,
    vipRoleId: config.vipRoleId,
    currency: settings.economy?.currency ?? 'coins',
    ranks: config.ranks,
    pools: config.pools,
    drops: config.drops.map((drop) => dropView(drop, guild.id)),
    stats: claimStats(guild.id),
    kits: (settings.misc?.kits ?? []).map((kit) => kit.name),
    roles: [...(guild.roles?.cache?.values?.() ?? [])]
      .filter((role) => !role.managed && role.name !== '@everyone')
      .map((role) => ({ id: role.id, name: role.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    templates: CLAN_RANK_TEMPLATES.map((template) => ({
      id: template.id,
      name: template.name,
      theme: template.theme,
      style: template.style,
      ranks: template.ranks,
    })),
  };
}

export function saveBattlePassConfig(guild, body, { actorId = null } = {}) {
  const settings = getGuildSettings(guild.id);
  const step = Math.max(10, Math.min(100_000, Math.trunc(asNumber(body?.xpPerTier, settings.battlePass?.xpPerTier ?? 1000))));
  const inputRanks = Array.isArray(body?.ranks) ? body.ranks : null;
  if (!inputRanks?.length) throw new ValidationError('Add at least one battle pass rank.');

  const ranks = inputRanks.slice(0, BATTLE_PASS_MAX_RANKS).map((entry, index) => {
    const rank = normalizeRank(entry, index, step);
    if (!ICON.test(rank.icon)) throw new ValidationError(`Rank ${index + 1} has an invalid badge. Use a built-in rank badge from 1 to 25.`);
    if (!rank.name.trim()) throw new ValidationError(`Rank ${index + 1} needs a name.`);
    return rank;
  });

  const pools = (Array.isArray(body?.pools) ? body.pools : []).slice(0, 20).map(normalizePool);
  const poolIds = new Set(pools.map((pool) => pool.id));
  if (poolIds.size !== pools.length) throw new ValidationError('Reward pool IDs must be unique.');
  for (const rank of ranks) {
    if (rank.freePoolId && !poolIds.has(rank.freePoolId)) throw new ValidationError(`Rank ${rank.position} references a missing free reward pool.`);
    if (rank.vipPoolId && !poolIds.has(rank.vipPoolId)) throw new ValidationError(`Rank ${rank.position} references a missing VIP reward pool.`);
  }

  const drops = (Array.isArray(body?.drops) ? body.drops : []).slice(0, 30).map(normalizeDrop);
  if (new Set(drops.map((drop) => drop.id)).size !== drops.length) throw new ValidationError('Drop IDs must be unique.');
  for (const drop of drops) {
    if (drop.poolId && !poolIds.has(drop.poolId)) throw new ValidationError(`Drop "${drop.name}" references a missing reward pool.`);
    if (!drop.startsAt) throw new ValidationError(`Drop "${drop.name}" needs a start time.`);
  }

  const vipRoleId = body?.vipRoleId == null || body.vipRoleId === '' ? null : String(body.vipRoleId).trim();
  if (vipRoleId && !ROLE.test(vipRoleId)) throw new ValidationError('The VIP role must be a Discord role ID.');

  saveGuildSettings(
    guild.id,
    {
      battlePass: {
        ...settings.battlePass,
        enabled: body?.enabled === undefined ? settings.battlePass?.enabled !== false : Boolean(body.enabled),
        tiers: ranks.length,
        xpPerTier: step,
        vipRoleId,
        ranks,
        pools,
        drops,
      },
    },
    { actorId },
  );
  return adminBattlePassView(guild);
}

/** The website player dashboard identifies players by KOBAid, never by a client-supplied Discord id. */
export async function passForKobaId(guild, kobaId) {
  const link = getLinkByKobaId(guild.id, String(kobaId ?? ''));
  if (!link) throw new ValidationError('That KOBAid is not linked on this server.');
  const member = guild.members?.fetch ? await guild.members.fetch(String(link.user_id)).catch(() => null) : null;
  return { user: link.user_id, gamertag: link.gamertag, ...playerPassView({ guild, user: link.user_id, member }) };
}

export async function claimPassForKobaId(guild, kobaId, { dropId = null } = {}) {
  const link = getLinkByKobaId(guild.id, String(kobaId ?? ''));
  if (!link) throw new ValidationError('That KOBAid is not linked on this server.');
  const member = guild.members?.fetch ? await guild.members.fetch(String(link.user_id)).catch(() => null) : null;
  if (dropId) return claimDrop({ guildId: guild.id, userId: link.user_id, dropId, member });
  return claimBattlePass({ guildId: guild.id, userId: link.user_id, member });
}

