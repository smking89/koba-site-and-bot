import { AttachmentBuilder, ButtonStyle } from 'discord.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { claimedSet, ensureProgress } from '../db/repositories/battlepass.js';
import { balances } from '../services/economy-service.js';
import {
  availableDrops,
  battlePassConfig,
  isVipEligible,
  rankForXp,
  tierForXp,
} from '../services/battle-pass-service.js';
import { COLORS } from '../config/constants.js';
import { ValidationError } from '../core/errors.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, linkButton, navRow, row, stringSelect } from '../ui/components.js';
import { rankIconAttachment, rankIconUrl } from '../ui/rank-badges.js';
import { formatNumber, progressBar, truncate } from '../utils/format.js';
import { rewardLabel } from '../config/battle-pass.js';

/** /battle-pass panel: the shared rank ladder, both reward tracks and live drops. */
export default {
  id: 'battle-pass',
  async render({ ctx, params }) {
    const settings = getGuildSettings(ctx.guildId);
    const config = battlePassConfig(settings);
    const pass = ensureProgress(ctx.guildId, ctx.userId);
    const account = balances(ctx.guildId, ctx.userId);
    const claimed = claimedSet(pass);
    const tier = tierForXp(config.ranks, pass.xp);
    const rank = rankForXp(config.ranks, pass.xp);
    const next = config.ranks.find((entry) => Number(entry.xp) > Number(pass.xp)) ?? null;
    const vip = isVipEligible({ pass, member: ctx.member, settings });

    const premium = settings.battlePass.premium ?? {};
    const priceLabel = String(premium.priceLabel ?? '').trim();
    const checkoutUrl = String(premium.checkoutUrl ?? '').trim();
    const coinPrice = Number(premium.coinPrice) || 0;
    const coinPurchase = Boolean(premium.enableCoinPurchase) && coinPrice > 0;
    const isAdmin = Boolean(ctx.grants?.has?.('admin'));

    if (params.admin) {
      return adminPanel({ ctx, config, premium, isAdmin, settings });
    }

    const unlocked = config.ranks.filter((entry) => Number(pass.xp) >= entry.xp);
    const unclaimedFree = unlocked.filter((entry) => !entry.vipOnly && entry.freeRewards.length && !claimed.has(`${entry.position}:free`) && !claimed.has(String(entry.position))).length;
    const unclaimedVip = vip ? unlocked.filter((entry) => entry.vipRewards.length && !claimed.has(`${entry.position}:vip`)).length : 0;
    const nextRewards = next
      ? [...next.freeRewards.map((reward) => `Free: ${rewardLabel(reward, account.currency)}`), ...next.vipRewards.map((reward) => `VIP: ${rewardLabel(reward, account.currency)}`)]
      : [];
    const drops = availableDrops({ guildId: ctx.guildId, userId: ctx.userId, settings });

    const files = [];
    let thumbnail = null;
    if (rank) {
      files.push(rankIconAttachment(ctx.guildId, rank.icon));
      thumbnail = rankIconUrl(ctx.guildId, rank.icon);
    }

    const embed = buildEmbed({
      title: 'Battle Pass',
      ...(thumbnail ? { thumbnail } : {}),
      color: vip ? COLORS.gold : COLORS.brand,
      description:
        params.notice ??
        (config.ranks.length
          ? `Earn XP in game and through casino play to climb the ladder. Ranks pay a regular and a VIP track.`
          : 'The server owner has not configured any battle pass ranks yet.'),
      fields: [
        { name: 'Rank', value: rank ? `**${rank.name}**\n#${rank.position} of ${config.ranks.length}` : `— / ${config.ranks.length}`, inline: true },
        { name: 'Tier', value: `${formatNumber(tier)} / ${formatNumber(config.ranks.length)}`, inline: true },
        { name: 'Track', value: vip ? 'Regular + VIP' : 'Regular', inline: true },
        { name: 'XP', value: `${formatNumber(pass.xp)}${next ? ` / ${formatNumber(next.xp)}` : ''}`, inline: true },
        { name: 'Progress', value: next ? progressBar(Number(pass.xp) - (rank?.xp ?? 0), Math.max(1, next.xp - (rank?.xp ?? 0))) : 'Ladder complete', inline: false },
        {
          name: 'Ready to claim',
          value: [
            unclaimedFree ? `${unclaimedFree} regular rank${unclaimedFree === 1 ? '' : 's'}` : null,
            vip && unclaimedVip ? `${unclaimedVip} VIP rank${unclaimedVip === 1 ? '' : 's'}` : null,
          ]
            .filter(Boolean)
            .join(' · ') || 'Nothing unlocked that has not been claimed.',
          inline: false,
        },
        ...(nextRewards.length ? [{ name: `Next rank${next ? ` · ${next.name}` : ''}`, value: truncate(nextRewards.slice(0, 6).join('\n'), 1024), inline: false }] : []),
        {
          name: 'Scheduled drops',
          value:
            drops.length
              ? truncate(
                  drops
                    .slice(0, 5)
                    .map((drop) => `**${drop.name}** · ${drop.onlineOnly ? 'online players' : 'everyone'} · ${drop.mode === 'prize' ? 'prize' : 'drop'}`)
                    .join('\n'),
                  1024,
                )
              : 'No drops are live right now.',
          inline: false,
        },
      ],
      footer: vip
        ? `VIP track active · wallet ${formatNumber(account.wallet)} ${account.currency}`
        : config.vipRoleId
          ? 'VIP ranks unlock with the VIP role or a premium pass.'
          : 'VIP ranks unlock with a premium pass.',
    });

    const premiumControls = [];
    if (vip) {
      premiumControls.push(button({ id: customId('bp', 'premium'), label: 'VIP active', disabled: true }));
    } else if (checkoutUrl) {
      premiumControls.push(linkButton({ label: priceLabel ? `Buy VIP · ${priceLabel}` : 'Buy VIP', url: checkoutUrl }));
    } else if (isAdmin) {
      premiumControls.push(button({ id: customId('bp', 'setup'), label: 'Set up VIP' }));
    }
    if (!vip && coinPurchase && !pass.premium) {
      premiumControls.push(button({ id: customId('bp', 'premium-coins'), label: `Buy with ${formatNumber(coinPrice)} ${account.currency}`.slice(0, 80) }));
    }

    const controls = [
      row(
        button({
          id: customId('bp', 'claim'),
          label: 'Claim unlocked ranks',
          style: ButtonStyle.Success,
          disabled: unclaimedFree + unclaimedVip <= 0,
        }),
        ...premiumControls,
        ...(isAdmin ? [button({ id: customId('bp', 'admin'), label: 'Rank studio' })] : []),
      ),
    ];

    for (const drop of drops.slice(0, 3)) {
      controls.push(row(button({ id: customId('bp', 'drop', drop.id), label: `Claim ${drop.name}`.slice(0, 80), style: ButtonStyle.Primary })));
    }
    controls.push(navRow({ backPanel: 'battle-pass' }));

    return { embeds: [embed], components: controls, files };
  },
};

