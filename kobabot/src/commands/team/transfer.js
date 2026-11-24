import { MessageFlags } from 'discord.js';
import { assertClanOwner, clanRank } from '../../services/clan-service.js';
import { listMembers, setMemberRankPosition, updateTeam } from '../../db/repositories/teams.js';
import { syncMemberRankRole } from '../../services/clan-role-sync.js';
import { parseUserId } from '../../utils/parse.js';
import { buildEmbed } from '../../ui/embeds.js';
import { COLORS } from '../../config/constants.js';
import { ValidationError } from '../../core/errors.js';

/** /team transfer — Tier 5 hands ownership to another member. */
export default {
  name: 'transfer',
  description: 'Transfer clan ownership to another member.',
  access: 'team',
  configure(sub) {
    sub.addStringOption((option) => option.setName('user').setDescription('New clan leader').setRequired(true));
  },
  async execute(ctx) {
    const team = assertClanOwner(ctx);
    const userId = parseUserId(ctx.option('user'));
    if (userId === ctx.userId) throw new ValidationError('You already lead this clan.');
    const target = listMembers(team.id).find((member) => member.user_id === userId);
    if (!target) throw new ValidationError('That player is not in your clan.');

    updateTeam(team.id, { owner_id: userId });
    setMemberRankPosition(team.id, userId, 25);
    setMemberRankPosition(team.id, ctx.userId, 24);
    await syncMemberRankRole({ guild: ctx.guild, team: { ...team, owner_id: userId }, userId, position: 25 });
    await syncMemberRankRole({ guild: ctx.guild, team, userId: ctx.userId, position: 24 });
    const leaderRank = clanRank(ctx.guildId, 25, team.id);
    await ctx.reply({
      embeds: [
        buildEmbed({
          description: `<@${userId}> is now the **${leaderRank?.label ?? 'Leader'}** of **${team.name}**. You moved to rank 24.`,
          color: COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
