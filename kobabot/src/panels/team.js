import { ButtonStyle } from 'discord.js';
import { getTeamForUser, listMembers, memberCount, pendingInvitesFor, activeWarFor } from '../db/repositories/teams.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, navRow, row } from '../ui/components.js';
import { relativeTimestamp, truncate } from '../utils/format.js';
import { clanRankForMember, hasClanPermission } from '../services/clan-service.js';
import { listClanBadges } from '../services/badge-service.js';
import { badgeAttachment, badgeImage } from '../ui/badge-assets.js';
import { rankIconAttachment, rankIconUrl } from '../ui/rank-badges.js';

/** /team fallback panel. */
export default {
  id: 'team',
  async render({ ctx }) {
    const team = ctx.team ?? getTeamForUser(ctx.guildId, ctx.userId);

    if (!team) {
      const invites = pendingInvitesFor(ctx.guildId, ctx.userId);

      const embed = buildEmbed({
        title: 'Team Management',
        color: COLORS.brand,
        description:
          'You are not in a team yet. Teams get a synchronized clan tag on every killfeed, a private RaidLink channel and an ORP zone.',
        fields: [
          {
            name: 'Pending invites',
            value: truncate(invites.map((invite) => `<@${invite.inviter_id}> · team invite · expires ${relativeTimestamp(invite.expires_at, 'R')}`).join('\n'), 1024) || 'None',
          },
        ],
        footer: '/team create · /team invite · /team manage',
      });

      const controls = [];
      if (invites.length > 0) {
        controls.push(
          row(
            button({ id: customId('team', 'accept', invites[0].id), label: 'Accept invite', style: ButtonStyle.Success }),
            button({ id: customId('team', 'decline', invites[0].id), label: 'Decline', style: ButtonStyle.Danger }),
          ),
        );
      }
      controls.push(
        row(button({ id: customId('team', 'create'), label: 'Create team', style: ButtonStyle.Primary })),
        navRow({ backPanel: 'team' }),
      );

      return { embeds: [embed], components: controls };
    }

    const members = listMembers(team.id);
    const war = activeWarFor(team.id);
    const canInvite = hasClanPermission(ctx.guildId, team, ctx.userId, 'invite_members', ctx.guildConfig);
    const canEdit = hasClanPermission(ctx.guildId, team, ctx.userId, 'edit_clan_info', ctx.guildConfig);
    const canManageRanks = hasClanPermission(ctx.guildId, team, ctx.userId, 'manage_tiers', ctx.guildConfig);
    const rank = clanRankForMember(ctx.guildId, team, ctx.userId, ctx.guildConfig);
    const clanBadge = listClanBadges(ctx.guildId).find((badge) => badge.id === team.badge) ?? null;

    const files = [];
    let thumbnail = null;
    if (clanBadge) {
      files.push(badgeAttachment(clanBadge));
      thumbnail = badgeImage(clanBadge);
    } else if (rank) {
      files.push(rankIconAttachment(ctx.guildId, rank.icon));
      thumbnail = rankIconUrl(ctx.guildId, rank.icon);
    }

    const embed = buildEmbed({
      title: `${team.name} [${team.tag}]`,
      color: team.color ?? COLORS.brand,
      thumbnail,
      fields: [
        {
          name: 'Your rank',
          value: `**${rank?.label ?? 'Member'}**${rank ? `\nTier ${rank.tier} · ${rank.tierName}` : ''}`,
          inline: true,
        },
        { name: 'Members', value: `${memberCount(team.id)}`, inline: true },
        { name: 'War', value: war ? `vs ${war.opponent_team_id}` : 'None', inline: true },
        {
          name: 'Roster',
          value:
            truncate(
              members
                .map((member) => {
                  const memberRank = clanRankForMember(ctx.guildId, team, member.user_id, ctx.guildConfig);
                  return `${memberRank?.label ?? 'Member'} · <@${member.user_id}>`;
                })
                .join('\n'),
              1024,
            ) || '—',
        },
        {
          name: 'Clan badge',
          value: clanBadge ? `**${clanBadge.label}**` : 'Not uploaded — `/team badge upload`',
          inline: true,
        },
        {
          name: 'ORP zone',
          value: team.orp_zone ? '`registered`' : 'Not registered — use `/team orp`',
          inline: true,
        },
        { name: 'RaidLink', value: team.raid_channel_id ? `<#${team.raid_channel_id}>` : 'Not configured', inline: true },
      ],
      footer: canManageRanks
        ? 'Tier 5: /team rank edit · /team rank upload · /team transfer · /team disband'
        : 'Tier 3 invites · Tier 4 edits and promotions · Tier 5 manages ranks',
    });

    const controls = [
      row(
        button({ id: customId('team', 'invite'), label: 'Invite', disabled: !canInvite }),
        button({ id: customId('team', 'config'), label: 'Configure', disabled: !canEdit }),
        button({ id: customId('team', 'war'), label: 'War', disabled: !canEdit }),
        button({ id: customId('team', 'orp'), label: 'ORP zone', disabled: !canEdit }),
      ),
      row(button({ id: customId('team', 'leave'), label: 'Leave team', style: ButtonStyle.Danger })),
      navRow({ backPanel: 'team' }),
    ];

    return { embeds: [embed], components: controls, files };
  },
};
