import { ButtonStyle, ChannelType } from 'discord.js';
import { getPresetTemplate } from '../config/server-templates.js';
import { getTemplate } from '../db/repositories/templates.js';
import { PANEL_DEFINITIONS, PANEL_HOME } from '../services/panel-deploy.js';
import { getSelection } from '../services/layout-selection.js';
import { normalizeStructureName } from '../services/template-builder.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, row, stringSelect } from '../ui/components.js';
import { truncate } from '../utils/format.js';

/**
 * Manual layout: every category, channel and panel of a template is a switch.
 * Green means it will be created, red means it is left out. Panels can also be
 * pointed at any channel of the layout by picking its name from a menu, so no
 * Discord id is ever needed.
 */

export const CHANNEL_PAGE = 15;
const DEST_PAGE = 24;
const keyOf = normalizeStructureName;
const isPostableType = (type) => type === ChannelType.GuildText || type === ChannelType.GuildAnnouncement;

export function resolveTemplate(ctx, selected) {
  const preset = selected ? getPresetTemplate(selected) : null;
  return preset ?? (selected ? getTemplate(ctx.guildId, selected) : null);
}

/** Groups the layout's channels under their categories, in layout order. */
export function layoutGroups(payload) {
  const groups = (payload.categories ?? []).map((category) => ({ key: keyOf(category.name), name: category.name, channels: [] }));
  const byKey = new Map(groups.map((group) => [group.key, group]));
  const loose = { key: '__none', name: 'No category', channels: [] };
  for (const channel of payload.channels ?? []) {
    const group = channel.parentName ? byKey.get(keyOf(channel.parentName)) : null;
    (group ?? loose).channels.push(channel);
  }
  return loose.channels.length ? [...groups, loose] : groups;
}

const state = (on) => (on ? 'On' : 'Off');

export default {
  id: 'template-layout',
  async render({ ctx, params }) {
    const selected = params.selected;
    const template = resolveTemplate(ctx, selected);
    if (!template) {
      return {
        embeds: [buildEmbed({ title: 'Manual layout', color: COLORS.brand, description: 'That template no longer exists.' })],
        components: [row(button({ id: customId('templates', 'open'), label: 'Templates' }))],
      };
    }

    const payload = template.payload ?? {};
    const selection = getSelection(ctx.guildId, ctx.userId, selected);
    const groups = layoutGroups(payload);
    const panelTypes = Object.keys(PANEL_DEFINITIONS);

    if (selection.view === 'panels') return panelsView({ selected, template, payload, selection, panelTypes });

    let group = groups.find((entry) => entry.key === selection.category) ?? groups[0];
    if (group) selection.category = group.key;
    const categoryOn = group ? !selection.offCategories.has(group.key) : true;
    const pages = Math.max(1, Math.ceil((group?.channels.length ?? 0) / CHANNEL_PAGE));
    selection.page = Math.min(Math.max(0, selection.page), pages - 1);
    const slice = (group?.channels ?? []).slice(selection.page * CHANNEL_PAGE, (selection.page + 1) * CHANNEL_PAGE);

    const offCats = groups.filter((entry) => selection.offCategories.has(entry.key)).length;
    const totalChannels = (payload.channels ?? []).length;
    const offChannels = (payload.channels ?? []).filter((entry) => selection.offChannels.has(keyOf(entry.name)) || (entry.parentName && selection.offCategories.has(keyOf(entry.parentName)))).length;

    const embed = buildEmbed({
      title: `Manual layout · ${truncate(template.name, 120)}`,
      color: COLORS.brand,
      description:
        'Press a category or channel to switch it. **Green = on** (it will be created) · **red = off** (left out). A red category leaves out all of its channels. Open **Panels** to choose which panels go live and in which channel — no ids needed.',
      fields: [
        { name: 'Now editing', value: group ? `**${truncate(group.name, 200)}** · ${state(categoryOn)} · ${group.channels.length} channel(s) · page ${selection.page + 1}/${pages}` : 'This layout has no categories.' },
        { name: 'Summary', value: `${groups.length - offCats}/${groups.length} categories on · ${totalChannels - offChannels}/${totalChannels} channels on · ${panelTypes.length - selection.offPanels.size}/${panelTypes.length} panels on` },
      ],
      footer: 'Nothing is created until you confirm on the previous page',
    });

    const controls = [];
    if (groups.length) {
      controls.push(
        row(
          stringSelect({
            id: customId('layout', 'cat', selected),
            placeholder: 'Choose a category to edit',
            options: groups.slice(0, 25).map((entry) => ({
              label: truncate(entry.name, 90),
              value: entry.key,
              description: `${state(!selection.offCategories.has(entry.key))} · ${entry.channels.length} channel(s)`,
              default: entry.key === group?.key,
            })),
          }),
        ),
      );
    }
    for (let i = 0; i < slice.length; i += 5) {
      controls.push(
        row(
          ...slice.slice(i, i + 5).map((channel, offset) => {
            const on = !selection.offChannels.has(keyOf(channel.name)) && categoryOn;
            return button({
              id: customId('layout', 'tch', selected, selection.page * CHANNEL_PAGE + i + offset),
              label: channel.name,
              style: on ? ButtonStyle.Success : ButtonStyle.Danger,
              disabled: !categoryOn,
            });
          }),
        ),
      );
    }
    controls.push(
      row(
        button({ id: customId('layout', 'tcat', selected), label: categoryOn ? 'Category on' : 'Category off', style: categoryOn ? ButtonStyle.Success : ButtonStyle.Danger, disabled: !group }),
        button({ id: customId('layout', 'prev', selected), label: 'Previous', disabled: selection.page <= 0 }),
        button({ id: customId('layout', 'next', selected), label: 'Next', disabled: selection.page >= pages - 1 }),
        button({ id: customId('layout', 'panels', selected), label: 'Panels' }),
        button({ id: customId('layout', 'done', selected), label: 'Done', style: ButtonStyle.Primary }),
      ),
    );
    return { embeds: [embed], components: controls.slice(0, 5) };
  },
};

