import { MessageFlags } from 'discord.js';
import { reportClanRankIcon, listClanRankIcons } from '../../../services/badge-service.js';
import { getTeamForUser } from '../../../db/repositories/teams.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';
import { ValidationError } from '../../../core/errors.js';

/** /team rank report — quick moderation report for an uploaded clan badge. */
export default {
  name: 'report',
  description: 'Report a custom clan rank badge for owner review.',
  access: 'team',
  configure(sub) {
    sub.addStringOption((option) =>
      option.setName('id').setDescription('Rank badge upload').setRequired(true).setMaxLength(40).setAutocomplete(true),
    );
    sub.addStringOption((option) =>
      option.setName('reason').setDescription('What is wrong with the badge?').setRequired(true).setMaxLength(300),
    );
  },
  async autocomplete(ctx) {
    const focused = ctx.interaction.options.getFocused(true);
    const needle = String(focused?.value ?? '').trim().toLowerCase();
    const team = getTeamForUser(ctx.guildId, ctx.userId);
    if (!team) return ctx.interaction.respond([]);
    const choices = listClanRankIcons(ctx.guildId, { teamId: team.id })
      .filter((row) => !needle || row.id.toLowerCase().includes(needle))
      .slice(0, 25)
      .map((row) => ({ name: `Rank ${row.rank_position} · ${row.id}`.slice(0, 100), value: row.id }));
    await ctx.interaction.respond(choices);
  },
  async execute(ctx) {
    const team = getTeamForUser(ctx.guildId, ctx.userId);
    if (!team) throw new ValidationError('You are not in a clan.');
    const report = reportClanRankIcon({
      guildId: ctx.guildId,
      iconId: ctx.option('id'),
      reporterId: ctx.userId,
      reason: ctx.option('reason'),
    });
    await ctx.reply({
      embeds: [
        buildEmbed({
          description: `Reported badge \`${report.row.id}\` on rank ${report.row.rank_position}. A server owner can review it with \`/team rank reject\`.`,
          color: COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
