import { CLAN_RANK_TEMPLATES } from './clan-ranks.js';

/**
 * Battle pass ranks reuse the clan ladder's six built-in badge packs and 25
 * slots. Unlike clan ranks, every slot carries its own XP gate and two reward
 * tracks (regular + VIP), so the dashboard and KOBAbot edit one shared model.
 *
 * A reward is one of:
 *   { type: 'coins', amount, currency, minted }
 *   { type: 'kit', name }
 *   { type: 'item', name, quantity }
 *   { type: 'role', roleId }
 *   { type: 'command', command }   (RCON command, {user} is the gamertag)
 *
 * A requirement is checked, never consumed:
 *   { type: 'currency', amount }
 *   { type: 'kit', name }          (pending/owned kit)
 *   { type: 'item', name }
 *   { type: 'role', roleId }
 *   { type: 'level', amount }
 *
 * `freeMode` / `vipMode`:
 *   fixed  - deliver every reward on that track
 *   random - deliver one random reward from that track's own list
 *   pool   - use `freePoolId` / `vipPoolId`, or a pool that targets this rank
 */

export const BATTLE_PASS_MAX_RANKS = 25;
export const BATTLE_PASS_MODES = Object.freeze(['fixed', 'random', 'pool']);
export const BATTLE_PASS_POOL_MODES = Object.freeze(['random', 'all']);
export const BATTLE_PASS_DROP_MODES = Object.freeze(['drop', 'prize']);

const TEMPLATE = CLAN_RANK_TEMPLATES[0];
const FREE_PER_RANK = 250;
const VIP_PER_RANK = 500;

export function defaultBattlePassRanks(xpPerTier = 1000) {
  const step = Math.max(10, Number(xpPerTier) || 1000);
  return TEMPLATE.ranks.map((name, index) => {
    const position = index + 1;
    return {
      position,
      name,
      icon: `rank-${TEMPLATE.style}-${String(position).padStart(2, '0')}`,
      xp: step * position,
      vipOnly: false,
      freeMode: 'fixed',
      freePoolId: null,
      freeRewards: [
        {
          type: 'coins',
          amount: FREE_PER_RANK * position,
          currency: 'coins',
          minted: false,
        },
      ],
      vipMode: 'fixed',
      vipPoolId: null,
      vipRewards: [
        {
          type: 'coins',
          amount: VIP_PER_RANK * position,
          currency: 'coins',
          minted: false,
        },
      ],
      requirements: [],
    };
  });
}

export function emptyBattlePassRank(position, xpPerTier = 1000) {
  const step = Math.max(10, Number(xpPerTier) || 1000);
  const value = Math.min(BATTLE_PASS_MAX_RANKS, Math.max(1, Math.trunc(Number(position) || 1)));
  return {
    position: value,
    name: `Rank ${value}`,
    icon: `rank-${TEMPLATE.style}-${String(value).padStart(2, '0')}`,
    xp: step * value,
    vipOnly: false,
    freeMode: 'fixed',
    freePoolId: null,
    freeRewards: [],
    vipMode: 'fixed',
    vipPoolId: null,
    vipRewards: [],
    requirements: [],
  };
}

export function normalizeReward(input) {
  const type = String(input?.type ?? '').toLowerCase();
  if (type === 'coins') {
    const amount = Math.max(0, Math.trunc(Number(input.amount) || 0));
    if (!amount) return null;
    return {
      type: 'coins',
      amount,
      currency: String(input.currency ?? 'coins').trim().slice(0, 24) || 'coins',
      minted: Boolean(input.minted),
    };
  }
  if (type === 'kit' || type === 'item' || type === 'command') {
    const name = String(input.name ?? input.command ?? '').trim().slice(0, 120);
    if (!name) return null;
    return type === 'command'
      ? { type, command: name }
      : { type, name, quantity: Math.max(1, Math.min(999, Math.trunc(Number(input.quantity) || 1))) };
  }
  if (type === 'role') {
    const roleId = String(input.roleId ?? input.name ?? '').trim();
    if (!/^\d{17,20}$/.test(roleId)) return null;
    return { type: 'role', roleId };
  }
  return null;
}

export function normalizeRewards(list) {
  return (Array.isArray(list) ? list : []).map(normalizeReward).filter(Boolean).slice(0, 20);
}

export function normalizeRequirement(input) {
  const type = String(input?.type ?? '').toLowerCase();
  if (type === 'currency' || type === 'level') {
    const amount = Math.max(0, Math.trunc(Number(input.amount) || 0));
    if (!amount) return null;
    return type === 'currency' ? { type, amount, currency: String(input.currency ?? 'coins').slice(0, 24) } : { type, amount };
  }
  if (type === 'kit' || type === 'item') {
    const name = String(input.name ?? '').trim().slice(0, 120);
    return name ? { type, name } : null;
  }
  if (type === 'role') {
    const roleId = String(input.roleId ?? input.name ?? '').trim();
    return /^\d{17,20}$/.test(roleId) ? { type, roleId } : null;
  }
  return null;
}

export function normalizeRequirements(list) {
  return (Array.isArray(list) ? list : []).map(normalizeRequirement).filter(Boolean).slice(0, 10);
}

export function rewardLabel(reward, currency = 'coins') {
  if (!reward) return 'No reward';
  if (reward.type === 'coins') return `${Number(reward.amount).toLocaleString('en-US')} ${reward.currency || currency}`;
  if (reward.type === 'role') return `Role ${reward.roleId}`;
  if (reward.type === 'item') return `${reward.quantity > 1 ? `${reward.quantity}x ` : ''}${reward.name}`;
  if (reward.type === 'command') return `Command ${reward.command}`;
  return `Kit ${reward.name}`;
}

export function requirementLabel(requirement, currency = 'coins') {
  if (requirement.type === 'currency') return `${Number(requirement.amount).toLocaleString('en-US')} ${requirement.currency || currency}`;
  if (requirement.type === 'level') return `Level ${requirement.amount}`;
  if (requirement.type === 'role') return `Role ${requirement.roleId}`;
  return `${requirement.type === 'kit' ? 'Kit' : 'Item'} ${requirement.name}`;
}
