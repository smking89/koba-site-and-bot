import { AttachmentBuilder, ButtonStyle } from 'discord.js';
import { renderDailyCalendar } from '../services/reward-image.js';
import { countDailyClaims, getOrCreateAccount } from '../db/repositories/players.js';
import { listItems } from '../db/repositories/inventory.js';
import { ensureProgress } from '../db/repositories/battlepass.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, navRow, row, stringSelect } from '../ui/components.js';
import { formatCoins, relativeTimestamp, truncate } from '../utils/format.js';
import { CRATE_ITEMS, VOUCHER_ITEMS, hasVoucher } from '../services/voucher-service.js';
import { CLAIM_MILESTONES, STREAK_REWARDS } from '../services/economy-service.js';
import { blockedMessage, claimStatus, pendingClaims } from '../services/inventory-claims.js';

const DAY_MS = 86_400_000;

const describeReward = (reward) =>
  [
    Number(reward?.coins) > 0 ? formatCoins(Number(reward.coins)) : null,
    reward?.kit ? `Kit: ${reward.kit}` : null,
    reward?.roleId ? 'role' : null,
  ]
    .filter(Boolean)
    .join(' · ') || 'nothing extra';

/**
 * Builds the reward-flow rail: a start node, then one node per streak day.
 * Each day reads Claimed, Ready, Locked or, for day 7, Jackpot.
 */
function streakRail(streak, canClaim, rewards) {
  const cycleDay = streak > 0 ? ((streak - 1) % 7) + 1 : 0;
  const nextDay = streak === 0 ? 1 : (cycleDay % 7) + 1;

  const nodes = rewards.slice(0, 7).map(({ day }, index) => {
    const number = Number(day) || index + 1;
    if (cycleDay > 0 && number <= cycleDay) return 'Claimed';
    if (canClaim && number === nextDay) return 'Ready';
    return number === 7 ? 'Jackpot' : 'Locked';
  });

  return { rail: ['Start', ...nodes].join(' ━ '), nodes, cycleDay, nextDay };
}

