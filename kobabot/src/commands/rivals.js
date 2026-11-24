import { SlashCommandBuilder } from 'discord.js';

export default {
  data: new SlashCommandBuilder()
    .setName('rivals')
    .setDescription('Find a rival and race to 3, 5 or 10 kills. Kills on the server count automatically.')
    .setDMPermission(false),
  access: 'player',
  async execute(ctx) {
    await ctx.panel('rivals');
  },
};
