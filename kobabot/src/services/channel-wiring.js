import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { ValidationError } from '../core/errors.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { getPath } from '../utils/object.js';
import { normalizeStructureName } from './template-builder.js';

/**
 * Connects the bot's feeds to Discord channels. Creating #killfeed is not enough: until the setting
 * points at it, nothing is posted there. /setup and /doctor both use this.
 *
 * `core` feeds get a channel made for them when there is none. `staff` feeds show things players must
 * not see, so they are never connected to a channel everyone can open.
 */
export const FEEDS = Object.freeze([
  { path: 'channels.killfeed', label: 'Guild killfeed', name: 'killfeed', match: /^kill-?feed$|^kills$/, core: true, topic: 'Killfeed for the Rust server in this Discord the player is actually playing on.' },
  { path: 'channels.regionalKillfeed', label: 'Regional killfeed', name: 'regional-killfeed', match: /^regional-kill-?feed$/, core: true, topic: 'Killfeed threads grouped by each player’s current region.' },
  { path: 'channels.modLog', label: 'Staff log', name: 'mod-log', match: /^(?:mod|moderation|staff|audit)-?logs?$/, core: true, staff: true, topic: 'Moderation and admin actions.' },
  { path: 'channels.joins', label: 'Joins and leaves', name: 'player-feed', match: /^(?:player-feed|joins?(?:-(?:and-)?leaves?)?|join-log)$/, staff: true },
  { path: 'channels.telemetry', label: 'Server activity', name: 'admin-feed', match: /^(?:admin-feed|telemetry|server-activity)$/, staff: true },
  { path: 'channels.broadcasts', label: 'Announcements', name: 'announcements', match: /^announcements?$|^broadcasts?$|^news$/ },
  { path: 'channels.welcome', label: 'Welcome', name: 'welcome', match: /^welcome$/ },
  { path: 'channels.globalKillfeed', label: 'Global killfeed', name: 'global-killfeed', match: /^global-kill-?feed$/ },
  { path: 'lfg.channelId', label: 'Looking for group', name: 'looking-for-group', match: /^lfg$|^looking-for-group$/ },
  { path: 'games.jackpot.milestoneChannelId', label: 'Jackpot', name: 'jackpot', match: /^jackpot$/ },
]);

const TEXT_TYPES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement]);
export const POST_PERMISSIONS = Object.freeze([
  ['ViewChannel', 'View Channel'],
  ['SendMessages', 'Send Messages'],
  ['EmbedLinks', 'Embed Links'],
]);

export const botMember = async (guild) => guild.members?.me ?? (await guild.members?.fetch?.(guild.client?.user?.id).catch(() => null)) ?? null;

/** The permissions the bot lacks in a channel, as readable names. */
export function missingInChannel(channel, me) {
  const allowed = me ? channel.permissionsFor?.(me) : null;
  if (!allowed) return [];
  return POST_PERMISSIONS.filter(([flag]) => !allowed.has(PermissionFlagsBits[flag])).map(([, label]) => label);
}

/** True when ordinary members can open the channel. Unknown counts as public, so staff feeds stay safe. */
export function isPublicChannel(channel, guild) {
  const everyone = guild.roles?.everyone ?? guild.roles?.cache?.get?.(guild.id);
  const allowed = everyone ? channel.permissionsFor?.(everyone) : null;
  return allowed ? allowed.has(PermissionFlagsBits.ViewChannel) : true;
}

const textChannels = async (guild) => {
  const fetched = typeof guild.channels?.fetch === 'function' ? await guild.channels.fetch().catch(() => null) : null;
  return [...((fetched ?? guild.channels?.cache)?.values?.() ?? [])].filter((channel) => channel && TEXT_TYPES.has(channel.type));
};

