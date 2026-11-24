import { MessageFlags } from 'discord.js';
import { assertClanOwner } from '../../services/clan-service.js';
import { deleteTeam } from '../../db/repositories/teams.js';
import { buildEmbed } from '../../ui/embeds.js';
import { COLORS } from '../../config/constants.js';
import { ValidationError } from '../../core/errors.js';

/** /team disband — irreversible Tier 5 action with an explicit confirm flag. */
export default {
  name: 'disband',
  description: 'Disband your clan and remove every member.',
  access: 'team',
  configure(sub) {
    sub.addBooleanOption((option) =>
      option.setName('confirm').setDescription('Confirm permanent deletion of the clan').setRequired(true),
    );
  },
  async execute(ctx) {
    const team = assertClanOwner(ctx);
    if (!ctx.option('confirm')) throw new ValidationError('Set confirm to true to disband the clan.');
    deleteTeam(team.id);
    await ctx.reply({
      embeds: [buildEmbed({ description: `**${team.name}** was disbanded.`, color: COLORS.success })],
      flags: MessageFlags.Ephemeral,
    });
  },
};
