import { MessageFlags } from 'discord.js';
import { setTierPermission, permissionsForTier } from '../../../services/clan-service.js';
import { CLAN_RANK_TIERS, RANK_PERMISSIONS } from '../../../config/clan-ranks.js';
import { getGuildSettings } from '../../../db/repositories/guilds.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';

/** /team rank permissions — one checkbox for a whole tier bracket. */
export default {
  name: 'permissions',
  description: 'Owner: turn a permission on or off for an entire tier.',
  access: 'restricted',
  configure(sub) {
    sub.addIntegerOption((option) =>
      option
        .setName('tier')
        .setDescription('Tier bracket')
        .setRequired(true)
        .addChoices(...CLAN_RANK_TIERS.map((tier) => ({ name: `Tier ${tier.tier} · ${tier.name} (${tier.min}-${tier.max})`, value: tier.tier }))),
    );
    sub.addStringOption((option) =>
      option
        .setName('permission')
        .setDescription('Permission to change')
        .setRequired(true)
        .addChoices(...RANK_PERMISSIONS.map((permission) => ({ name: `T${permission.tier} · ${permission.label}`, value: permission.key }))),
    );
    sub.addBooleanOption((option) =>
      option.setName('enabled').setDescription('Turn this permission on or off').setRequired(true),
    );
  },
  async execute(ctx) {
    const tier = Number(ctx.option('tier'));
    const permission = String(ctx.option('permission'));
    const enabled = Boolean(ctx.option('enabled'));
    const result = setTierPermission(ctx.guildId, tier, permission, enabled, { actorId: ctx.userId });
    const settings = getGuildSettings(ctx.guildId);
    const effective = permissionsForTier(tier, settings);
    await ctx.reply({
      embeds: [
        buildEmbed({
          title: `Tier ${tier} permission updated`,
          description: `**${permission}** is now **${enabled ? 'enabled' : 'disabled'}** for all **${result.ranks}** ranks in Tier ${tier}. They inherit ${effective.length} permission${effective.length === 1 ? '' : 's'} in total.`,
          color: COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
