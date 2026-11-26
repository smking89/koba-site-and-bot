import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { deployOfficialPosts } from '../services/official-posts.js';
import {
  PANEL_DEFINITIONS,
  PANEL_HOME,
  ensurePanelChannel,
  findPanelChannel,
  inspectPanelMessage,
  planTemplatePanels,
  removeDuplicatePanels,
} from '../services/panel-deploy.js';

/** Configured fallbacks when a guild has no channel matching the name rule. */
const FALLBACKS = Object.freeze({ support: 'tickets', lfg: 'lfg' });

export default {
  data: new SlashCommandBuilder()
    .setName('deploy-panels')
    .setDescription('Check every panel and deploy any that are missing.')
    .setDMPermission(false),
  access: 'restricted',
  defer: 'ephemeral',
  async execute(ctx) {
    const guild = ctx.guild;
    const settings = getGuildSettings(ctx.guildId);
    const plan = planTemplatePanels({
      channels: [...guild.channels.cache.values()].map((channel) => ({ name: channel.name })),
    });

    const lines = [];
    let deployed = 0;
    let repaired = 0;
    let present = 0;
    let unreadable = 0;
    let noChannel = 0;
    let duplicates = 0;

    for (const [type, definition] of Object.entries(PANEL_DEFINITIONS)) {
      const entry = plan.find((item) => item.type === type);
      const fallbackId = FALLBACKS[type] ? settings.channels?.[FALLBACKS[type]] : null;
      let channel =
        (entry?.channelName ? findPanelChannel(guild, entry.channelName) : null) ??
        (fallbackId ? guild.channels.cache.get(fallbackId) : null);

      // No matching channel: make one. Nobody should have to create channels
      // or look up ids just to get a panel deployed.
      if (!channel) {
        try {
          channel = await ensurePanelChannel(
            guild,
            { type, channelName: PANEL_HOME[type]?.name ?? type },
            { staffRoleIds: settings.access?.staffRoleIds ?? [] },
          );
          lines.push(`**${type}** — created <#${channel.id}>`);
        } catch (error) {
          noChannel += 1;
          lines.push(`**${type}** — could not create a channel (${error.message})`);
          continue;
        }
      }

      const state = await inspectPanelMessage(channel, definition);
      const gone = await removeDuplicatePanels(state);
      if (gone) { duplicates += gone; lines.push(`**${type}** — removed ${gone} duplicate${gone === 1 ? '' : 's'} in <#${channel.id}>`); }
      if (state.found && state.hasButtons && !state.stale) {
        present += 1;
        continue;
      }
      if (state.unknown) {
        unreadable += 1;
        lines.push(`**${type}** — cannot read <#${channel.id}>`);
        continue;
      }

      try {
        if (state.found && state.message) {
          await state.message.edit({ ...definition.payload(), allowedMentions: { parse: [] } });
          repaired += 1;
          lines.push(`**${type}** — buttons restored in <#${channel.id}>`);
        } else {
          await channel.send({ ...definition.payload(), allowedMentions: { parse: [] } });
          deployed += 1;
          lines.push(`**${type}** — deployed in <#${channel.id}>`);
        }
      } catch (error) {
        lines.push(`**${type}** — failed: ${error.message}`);
      }
    }

    const official = await deployOfficialPosts(ctx.client, guild);
    deployed += official.posted.length;
    lines.push(...official.posted.map((entry) => `**official** — ${entry}`), ...official.missing.map((entry) => `**official** — ${entry}`));
    lines.push(...official.errors.map((entry) => `**official** — failed: ${entry}`));

    const summary = [
      `${deployed} deployed`,
      `${repaired} repaired`,
      `${present} already present`,
      duplicates ? `${duplicates} duplicate(s) removed` : null,
      noChannel ? `${noChannel} channel(s) missing` : null,
      unreadable ? `${unreadable} unreadable` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    await ctx.reply({
      embeds: [
        buildEmbed({
          title: 'Panel deployment',
          description: `${summary}\n\n${lines.slice(0, 18).join('\n') || 'Every panel is already in place.'}`,
          color: noChannel || unreadable ? COLORS.warning : COLORS.success,
          footer: 'KOBAbot · panel deployment',
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
