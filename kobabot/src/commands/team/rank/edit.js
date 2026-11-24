import { MessageFlags } from 'discord.js';
import { getGuildSettings } from '../../../db/repositories/guilds.js';
import {
  assertClanLeader,
  clanRank,
  clanRanks,
  clanRankTemplate,
  rankIconForStyle,
  updateClanRank,
  validateRankLabel,
} from '../../../services/clan-service.js';
import { builtInRankIcon, CLAN_RANK_MODES, templateById } from '../../../config/clan-ranks.js';
import { rankIconAttachment, rankIconUrl } from '../../../ui/rank-badges.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';
import { ValidationError } from '../../../core/errors.js';
import { hasAccess, ACCESS } from '../../../core/permissions.js';

function assertServerEditor(ctx) {
  const isGuildOwner = ctx.guild?.ownerId && ctx.guild.ownerId === ctx.userId;
  if (!isGuildOwner && !hasAccess(ctx.grants, ACCESS.RESTRICTED)) {
    throw new ValidationError('Only the server owner can edit the server-wide rank ladder.');
  }
}

/** /team rank edit — rename a slot, or give it a different built-in badge. */
export default {
  name: 'edit',
  description: 'Rename one of the 25 clan ranks or change its built-in badge.',
  access: 'team',
  configure(sub) {
    sub.addStringOption((option) =>
      option.setName('rank').setDescription('Rank 1-25, r01-r25 or current name').setRequired(true).setMaxLength(30),
    );
    sub.addStringOption((option) => option.setName('name').setDescription('New rank name').setMaxLength(24));
    sub.addIntegerOption((option) =>
      option
        .setName('style')
        .setDescription('Built-in badge style')
        .addChoices(
          { name: '1 · Minimalist Silver', value: 1 },
          { name: '2 · Tactical Hex', value: 2 },
          { name: '3 · Classic Wings', value: 3 },
          { name: '4 · Naval Stripes', value: 4 },
          { name: '5 · Heavy Crest', value: 5 },
          { name: '6 · Royal Crest', value: 6 },
        ),
    );
    sub.addIntegerOption((option) =>
      option.setName('badge').setDescription('Badge number inside that style (1-25)').setMinValue(1).setMaxValue(25),
    );
    sub.addBooleanOption((option) =>
      option.setName('server').setDescription('Owner only: edit the server-wide ladder instead of your clan').setRequired(false),
    );
  },
  async execute(ctx) {
    const settings = getGuildSettings(ctx.guildId);
    const server = Boolean(ctx.option('server'));
    const team = server ? null : assertClanLeader(ctx);
    if (server) assertServerEditor(ctx);

    const name = ctx.option('name');
    const style = ctx.option('style');
    const badge = ctx.option('badge');
    if (!name && !style && !badge) throw new ValidationError('Provide a new name, a badge style, or both.');

    const scopeTeam = server ? null : team.id;
    const current = clanRank(ctx.guildId, ctx.option('rank'), scopeTeam, settings);
    if (!current) throw new ValidationError('Pick a rank from 1 to 25.');

    let icon = current.icon;
    if (style) {
      icon = rankIconForStyle(style, badge ?? current.position);
    } else if (badge) {
      const currentStyle = Number(/^rank-(\d+)-/.exec(current.icon)?.[1] ?? 0);
      const styleNumber = currentStyle || templateById(clanRankTemplate(settings))?.style || 1;
      icon = builtInRankIcon(styleNumber, badge);
    }

    const rank = updateClanRank(
      ctx.guildId,
      scopeTeam,
      current.position,
      { label: name ? validateRankLabel(name) : undefined, icon, server, actorId: ctx.userId },
      settings,
    );

    await ctx.reply({
      embeds: [
        buildEmbed({
          title: server ? 'Server rank updated' : 'Clan rank updated',
          description: `Rank **${rank.position}** is now **${rank.label}** · ${rank.iconLabel}.${
            settings.clan.rankMode === CLAN_RANK_MODES.LOCKED && !server
              ? '\nThis server uses a locked ladder.'
              : ''
          }`,
          thumbnail: rankIconUrl(ctx.guildId, rank.icon),
          color: COLORS.success,
        }),
      ],
      files: [rankIconAttachment(ctx.guildId, rank.icon)],
      flags: MessageFlags.Ephemeral,
    });
  },
};
