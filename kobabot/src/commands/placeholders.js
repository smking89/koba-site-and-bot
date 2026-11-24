import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import {
  configuredCurrencies,
  LEGACY_TOKENS,
  placeholderChoices,
} from '../services/rcon/placeholders.js';
import { chunkLines, paginateFields } from './commands.js';

const EXAMPLE_LAYOUTS = [
  '{KillerClanTag} {KillerPlayerName} · {KillerKobaScore} KOBA · BP {KillerBattlePassTier}',
  'killed {VictimPlayerName} · +{Stolen} {Currency} · {Distance}',
].join('\n');

function choiceLine(choice) {
  const embedNote = choice.embedOnly ? ' *(embeds only)*' : '';
  return `\`${choice.token}\` — ${choice.description}${embedNote}`;
}

/** Builds the paginated placeholder field set without touching Discord. */
export function placeholderPages(settings = null) {
  const choices = placeholderChoices({ settings });
  const byCategory = new Map();
  for (const choice of choices) {
    const lines = byCategory.get(choice.category) ?? [];
    lines.push(choiceLine(choice));
    byCategory.set(choice.category, lines);
  }

  const fields = [];
  for (const [category, lines] of byCategory) {
    chunkLines(lines).forEach((value, index) => {
      fields.push({ name: index === 0 ? category : `${category} (cont.)`, value });
    });
  }

  fields.push({
    name: 'Legacy Helios aliases',
    value: [...LEGACY_TOKENS].map((token) => `\`{${token}}\``).join(' · '),
  });
  fields.push({ name: 'Suggested first layout', value: `\`${EXAMPLE_LAYOUTS.replace('\n', '`\n`')}\`` });

  const currencyNote = configuredCurrencies(settings)
    .map((currency) => `\`{Currency:${currency.slug}}\` → ${currency.name}`)
    .join(' · ');
  fields.push({
    name: 'Currency labels',
    value: [
      currencyNote || '`{Currency}` uses the configured primary currency.',
      'All currency labels share the same wallet; there are no per-currency balances yet.',
    ].join('\n'),
  });

  const pages = paginateFields(fields);
  return pages.map((pageFields, index) =>
    buildEmbed({
      title: pages.length > 1 ? `Killfeed placeholders (${index + 1}/${pages.length})` : 'Killfeed placeholders',
      color: COLORS.brand,
      description:
        index === 0
          ? 'Use these tokens in `killfeed.layout`, `killfeed.regionalLayout` or `killfeed.globalLayout` under `/config killfeed`. Tokens are case-sensitive; unknown tokens stay visible so typos are easy to spot.'
          : null,
      fields: pageFields,
      footer: index === pages.length - 1 ? 'KOBAbot · killfeed placeholders' : null,
    }),
  );
}

export default {
  data: new SlashCommandBuilder()
    .setName('placeholders')
    .setDescription('List every killfeed template placeholder and how to use it.')
    .setDMPermission(false),
  access: 'restricted',
  defer: 'ephemeral',
  async execute(ctx) {
    const pages = placeholderPages(ctx.guildConfig ?? null);
    const first = await ctx.reply({ embeds: [pages[0]], flags: MessageFlags.Ephemeral });
    for (const embed of pages.slice(1)) {
      await ctx.followUp({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }
    return first;
  },
};
