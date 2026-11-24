import { SlashCommandBuilder } from 'discord.js';
import { linkPanelFor } from '../components/link.js';

/**
 * /link starts the guided flow: pick Xbox or PlayStation, verify in game, then
 * confirm your KOBAid (from the site) in a DM.
 */
export default {
  data: new SlashCommandBuilder()
    .setName('link')
    .setDescription('Link your Xbox or PlayStation account using your KOBAid from the site.')
    .setDMPermission(false),
  access: 'player',
  defer: 'ephemeral',
  async execute(ctx) {
    await ctx.edit(await linkPanelFor(ctx.userId));
  },
};
