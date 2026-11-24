import { MessageFlags } from 'discord.js';
import { downloadAttachment } from '../../../utils/attachments.js';
import { getGuildSettings } from '../../../db/repositories/guilds.js';
import { assertClanLeader, clanRank } from '../../../services/clan-service.js';
import { addClanRankIcon } from '../../../services/badge-service.js';
import { CLAN_RANK_MODES } from '../../../config/clan-ranks.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';
import { ValidationError } from '../../../core/errors.js';
import { hasAccess, ACCESS } from '../../../core/permissions.js';

/** /team rank upload — Full Freedom only, square output enforced by the service. */
export default {
  name: 'upload',
  description: 'Upload a custom badge for one clan rank (Full Freedom servers).',
  access: 'team',
  defer: 'ephemeral',
  configure(sub) {
    sub.addStringOption((option) =>
      option.setName('rank').setDescription('Rank 1-25, r01-r25 or current name').setRequired(true).setMaxLength(30),
    );
    sub.addAttachmentOption((option) =>
      option.setName('image').setDescription('Square PNG or WebP, at least 128x128').setRequired(true),
    );
    sub.addBooleanOption((option) =>
      option.setName('server').setDescription('Owner only: use this badge on the server-wide ladder').setRequired(false),
    );
  },
  async execute(ctx) {
    const server = Boolean(ctx.option('server'));
    const isGuildOwner = ctx.guild?.ownerId && ctx.guild.ownerId === ctx.userId;
    if (server && !isGuildOwner && !hasAccess(ctx.grants, ACCESS.RESTRICTED)) {
      throw new ValidationError('Only the server owner can upload a server-wide rank badge.');
    }
    const team = server ? null : assertClanLeader(ctx);
    const settings = getGuildSettings(ctx.guildId);
    if (!server && settings.clan.rankMode !== CLAN_RANK_MODES.FULL) {
      throw new ValidationError(
        'Custom rank uploads are disabled. The server owner must choose Full Freedom in the clan rank settings.',
      );
    }

    const rank = clanRank(ctx.guildId, ctx.option('rank'), team?.id ?? null, settings);
    if (!rank) throw new ValidationError('Pick a rank from 1 to 25.');
    const attachment = ctx.option('image');
    if (!attachment) throw new ValidationError('Attach the badge image.');

    const buffer = await downloadAttachment(attachment);
    const upload = await addClanRankIcon({
      guildId: ctx.guildId,
      teamId: team?.id ?? '',
      position: rank.position,
      buffer,
      contentType: attachment.contentType,
      actorId: ctx.userId,
      // The server owner is the approver, so their own ladder upload is live immediately.
      requireApproval: server ? false : Boolean(settings.clan.requireBadgeApproval),
    });

    await ctx.reply({
      embeds: [
        buildEmbed({
          title: upload.status === 'pending' ? 'Rank badge awaiting approval' : 'Clan rank badge updated',
          description:
            upload.status === 'pending'
              ? `**${rank.label}** received a custom badge (\`${upload.id}\`). A server owner must approve it with \`/team rank approve id:${upload.id}\` before it appears.`
              : `**${rank.label}** now uses your custom badge (\`${upload.id}\`). It was centre-cropped and resized to 256x256.`,
          color: upload.status === 'pending' ? COLORS.warning ?? COLORS.brand : COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
