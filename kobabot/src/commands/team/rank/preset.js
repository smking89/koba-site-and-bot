import { MessageFlags } from 'discord.js';
import { applyClanPreset, applyClanTemplate, clanRanks, listClanPresets, saveClanPreset } from '../../../services/clan-service.js';
import { CLAN_RANK_TEMPLATES } from '../../../config/clan-ranks.js';
import { buildEmbed } from '../../../ui/embeds.js';
import { COLORS } from '../../../config/constants.js';
import { ValidationError } from '../../../core/errors.js';

/** /team rank preset — apply a built-in, save the server ladder, or apply a saved preset. */
export default {
  name: 'preset',
  description: 'Owner: apply a built-in template, save the ladder, or apply a saved preset.',
  access: 'restricted',
  configure(sub) {
    sub.addStringOption((option) =>
      option
        .setName('action')
        .setDescription('What to do')
        .setRequired(true)
        .addChoices(
          { name: 'Apply a built-in template', value: 'template' },
          { name: 'Save current ladder as a preset', value: 'save' },
          { name: 'Apply a saved preset', value: 'apply' },
        ),
    );
    sub.addIntegerOption((option) =>
      option
        .setName('template')
        .setDescription('Built-in rank template (for Apply a built-in template)')
        .addChoices(...CLAN_RANK_TEMPLATES.map((template) => ({ name: template.name, value: template.id }))),
    );
    sub.addStringOption((option) =>
      option
        .setName('name')
        .setDescription('Preset name (for Save or Apply a saved preset)')
        .setMaxLength(40)
        .setAutocomplete(true),
    );
    sub.addBooleanOption((option) =>
      option.setName('keep_clan_overrides').setDescription('Keep clan-level names/icons when applying a built-in').setRequired(false),
    );
  },
  async autocomplete(ctx) {
    const focused = ctx.interaction.options.getFocused(true);
    if (focused.name !== 'name') return ctx.interaction.respond([]);
    const query = String(focused.value ?? '').trim().toLowerCase();
    const choices = listClanPresets(ctx.guildId)
      .filter((preset) => !query || preset.name.toLowerCase().includes(query))
      .slice(0, 25)
      .map((preset) => ({ name: preset.name, value: preset.id }));
    await ctx.interaction.respond(choices);
  },
  async execute(ctx) {
    const action = String(ctx.option('action'));
    if (action === 'template') {
      const template = Number(ctx.option('template'));
      if (!template) throw new ValidationError('Choose a template to apply.');
      const keep = Boolean(ctx.option('keep_clan_overrides'));
      const result = applyClanTemplate(ctx.guildId, template, { actorId: ctx.userId, clearClanOverrides: !keep });
      const ranks = clanRanks(ctx.guildId);
      return ctx.reply({
        embeds: [
          buildEmbed({
            title: 'Server rank template applied',
            description: `**${result.template.name}** (${result.template.theme}) now runs the 25-rank ladder for every clan.${
              keep ? '\nClan-level names and icons were kept.' : '\nClan-level overrides were cleared so everyone sees the preset.'
            }`,
            fields: [
              { name: 'Tier 1', value: ranks.slice(0, 5).map((rank) => rank.label).join(' · '), inline: false },
              { name: 'Tier 2', value: ranks.slice(5, 12).map((rank) => rank.label).join(' · '), inline: false },
              { name: 'Tier 3', value: ranks.slice(12, 18).map((rank) => rank.label).join(' · '), inline: false },
              { name: 'Tier 4', value: ranks.slice(18, 24).map((rank) => rank.label).join(' · '), inline: false },
              { name: 'Tier 5', value: ranks[24]?.label ?? 'Leader', inline: false },
            ],
            color: COLORS.success,
          }),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (action === 'save') {
      const name = ctx.option('name');
      if (!name) throw new ValidationError('Give the preset a name.');
      const preset = saveClanPreset(ctx.guildId, name, { actorId: ctx.userId });
      return ctx.reply({
        embeds: [
          buildEmbed({
            description: `Saved **${preset.name}** as a 25-rank server preset. Apply it with \`/team rank preset action:apply name:${preset.name}\`.`,
            color: COLORS.success,
          }),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    const name = ctx.option('name');
    if (!name) throw new ValidationError('Choose a saved preset name.');
    const preset = applyClanPreset(ctx.guildId, name, { actorId: ctx.userId });
    return ctx.reply({
      embeds: [
        buildEmbed({
          description: `Applied **${preset.name}** to every clan. Clan-level overrides were cleared so the saved ladder is visible immediately.`,
          color: COLORS.success,
        }),
      ],
      flags: MessageFlags.Ephemeral,
    });
  },
};
