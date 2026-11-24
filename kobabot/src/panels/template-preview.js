import { ButtonStyle } from 'discord.js';
import { getPresetTemplate } from '../config/server-templates.js';
import { getTemplate } from '../db/repositories/templates.js';
import { filterTemplateParts, planGuildTemplate, TEMPLATE_SECTIONS, decodeTemplateSections, encodeTemplateSections } from '../services/template-service.js';
import { planAllPanels } from '../services/panel-deploy.js';
import { applyLayoutSelection, getSelection, selectionIsDefault, selectionToOptions } from '../services/layout-selection.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, navRow, row, stringSelect } from '../ui/components.js';
import { truncate } from '../utils/format.js';

/**
 * Confirmation page for a template apply.
 *
 * Applying a template replaces the layout: the confirm button is the only way
 * to run it, and it wipes channels, categories and roles first. Admins choose
 * which sections the layout should add before confirming.
 */
export default {
  id: 'template-preview',
  async render({ ctx, params }) {
    const selected = params.selected;
    const preset = selected ? getPresetTemplate(selected) : null;
    const template = preset ?? (selected ? getTemplate(ctx.guildId, selected) : null);
    if (!template) {
      return {
        embeds: [
          buildEmbed({
            title: 'Template preview',
            color: COLORS.brand,
            description: selected
              ? 'That template no longer exists. Pick another layout from the templates panel.'
              : 'Pick a built-in layout or saved template first, then press **Preview selected**.',
            footer: 'Preview only · nothing has been created yet',
          }),
        ],
        components: [navRow({ backPanel: 'templates' })],
      };
    }

    const sections = params.sections ? decodeTemplateSections(params.sections) : TEMPLATE_SECTIONS.map((entry) => entry.id);
    const selection = getSelection(ctx.guildId, ctx.userId, selected);
    const custom = !selectionIsDefault(selection);
    const chosen = applyLayoutSelection(filterTemplateParts(template.payload ?? {}, sections), selectionToOptions(selection));
    const payload = chosen.template;
    const plan = planGuildTemplate(ctx.guild, payload);
    const panels = planAllPanels(payload, { skip: chosen.skipPanels, destinations: chosen.destinations });
    const kits = payload.kits ?? [];

    const groups = new Map();
    for (const channel of plan.channels) {
      const parent = channel.parentName ?? 'No category';
      groups.set(parent, [...(groups.get(parent) ?? []), channel.name]);
    }

    const sectionText = TEMPLATE_SECTIONS.map(
      (entry) => `**${entry.label}** · ${sections.includes(entry.id) ? 'Included' : 'Left out'} — ${entry.description}`,
    ).join('\n');

    const roles = plan.roles.map((entry) => entry.name).join(', ') || 'None';
    const categoryNames = plan.categories.map((entry) => entry.name).join(' · ') || 'None';
    const channelText =
      [...groups].map(([parent, names]) => `**${parent}**: ${names.join(', ')}`).join('\n') || 'None';
    const panelText =
      panels.map((entry) => `**${entry.type}** → ${entry.channelName}${entry.create ? ' *(new channel)*' : ''}`).join('\n') || 'No panels selected';

    const embed = buildEmbed({
      title: `Confirm · ${truncate(template.name, 180)}`,
      color: COLORS.danger ?? COLORS.brand,
      description:
        '**Add to server** is the safe choice: it creates what is missing from the layout and **deletes nothing**. **Replace whole server** rebuilds from scratch: it **deletes every channel, category and role** the bot can remove first, then creates the sections ticked below, and takes a few minutes. Press it once only. @everyone, bot/integration roles and roles above KOBAbot are kept. Every member’s roles are backed up first and restored automatically after the rebuild.',
      fields: [
        {
          name: 'Add to server',
          value: 'Deletes nothing. Existing roles, categories and channels with the same name are reused.',
        },
        {
          name: 'Replace whole server deletes first',
          value: 'All channels and categories · every role below KOBAbot (managed roles are kept)',
        },
        {
          name: 'Will create',
          value: `${plan.roles.length} role(s) · ${plan.categories.length} category(s) · ${plan.channels.length} channel(s) · ${panels.length} panel(s) · ${kits.length} kit(s)`,
        },
        {
          name: custom ? 'Manual layout (custom)' : 'Manual layout',
          value: custom
            ? `${selection.offCategories.size} categor(ies) off · ${selection.offChannels.size} channel(s) off · ${selection.offPanels.size} panel(s) off · ${selection.destinations.size} panel destination(s) set`
            : 'Everything is on. Press **Customize layout** to switch categories, channels and panels **on** or **off** and choose what goes where.',
        },
        { name: 'Choose sections', value: truncate(sectionText, 1024) },
        { name: `Roles · ${plan.roles.length}`, value: truncate(roles, 1024) },
        { name: `Categories · ${plan.categories.length}`, value: truncate(categoryNames, 1024) },
        { name: `Channels · ${plan.channels.length}`, value: truncate(channelText, 1024) },
        { name: 'Panels', value: truncate(panelText, 1024) },
        {
          name: 'Kits',
          value: kits.length ? truncate(kits.map((kit) => `**${kit.name}** · ${Number(kit.price).toLocaleString()} coins`).join('\n'), 1024) : 'None',
        },
      ],
      footer: 'Nothing happens until you press a button · Replace whole server deletes the current layout',
    });

    const encoded = encodeTemplateSections(sections);

    return {
      embeds: [embed],
      components: [
        row(
          stringSelect({
            id: customId('templates', 'parts', selected),
            placeholder: 'Choose which sections this layout adds',
            min: 1,
            max: TEMPLATE_SECTIONS.length,
            options: TEMPLATE_SECTIONS.map((entry) => ({
              label: entry.label,
              value: entry.id,
              description: entry.description,
              default: sections.includes(entry.id),
            })),
          }),
        ),
        row(
          button({
            id: customId('templates', 'add', selected, encoded),
            label: 'Add to server (keeps everything)',
            style: ButtonStyle.Success,
          }),
          button({
            id: customId('templates', 'confirm', selected, encoded),
            label: 'Replace whole server',
            style: ButtonStyle.Danger,
          }),
          button({ id: customId('layout', 'layout', selected), label: 'Customize layout', style: ButtonStyle.Primary }),
          ...(custom ? [button({ id: customId('layout', 'reset', selected), label: 'Reset' })] : []),
          button({ id: customId('templates', 'open'), label: 'Cancel' }),
        ),
        navRow({ backPanel: 'templates', showClose: false }),
      ],
    };
  },
};
