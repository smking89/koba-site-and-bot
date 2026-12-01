import { fileURLToPath } from 'node:url';
import { AttachmentBuilder, ChannelType, PermissionFlagsBits } from 'discord.js';
import { env } from '../config/env.js';
import { COLORS } from '../config/constants.js';
import { OFFICIAL_UPDATES } from '../config/updates.js';
import { createLogger } from '../core/logger.js';
import { ValidationError } from '../core/errors.js';
import { getDb } from '../db/index.js';
import { buildEmbed } from '../ui/embeds.js';
import { normalizeStructureName } from './template-builder.js';

const log = createLogger('official-updates');
const keyOf = normalizeStructureName;

export const UPDATES_CHANNEL = 'koba-updates';
export const RECOMMENDATIONS_CHANNEL = 'recommendations';
export const APP_PREVIEWS_CHANNEL = 'app-previews';

/**
 * The KOBA Rivals app store pictures, posted once in #app-previews. Change APP_PREVIEWS_VERSION when the pictures change: the
 * bot posts the new set and removes its older previews post.
 */
export const APP_PREVIEWS_VERSION = '2026-12-01b';
const APP_PREVIEWS_PREFIX = 'KOBA Rivals app previews · ';
const APP_PREVIEWS_MARKER = `${APP_PREVIEWS_PREFIX}${APP_PREVIEWS_VERSION}`;
const APP_PREVIEW_FILES = ['1-deck.png', '2-match.png', '3-squads.png', '4-reward.png', '5-profile.png'];
const APP_PREVIEWS_DIR = fileURLToPath(new URL('../../assets/app-previews/', import.meta.url));
const INFO_CATEGORY = 'info';
const MAX_CATCH_UP = 5;

const SOURCE_LABEL = { kobabot: 'KOBAbot', website: 'Website', community: 'Community' };
const SOURCE_KEYS = Object.keys(SOURCE_LABEL);

export function isOfficialGuild(guild) {
  return Boolean(env.discord.officialGuildId) && guild?.id === env.discord.officialGuildId;
}

const findByName = (pool, name, types) =>
  pool.find((channel) => types.includes(channel.type) && keyOf(channel.name) === keyOf(name));

/**
 * Makes sure the official guild has its two open channels: the updates feed
 * (everyone reads, only the bot posts) and the recommendations forum (everyone
 * reads and starts posts). Never touches any other guild.
 */
export async function ensureOfficialChannels(guild) {
  if (!isOfficialGuild(guild)) return null;
  const channels = await guild.channels.fetch();
  const pool = [...channels.values()];
  const category = pool.find((channel) => channel.type === ChannelType.GuildCategory && keyOf(channel.name) === keyOf(INFO_CATEGORY));
  const parent = category?.id;

  let updates = findByName(pool, UPDATES_CHANNEL, [ChannelType.GuildAnnouncement, ChannelType.GuildText]);
  if (!updates) {
    const type = guild.features?.has?.('NEWS') ? ChannelType.GuildAnnouncement : ChannelType.GuildText;
    updates = await guild.channels.create({
      name: UPDATES_CHANNEL,
      type,
      parent,
      topic: 'Automatic KOBAbot, website and community updates.',
      permissionOverwrites: [
        {
          id: guild.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
          deny: [PermissionFlagsBits.SendMessages],
        },
      ],
      reason: 'KOBA official updates feed',
    });
  }

  // Recommendations are a forum (one post per idea). A server with Community on gets a real forum; an older text channel with
  // the same name is renamed to "-old" so nothing is deleted and the names do not clash.
  const forum = guild.features?.has?.('COMMUNITY');
  let recommendations = findByName(pool, RECOMMENDATIONS_CHANNEL, forum ? [ChannelType.GuildForum] : [ChannelType.GuildForum, ChannelType.GuildText]);
  if (!recommendations && forum) {
    const oldText = findByName(pool, RECOMMENDATIONS_CHANNEL, [ChannelType.GuildText]);
    if (oldText?.setName) await oldText.setName(`${RECOMMENDATIONS_CHANNEL}-old`.slice(0, 100), 'Replaced by the recommendations forum').catch(() => {});
  }
  if (!recommendations) {
    recommendations = await guild.channels.create({
      name: RECOMMENDATIONS_CHANNEL,
      type: forum ? ChannelType.GuildForum : ChannelType.GuildText,
      parent,
      topic: 'Suggest features and improvements for KOBAbot and koba.games. One idea per post.',
      permissionOverwrites: [
        {
          id: guild.id,
          allow: [
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.ReadMessageHistory,
            PermissionFlagsBits.AddReactions,
            PermissionFlagsBits.CreatePublicThreads,
            PermissionFlagsBits.SendMessagesInThreads,
          ],
        },
      ],
      reason: 'KOBA official recommendations forum',
    });
  }
  // App previews: everyone reads, only the bot posts. Optional: if it can't be made, updates and recommendations still work.
  let previews = findByName(pool, APP_PREVIEWS_CHANNEL, [ChannelType.GuildText, ChannelType.GuildAnnouncement]);
  if (!previews && typeof guild.channels.create === 'function') {
    previews = await guild.channels.create({
      name: APP_PREVIEWS_CHANNEL,
      type: ChannelType.GuildText,
      parent,
      topic: 'A first look at the KOBA Rivals app: find teammates, match, chat, join squads and earn badges.',
      permissionOverwrites: [
        {
          id: guild.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AddReactions],
          deny: [PermissionFlagsBits.SendMessages],
        },
      ],
      reason: 'KOBA Rivals app previews',
    }).catch((error) => {
      log.warn(`App previews channel not created: ${error.message}`);
      return null;
    });
  }
  return { updates, recommendations, previews };
}

