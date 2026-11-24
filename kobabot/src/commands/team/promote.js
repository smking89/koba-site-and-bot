import { MessageFlags } from 'discord.js';
import { assertClanPermission, clanRank, memberRankPosition } from '../../services/clan-service.js';
import { listMembers, setMemberRankPosition } from '../../db/repositories/teams.js';
import { syncMemberRankRole } from '../../services/clan-role-sync.js';
import { tierForPosition } from '../../config/clan-ranks.js';
import { parseUserId } from '../../utils/parse.js';
import { buildEmbed } from '../../ui/embeds.js';
import { COLORS } from '../../config/constants.js';
import { ValidationError } from '../../core/errors.js';

/** /team promote — Tier 4 can move members up to Tier 3; Tier 5 can go to rank 24. */
export default {
  name: 'promote',
  description: 'Promote a clan member one rank.',
  access: 'team',
  configure(sub) {
    sub.addStringOption((option) => option.setName('user').setDescription('Member to promote').setRequired(true));
  },
  async execute(ctx) {
    const team = assertClanPermission(ctx, 'promote_demote');
    const userId = parseUserId(ctx.option('user'));
    if (userId === team.owner_id) throw new ValidationError('The clan leader cannot be promoted.');
    if (userId === ctx.userId) throw new ValidationError('Promote another member, not yourself.');
    const target = listMembers(team.id).find((member) => member.user_id === userId);
    if (!target) throw new ValidationError('That player is not in your clan.');

    const actorPosition = memberRankPosition(team, ctx.userId);
    const actorTier = tierForPosition(actorPosition).tier;
    const targetPosition = Number(target.rank_position ?? 1);
    const targetTier = tierForPosition(targetPosition).tier;
    if (actorTier < 5 && targetTier >= actorTier) throw new ValidationError('You cannot promote someone at or above your own tier.');

    const ceiling = actorTier === 5 ? 24 : 18;
    const next = Math.min(targetPosition + 1, ceiling);
    if (next <= targetPosition) throw new ValidationError('That member is already at the highest rank you can promote them to.');

    setMemberRankPosition(team.id, userId, next);
    await syncMemberRankRole({ guild: ctx.guild, team, userId, position: next });
    const rank = clanRank(ctx.guildId, next, team.id);
    await ctx.reply({
      embeds: [
        buildEmbed({
          description: `<@${userId}> was promoted to **${rank?.label ?? `rank ${next}`}** (Tier ${tierForPosition(next).tier}).`,
          color: COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
