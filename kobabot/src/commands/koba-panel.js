import { SlashCommandBuilder } from 'discord.js';

export default {
  data: new SlashCommandBuilder()
    .setName('koba-panel')
    .setDescription('Open the KOBA staff hub: licenses, fleet status, analytics, campaigns and polls.')
    .setDMPermission(false),
  access: 'official',
  async execute(ctx) {
    await ctx.panel('koba-hub');
  },
};
