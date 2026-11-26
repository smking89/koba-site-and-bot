import { SlashCommandBuilder } from 'discord.js';
import { runHomeAction } from '../components/home.js';

export default {
  data: new SlashCommandBuilder()
    .setName('home')
    .setDescription('Set your home in game, or teleport back to it.')
    .setDMPermission(false)
    .addStringOption((option) =>
      option
        .setName('action')
        .setDescription('What to do. Leave empty to open the home panel.')
        .addChoices(
          { name: 'Teleport home', value: 'home' },
          { name: 'Set my home where I stand', value: 'set' },
          { name: 'Teleport to the team home', value: 'team' },
          { name: 'Set the team home where I stand', value: 'setTeam' },
        ),
    ),
  access: 'player',
  async execute(ctx) {
    const action = ctx.option('action');
    if (!action) return ctx.panel('home');
    await ctx.defer({ ephemeral: true });
    return ctx.panel('home', { notice: await runHomeAction(ctx, action) });
  },
};
