import { MessageFlags } from 'discord.js';
import { rejectClanRankIcon, listClanRankIcons } from '../../../services/badge-service.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';

/** /team rank reject — owner removes a pending or reported custom badge. */
export default {
  name: 'reject',
  description: 'Owner: reject and delete a custom clan rank badge.',
  access: 'restricted',
  configure(sub) {
    sub.addStringOption((option) =>
      option.setName('id').setDescription('Rank badge upload').setRequired(true).setMaxLength(40).setAutocomplete(true),
    );
  },
  async autocomplete(ctx) {
    const focused = ctx.interaction.options.getFocused(true);
    const needle = String(focused?.value ?? '').trim().toLowerCase();
    const choices = listClanRankIcons(ctx.guildId)
      .filter((row) => !needle || row.id.toLowerCase().includes(needle))
      .slice(0, 25)
      .map((row) => ({ name: `${row.status} · rank ${row.rank_position} · ${row.id}`.slice(0, 100), value: row.id }));
    await ctx.interaction.respond(choices);
  },
  async execute(ctx) {
    const upload = rejectClanRankIcon(ctx.guildId, ctx.option('id'), { actorId: ctx.userId });
    await ctx.reply({
      embeds: [
        buildEmbed({
          description: `Deleted custom badge \`${upload.id}\` from rank ${upload.rank_position}. The rank falls back to the server badge if no other clan icon is set.`,
          color: COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
