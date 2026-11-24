import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { featuresPayload } from '../services/panel-deploy.js';

/** Player-facing catalogue of every KOBAbot system. */
export default {
  data: new SlashCommandBuilder()
    .setName('features')
    .setDescription('List every KOBAbot feature in one place.')
    .setDMPermission(false),
  access: 'player',
  async execute(ctx) {
    return ctx.reply({ ...featuresPayload(), flags: MessageFlags.Ephemeral });
  },
};