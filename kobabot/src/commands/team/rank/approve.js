import { MessageFlags } from 'discord.js';
import { approveClanRankIcon, listClanRankIcons } from '../../../services/badge-service.js';
import { getTeam } from '../../../db/repositories/teams.js';
import { rankIconAttachment, rankIconUrl } from '../../../ui/rank-badges.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';

/** /team rank approve — owner approval for pending custom badges. */
export default {
  name: 'approve',
  description: 'Owner: approve a pending custom clan rank badge.',
  access: 'restricted',
  configure(sub) {
    sub.addStringOption((option) =>
      option.setName('id').setDescription('Pending rank badge upload').setRequired(true).setMaxLength(40).setAutocomplete(true),
    );
  },
  async autocomplete(ctx) {
    const focused = ctx.interaction.options.getFocused(true);
    const needle = String(focused?.value ?? '').trim().toLowerCase();
    const choices = listClanRankIcons(ctx.guildId, { status: 'pending' })
      .filter((row) => !needle || row.id.toLowerCase().includes(needle))
      .slice(0, 25)
      .map((row) => ({ name: `Rank ${row.rank_position} · ${row.id}`.slice(0, 100), value: row.id }));
    await ctx.interaction.respond(choices);
  },
  async execute(ctx) {
    const upload = approveClanRankIcon(ctx.guildId, ctx.option('id'), { actorId: ctx.userId });
    const team = upload.team_id ? getTeam(upload.team_id) : null;
    const icon = `upload:${upload.id}`;
    await ctx.reply({
      embeds: [
        buildEmbed({
          title: 'Rank badge approved',
          description: `Badge \`${upload.id}\` is now live on rank **${upload.rank_position}**${team ? ` in **${team.name}**` : ''}.`,
          thumbnail: rankIconUrl(ctx.guildId, icon),
          color: COLORS.success,
        }),
      ],
      files: [rankIconAttachment(ctx.guildId, icon)],
      flags: MessageFlags.Ephemeral,
    });
  },
};
