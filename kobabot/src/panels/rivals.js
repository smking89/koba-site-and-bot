import { ButtonStyle } from 'discord.js';
import { COLORS } from '../config/constants.js';
import { getAccount } from '../db/repositories/players.js';
import { getCard } from '../db/repositories/rivals.js';
import { getLink } from '../db/repositories/links.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, navRow, row, stringSelect } from '../ui/components.js';
import { personalRank } from '../ui/rank-icons.js';
import { KILL_TARGETS, deckFor, incomingFor, killsOf, matchOf, opponentOf, windowLabels } from '../services/rivals-service.js';

const rankOf = (guildId, userId) => personalRank(Number(getAccount(guildId, userId)?.level ?? 1)).label;

/** /rivals: your card, who fits you, your callouts and your running match. */
export default {
  id: 'rivals',
  async render({ ctx, params }) {
    const { guildId, userId } = ctx;
    const card = getCard(guildId, userId);
    const match = matchOf(guildId, userId);
    const view = params.view ?? 'home';

    if (view === 'deck') {
      const deck = deckFor(guildId, userId);
      if (!card) return notice('Set up your card first', 'Press **Set up my card** so we can find players who fit you.', [row(button({ id: customId('rivals', 'card'), label: 'Set up my card', style: ButtonStyle.Primary }))]);
      if (deck.length === 0) {
        return notice('Nobody to show right now', 'No other player with a card fits your play times yet. Ask friends to set their rival cards with `/rivals`, then check back.', [row(button({ id: customId('rivals', 'home'), label: 'Back' }))]);
      }
      const index = Math.min(Math.max(Number(params.idx) || 0, 0), deck.length - 1);
      const { card: theirs, score } = deck[index];
      const their = getAccount(guildId, theirs.user_id);
      const embed = buildEmbed({
        title: 'Rival deck',
        color: COLORS.brand,
        description: `<@${theirs.user_id}> fits you **${score}%**. Call them out, or pass.`,
        fields: [
          { name: 'Rank', value: `**${rankOf(guildId, theirs.user_id)}** · level ${Number(their?.level ?? 1)}`, inline: true },
          { name: 'Region', value: theirs.region ?? 'Not set', inline: true },
          { name: 'Rival wins', value: String(Number(their?.rival_wins ?? 0)), inline: true },
          { name: 'Plays', value: windowLabels(theirs.windows).join(', ') || 'Anytime', inline: false },
        ],
        footer: `Player ${index + 1} of ${deck.length}`,
      });
      return {
        embeds: [embed],
        components: [
          row(
            ...KILL_TARGETS.map((kills) => button({ id: customId('rivals', 'call', theirs.user_id, String(kills)), label: `Call out · ${kills}`, style: ButtonStyle.Danger })),
            button({ id: customId('rivals', 'pass', theirs.user_id, String(index)), label: 'Pass' }),
            button({ id: customId('rivals', 'deck', String(index + 1 >= deck.length ? 0 : index + 1)), label: 'Next' }),
          ),
          navRow({ backPanel: 'rivals', showRefresh: false }),
        ],
      };
    }

    if (view === 'incoming') {
      const from = params.fromId;
      const entry = incomingFor(guildId, userId).find((item) => item.from_id === from);
      if (!entry) return notice('That callout is gone', 'It was answered or it expired.', [row(button({ id: customId('rivals', 'home'), label: 'Back' }))]);
      return {
        embeds: [buildEmbed({ title: 'You were called out', color: COLORS.danger, description: `<@${from}> wants a race to **${entry.target} kills**. Kills on the server count automatically.`, fields: [{ name: 'Their rank', value: rankOf(guildId, from), inline: true }] })],
        components: [row(
          button({ id: customId('rivals', 'accept', from, 'pn'), label: 'Accept', style: ButtonStyle.Success }),
          button({ id: customId('rivals', 'decline', from, 'pn'), label: 'Pass' }),
          button({ id: customId('rivals', 'home'), label: 'Back' }),
        )],
      };
    }

    if (view === 'match' && match) return matchView(ctx, match, params.notice);

    // Home
    const link = getLink(guildId, userId);
    const incoming = incomingFor(guildId, userId);
    const account = getAccount(guildId, userId);
    const fields = [
      { name: 'Your card', value: card ? `${card.looking ? 'Looking' : 'Not looking'} · ${card.region ?? 'No region'}\nPlays: ${windowLabels(card.windows).join(', ') || 'Anytime'}` : 'Not set up yet.', inline: false },
      { name: 'Gamertag', value: link?.gamertag ? `\`${link.gamertag}\`` : 'Not linked. Use `/link`.', inline: true },
      { name: 'Rank', value: `**${rankOf(guildId, userId)}**`, inline: true },
      { name: 'Rival wins', value: String(Number(account?.rival_wins ?? 0)), inline: true },
    ];
    if (match) fields.push({ name: 'Running match', value: `You **${killsOf(match, userId)}** vs <@${opponentOf(match, userId)}> **${killsOf(match, opponentOf(match, userId))}** · first to ${match.target}`, inline: false });
    if (incoming.length) fields.push({ name: 'Callouts for you', value: incoming.map((item) => `<@${item.from_id}> · race to ${item.target}`).join('\n'), inline: false });

    const embed = buildEmbed({
      title: 'Rivals',
      color: COLORS.brand,
      description: params.notice ?? 'Set your card, browse players who fit your play times, call one out and race to 3, 5 or 10 kills. Kills on the server count automatically.',
      fields,
      footer: 'Matches end after 48 hours. Wins add KOBA Score and rival wins.',
    });
    const controls = [
      row(
        button({ id: customId('rivals', 'card'), label: card ? 'Edit my card' : 'Set up my card', style: card ? ButtonStyle.Secondary : ButtonStyle.Primary }),
        button({ id: customId('rivals', 'deck', '0'), label: 'Browse players', style: ButtonStyle.Primary, disabled: !card || Boolean(match) }),
        button({ id: customId('rivals', 'match'), label: 'My match', disabled: !match }),
      ),
    ];
    if (incoming.length) {
      controls.push(row(stringSelect({
        id: customId('rivals', 'incoming'),
        placeholder: 'Answer a callout',
        options: incoming.slice(0, 25).map((item) => ({ label: `Callout · race to ${item.target}`, value: item.from_id, description: `From ${item.from_id}`.slice(0, 100) })),
      })));
    }
    controls.push(navRow({ backPanel: 'rivals', showRefresh: true }));
    return { embeds: [embed], components: controls };
  },
};

