import { identityFor, goHome, setHome } from '../services/homes-service.js';

/** Runs one home action for the member and returns the sentence to show them. */
export async function runHomeAction(ctx, action) {
  try {
    const who = identityFor(ctx.guildId, ctx.userId);
    const team = action === 'team' || action === 'setTeam';
    const result = action === 'set' || action === 'setTeam'
      ? await setHome({ guildId: ctx.guildId, who, team, actorId: ctx.userId })
      : await goHome({ guildId: ctx.guildId, who, team });
    return result.message;
  } catch (error) {
    return error?.userMessage ?? error?.message ?? 'That did not work. Try again in a moment.';
  }
}

/** Home panel buttons: set home, go home, set team home, team home. */
export default {
  id: 'home',
  access: 'player',
  async execute(ctx) {
    const [action] = ctx.args;
    if (!['set', 'home', 'setTeam', 'team', 'refresh'].includes(action)) return ctx.panel('home');
    if (action === 'refresh') return ctx.panel('home');
    // Asking the game server for a position can take a few seconds.
    await ctx.deferUpdate();
    return ctx.panel('home', { notice: await runHomeAction(ctx, action) });
  },
};
