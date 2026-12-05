import { ButtonStyle } from 'discord.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { COLORS } from '../config/constants.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, navRow, row } from '../ui/components.js';
import { formatCoins, truncate } from '../utils/format.js';
import { autoKitSettings, kitCooldownMinutes } from '../services/auto-kit-service.js';

/** /kit-panel admin surface for registering kits, binds and auto-kit messages. */
export default {
  id: 'kit-panel',
  async render({ ctx, params }) {
    const kits = getGuildSettings(ctx.guildId).misc.kits ?? [];
    const autoKit = autoKitSettings(ctx.guildId);
    const bound = kits.filter((kit) => kit.bind);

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
                  const bind = kit.bind ? ` · bind \`${kit.bind}\` · ${kitCooldownMinutes(kit, autoKit)}m cooldown` : '';
                  return `\`${index + 1}\` **${kit.name}** · ${kit.price ? formatCoins(kit.price) : 'free'} · \`${kit.rconCommand ?? 'no command'}\`${bind}`;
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
              `Binds: ${bound.length ? bound.map((kit) => `**${kit.name}** → \`${kit.bind}\``).join(' · ') : 'none yet, press Bind kit'}`,
              `Delivered: ${autoKit.deliveredMessage}`,
              `Cooldown: ${autoKit.cooldownMessage}`,
              'Tokens: `{user}`, `{kit}`, `{minutes}`',
            ].join('\n'),
            1024,
          ),
        },
      ],
      footer: 'Kit contents live in game, KOBAbot only calls the command and posts the message you set',
    });

    const controls = [
      row(
        button({ id: customId('kit', 'add'), label: 'Register kit', style: ButtonStyle.Success }),
        button({ id: customId('kit', 'bind'), label: 'Bind kit', style: ButtonStyle.Primary, disabled: kits.length === 0 }),
        button({ id: customId('kit', 'remove'), label: 'Remove kit', style: ButtonStyle.Danger, disabled: kits.length === 0 }),
      ),
      row(
        button({ id: customId('kit', 'messages'), label: 'Messages' }),
        button({ id: customId('kit', 'toggle'), label: autoKit.enabled ? 'Auto-kits off' : 'Auto-kits on' }),
        button({ id: customId('ppanel', 'open'), label: 'Player view' }),
      ),
      navRow({ backPanel: 'kit-panel' }),
    ];

    return { embeds: [embed], components: controls };
  },
};