function destinationChannels(payload, selection) {
  return (payload.channels ?? []).filter((channel) => {
    if (!isPostableType(channel.type)) return false;
    if (selection.offChannels.has(keyOf(channel.name))) return false;
    return !(channel.parentName && selection.offCategories.has(keyOf(channel.parentName)));
  });
}

function panelsView({ selected, template, payload, selection, panelTypes }) {
  const pick = panelTypes.includes(selection.panelPick) ? selection.panelPick : panelTypes[0];
  selection.panelPick = pick;
  const pickOn = !selection.offPanels.has(pick);
  const destinations = destinationChannels(payload, selection);
  const pages = Math.max(1, Math.ceil(destinations.length / DEST_PAGE));
  selection.page = Math.min(Math.max(0, selection.page), pages - 1);
  const pageItems = destinations.slice(selection.page * DEST_PAGE, (selection.page + 1) * DEST_PAGE);
  const chosen = selection.destinations.get(pick);

  const lines = panelTypes.map((type) => {
    const on = !selection.offPanels.has(type);
    const where = selection.destinations.get(type) ?? PANEL_HOME[type]?.name ?? 'auto';
    return `**${type}** · ${state(on)} → ${on ? truncate(String(where), 60) : '*left out*'}`;
  });

  const embed = buildEmbed({
    title: `Panels · ${truncate(template.name, 120)}`,
    color: COLORS.brand,
    description:
      'Every panel goes live when the layout is applied. Pick a panel, switch it **on** or **off**, and choose which channel of the layout it is posted in. Panels you leave on **Auto** use the best matching channel, or get their own channel in a **kobabot** category.',
    fields: [{ name: `Panels · ${panelTypes.length - selection.offPanels.size}/${panelTypes.length} on`, value: truncate(lines.join('\n'), 1024) }],
    footer: 'Nothing is created until you confirm on the previous page',
  });

  const destOptions = [
    { label: 'Auto — best match or a new channel', value: '__auto', description: 'Let KOBAbot choose', default: !chosen },
    ...pageItems.slice(0, 24).map((channel) => ({
      label: truncate(channel.name, 90),
      value: keyOf(channel.name).slice(0, 100),
      description: channel.parentName ? truncate(`in ${channel.parentName}`, 100) : undefined,
      default: chosen ? keyOf(chosen) === keyOf(channel.name) : false,
    })),
  ];

  return {
    embeds: [embed],
    components: [
      row(
        stringSelect({
          id: customId('layout', 'ppick', selected),
          placeholder: 'Choose a panel',
          options: panelTypes.map((type) => ({ label: type, value: type, description: state(!selection.offPanels.has(type)), default: type === pick })),
        }),
      ),
      row(stringSelect({ id: customId('layout', 'pdest', selected), placeholder: `Where does ${pick} go?`, options: destOptions })),
      row(
        button({ id: customId('layout', 'pon', selected), label: pickOn ? `${pick} on` : `${pick} off`, style: pickOn ? ButtonStyle.Success : ButtonStyle.Danger }),
        button({ id: customId('layout', 'prev', selected), label: 'Previous', disabled: selection.page <= 0 }),
        button({ id: customId('layout', 'next', selected), label: 'Next', disabled: selection.page >= pages - 1 }),
        button({ id: customId('layout', 'layout', selected), label: 'Categories' }),
        button({ id: customId('layout', 'done', selected), label: 'Done', style: ButtonStyle.Primary }),
      ),
    ],
  };
}
