import { createTemplate, deleteTemplate, findTemplateByName, getTemplate, listTemplates } from '../db/repositories/templates.js';
import { applyGuildTemplate, captureGuildTemplate, decodeTemplateSections, encodeTemplateSections } from '../services/template-service.js';
import { comboId, getPresetTemplate } from '../config/server-templates.js';
import { loadTemplateDraft, resetTemplateDraft } from '../services/template-builder.js';
import { modal, customId } from '../ui/components.js';
import { buildEmbed } from '../ui/embeds.js';
import { COLORS } from '../config/constants.js';
import { ValidationError } from '../core/errors.js';
import { guildPlan, planHasFeature } from '../services/plan-service.js';
import { clearSelection, getSelection, selectionToOptions } from '../services/layout-selection.js';

/** Per server: whether a rebuild is running, and when the server was last wiped. */
const rebuildState = new Map();

/** Admin template actions: save a snapshot, apply it, or delete it. */
export default {
  id: 'templates',
  access: 'admin',
  async execute(ctx) {
    const [action, templateId] = ctx.args;

    if (action === 'open') return ctx.panel('templates');

    if (action === 'new') {
      if (!planHasFeature(ctx.guildId, 'customTemplates')) {
        throw new ValidationError('Building a custom template is a Max feature. Pro includes every built-in and saved template.');
      }
      resetTemplateDraft(ctx.guildId, ctx.userId);
      return ctx.panel('template-editor');
    }

    if (action === 'combine') {
      const picked = ctx.values ?? [];
      const id = comboId(picked);
      if (!getPresetTemplate(id)) throw new ValidationError('Pick at least one category.');
      return ctx.panel('templates', { selected: id, notice: 'Combined layout ready. Press **Preview selected** to see it, then confirm to apply.' });
    }

    if (action === 'select') {
      return ctx.panel('templates', { selected: ctx.values?.[0] ?? templateId });
    }

    if (action === 'preview') {
      const preset = getPresetTemplate(templateId);
      if (!preset && !getTemplate(ctx.guildId, templateId)) throw new ValidationError('That template no longer exists.');
      return ctx.panel('template-preview', { selected: templateId });
    }

    if (action === 'edit') {
      if (!planHasFeature(ctx.guildId, 'customTemplates')) {
        throw new ValidationError('Editing a template from scratch is a Max feature. Pro can apply and save templates.');
      }
      if (getPresetTemplate(templateId)) {
        throw new ValidationError('Built-in layouts cannot be edited. Save the current server as a template to edit your own copy.');
      }
      const template = getTemplate(ctx.guildId, templateId);
      if (!template) throw new ValidationError('That template no longer exists.');
      loadTemplateDraft(ctx.guildId, ctx.userId, template);
      return ctx.panel('template-editor');
    }

    if (action === 'save') {
      if (!ctx.isModal) {
        return ctx.modal(
          modal({
            id: customId('templates', 'save'),
            title: 'Save server template',
            fields: [{ id: 'name', label: 'Template name', placeholder: 'Main server layout', required: true, maxLength: 60 }],
          }),
        );
      }

      const name = String(ctx.option('name') ?? '').trim();
      if (!name) throw new ValidationError('Give the template a name.');
      const savedLimit = guildPlan(ctx.guildId).limits.savedTemplates;
      if (savedLimit !== null && listTemplates(ctx.guildId).length >= savedLimit) {
        throw new ValidationError(
          `The Basic plan allows ${savedLimit} saved template. Delete it first or upgrade to Pro for every template.`,
        );
      }
      if (findTemplateByName(ctx.guildId, name)) {
        throw new ValidationError('A template with that name already exists. Delete it first or pick another name.');
      }

      const payload = await captureGuildTemplate(ctx.guild);
      const template = createTemplate({ guildId: ctx.guildId, name, payload, createdBy: ctx.userId });
      return ctx.panel('templates', {
        selected: template.id,
        notice: `Saved **${name}** with ${payload.roles.length} roles, ${payload.categories.length} categories and ${payload.channels.length} channels.`,
      });
    }

    if (action === 'apply') {
      // Applying always goes through the confirmation page: it replaces the
      // current layout, so it must never run straight from the templates panel.
      const preset = getPresetTemplate(templateId);
      if (!preset && !getTemplate(ctx.guildId, templateId)) throw new ValidationError('That template no longer exists.');
      return ctx.panel('template-preview', { selected: templateId });
    }

    if (action === 'parts') {
      const preset = getPresetTemplate(templateId);
      if (!preset && !getTemplate(ctx.guildId, templateId)) throw new ValidationError('That template no longer exists.');
      return ctx.panel('template-preview', {
        selected: templateId,
        sections: encodeTemplateSections(ctx.values ?? []),
      });
    }

    if (action === 'confirm' || action === 'add') {
      const preset = getPresetTemplate(templateId);
      const template = preset ?? getTemplate(ctx.guildId, templateId);
      if (!template) throw new ValidationError('That template no longer exists.');

      const sections = decodeTemplateSections(ctx.args?.[2]);
      const wipe = action === 'confirm';

      // One rebuild at a time, and not twice in a row. A replace deletes the very channel this message lives in, so the panel can
      // vanish mid-way: pressing the button again would just wipe the server a second time.
      const busy = rebuildState.get(ctx.guildId);
      if (busy?.running) throw new ValidationError('A rebuild is already running. It takes a few minutes. Wait for it to finish, do not press it again.');
      if (wipe && busy?.wipedAt && Date.now() - busy.wipedAt < 15 * 60_000) {
        throw new ValidationError('This server was just rebuilt. Check the channel list first. If something is missing, use **Add to server**, which deletes nothing.');
      }
      rebuildState.set(ctx.guildId, { ...(busy ?? {}), running: true });

      // Deleting a layout and recreating it can take longer than Discord's
      // three-second window.
      await ctx.deferUpdate();
      if (wipe) await ctx.edit({ embeds: [buildEmbed({ title: 'Rebuilding the server', color: COLORS.brand, description: 'The server is being deleted and rebuilt from the layout. This takes a few minutes. Do not press it again. You will get a message with the result.' })], components: [] }).catch(() => {});
      let result;
      try {
        result = await applyGuildTemplate(ctx.guild, template.payload, {
          actorId: ctx.userId,
          parts: sections,
          wipe,
          selection: selectionToOptions(getSelection(ctx.guildId, ctx.userId, templateId)),
        });
      } finally {
        rebuildState.set(ctx.guildId, { running: false, wipedAt: wipe ? Date.now() : busy?.wipedAt ?? null });
      }
      clearSelection(ctx.guildId, ctx.userId, templateId);
      const lines = [
        `Applied ${preset ? 'built-in layout ' : ''}**${template.name}**.`,
        result.wiped
          ? `Deleted ${result.wiped.channelsDeleted} channel(s) and ${result.wiped.rolesDeleted} role(s) first.`
          : null,
        `Created ${result.rolesCreated} role(s), ${result.categoriesCreated} category(s) and ${result.channelsCreated} channel(s).`,
        result.skipped ? `Skipped ${result.skipped} duplicate entries.` : null,
        result.staffMerged ? `Added ${result.staffMerged} role(s) to staff access.` : null,
        result.kitsAdded ? `Registered ${result.kitsAdded} kit(s) in the shop.` : null,
        result.roleBackup
          ? `Role backup \`${result.roleBackup.id}\` saved for ${result.roleBackup.memberCount} member(s).`
          : null,
        result.roleRestore
          ? `Restored ${result.roleRestore.restoredAssignments} role assignment(s) across ${result.roleRestore.restoredMembers} member(s)${result.roleRestore.rolesRecreated ? ` · recreated ${result.roleRestore.rolesRecreated} role(s)` : ''}.`
          : null,
        result.roleRestore?.missingMembers
          ? `${result.roleRestore.missingMembers} member(s) from the backup are no longer in the server.`
          : null,
        (result.duplicatesRemoved?.roles || result.duplicatesRemoved?.categories || result.duplicatesRemoved?.channels)
          ? `Cleaned up duplicates: ${result.duplicatesRemoved.roles} role(s), ${result.duplicatesRemoved.categories} categor(ies), ${result.duplicatesRemoved.channels} channel(s).`
          : null,
        result.duplicatesLeft?.length ? `Still doubled, and in use so left alone: ${result.duplicatesLeft.slice(0, 4).join('; ')}.` : null,
        result.panelChannelsCreated ? `Created ${result.panelChannelsCreated} channel(s) for panels that had no home.` : null,
        result.panelsPosted ? `Deployed ${result.panelsPosted} panel(s): ${result.panels.join(', ')}.` : null,
        result.errors.length ? `Warnings: ${result.errors.slice(0, 5).join('; ')}` : null,
      ].filter(Boolean);

      try {
        return await ctx.panel('templates', { selected: preset ? preset.id : template.id, notice: lines.join('\n') });
      } catch {
        // The channel this panel was in no longer exists (a replace deletes it). Send the result by direct message instead.
        const user = await ctx.client?.users?.fetch?.(ctx.userId).catch(() => null);
        await user?.send?.({ content: `**Server rebuild finished**\n${lines.join('\n')}`.slice(0, 1900) }).catch(() => {});
        return undefined;
      }
    }

    if (action === 'delete') {
      if (getPresetTemplate(templateId)) {
        throw new ValidationError('Built-in layouts cannot be deleted. Apply it, then edit your server freely.');
      }
      const template = getTemplate(ctx.guildId, templateId);
      if (!template) throw new ValidationError('That template no longer exists.');
      deleteTemplate(ctx.guildId, templateId);
      return ctx.panel('templates', { notice: `Deleted **${template.name}**.` });
    }

    return ctx.panel('templates');
  },
};
