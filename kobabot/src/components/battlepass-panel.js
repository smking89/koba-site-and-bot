import { TextInputStyle } from 'discord.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { ensureProgress, setPremium } from '../db/repositories/battlepass.js';
import { balances, debit } from '../services/economy-service.js';
import { claimBattlePass, claimDrop, battlePassConfig, saveBattlePassConfig } from '../services/battle-pass-service.js';
import { emptyBattlePassRank } from '../config/battle-pass.js';
import { formatCoins } from '../utils/format.js';
import { ValidationError } from '../core/errors.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { customId, modal } from '../ui/components.js';

const isAdmin = (ctx) => Boolean(ctx.grants?.has?.('admin'));

function settingsBody(config) {
  return {
    enabled: config.enabled,
    xpPerTier: config.xpPerTier,
    vipRoleId: config.vipRoleId,
    ranks: config.ranks,
    pools: config.pools,
    drops: config.drops,
  };
}

function styleAndBadge(icon, position) {
  const match = /^rank-([1-6])-(\d{2})$/.exec(String(icon ?? ''));
  return {
    style: match ? Number(match[1]) : 2,
    badge: match ? Number(match[2]) : Math.min(25, Math.max(1, Number(position) || 1)),
  };
}

async function save(ctx, body, notice) {
  const view = saveBattlePassConfig(ctx.guild, body, { actorId: ctx.userId });
  return ctx.panel('battle-pass', { admin: true, notice, view });
}

