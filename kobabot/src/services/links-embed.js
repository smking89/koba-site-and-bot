import { ButtonStyle } from 'discord.js';
import { env } from '../config/env.js';
import { COLORS } from '../config/constants.js';
import { createLogger } from '../core/logger.js';
import { buildEmbed } from '../ui/embeds.js';
import { button, customId, linkButton, row } from '../ui/components.js';
import { getPref, setPref } from '../db/repositories/prefs.js';

const log = createLogger('links-embed');
const PREF_KEY = 'links_embed_message';

export function buildLinksMessage() {
  const site = env.site.url.replace(/\/+$/, '');
  const display = site.replace(/^https?:\/\//, '');
  const app = `${site}/app/`;
  const shopUrl = `${app}#/store`;
  const linkUrl = `${app}#/link`;
  const buttons = [
    linkButton({ label: 'KOBA', url: site, icon: 'koba' }),
    linkButton({ label: 'KOBA Shop', url: shopUrl, icon: 'koba' }),
    env.site.discordInviteUrl ? linkButton({ label: 'Discord invite', url: env.site.discordInviteUrl, icon: 'discord' }) : null,
    button({ id: customId('link', 'open'), label: 'Link my account', style: ButtonStyle.Success }),
  ].filter(Boolean);

  return {
    embeds: [
      buildEmbed({
        title: 'KOBA links',
        color: COLORS.brand,
        description: [
          `**KOBA** is the home of the community: build kits for free, manage your Rust Console server and keep your PlayStation and Xbox players in one place. It all lives at **${display}**.`,
          '',
          '**KOBA Shop**: official kits and community extras for Rust Console.',
          '',
          `Playing on a console? Open **Link console** on the site (${linkUrl.replace(/^https?:\/\//, '')}), then press **Link my account** or run \`/link\`. Get your **KOBAid** there if you have not signed in yet.`,
        ].join('\n'),
        fields: [
          { name: 'Site', value: display, inline: true },
          { name: 'KOBA Shop', value: `${display}/app/#/store`, inline: true },
          { name: 'Link console', value: `${display}/app/#/link`, inline: true },
          ...(env.site.discordInviteUrl ? [{ name: 'Discord', value: env.site.discordInviteUrl, inline: true }] : []),
        ],
        timestamp: false,
      }),
    ],
    components: [row(...buttons)],
  };
}

/** Names a KOBA links channel is likely to have, best match first (emoji and separators around the name are fine). */
const LINK_CHANNEL_NAMES = [/(^|[^a-z])koba[\s_-]*links?([^a-z]|$)/i, /(^|[^a-z])links([^a-z]|$)/i];

/**
 * The configured channel if it exists; otherwise the links channel found by name, so an out-of-date channel id never leaves the
 * links embed unposted. The KOBA links belong to the official server: other servers are only looked at when none is set.
 */
export async function findLinksChannel(client) {
  const configured = env.site.linksChannelId;
  if (configured) {
    const channel = await client.channels.fetch(configured).catch(() => null);
    if (channel?.isTextBased?.() && channel.guildId && (!env.discord.officialGuildId || channel.guildId === env.discord.officialGuildId)) return channel;
  }
  const guilds = (env.discord.officialGuildId ? [env.discord.officialGuildId] : [...client.guilds.cache.keys()])
    .filter(Boolean)
    .map((id) => client.guilds.cache.get(id))
    .filter(Boolean);
  for (const pattern of LINK_CHANNEL_NAMES) {
    for (const guild of new Set(guilds)) {
      const channels = await guild.channels.fetch().catch(() => null);
      const found = channels?.find((entry) => entry?.isTextBased?.() && !entry.isThread?.() && pattern.test(entry.name || ''));
      if (found) return found;
    }
  }
  return null;
}

let running = null;

/** Posts the links embed once, then edits the same message later on. Calls that overlap share one run, so it is never posted twice. */
export function ensureLinksEmbed(client) {
  running ??= postLinksEmbed(client).finally(() => {
    running = null;
  });
  return running;
}

async function postLinksEmbed(client) {
  try {
    const channel = await findLinksChannel(client);
    if (!channel) {
      log.warn('No links channel found: set LINKS_CHANNEL_ID, or name a text channel "koba-links".');
      return { status: 'missing' };
    }
    const channelId = channel.id;
    const payload = buildLinksMessage();
    const knownId = getPref(channel.guildId, 'bot', PREF_KEY);
    if (knownId) {
      const existing = await channel.messages.fetch(knownId).catch(() => null);
      if (existing) {
        await existing.edit(payload);
        return { status: 'present', channelId };
      }
    }
    const message = await channel.send(payload);
    setPref(channel.guildId, 'bot', PREF_KEY, message.id);
    log.info(`Posted the KOBA links embed in ${channelId}.`);
    return { status: 'posted', channelId };
  } catch (error) {
    log.warn(`Could not post the links embed: ${error.message}`);
    return { status: 'error', error: error.message };
  }
}
