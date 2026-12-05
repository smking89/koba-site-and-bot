import { TextInputStyle } from 'discord.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { modal, customId } from '../ui/components.js';
import { parseIntStrict } from '../utils/parse.js';
import { ValidationError } from '../core/errors.js';
import { autoKitSettings } from '../services/auto-kit-service.js';

const MAX_BIND_LENGTH = 80;
const MAX_MESSAGE_LENGTH = 200;

function normaliseBind(value) {
  const text = String(value ?? '').trim().toLowerCase().slice(0, MAX_BIND_LENGTH);
  if (/[\r\n\u0000-\u001f\u007f]/.test(text)) throw new ValidationError('A bind cannot contain line breaks or control characters.');
  return text;
}

function assertUniqueBind(kits, bind, index) {
  if (!bind) return;
  const clash = kits.findIndex((kit, position) => position !== index && String(kit.bind ?? '').trim().toLowerCase() === bind);
  if (clash >= 0) throw new ValidationError(`**${kits[clash].name}** already uses \`${bind}\`. Give each kit its own bind.`);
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
      assertUniqueBind(kits, bind, kits.length);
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
      const autoKit = autoKitSettings(ctx.guildId);

      if (!ctx.isModal) {
        return ctx.modal(
          modal({
            id: customId('kit', 'bind'),
            title: 'Bind a kit',
            fields: [
              { id: 'index', label: `Kit number (1-${kits.length})`, required: true },
              {
                id: 'bind',
                label: 'Quick-chat phrase or word',
                placeholder: 'd11_quick_chat_… or !kit (blank unbinds)',
                required: false,
                maxLength: MAX_BIND_LENGTH,
              },
              {
                id: 'cooldown',
                label: 'Cooldown in minutes (blank = default)',
                placeholder: String(autoKit.cooldownMinutes),
                required: false,
                maxLength: 5,
              },
            ],
          }),
        );
      }

      const index = parseIntStrict(ctx.option('index'), { min: 1, max: kits.length, label: 'kit number' }) - 1;
      const kit = kits[index];
      const bind = normaliseBind(ctx.option('bind'));
      assertUniqueBind(kits, bind, index);
      const cooldown = ctx.option('cooldown')
        ? parseIntStrict(ctx.option('cooldown'), { min: 0, max: 10_080, label: 'cooldown' })
        : null;

      const { settings } = patchGuildSetting(
        ctx.guildId,
        'misc.kits',
        kits.map((entry, position) => (position === index ? { ...entry, bind, cooldownMinutes: cooldown } : entry)),
        { actorId: ctx.userId },
      );
      ctx.guildConfig = settings;
      return ctx.panel('kit-panel', {
        notice: bind
          ? `**${kit.name}** now delivers when a player sends \`${bind}\`${cooldown === null ? '' : `, once every ${cooldown} min`}.`
          : `**${kit.name}** is no longer bound to a quick chat.`,
      });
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
            ],
          }),
        );
      }

      const deliveredMessage = String(ctx.option('delivered') ?? '').trim().slice(0, MAX_MESSAGE_LENGTH);
      const cooldownMessage = String(ctx.option('cooldown') ?? '').trim().slice(0, MAX_MESSAGE_LENGTH);
      if (!deliveredMessage || !cooldownMessage) throw new ValidationError('Both messages need some text.');
      const cooldownMinutes = parseIntStrict(ctx.option('minutes'), { min: 0, max: 10_080, label: 'cooldown' });

      const { settings } = patchGuildSetting(
        ctx.guildId,
        'misc.autoKit',
        { deliveredMessage, cooldownMessage, cooldownMinutes },
        { actorId: ctx.userId },
      );
      ctx.guildConfig = settings;
      return ctx.panel('kit-panel', { notice: 'Auto-kit messages saved. Tokens: `{user}`, `{kit}`, `{minutes}`.' });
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