/** /battle-pass panel buttons and the rank studio. */
export default {
  id: 'bp',
  access: 'player',
  async execute(ctx) {
    const [action, arg] = ctx.args;
    const settings = getGuildSettings(ctx.guildId);
    const config = battlePassConfig(settings);

    if (action === 'open') return ctx.panel('battle-pass');
    if (action === 'admin') {
      if (!isAdmin(ctx)) throw new ValidationError('Only server admins can edit the battle pass.');
      return ctx.panel('battle-pass', { admin: true });
    }

    if (action === 'claim') {
      const result = await claimBattlePass({ guildId: ctx.guildId, userId: ctx.userId, member: ctx.member, settings });
      const lines = [
        result.claimed.length ? `Claimed ${result.claimed.length} rank(s): ${result.claimed.map((entry) => `${entry.name} ${entry.track}`).join(', ')}.` : 'Nothing new to claim.',
        ...result.skipped.slice(0, 5),
      ];
      return ctx.panel('battle-pass', { notice: lines.join('\n') });
    }

    if (action === 'drop') {
      const result = await claimDrop({ guildId: ctx.guildId, userId: ctx.userId, dropId: arg, member: ctx.member, settings });
      return ctx.panel('battle-pass', { notice: `**${result.drop}** claimed: ${result.rewards.join(', ')}.` });
    }

    // Premium is sold for real money. The button opens the owner's checkout page
    // and premium unlocks once the server confirms the payment.
    if (action === 'premium') {
      const progress = ensureProgress(ctx.guildId, ctx.userId);
      if (progress.premium) throw new ValidationError('Premium is already active.');
      const premium = settings.battlePass.premium ?? {};
      const checkoutUrl = String(premium.checkoutUrl ?? '').trim();
      if (!checkoutUrl) throw new ValidationError('Premium is not on sale on this server yet. Ask the server staff to add a checkout link.');
      return ctx.reply({
        embeds: [
          buildEmbed({
            title: 'Premium Battle Pass',
            description: [
              `Buy the premium pass on the server store: ${checkoutUrl}`,
              `Enter your Discord ID \`${ctx.userId}\` at checkout so delivery reaches this account.`,
              'Premium unlocks as soon as the server confirms your payment.',
            ].join('\n\n'),
            color: COLORS.gold,
          }),
        ],
        flags: 64,
      });
    }

    if (action === 'premium-coins') {
      const progress = ensureProgress(ctx.guildId, ctx.userId);
      if (progress.premium) throw new ValidationError('Premium is already active.');
      const premium = settings.battlePass.premium ?? {};
      const price = Number(premium.coinPrice) || 0;
      if (!premium.enableCoinPurchase || price <= 0) throw new ValidationError('Premium is sold for real money on this server.');
      debit({ guildId: ctx.guildId, userId: ctx.userId, amount: price, kind: 'battlepass_premium' });
      setPremium(ctx.guildId, ctx.userId, true);
      return ctx.panel('battle-pass', { notice: `Premium unlocked for ${formatCoins(price)}.` });
    }

    if (action === 'setup') {
      if (!isAdmin(ctx)) throw new ValidationError('Only server admins can set up premium.');
      return ctx.panel('set', { section: 'pricing' });
    }

    if (!isAdmin(ctx)) throw new ValidationError('Only server admins can edit the battle pass.');

    if (action === 'add') {
      if (config.ranks.length >= 25) throw new ValidationError('A battle pass can have at most 25 ranks.');
      const position = config.ranks.length + 1;
      const ranks = [...config.ranks, emptyBattlePassRank(position, config.xpPerTier)];
      return save(ctx, { ...settingsBody(config), ranks }, `Added rank #${position}.`);
    }

    if (action === 'remove') {
      if (config.ranks.length <= 1) throw new ValidationError('Keep at least one battle pass rank.');
      const ranks = config.ranks.slice(0, -1).map((rank, index) => ({ ...rank, position: index + 1 }));
      return save(ctx, { ...settingsBody(config), ranks }, 'Removed the last rank.');
    }

    if (action === 'rankselect' || action === 'rankrewardselect') {
      const position = Math.min(25, Math.max(1, Number(ctx.values?.[0]) || 1));
      const rank = config.ranks.find((entry) => entry.position === position);
      if (!rank) throw new ValidationError('That rank no longer exists.');
      const { style, badge } = styleAndBadge(rank.icon, position);

      if (action === 'rankrewardselect') {
        return ctx.modal(
          modal({
            id: customId('bp', 'rewardssave', String(position)),
            title: `Rank ${position} rewards`,
            fields: [
              {
                id: 'free',
                label: 'Regular rewards (JSON array)',
                style: TextInputStyle.Paragraph,
                value: JSON.stringify(rank.freeRewards),
                required: true,
                maxLength: 4000,
              },
              {
                id: 'vip',
                label: 'VIP rewards (JSON array)',
                style: TextInputStyle.Paragraph,
                value: JSON.stringify(rank.vipRewards),
                required: true,
                maxLength: 4000,
              },
              {
                id: 'requirements',
                label: 'Requirements (JSON array)',
                style: TextInputStyle.Paragraph,
                value: JSON.stringify(rank.requirements),
                required: false,
                maxLength: 4000,
              },
              {
                id: 'viponly',
                label: 'VIP only? (true or false)',
                value: String(Boolean(rank.vipOnly)),
                required: true,
                maxLength: 5,
              },
            ],
          }),
        );
      }

      return ctx.modal(
        modal({
          id: customId('bp', 'ranksave', String(position)),
          title: `Edit rank ${position}`,
          fields: [
            { id: 'name', label: 'Rank name', value: rank.name, required: true, maxLength: 40 },
            { id: 'xp', label: 'XP required', value: String(rank.xp), required: true, maxLength: 10 },
            { id: 'style', label: 'Badge style (1-6)', value: String(style), required: true, maxLength: 1 },
            { id: 'badge', label: 'Badge number (1-25)', value: String(badge), required: true, maxLength: 2 },
            {
              id: 'mode',
              label: 'Regular reward mode',
              value: rank.freeMode,
              required: true,
              placeholder: 'fixed, random or pool',
              maxLength: 8,
            },
          ],
        }),
      );
    }

    if (action === 'ranksave') {
      const position = Math.min(25, Math.max(1, Number(arg) || 1));
      const rank = config.ranks.find((entry) => entry.position === position);
      if (!rank) throw new ValidationError('That rank no longer exists.');
      const name = String(ctx.option('name') ?? '').trim();
      if (!name) throw new ValidationError('A rank needs a name.');
      const xp = Math.max(0, Math.round(Number(ctx.option('xp')) || 0));
      const style = Math.min(6, Math.max(1, Number(ctx.option('style')) || 1));
      const badge = Math.min(25, Math.max(1, Number(ctx.option('badge')) || position));
      const mode = String(ctx.option('mode') ?? 'fixed').trim().toLowerCase();
      if (!['fixed', 'random', 'pool'].includes(mode)) throw new ValidationError('Reward mode must be fixed, random or pool.');
      const ranks = config.ranks.map((entry) =>
        entry.position === position
          ? { ...entry, name: name.slice(0, 40), xp, icon: `rank-${style}-${String(badge).padStart(2, '0')}`, freeMode: mode }
          : entry,
      );
      return save(ctx, { ...settingsBody(config), ranks }, `Rank ${position} saved.`);
    }

    if (action === 'rewardssave') {
      const position = Math.min(25, Math.max(1, Number(arg) || 1));
      let free;
      let vip;
      let requirements;
      try {
        free = JSON.parse(String(ctx.option('free') ?? '[]'));
        vip = JSON.parse(String(ctx.option('vip') ?? '[]'));
        requirements = JSON.parse(String(ctx.option('requirements') ?? '[]'));
      } catch {
        throw new ValidationError('Rewards and requirements must be valid JSON arrays.');
      }
      const vipOnly = ['true', '1', 'yes', 'on'].includes(String(ctx.option('viponly') ?? '').toLowerCase());
      const ranks = config.ranks.map((entry) =>
        entry.position === position
          ? { ...entry, freeRewards: free, vipRewards: vip, requirements, vipOnly }
          : entry,
      );
      return save(ctx, { ...settingsBody(config), ranks }, `Rank ${position} rewards saved.`);
    }

    if (action === 'viprole') {
      if (!ctx.isModal) {
        return ctx.modal(
          modal({
            id: customId('bp', 'viprole'),
            title: 'VIP battle pass role',
            fields: [{ id: 'role', label: 'Discord role ID (blank clears)', value: config.vipRoleId ?? '', required: false, maxLength: 20 }],
          }),
        );
      }
      const roleId = String(ctx.option('role') ?? '').trim();
      if (roleId && !/^\d{17,20}$/.test(roleId)) throw new ValidationError('Paste a Discord role ID, or leave it blank.');
      return save(ctx, { ...settingsBody(config), vipRoleId: roleId || null }, roleId ? 'VIP role saved.' : 'VIP role cleared.');
    }

    if (action === 'advanced') {
      const payload = {
        xpPerTier: config.xpPerTier,
        vipRoleId: config.vipRoleId,
        pools: config.pools,
        drops: config.drops,
      };
      return ctx.modal(
        modal({
          id: customId('bp', 'advancedsave'),
          title: 'Pools and drops',
          fields: [
            {
              id: 'config',
              label: 'Pools and drops (JSON)',
              style: TextInputStyle.Paragraph,
              value: JSON.stringify(payload, null, 2),
              required: true,
              maxLength: 4000,
            },
          ],
        }),
      );
    }

    if (action === 'advancedsave') {
      let parsed;
      try {
        parsed = JSON.parse(String(ctx.option('config') ?? '{}'));
      } catch {
        throw new ValidationError('That configuration is not valid JSON.');
      }
      return save(
        ctx,
        {
          ...settingsBody(config),
          xpPerTier: parsed.xpPerTier ?? config.xpPerTier,
          vipRoleId: parsed.vipRoleId ?? config.vipRoleId,
          pools: parsed.pools ?? config.pools,
          drops: parsed.drops ?? config.drops,
        },
        'Pools and drops saved.',
      );
    }

    return ctx.panel('battle-pass');
  },
};

export { balances };