/** /claim panel: the server's daily reward flow, battle pass, vouchers and inventory. */
export default {
  id: 'claim',
  async render({ ctx, params }) {
    const account = getOrCreateAccount(ctx.guildId, ctx.userId);
    const settings = getGuildSettings(ctx.guildId);
    const config = settings.streak ?? {};
    const rewards = Array.isArray(config.rewards) && config.rewards.length ? config.rewards : STREAK_REWARDS;
    const items = listItems(ctx.guildId, ctx.userId);
    const pass = ensureProgress(ctx.guildId, ctx.userId);
    const lastDaily = account.last_daily ? Number(account.last_daily) : 0;
    const ready = !lastDaily || Date.now() - lastDaily > DAY_MS;
    const streak = Number(account.streak ?? 0);

    const requiredRoleId = config.requiredRoleId || null;
    const minLevel = Number(config.minLevel ?? 0);
    const hasRole = requiredRoleId ? Boolean(ctx.member?.roles?.cache?.has?.(requiredRoleId)) : true;
    const meetsLevel = Number(account.level ?? 0) >= minLevel;
    const blocked = config.enabled === false ? 'off' : !hasRole ? 'role' : !meetsLevel ? 'level' : null;
    const canClaimDaily = ready && !blocked;

    const { rail, nodes, cycleDay, nextDay } = streakRail(streak, canClaimDaily, rewards);
    const nextReward = rewards[nextDay - 1] ?? STREAK_REWARDS[nextDay - 1];
    const nextPayout = Number(nextReward?.coins) || Number(settings.economy.dailyStreakBase) || 100;

    const waiting = pendingClaims(ctx.guildId, ctx.userId);
    const waitingStatus = claimStatus(ctx.guildId, ctx.userId);
    const crate = hasVoucher(ctx.guildId, ctx.userId, VOUCHER_ITEMS.weeklyChest)
      ? VOUCHER_ITEMS.weeklyChest
      : hasVoucher(ctx.guildId, ctx.userId, VOUCHER_ITEMS.luckyKey)
        ? VOUCHER_ITEMS.luckyKey
        : null;
    const vouchers = items.filter((item) => item.item_key.startsWith('streak_') || item.item_key.startsWith('milestone_'));
    const crates = vouchers.filter((item) => CRATE_ITEMS.includes(item.item_key));

    const lifetime = countDailyClaims(ctx.guildId, ctx.userId);
    const milestoneTrack = CLAIM_MILESTONES.map((entry) => `${Math.min(lifetime, entry.at)}/${entry.at}${lifetime >= entry.at ? ' unlocked' : ''}`).join(' · ');
    const nextMilestone = CLAIM_MILESTONES.find((entry) => lifetime < entry.at) ?? null;

    const requirementText =
      blocked === 'off'
        ? 'Daily rewards are turned off on this server.'
        : blocked === 'role'
          ? `You need <@&${requiredRoleId}> to claim.`
          : blocked === 'level'
            ? `You need level ${minLevel} to claim (you are level ${Number(account.level ?? 0)}).`
            : blocked === null && (requiredRoleId || minLevel > 0)
              ? [requiredRoleId ? `<@&${requiredRoleId}>` : null, minLevel > 0 ? `level ${minLevel}+` : null].filter(Boolean).join(' · ')
              : null;

    // The seven-day calendar, drawn from the reward pack; the text list below is the fallback if drawing fails.
    const graceMs = Math.max(24, Math.min(168, Number(config.graceHours ?? 48))) * 3_600_000;
    const comeback = lastDaily > 0 && Date.now() - lastDaily > graceMs;
    const calendar = await renderDailyCalendar({ streak: comeback ? 0 : streak, cycleDay: comeback ? 0 : cycleDay, nextDay: comeback ? 1 : nextDay, canClaim: canClaimDaily, comeback, rewards: Array.from({ length: 7 }, (_, i) => rewards[i] ?? STREAK_REWARDS[i]) }).catch(() => null);

    const embed = buildEmbed({
      title: 'Daily reward flow',
      ...(calendar ? { image: 'attachment://daily-calendar.png' } : {}),
      color: COLORS.success,
      description:
        params.notice ??
        (blocked
          ? 'This server runs its own login rewards. Meet the requirements below, then claim once a day.'
          : 'Claim once a day to move along the track. Miss a day and the flow resets — day 7 pays the jackpot box.'),
      fields: [
        {
          name: canClaimDaily ? `Day ${nextDay} of 7 · ready` : `Day ${cycleDay} of 7 · claimed`,
          value: [
            ...(calendar ? [] : [rail]),
            ...(calendar ? [] : nodes).map((mark, index) => {
              const reward = rewards[index] ?? STREAK_REWARDS[index];
              const today = canClaimDaily && index + 1 === nextDay ? ' ← today' : '';
              return `**${index + 1}** · ${mark} · ${reward.label ?? STREAK_REWARDS[index].label} · ${describeReward(reward)}${today}`;
            }),
            canClaimDaily
              ? `**Payout:** ${formatCoins(nextPayout)} · +${50 * (streak + 1)} XP`
              : blocked
                ? '**Payout:** locked until you meet the requirements'
                : `**Next claim** ${relativeTimestamp(lastDaily + DAY_MS, 'R')} · streak ${streak}`,
          ].join('\n'),
        },
        ...(requirementText ? [{ name: 'Requirements', value: requirementText }] : []),
        {
          name: 'Lifetime claim track',
          value: `${milestoneTrack}${nextMilestone ? `\nNext crate: **${nextMilestone.label}** at ${nextMilestone.at} claims` : '\nEvery milestone crate unlocked'}`,
        },
        {
          name: `Waiting to claim (${waiting.reduce((n, c) => n + c.quantity, 0)})`,
          value: waiting.length
            ? `${truncate(waiting.map((c) => `**${c.name}** ×${c.quantity} · ${c.type === 'kit' ? 'Kit' : 'Item'}`).join('\n'), 900)}\n${waitingStatus.blocked ? blockedMessage(waitingStatus.blocked) : 'Your server is connected: press **Claim items**.'}`
            : 'Kits and items you win or buy wait here. You claim them when your gamertag is linked and the server is connected.',
        },
        { name: 'Battle pass', value: `Tier ${pass.tier}${pass.premium ? ' · premium' : ''}`, inline: true },
        { name: 'Unclaimed tiers', value: `${Math.max(0, Number(pass.tier) - JSON.parse(pass.claimed || '[]').length)}`, inline: true },
        { name: 'Streak', value: `${streak} day${streak === 1 ? '' : 's'}`, inline: true },
        {
          name: `Streak vouchers (${vouchers.length})`,
          value: truncate(
            vouchers.map((item) => `${item.item_key.replace('streak_', '').replaceAll('_', ' ')} ×${item.quantity}`).join('\n'),
            1024,
          ) || 'None held — claim a few days in a row.',
        },
        {
          name: `Inventory (${items.length})`,
          value: truncate(items.map((item) => `${item.item_key} ×${item.quantity}`).join('\n'), 1024) || 'Empty',
        },
      ],
      footer: 'Streak rewards are set by this server — coins, kits, roles and a badge',
    });

    const controls = [
      row(
        button({
          id: customId('claim', 'daily'),
          label: canClaimDaily ? `Claim day ${nextDay}` : blocked ? 'Locked' : 'Claimed today',
          style: ButtonStyle.Success,
          disabled: !canClaimDaily,
        }),
        button({ id: customId('claim', 'pass'), label: 'Battle pass' }),
        button({ id: customId('claim', 'kits'), label: 'Claim kit', disabled: items.length === 0 }),
        button({ id: customId('claim', 'crate'), label: crate ? 'Open crate' : 'No crate', disabled: !crate }),
        button({ id: customId('claim', 'items'), label: 'Claim items', style: ButtonStyle.Primary, disabled: waiting.length === 0 || Boolean(waitingStatus.blocked) }),
      ),
      ...(waiting.length > 1 && !waitingStatus.blocked
        ? [row(stringSelect({ id: customId('claim', 'item'), placeholder: 'Claim one thing…', options: waiting.slice(0, 25).map((c) => ({ label: `${c.name} ×${c.quantity}`.slice(0, 100), value: c.itemKey.slice(0, 100), description: c.type === 'kit' ? 'Kit' : 'Item' })) }))]
        : []),
      ...(crates.length > 0
        ? [
            row(
              stringSelect({
                id: customId('claim', 'voucher'),
                placeholder: 'Open a specific streak voucher…',
                options: crates.slice(0, 25).map((item) => ({
                  label: `${item.item_key.replace('streak_', '').replaceAll('_', ' ')} ×${item.quantity}`,
                  value: item.item_key,
                  description: item.item_key === VOUCHER_ITEMS.weeklyChest ? 'Three rolls plus 1,000 coins' : 'Open this crate',
                })),
              }),
            ),
          ]
        : []),
      navRow({ backPanel: 'claim' }),
    ];

    return { embeds: [embed], components: controls, files: calendar ? [new AttachmentBuilder(calendar, { name: 'daily-calendar.png' })] : [] };
  },
};
