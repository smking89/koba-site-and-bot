import { MessageFlags } from 'discord.js';
import { setClanRankMode } from '../../../services/clan-service.js';
import { CLAN_RANK_MODE_OPTIONS } from '../../../config/clan-ranks.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';

/** /team rank mode — owner chooses how much control clans have over the ladder. */
export default {
  name: 'mode',
  description: 'Owner: choose locked, clan custom, or full freedom rank mode.',
  access: 'restricted',
  configure(sub) {
    sub.addStringOption((option) =>
      option
        .setName('mode')
        .setDescription('How clans may edit the 25-rank ladder')
        .setRequired(true)
        .addChoices(...CLAN_RANK_MODE_OPTIONS.map((mode) => ({ name: mode.label, value: mode.value }))),
    );
  },
  async execute(ctx) {
    const mode = setClanRankMode(ctx.guildId, ctx.option('mode'), { actorId: ctx.userId });
    const option = CLAN_RANK_MODE_OPTIONS.find((entry) => entry.value === mode);
    await ctx.reply({
      embeds: [
        buildEmbed({
          title: 'Clan rank mode updated',
          description: `**${option?.label ?? mode}**\n${option?.description ?? ''}`,
          color: COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
