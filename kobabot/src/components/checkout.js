import { ValidationError } from '../core/errors.js';
import { startTrial, trialForGuild } from '../services/plan-service.js';
import { TRIAL_DAYS } from '../config/plans.js';
import { relativeTimestamp } from '../utils/format.js';

/** Checkout buttons: the one-time two-month Pro or Max trial. */
export default {
  id: 'checkout',
  access: 'admin',
  async execute(ctx) {
    const [action] = ctx.args;

    if (action === 'trial') {
      const tier = ctx.args?.[1] === 'max' ? 'max' : 'pro';
      if (trialForGuild(ctx.guildId)) {
        throw new ValidationError(`This server has already used its ${TRIAL_DAYS}-day trial.`);
      }
      const plan = startTrial({ guildId: ctx.guildId, tier, actorId: ctx.userId, ownerId: ctx.guild?.ownerId ?? null });
      return ctx.panel('checkout', {
        notice: `${plan.label} trial started. This server has every ${plan.label} feature for 1 Discord server and 1 game server until ${relativeTimestamp(plan.expiresAt, 'f')}.`,
      });
    }

    return ctx.panel('checkout');
  },
};
