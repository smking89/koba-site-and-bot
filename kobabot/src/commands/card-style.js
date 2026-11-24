import { SlashCommandBuilder } from 'discord.js';

export default {
  data: new SlashCommandBuilder()
    .setName('card-style')
    .setDescription('Choose your playing-card deck for Blackjack, or upload your own.')
    .setDMPermission(false),
  access: 'player',
  async execute(ctx) {
    await ctx.panel('card-style');
  },
};
