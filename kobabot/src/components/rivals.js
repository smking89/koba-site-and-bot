import { ButtonStyle } from 'discord.js';
import { ValidationError } from '../core/errors.js';
import { getCard } from '../db/repositories/rivals.js';
import { button, customId, modal, row } from '../ui/components.js';
import {
  KILL_TARGETS, REGIONS, WINDOWS, acceptCallout, announceResult, callOut, cancelMatch, concede, declineCallout, matchOf, opponentOf, passOn, updateCard, windowLabels,
} from '../services/rivals-service.js';

const startedText = (match) =>
  `**Rival match started**: <@${match.a_id}> vs <@${match.b_id}>, first to **${match.target} kills**. Kills on the server count automatically. It ends <t:${Math.floor(match.expires_at / 1000)}:R>.`;

/** /rivals buttons, menus and the card form. */
export default {
  id: 'rivals',
  access: 'player',
  async execute(ctx) {
    const [action, a, b, c] = ctx.args;
    const { guildId, userId } = ctx;

    if (action === 'home') return ctx.panel('rivals');
    if (action === 'match') return ctx.panel('rivals', { view: 'match' });
    if (action === 'deck') return ctx.panel('rivals', { view: 'deck', idx: Number(a) || 0 });
    if (action === 'incoming') return ctx.panel('rivals', { view: 'incoming', fromId: ctx.values?.[0] });

    if (action === 'card') {
      if (!ctx.isModal) {
        const current = getCard(guildId, userId);
        return ctx.modal(
          modal({
            id: customId('rivals', 'card'),
            title: 'Your rival card',
            fields: [
              { id: 'region', label: `Region (${REGIONS.join(', ')})`, value: current?.region ?? '', placeholder: 'NA', required: true, maxLength: 2 },
              { id: 'windows', label: 'When you play', value: current ? windowLabels(current.windows).join(', ') : '', placeholder: 'weekday evenings, weekend nights (or anytime)', required: true, maxLength: 120 },
              { id: 'looking', label: 'Looking for a rival? (yes or no)', value: current && !current.looking ? 'no' : 'yes', required: false, maxLength: 3 },
            ],
          }),
        );
      }
      const looking = !/^n/i.test(String(ctx.option('looking') ?? 'yes').trim());
      updateCard({ guildId, userId, region: ctx.option('region'), windowsText: ctx.option('windows'), looking });
      return ctx.panel('rivals', { notice: 'Your rival card is saved. Press **Browse players** to find a rival.' });
    }

    if (action === 'pass') {
      passOn({ guildId, fromId: userId, toId: a });
      return ctx.panel('rivals', { view: 'deck', idx: Number(b) || 0 });
    }

    if (action === 'call') {
      const target = Number(b);
      const result = callOut({ guildId, fromId: userId, toId: a, target });
      if (result.match) {
        await ctx.interaction.channel?.send?.({ content: startedText(result.match), allowedMentions: { users: [result.match.a_id, result.match.b_id] } }).catch(() => {});
        return ctx.panel('rivals', { view: 'match', notice: `<@${a}> had called you out too, so it is a match. First to ${result.match.target} kills.` });
      }
      // Ask the other player in the channel, where they can answer with a button.
      await ctx.interaction.channel?.send?.({
        content: `<@${a}>, <@${userId}> called you out for a race to **${target} kills**. Do you accept?`,
        allowedMentions: { users: [a] },
        components: [row(
          button({ id: customId('rivals', 'accept', userId, 'ch'), label: 'Accept', style: ButtonStyle.Success }),
          button({ id: customId('rivals', 'decline', userId, 'ch'), label: 'Pass' }),
        )],
      }).catch(() => {});
      return ctx.panel('rivals', { view: 'deck', idx: 0, notice: `Called out <@${a}>. They can answer in this channel or with \`/rivals\`.` });
    }

    if (action === 'accept') {
      const match = acceptCallout({ guildId, fromId: a, toId: userId });
      if (b === 'ch') return ctx.update({ content: startedText(match), components: [], allowedMentions: { users: [match.a_id, match.b_id] } });
      await ctx.interaction.channel?.send?.({ content: startedText(match), allowedMentions: { users: [match.a_id, match.b_id] } }).catch(() => {});
      return ctx.panel('rivals', { view: 'match' });
    }

    if (action === 'decline') {
      declineCallout({ guildId, fromId: a, toId: userId });
      if (b === 'ch') return ctx.update({ content: `<@${userId}> passed on <@${a}>'s callout.`, components: [], allowedMentions: { users: [] } });
      return ctx.panel('rivals', { notice: 'You passed on that callout.' });
    }

    if (action === 'concede') {
      const match = concede({ matchId: a, userId });
      await announceResult(ctx.client, match);
      return ctx.panel('rivals', { notice: `You conceded to <@${opponentOf(match, userId)}>.` });
    }

    if (action === 'cancel') {
      cancelMatch({ matchId: a, userId });
      return ctx.panel('rivals', { notice: 'Match cancelled. Nobody had a kill yet, so nothing was lost.' });
    }

    return ctx.panel('rivals');
  },
};

export { KILL_TARGETS, WINDOWS, ValidationError, matchOf };