function notice(title, text, components) {
  return { embeds: [buildEmbed({ title: `${title}`, color: COLORS.brand, description: text })], components };
}

function matchView(ctx, match, text) {
  const me = ctx.userId;
  const them = opponentOf(match, me);
  const embed = buildEmbed({
    title: 'Your rival match',
    color: COLORS.danger,
    description: text ?? `First to **${match.target} kills** wins. Kills on the server count automatically.`,
    fields: [
      { name: 'You', value: `<@${me}> · **${killsOf(match, me)}**`, inline: true },
      { name: 'Rival', value: `<@${them}> · **${killsOf(match, them)}**`, inline: true },
      { name: 'Ends', value: `<t:${Math.floor(match.expires_at / 1000)}:R>`, inline: true },
    ],
  });
  const noKills = Number(match.a_kills) + Number(match.b_kills) === 0;
  return {
    embeds: [embed],
    components: [row(
      button({ id: customId('rivals', 'match'), label: 'Refresh' }),
      button({ id: customId('rivals', 'concede', match.id), label: 'Concede', style: ButtonStyle.Danger }),
      button({ id: customId('rivals', 'cancel', match.id), label: 'Cancel match', disabled: !noKills }),
      button({ id: customId('rivals', 'home'), label: 'Back' }),
    )],
  };
}