function adminPanel({ ctx, config, premium, isAdmin, settings }) {
  if (!isAdmin) throw new ValidationError('Only server admins can edit the battle pass.');
  const claimed = config.ranks.length;
  const embed = buildEmbed({
    title: 'Battle Pass · Rank studio',
    color: COLORS.brand,
    description:
      'Edit the shared ladder here or on the koba.games dashboard. Both surfaces read and write the same ranks, pools and drops.',
    fields: [
      { name: 'Ranks', value: `${claimed} / 25`, inline: true },
      { name: 'XP per rank', value: formatNumber(config.xpPerTier), inline: true },
      { name: 'VIP role', value: config.vipRoleId ? `<@&${config.vipRoleId}>` : 'Premium only', inline: true },
      {
        name: 'Ladder',
        value: truncate(config.ranks.map((rank) => `#${rank.position} ${rank.name} · ${formatNumber(rank.xp)} XP${rank.vipOnly ? ' · VIP only' : ''}`).join('\n'), 1024),
      },
      {
        name: 'Pools & drops',
        value: `${config.pools.length} reward pool(s) · ${config.drops.length} scheduled drop(s)`,
        inline: false,
      },
      {
        name: 'Premium',
        value: premium?.checkoutUrl ? `Checkout: ${premium.checkoutUrl}` : 'No checkout URL set',
        inline: false,
      },
    ],
    footer: 'Select a rank to edit its name and badge. Rewards open in the JSON editor.',
  });

  const controls = [];
  if (config.ranks.length) {
    const options = config.ranks.map((rank) => ({
      label: `#${rank.position} · ${rank.name}`.slice(0, 100),
      value: String(rank.position),
      description: `${formatNumber(rank.xp)} XP · ${rank.freeRewards.length} regular / ${rank.vipRewards.length} VIP`.slice(0, 100),
    }));
    controls.push(
      row(stringSelect({ id: customId('bp', 'rankselect'), placeholder: 'Edit a rank name, XP or badge…', options })),
      row(
        stringSelect({
          id: customId('bp', 'rankrewardselect'),
          placeholder: 'Edit a rank\'s rewards and requirements…',
          options,
        }),
      ),
    );
  }
  controls.push(
    row(
      button({ id: customId('bp', 'add'), label: 'Add rank', style: ButtonStyle.Primary, disabled: config.ranks.length >= 25 }),
      button({ id: customId('bp', 'remove'), label: 'Remove last rank', style: ButtonStyle.Danger, disabled: config.ranks.length <= 1 }),
      button({ id: customId('bp', 'viprole'), label: 'VIP role' }),
    ),
    row(
      button({ id: customId('bp', 'advanced'), label: 'Pools, drops & advanced JSON' }),
      button({ id: customId('bp', 'setup'), label: 'Premium checkout' }),
    ),
    navRow({ backPanel: 'battle-pass' }),
  );
  return { embeds: [embed], components: controls, files: [] };
}
