import { updateTeam } from '../../db/repositories/teams.js';
import { assertClanPermission } from '../../services/clan-service.js';
import { parseHexColor } from '../../utils/parse.js';
import { buildEmbed } from '../../ui/embeds.js';
import { COLORS } from '../../config/constants.js';
import { MessageFlags } from 'discord.js';

export default {
  name: 'config',
  description: 'Configure team tags, rules, ranks and badges.',
  access: 'team',
  configure(sub) {
    sub.addStringOption((option) => option.setName('tag').setDescription('New clan tag').setMaxLength(5));
    sub.addStringOption((option) => option.setName('color').setDescription('Hex color, e.g. #8b5cf6').setMaxLength(7));
    sub.addRoleOption((option) => option.setName('role').setDescription('Discord role representing the team'));
  },
  async execute(ctx) {
    const team = assertClanPermission(ctx, 'edit_clan_info');

    const tag = ctx.option('tag');
    const color = ctx.option('color');
    const role = ctx.option('role');

    if (!tag && !color && !role) return ctx.panel('team');

    updateTeam(team.id, {
      tag: tag ? tag.toUpperCase() : team.tag,
      color: color ? parseHexColor(color) : team.color,
      role_id: role?.id ?? team.role_id,
    });

    await ctx.reply({
      embeds: [buildEmbed({ description: 'Team settings updated.', color: COLORS.success })],
      flags: MessageFlags.Ephemeral,
    });
  },
};