/** What each feed points at now: 'ok', 'unset', 'deleted', 'blocked' (no permission) or 'public' (a staff feed everyone can read). */
export async function inspectFeeds(guild) {
  const settings = getGuildSettings(guild.id);
  const me = await botMember(guild);
  const byId = new Map((await textChannels(guild)).map((channel) => [channel.id, channel]));
  return FEEDS.map((feed) => {
    const id = getPath(settings, feed.path) ?? null;
    if (!id) return { ...feed, id: null, state: 'unset', missing: [] };
    const channel = byId.get(String(id));
    if (!channel) return { ...feed, id, state: 'deleted', missing: [] };
    const missing = missingInChannel(channel, me);
    if (missing.length > 0) return { ...feed, id, state: 'blocked', missing };
    if (feed.staff && isPublicChannel(channel, guild)) return { ...feed, id, state: 'public', missing: [] };
    return { ...feed, id, state: 'ok', missing: [] };
  });
}

/**
 * Points every feed that has no working channel at one. A channel the owner chose is never replaced;
 * nothing is deleted or renamed. With `create`, core feeds without a fitting channel get a new one.
 */
export async function wireFeeds(guild, { actorId = null, create = false } = {}) {
  const me = await botMember(guild);
  const channels = await textChannels(guild);
  const staffRoleIds = getGuildSettings(guild.id)?.access?.staffRoleIds ?? [];
  const connected = [];
  const created = [];
  const problems = [];

  for (const feed of await inspectFeeds(guild)) {
    if (feed.state !== 'unset' && feed.state !== 'deleted') continue;
    const named = channels.filter((channel) => feed.match.test(normalizeStructureName(channel.name)));
    const usable = named.filter((channel) => missingInChannel(channel, me).length === 0);
    let channel = usable.find((entry) => !feed.staff || !isPublicChannel(entry, guild)) ?? null;

    if (!channel && named.length > 0) {
      problems.push(
        usable.length === 0
          ? `${feed.label}: I cannot post in <#${named[0].id}>. Give me ${missingInChannel(named[0], me).join(', ')} there.`
          : `${feed.label}: <#${usable[0].id}> is visible to everyone, so I left it alone. Make it staff-only first.`,
      );
      continue;
    }
    if (!channel && create && feed.core) {
      if (!me?.permissions?.has?.(PermissionFlagsBits.ManageChannels)) {
        problems.push(`${feed.label}: there is no channel for it and I need **Manage Channels** to make one.`);
        continue;
      }
      const post = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ReadMessageHistory];
      const read = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory];
      const roleExists = (id) => Boolean(guild.roles?.cache?.get?.(id));
      try {
        channel = await guild.channels.create({
          name: feed.name,
          type: ChannelType.GuildText,
          topic: feed.topic,
          reason: 'KOBAbot setup',
          permissionOverwrites: feed.staff
            ? [{ id: guild.id, deny: [PermissionFlagsBits.ViewChannel] }, { id: me.id, allow: post }, ...staffRoleIds.filter(roleExists).map((id) => ({ id, allow: read }))]
            : [{ id: guild.id, deny: [PermissionFlagsBits.SendMessages] }, { id: me.id, allow: post }],
        });
        created.push(channel.id);
      } catch (error) {
        problems.push(`${feed.label}: I could not make a channel (${error.message}).`);
        continue;
      }
    }
    if (!channel) continue;
    patchGuildSetting(guild.id, feed.path, channel.id, { actorId });
    connected.push({ label: feed.label, channelId: channel.id });
  }
  return { connected, created, problems };
}

export function assertCanBuild(me) {
  const missing = [['ManageChannels', 'Manage Channels'], ['ManageRoles', 'Manage Roles']].filter(([flag]) => !me?.permissions?.has?.(PermissionFlagsBits[flag])).map(([, label]) => `**${label}**`);
  if (missing.length > 0) throw new ValidationError(`I need ${missing.join(' and ')} to build channels and roles. Give them to me in Server Settings, Roles, then try again.`);
}
