import { MessageFlags } from 'discord.js';
import { getGuildSettings } from '../../../db/repositories/guilds.js';
import { getTeamForUser } from '../../../db/repositories/teams.js';
import { clanRanks, clanRankMode, clanTemplateName, permissionsForTier } from '../../../services/clan-service.js';
import { CLAN_RANK_MODES, CLAN_RANK_TIERS } from '../../../config/clan-ranks.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';
import { truncate } from '../../../utils/format.js';

const MODE_LABELS = {
  locked: 'Locked template',
  custom: 'Clan custom (text + built-in icons)',
  full: 'Full freedom (custom uploads)',
};

/** /team rank list — the clan's five-tier, 25-rank ladder. */
export default {
  name: 'list',
  description: 'List the clan rank ladder and its five permission tiers.',
  access: 'team',
  async execute(ctx) {
    const settings = getGuildSettings(ctx.guildId);
    const team = getTeamForUser(ctx.guildId, ctx.userId);
    const ranks = clanRanks(ctx.guildId, team?.id ?? null, settings);
    const mode = clanRankMode(settings);

    const fields = CLAN_RANK_TIERS.map((tier) => {
      const rows = ranks.filter((rank) => rank.tier === tier.tier);
      const permissions = permissionsForTier(tier.tier, settings);
      return {
        name: `Tier ${tier.tier} · ${tier.name} · ranks ${tier.min}-${tier.max}`,
        value: truncate(
          `${rows.map((rank) => `**${rank.position}.** ${rank.label}`).join(' · ')}\n${permissions.length} permissions · ${tier.visual}`,
          1024,
        ),
        inline: false,
      };
    });

    await ctx.reply({
      embeds: [
        buildEmbed({
          title: 'Clan rank ladder',
          color: COLORS.brand,
          description: `**${clanTemplateName(settings)}** · ${MODE_LABELS[mode]}.\nEditing a tier permission updates every rank in that bracket instantly.`,
          fields,
          footer:
            mode === CLAN_RANK_MODES.LOCKED
              ? 'Server owner controls this ladder · /team rank preset'
              : 'Tier 5: /team rank edit · /team rank upload · /config clan',
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
