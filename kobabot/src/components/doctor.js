import { applyFix, runHealthChecks } from '../services/health-service.js';

/** /doctor buttons: check again, and one button per fix. */
export default {
  id: 'doctor',
  access: 'admin',
  async execute(ctx) {
    const [action, fixId] = ctx.args;
    await ctx.deferUpdate();
    const notice = action === 'fix' ? await applyFix(ctx.guild, String(fixId ?? ''), { actorId: ctx.userId }) : null;
    return ctx.panel('doctor', { report: await runHealthChecks(ctx.guild), notice });
  },
};
