import { TextInputStyle } from 'discord.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { modal, customId } from '../ui/components.js';
import { parseIntStrict } from '../utils/parse.js';
import { ValidationError } from '../core/errors.js';
import { applyQuickChatMap, autoKitSettings } from '../services/auto-kit-service.js';
import { quickChatLabel, quickChatPhrase, UNBIND_VALUE } from '../config/quick-chat.js';

const MAX_BIND_LENGTH = 80;
const MAX_MESSAGE_LENGTH = 200;

function normaliseBind(value) {
  const text = String(value ?? '').trim().toLowerCase().slice(0, MAX_BIND_LENGTH);
  if (/[\r\n\u0000-\u001f\u007f]/.test(text)) throw new ValidationError('A bind cannot contain line breaks or control characters.');
  return text;
}

// Several kits may share one quick chat: the standard map gives most phrases two
// or three kits, so a bind is not exclusive.

/** Stores a bind for one kit and returns to the panel with a readable notice. */
function saveBind(ctx, kits, index, bind, cooldown, variant = 'direct') {
  const kit = kits[index];
  const mode = bind && String(variant).toLowerCase() === 'ammo' ? 'ammo' : 'direct';
  const { settings } = patchGuildSetting(
    ctx.guildId,
    'misc.kits',
    kits.map((entry, position) =>
      position === index ? { ...entry, bind, bindVariant: bind ? mode : null, cooldownMinutes: cooldown } : entry,
    ),
    { actorId: ctx.userId },
  );
  ctx.guildConfig = settings;
  if (!bind) return ctx.panel('kit-panel', { notice: `**${kit.name}** is no longer bound to a quick chat.` });
  const source = quickChatPhrase(bind) ? `quick chat **${quickChatLabel(bind)}**` : `\`${bind}\``;
  const after = mode === 'ammo' ? ' after **I\'m outta ammo**' : '';
  return ctx.panel('kit-panel', {
    notice: `**${kit.name}** now delivers on ${source}${after}${cooldown === null ? '' : `, once every ${cooldown} min`}.`,
  });
}