/** The app previews post: a short intro and the five app store pictures. */
export function appPreviewsPayload() {
  return {
    embeds: [
      buildEmbed({
        title: 'KOBA Rivals: the app',
        description: [
          'A first look at KOBA Rivals on iPhone and Android.',
          '',
          '**Find teammates** by swiping through players.',
          '**Match and chat** when you both swipe right.',
          '**Join a squad**, or start your own.',
          '**Daily streaks** earn badges.',
          '**One KOBA Score** across PlayStation, Xbox and Steam.',
          '',
          'Coming soon to the App Store and Google Play.',
        ].join('\n'),
        color: COLORS.brand,
        footer: APP_PREVIEWS_MARKER,
      }),
    ],
    files: APP_PREVIEW_FILES.map((name) => new AttachmentBuilder(`${APP_PREVIEWS_DIR}${name}`, { name })),
    allowedMentions: { parse: [] },
  };
}

/** Posts the app previews once per APP_PREVIEWS_VERSION. Looks at the channel itself, so a deleted post is put back. */
export async function syncAppPreviews(client, guild) {
  const channel = (await ensureOfficialChannels(guild))?.previews;
  if (!channel?.send) return { posted: false };
  const recent = await channel.messages?.fetch?.({ limit: 50 }).catch(() => null);
  if (!recent) return { posted: false };
  const botId = client.user?.id;
  const footerOf = (message) => (message.embeds ?? []).map((embed) => String(embed.footer?.text ?? embed.data?.footer?.text ?? '')).join(' ');
  const ours = [...recent.values()].filter((message) => message.author?.id === botId && footerOf(message).includes(APP_PREVIEWS_PREFIX));
  if (ours.some((message) => footerOf(message).includes(APP_PREVIEWS_MARKER))) return { posted: false };
  await channel.send(appPreviewsPayload());
  // The older previews post had the old pictures: take it down so the channel shows one up-to-date set.
  for (const old of ours) await old.delete?.().catch(() => {});
  return { posted: true, replaced: ours.length };
}

export function updateEmbed(entry) {
  const source = SOURCE_LABEL[entry.source] ?? SOURCE_LABEL.kobabot;
  return buildEmbed({
    title: String(entry.title).slice(0, 200),
    description: String(entry.body).slice(0, 3500),
    color: COLORS.brand,
    fields: [
      { name: 'From', value: source, inline: true },
      ...(entry.url ? [{ name: 'Read more', value: String(entry.url).slice(0, 300), inline: true }] : []),
    ],
    footer: `KOBA update${entry.date ? ` · ${entry.date}` : ''}`,
  });
}

const alreadyPosted = (id) => Boolean(getDb().prepare('SELECT 1 FROM official_updates WHERE id = ?').get(id));

