import { MessageFlags } from 'discord.js';
import { assertClanPermission, memberRankPosition } from '../../services/clan-service.js';
import { listMembers, removeMember } from '../../db/repositories/teams.js';
import { tierForPosition } from '../../config/clan-ranks.js';
import { parseUserId } from '../../utils/parse.js';
import { buildEmbed } from '../../ui/embeds.js';
import { COLORS } from '../../config/constants.js';
import { ValidationError } from '../../core/errors.js';

/** /team kick — Tier 4 cannot remove Command members or the leader. */
export default {
  name: 'kick',
  description: 'Remove a member from your clan.',
  access: 'team',
  configure(sub) {
    sub.addStringOption((option) => option.setName('user').setDescription('Member to remove').setRequired(true));
  },
  async execute(ctx) {
    const team = assertClanPermission(ctx, 'kick_members');
    const userId = parseUserId(ctx.option('user'));
    if (userId === team.owner_id) throw new ValidationError('The clan leader cannot be kicked. Disband or transfer the clan instead.');
    if (userId === ctx.userId) throw new ValidationError('Use /team leave to leave your clan.');
    const target = listMembers(team.id).find((member) => member.user_id === userId);
    if (!target) throw new ValidationError('That player is not in your clan.');

    const actorTier = tierForPosition(memberRankPosition(team, ctx.userId)).tier;
    const targetTier = tierForPosition(Number(target.rank_position ?? 1)).tier;
    if (actorTier < 5 && targetTier >= actorTier) throw new ValidationError('You cannot kick someone at or above your own tier.');

    removeMember(team.id, userId);
    await ctx.reply({
      embeds: [
        buildEmbed({
          description: `<@${userId}> was removed from **${team.name}**.`,
          color: COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