/** /kit-panel admin buttons: kits, binds, auto-kit messages and the switch. */
export default {
  id: 'kit',
  access: 'restricted',
  async execute(ctx) {
    const [action] = ctx.args;
    const kits = getGuildSettings(ctx.guildId).misc.kits ?? [];

    if (action === 'add') {
      if (!ctx.isModal) {
        return ctx.modal(
          modal({
            id: customId('kit', 'add'),
            title: 'Register a kit',
            fields: [
              { id: 'name', label: 'Kit name', required: true, maxLength: 40 },
              { id: 'price', label: 'Price in coins (0 = free)', placeholder: '0', required: true },
              {
                id: 'command',
                label: 'WebRCON command',
                placeholder: 'kit givetoplayer "{kit}" "{user}"',
                required: true,
                maxLength: 200,
              },
              { id: 'role', label: 'Required role ID (optional)', required: false, maxLength: 25 },
              {
                id: 'bind',
                label: 'Quick-chat bind (optional)',
                placeholder: 'd11_quick_chat_… or !kit',
                required: false,
                maxLength: MAX_BIND_LENGTH,
              },
            ],
          }),
        );
      }

      const price = parseIntStrict(ctx.option('price'), { min: 0, max: 10_000_000, label: 'price' });
      const bind = normaliseBind(ctx.option('bind'));
      const kit = {
        name: String(ctx.option('name')).trim(),
        price,
        rconCommand: String(ctx.option('command')).trim(),
        roleId: ctx.option('role') ? String(ctx.option('role')).replaceAll(/\D/g, '') : null,
        bind,
        cooldownMinutes: null,
      };

      const { settings } = patchGuildSetting(ctx.guildId, 'misc.kits', [...kits, kit], { actorId: ctx.userId });
      ctx.guildConfig = settings;
      return ctx.panel('kit-panel', {
        notice: bind
          ? `Kit **${kit.name}** registered and bound to \`${bind}\`.`
          : `Kit **${kit.name}** registered. Press Bind kit to deliver it from a quick chat.`,
      });
    }

    if (action === 'remove') {
      if (!ctx.isModal) {
        if (kits.length === 0) throw new ValidationError('There are no kits to remove.');
        return ctx.modal(
          modal({
            id: customId('kit', 'remove'),
            title: 'Remove a kit',
            fields: [{ id: 'index', label: `Kit number (1-${kits.length})`, required: true }],
          }),
        );
      }

      const index = parseIntStrict(ctx.option('index'), { min: 1, max: kits.length, label: 'kit number' }) - 1;
      const removed = kits[index];
      const { settings } = patchGuildSetting(
        ctx.guildId,
        'misc.kits',
        kits.filter((_, position) => position !== index),
        { actorId: ctx.userId },
      );
      ctx.guildConfig = settings;
      return ctx.panel('kit-panel', { notice: `Kit **${removed.name}** removed.` });
    }

    if (action === 'bind') {
      if (kits.length === 0) throw new ValidationError('Register a kit before binding one.');
      // The button opens the editor: pick a kit, then pick a quick chat by its plain text.
      if (!ctx.isModal) return ctx.panel('kit-panel', { bindStep: 'kit' });

      const index = parseIntStrict(ctx.option('index'), { min: 1, max: kits.length, label: 'kit number' }) - 1;
      const bind = normaliseBind(ctx.option('bind'));
      const cooldown = ctx.option('cooldown')
        ? parseIntStrict(ctx.option('cooldown'), { min: 0, max: 10_080, label: 'cooldown' })
        : null;
      return saveBind(ctx, kits, index, bind, cooldown);
    }

    if (action === 'bindkit') {
      const index = Number(ctx.values?.[0]);
      if (!Number.isInteger(index) || index < 0 || index >= kits.length) {
        throw new ValidationError('Choose a kit from the menu.');
      }
      return ctx.panel('kit-panel', { bindStep: 'phrase', bindKit: index });
    }

    if (action === 'bindphrase') {
      const index = Number(ctx.args?.[1]);
      const kit = kits[index];
      if (!kit) throw new ValidationError('That kit no longer exists. Open the panel again.');
      const value = String(ctx.values?.[0] ?? '');
      if (value === UNBIND_VALUE) return saveBind(ctx, kits, index, '', kit.cooldownMinutes ?? null);
      const phrase = quickChatPhrase(value);
      if (!phrase) throw new ValidationError('Choose a quick chat from the menu.');
      return saveBind(ctx, kits, index, phrase.id, kit.cooldownMinutes ?? null, kit.bindVariant);
    }

    if (action === 'bindvariant') {
      const index = Number(ctx.args?.[1]);
      const kit = kits[index];
      if (!kit) throw new ValidationError('That kit no longer exists. Open the panel again.');
      if (!kit.bind) throw new ValidationError('Bind a quick chat first, then choose when it fires.');
      const variant = String(ctx.values?.[0] ?? '') === 'ammo' ? 'ammo' : 'direct';
      return saveBind(ctx, kits, index, kit.bind, kit.cooldownMinutes ?? null, variant);
    }

    if (action === 'map') {
      const { bound, missing } = applyQuickChatMap(ctx.guildId, { actorId: ctx.userId });
      const lines = [`Applied the quick-chat map to **${bound}** kit${bound === 1 ? '' : 's'}.`];
      if (missing.length > 0) {
        lines.push(`Not registered on this server: ${missing.map((name) => `\`${name}\``).join(', ')}.`);
      }
      return ctx.panel('kit-panel', { notice: lines.join(' ') });
    }

    if (action === 'bindcustom') {
      const index = Number(ctx.args?.[1]);
      const kit = kits[index];
      if (!kit) throw new ValidationError('That kit no longer exists. Open the panel again.');
      const autoKit = autoKitSettings(ctx.guildId);
      return ctx.modal(
        modal({
          id: customId('kit', 'bind'),
          title: 'Custom bind',
          fields: [
            { id: 'index', label: `Kit number (1-${kits.length})`, value: String(index + 1), required: true },
            {
              id: 'bind',
              label: 'Typed word or quick-chat code',
              value: kit.bind ?? '',
              placeholder: '!kit (blank unbinds)',
              required: false,
              maxLength: MAX_BIND_LENGTH,
            },
            {
              id: 'cooldown',
              label: 'Cooldown in minutes (blank = default)',
              value: kit.cooldownMinutes === null || kit.cooldownMinutes === undefined ? '' : String(kit.cooldownMinutes),
              placeholder: String(autoKit.cooldownMinutes),
              required: false,
              maxLength: 5,
            },
          ],
        }),
      );
    }

    if (action === 'messages') {
      const autoKit = autoKitSettings(ctx.guildId);

      if (!ctx.isModal) {
        return ctx.modal(
          modal({
            id: customId('kit', 'messages'),
            title: 'Auto-kit messages',
            fields: [
              {
                id: 'delivered',
                label: 'Delivered message',
                value: autoKit.deliveredMessage,
                required: true,
                maxLength: MAX_MESSAGE_LENGTH,
                style: TextInputStyle.Paragraph,
              },
              {
                id: 'cooldown',
                label: 'Cooldown message',
                value: autoKit.cooldownMessage,
                required: true,
                maxLength: MAX_MESSAGE_LENGTH,
                style: TextInputStyle.Paragraph,
              },
              {
                id: 'minutes',
                label: 'Default cooldown (minutes)',
                value: String(autoKit.cooldownMinutes),
                required: true,
                maxLength: 5,
              },
              {
                id: 'command',
                label: 'Kit command (blank = built-in)',
                value: autoKit.commandTemplate,
                placeholder: 'kit givetoplayer "{kit}" "{user}"',
                required: false,
                maxLength: 200,
              },
            ],
          }),
        );
      }

      const deliveredMessage = String(ctx.option('delivered') ?? '').trim().slice(0, MAX_MESSAGE_LENGTH);
      const cooldownMessage = String(ctx.option('cooldown') ?? '').trim().slice(0, MAX_MESSAGE_LENGTH);
      if (!deliveredMessage || !cooldownMessage) throw new ValidationError('Both messages need some text.');
      const cooldownMinutes = parseIntStrict(ctx.option('minutes'), { min: 0, max: 10_080, label: 'cooldown' });
      const commandTemplate = String(ctx.option('command') ?? '').trim().slice(0, 200);
      if (commandTemplate && !commandTemplate.includes('{user}')) {
        throw new ValidationError('The kit command needs `{user}` so the kit reaches the player who asked for it.');
      }

      const { settings } = patchGuildSetting(
        ctx.guildId,
        'misc.autoKit',
        { deliveredMessage, cooldownMessage, cooldownMinutes, commandTemplate },
        { actorId: ctx.userId },
      );
      ctx.guildConfig = settings;
      return ctx.panel('kit-panel', {
        notice: 'Auto-kit messages saved. Tokens: `{user}`, `{kit}`, `{minutes}` in messages and `{user}`, `{kit}` in the command.',
      });
    }

    if (action === 'toggle') {
      const enabled = getGuildSettings(ctx.guildId).misc.autoKitsEnabled !== false;
      const { settings } = patchGuildSetting(ctx.guildId, 'misc.autoKitsEnabled', !enabled, { actorId: ctx.userId });
      ctx.guildConfig = settings;
      return ctx.panel('kit-panel', { notice: `Auto-kits ${enabled ? 'switched off' : 'switched on'}.` });
    }

    return ctx.panel('kit-panel');
  },
};