/** Posts one update to the official updates channel, once per id. Returns false when it was already posted. */
export async function postOfficialUpdate(client, entry) {
  const id = String(entry.id ?? '').trim();
  if (!id || !entry.title || !entry.body) throw new ValidationError('An update needs an id, title and body.');
  if (alreadyPosted(id)) return false;
  const guild = env.discord.officialGuildId ? client.guilds.cache.get(env.discord.officialGuildId) : null;
  if (!guild) throw new ValidationError('The official guild is not available.');
  const found = (await ensureOfficialChannels(guild))?.updates;
  if (!found?.send) throw new ValidationError('The updates channel is not available.');
  const message = await found.send({ embeds: [updateEmbed(entry)], allowedMentions: { parse: [] } });
  if (message?.crosspostable) await message.crosspost().catch(() => {});
  getDb()
    .prepare('INSERT INTO official_updates (id, source, title, message_id, posted_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, String(entry.source ?? 'kobabot'), String(entry.title).slice(0, 200), message?.id ?? null, Date.now());
  return true;
}

/**
 * Puts the newest release notes back when the updates channel was replaced (a template rebuild deletes it). Does nothing while the
 * channel still shows any recorded update, or when its history cannot be read.
 */
export async function restoreOfficialUpdates(client, guild) {
  const channel = (await ensureOfficialChannels(guild))?.updates;
  if (!channel?.send) return { posted: 0 };
  const recorded = new Map(getDb().prepare('SELECT id, message_id FROM official_updates').all().map((row) => [row.id, row.message_id]));
  const recent = await channel.messages?.fetch?.({ limit: 100 }).catch(() => null);
  if (!recent) return { posted: 0 };
  const shown = new Set([...recent.values()].map((message) => message.id));
  if ([...recorded.values()].some((id) => shown.has(id))) return { posted: 0 };

  const lost = OFFICIAL_UPDATES.filter((entry) => recorded.has(entry.id)).sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_CATCH_UP);
  let posted = 0;
  for (const entry of lost) {
    // Not crossposted: servers that follow the feed already received it.
    const message = await channel.send({ embeds: [updateEmbed(entry)], allowedMentions: { parse: [] } });
    getDb().prepare('UPDATE official_updates SET message_id = ? WHERE id = ?').run(message?.id ?? null, entry.id);
    posted += 1;
  }
  return { posted, channelId: channel.id };
}

/** Validates an update that arrives from outside the bot (the website). */
export function cleanUpdate(input = {}) {
  const source = SOURCE_KEYS.includes(input.source) ? input.source : 'website';
  const title = String(input.title ?? '').trim();
  const body = String(input.body ?? '').trim();
  const id = String(input.id ?? '').trim().slice(0, 80);
  if (!id || !/^[A-Za-z0-9._-]+$/.test(id)) throw new ValidationError('id is required (letters, digits, dot, dash, underscore).');
  if (!title || !body) throw new ValidationError('title and body are required.');
  const url = /^https:\/\/[^\s]+$/.test(String(input.url ?? '')) ? String(input.url) : undefined;
  return { id, source, title: title.slice(0, 200), body: body.slice(0, 3500), url, date: new Date().toISOString().slice(0, 10) };
}

/** Posts every release note that has not been posted yet (oldest first, newest few on a first run). */
export async function syncOfficialUpdates(client) {
  const guild = env.discord.officialGuildId ? client.guilds.cache.get(env.discord.officialGuildId) : null;
  if (!guild) return { posted: 0 };
  await ensureOfficialChannels(guild);
  await syncAppPreviews(client, guild).catch((error) => log.warn(`App previews not posted: ${error.message}`));
  const { syncOfficialLayout } = await import('./official-layout.js');
  await syncOfficialLayout(guild).catch((error) => log.warn(`Layout sync failed: ${error.message}`));
  const pending = OFFICIAL_UPDATES.filter((entry) => !alreadyPosted(entry.id)).sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_CATCH_UP);
  let posted = 0;
  for (const entry of pending) {
    try {
      if (await postOfficialUpdate(client, entry)) posted += 1;
    } catch (error) {
      log.warn(`Update ${entry.id} not posted: ${error.message}`);
      break;
    }
  }
  return { posted };
}

export function startOfficialUpdatesLoop(client, { intervalMs = 30 * 60_000 } = {}) {
  const run = () => syncOfficialUpdates(client).catch((error) => log.warn(`Update sync failed: ${error.message}`));
  const first = setTimeout(run, 20_000);
  const timer = setInterval(run, intervalMs);
  first.unref?.();
  timer.unref?.();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
