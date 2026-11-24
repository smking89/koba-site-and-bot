import { ValidationError } from '../core/errors.js';
import { getSelection, toggleSet } from '../services/layout-selection.js';
import { normalizeStructureName } from '../services/template-builder.js';
import { layoutGroups, resolveTemplate } from '../panels/template-layout.js';

const keyOf = normalizeStructureName;

/** Buttons and menus of the manual layout screen. Choices are stored by name, never by id. */
export default {
  id: 'layout',
  access: 'admin',
  async execute(ctx) {
    const [action, templateId, arg] = ctx.args;
    const template = resolveTemplate(ctx, templateId);
    if (!template) throw new ValidationError('That template no longer exists.');
    const payload = template.payload ?? {};
    const selection = getSelection(ctx.guildId, ctx.userId, templateId);
    const groups = layoutGroups(payload);
    const show = () => ctx.panel('template-layout', { selected: templateId });

    if (action === 'cat') {
      selection.category = String(ctx.values?.[0] ?? '');
      selection.page = 0;
      return show();
    }
    if (action === 'tch') {
      const group = groups.find((entry) => entry.key === selection.category) ?? groups[0];
      const channel = group?.channels[Number(arg)];
      if (!channel) throw new ValidationError('That channel is not in the layout any more.');
      toggleSet(selection.offChannels, keyOf(channel.name));
      return show();
    }
    if (action === 'tcat') {
      const key = selection.category ?? groups[0]?.key;
      if (!key) throw new ValidationError('This layout has no categories.');
      toggleSet(selection.offCategories, key);
      return show();
    }
    if (action === 'prev' || action === 'next') {
      selection.page += action === 'next' ? 1 : -1;
      return show();
    }
    if (action === 'panels') {
      selection.view = 'panels';
      selection.page = 0;
      return show();
    }
    if (action === 'layout') {
      selection.view = 'layout';
      selection.page = 0;
      return show();
    }
    if (action === 'ppick') {
      selection.panelPick = String(ctx.values?.[0] ?? '');
      return show();
    }
    if (action === 'pon') {
      if (selection.panelPick) toggleSet(selection.offPanels, selection.panelPick);
      return show();
    }
    if (action === 'pdest') {
      const value = String(ctx.values?.[0] ?? '');
      const name = (payload.channels ?? []).find((channel) => keyOf(channel.name) === value)?.name;
      if (!selection.panelPick) return show();
      if (value === '__auto' || !name) selection.destinations.delete(selection.panelPick);
      else selection.destinations.set(selection.panelPick, name);
      return show();
    }
    if (action === 'reset') {
      selection.offCategories.clear();
      selection.offChannels.clear();
      selection.offPanels.clear();
      selection.destinations.clear();
      return ctx.panel('template-preview', { selected: templateId });
    }
    if (action === 'done') {
      selection.view = 'layout';
      selection.page = 0;
      return ctx.panel('template-preview', { selected: templateId });
    }
    return null;
  },
};
