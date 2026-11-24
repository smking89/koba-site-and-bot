import { SlashCommandBuilder } from 'discord.js';
import { runHealthChecks } from '../services/health-service.js';

export default {
  data: new SlashCommandBuilder()
    .setName('doctor')
    .setDescription('Check that everything works and fix what does not.')
    .setDMPermission(false),
  access: 'admin',
  defer: 'ephemeral',
  async execute(ctx) {
    await ctx.panel('doctor', { report: await runHealthChecks(ctx.guild) });
  },
};
