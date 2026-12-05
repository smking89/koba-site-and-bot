import { SlashCommandBuilder } from 'discord.js';

export default {
  data: new SlashCommandBuilder()
    .setName('kit-panel')
    .setDescription('Register kits and manage deliveries from one panel.')
    .setDMPermission(false),
  access: 'restricted',
  // Acknowledge first: the panel is built afterwards, so a slow render or a
  // Discord hiccup can never turn into "The application did not respond".
  defer: 'ephemeral',
  async execute(ctx) {
    await ctx.panel('kit-panel');
  },
};
