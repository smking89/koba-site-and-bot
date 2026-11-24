import { SlashCommandBuilder } from 'discord.js';

export default {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Set up KOBAbot step by step: game server, channels, play style and staff.')
    .setDMPermission(false),
  access: 'admin',
  async execute(ctx) {
    await ctx.panel('setup', { step: 'start' });
  },
};
