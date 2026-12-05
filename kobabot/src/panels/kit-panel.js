import { ButtonStyle } from 'discord.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, navRow, row, stringSelect } from '../ui/components.js';
import { formatCoins, truncate } from '../utils/format.js';
import { autoKitSettings, kitCooldownMinutes, kitVariant } from '../services/auto-kit-service.js';
import { QUICK_CHAT_PHRASES, quickChatLabel, UNBIND_VALUE } from '../config/quick-chat.js';
import { CUSTOM_COMMAND_VALUE, KIT_COMMAND_PRESETS, kitCommandLabel, kitCommandPreset } from '../config/kit-commands.js';

/** /kit-panel admin surface for registering kits, binds and auto-kit messages. */
export default {
  id: 'kit-panel',
  async render({ ctx, params }) {
    const kits = getGuildSettings(ctx.guildId).misc.kits ?? [];
    const autoKit = autoKitSettings(ctx.guildId);
    const bound = kits.filter((kit) => kit.bind);
    const deliveryLabel = kitCommandLabel(autoKit.commandTemplate);
    const deliveryPreset = kitCommandPreset(autoKit.commandTemplate);

    const embed = buildEmbed({
      title: 'Kit Builder',
      color: COLORS.gold,
      description:
        params.notice ??
        'Register kits once, then sell them in the shop, grant them with /give, or bind a quick-chat phrase so players pull the kit in game.',
      fields: [
        {
          name: `Registered kits (${kits.length})`,
          value:
            truncate(
              kits
                .map((kit, index) => {
                  const after = kitVariant(kit) === 'ammo' ? ' (after ammo)' : '';
                  const bind = kit.bind ? ` · ${quickChatLabel(kit.bind)}${after} · ${kitCooldownMinutes(kit, autoKit)}m cooldown` : '';
                  const own = kit.rconCommand ? ' · own command' : '';
                  return `\`${index + 1}\` **${kit.name}** · ${kit.price ? formatCoins(kit.price) : 'free'}${own}${bind}`;
                })
                .join('\n'),
              1024,
            ) || 'No kits registered yet.',
        },
        {
          name: `Auto-kits · ${autoKit.enabled ? 'on' : 'off'}`,
          value: truncate(
            [
              `Default cooldown: **${autoKit.cooldownMinutes} min**`,
              `Binds: ${bound.length ? bound.map((kit) => `**${kit.name}** → ${quickChatLabel(kit.bind)}${kitVariant(kit) === 'ammo' ? ' (after ammo)' : ''}`).join(' · ') : 'none yet, press Bind kit'}`,
              `Delivered: ${autoKit.deliveredMessage}`,
              `Cooldown: ${autoKit.cooldownMessage}`,
              `Delivery: **${deliveryLabel}**`,
              'Pick another in the delivery menu below.',
              'Tokens: `{user}`, `{kit}`, `{minutes}`',
            ].join('\n'),
            1024,
          ),
        },
      ],
      footer: 'Kit contents live in game, KOBAbot only calls the command and posts the message you set',
    });

    const editor = [];
    if (params.bindStep === 'kit' && kits.length > 0) {
      editor.push(
        row(
          stringSelect({
            id: customId('kit', 'bindkit'),
            placeholder: 'Choose the kit to bind',
            options: kits.slice(0, 25).map((kit, index) => ({
              label: `${index + 1}. ${kit.name}`.slice(0, 100),
              value: String(index),
              description: kit.bind ? `Bound to ${quickChatLabel(kit.bind)}`.slice(0, 100) : 'Not bound yet',
            })),
          }),
        ),
      );
    }
    if (params.bindStep === 'phrase') {
      const index = Number(params.bindKit);
      const kit = kits[index];
      if (kit) {
        editor.push(
          row(
            stringSelect({
              id: customId('kit', 'bindphrase', String(index)),
              placeholder: `Quick chat for ${kit.name}`.slice(0, 150),
              options: [
                ...QUICK_CHAT_PHRASES.map((phrase) => ({
                  label: phrase.label,
                  value: phrase.id,
                  description: phrase.group,
                  default: phrase.id === String(kit.bind ?? '').trim().toLowerCase(),
                })),
                {
                  label: 'Unbind this kit',
                  value: UNBIND_VALUE,
                  description: 'No quick chat delivers it',
                  default: !kit.bind,
                },
              ],
            }),
          ),
          row(
            stringSelect({
              id: customId('kit', 'bindvariant', String(index)),
              placeholder: 'When should it fire?',
              options: [
                {
                  label: 'On the quick chat',
                  value: 'direct',
                  description: 'Kits 1\u201322, FREEKIT, FREEKIT2 and VIPKIT',
                  default: kitVariant(kit) === 'direct',
                },
                {
                  label: 'After "I\'m outta ammo"',
                  value: 'ammo',
                  description: 'Kits 23\u201344',
                  default: kitVariant(kit) === 'ammo',
                },
              ],
            }),
          ),
          row(button({ id: customId('kit', 'bindcustom', String(index)), label: 'Custom word or code' })),
        );
      }
    }

    const controls = [
      ...editor,
      row(
        button({ id: customId('kit', 'add'), label: 'Register kit', style: ButtonStyle.Success }),
        button({ id: customId('kit', 'bind'), label: 'Bind kit', style: ButtonStyle.Primary, disabled: kits.length === 0 }),
        button({ id: customId('kit', 'remove'), label: 'Remove kit', style: ButtonStyle.Danger, disabled: kits.length === 0 }),
        button({ id: customId('kit', 'map'), label: 'Quick-chat map', disabled: kits.length === 0 }),
      ),
    ];
    // Discord allows five action rows per message, so each optional row is added
    // only while there is room: delivery first, then the secondary row. The nav
    // row always stays so Back and Close are reachable.
    if (controls.length < 4) {
      controls.push(
        row(
          stringSelect({
            id: customId('kit', 'command'),
            placeholder: `Delivery: ${deliveryLabel}`,
            options: [
              ...KIT_COMMAND_PRESETS.map((preset) => ({
                label: preset.label,
                value: preset.id,
                description: preset.description,
                default: preset.template === (autoKit.commandTemplate || KIT_COMMAND_PRESETS[0].template),
              })),
              {
                label: 'Custom command (advanced)',
                value: CUSTOM_COMMAND_VALUE,
                description: 'Only for an unusual kit plugin',
                default: !deliveryPreset,
              },
            ],
          }),
        ),
      );
    }
    if (controls.length < 4) {
      controls.push(
        row(
          button({ id: customId('kit', 'messages'), label: 'Messages' }),
          button({ id: customId('kit', 'toggle'), label: autoKit.enabled ? 'Auto-kits off' : 'Auto-kits on' }),
          button({ id: customId('ppanel', 'open'), label: 'Player view' }),
        ),
      );
    }
    controls.push(navRow({ backPanel: 'kit-panel' }));

    return { embeds: [embed], components: controls };
  },
};
