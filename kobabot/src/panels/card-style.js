import { AttachmentBuilder, ButtonStyle } from 'discord.js';
import { basename } from 'node:path';
import { cardBackPath } from '../services/blackjack-image.js';
import { getPref } from '../db/repositories/prefs.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, navRow, row } from '../ui/components.js';

const BACK_LABELS = Object.freeze({
  classic: 'Classic Red',
  koba: 'KOBA Blue',
  nebula: 'Nebula Green',
});

/** /card-style panel: pick a real deck back or register custom artwork. */
export default {
  id: 'card-style',
  async render({ ctx, params }) {
    const current = getPref(ctx.guildId, ctx.userId, 'cardBack', 'classic');
    const customUrl = getPref(ctx.guildId, ctx.userId, 'cardBackUrl', null);
    const deckKey = BACK_LABELS[current] ? current : 'classic';
    const backFile = cardBackPath(deckKey);
    const usingCustom = current === 'custom' && Boolean(customUrl);
    const image = usingCustom ? customUrl : `attachment://${basename(backFile)}`;
    const files = usingCustom ? [] : [new AttachmentBuilder(backFile, { name: basename(backFile) })];

    const embed = buildEmbed({
      title: 'Card Style',
      color: COLORS.brand,
      description:
        params.notice ??
        'Pick the playing-card back used by Blackjack. Each deck ships with its own matching table, and your choice is saved per server. Colour Clash always uses its own cards.',
      fields: [
        { name: 'Current deck', value: `\`${usingCustom ? 'custom' : BACK_LABELS[deckKey]}\``, inline: true },
        { name: 'Custom artwork', value: customUrl ? `[uploaded asset](${customUrl})` : 'Not set', inline: true },
        {
          name: 'Decks',
          value: Object.entries(BACK_LABELS)
            .map(([, label]) => `\`${label}\``)
            .join(' · '),
        },
      ],
      image,
      footer: 'Custom artwork must be a direct image URL',
    });

    const controls = [
      row(
        ...Object.entries(BACK_LABELS).map(([key, label]) =>
          button({
            id: customId('card', 'set', key),
            label,
            style: current === key ? ButtonStyle.Success : ButtonStyle.Secondary,
          }),
        ),
      ),
      row(
        button({ id: customId('card', 'custom'), label: 'Upload custom art' }),
        button({ id: customId('card', 'reset'), label: 'Reset', style: ButtonStyle.Danger }),
      ),
      navRow({ backPanel: 'card-style' }),
    ];

    return { embeds: [embed], components: controls, files };
  },
};
