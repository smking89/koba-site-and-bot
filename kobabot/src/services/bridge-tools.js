import { PermissionFlagsBits } from 'discord.js';
import { ValidationError } from '../core/errors.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { createAnnouncement, getAnnouncement, listAnnouncements, removeAnnouncement, setAnnouncementEnabled } from '../db/repositories/announcements.js';
import { deliverAnnouncement, nextRunFor, scheduleLabel } from './announcement-service.js';
import { roleMenuRow } from './onboarding-service.js';
import { buildEmbed } from '../ui/embeds.js';
import { COLORS } from '../config/constants.js';
import { formatTimeZone, zonedTimeToUtc } from '../utils/timezone.js';
import { runtime } from '../core/runtime.js';

/**
 * Server tools for the site dashboard: scheduled announcements, welcome and leave messages, auto roles
 * and the role menu. Roles are checked hard: nothing that can manage the server may be handed out
 * automatically or through a menu, and the bot must be able to assign the role.
 */

const SNOWFLAKE = /^\d{15,25}$/;
const MAX_ANNOUNCEMENTS = 50;
const DANGEROUS = PermissionFlagsBits.Administrator | PermissionFlagsBits.ManageGuild | PermissionFlagsBits.ManageRoles | PermissionFlagsBits.ManageChannels | PermissionFlagsBits.ManageWebhooks | PermissionFlagsBits.BanMembers | PermissionFlagsBits.KickMembers | PermissionFlagsBits.ModerateMembers | PermissionFlagsBits.MentionEveryone;

const text = (value, max) => String(value ?? '').trim().slice(0, max);
/** Stops dashboard text from pinging everyone. */
const noPing = (value) => String(value).replaceAll('@everyone', '@​everyone').replaceAll('@here', '@​here');
const iso = (ms) => (ms ? new Date(Number(ms)).toISOString() : null);

function roleProblem(guild, role) {
  if (!role) return 'That role no longer exists.';
  if (role.id === guild.id) return 'The @everyone role cannot be used here.';
  if (role.managed) return `"${role.name}" is managed by an integration and cannot be assigned.`;
  const top = guild.members.me?.roles?.highest;
  if (top && role.position >= top.position) return `I cannot assign "${role.name}" because it is not below my own role. Move my role higher in Discord.`;
  if (role.permissions?.bitfield & DANGEROUS || (role.permissions?.has && role.permissions.has(DANGEROUS))) return `"${role.name}" has server-management permissions, so it cannot be given out automatically.`;
  return null;
}

function checkedRoles(guild, ids, { max }) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))];
  if (list.length > max) throw new ValidationError(`Choose at most ${max} roles.`);
  for (const id of list) {
    if (!SNOWFLAKE.test(id)) throw new ValidationError('Choose valid roles.');
    const problem = roleProblem(guild, guild.roles.cache.get(id));
    if (problem) throw new ValidationError(problem);
  }
  return list;
}

async function textChannel(guild, id, label = 'channel') {
  if (!SNOWFLAKE.test(String(id || ''))) throw new ValidationError(`Choose a ${label}.`);
  const channel = await guild.channels.fetch(String(id)).catch(() => null);
  if (!channel?.isTextBased?.()) throw new ValidationError(`Choose a text ${label}.`);
  return channel;
}

const announcementView = (row) => ({
  id: row.id,
  name: row.name,
  message: row.message,
  channelId: row.channel_id,
  schedule: row.schedule,
  scheduleLabel: scheduleLabel(row),
  timezone: row.timezone,
  enabled: row.enabled,
  nextRunAt: iso(row.next_run_at),
  lastRunAt: iso(row.last_run_at),
  inGame: row.in_game,
  fromSite: String(row.created_by || '').startsWith('site:'),
});

export async function toolsRoute({ guild, method, area, itemId, action, body }) {
  const settings = getGuildSettings(guild.id);
  const actorName = text(body?.actor, 60) || 'dashboard';
  const actorId = `site:${actorName}`;

  if (area === 'roles' && method === 'GET') {
    return {
      roles: [...guild.roles.cache.values()]
        .filter((role) => role.id !== guild.id)
        .sort((a, b) => b.position - a.position)
        .map((role) => ({ id: role.id, name: role.name, color: role.hexColor, assignable: !roleProblem(guild, role) }))
        .slice(0, 250),
    };
  }

  if (area === 'announcements') {
    if (method === 'GET' && !itemId) return { announcements: listAnnouncements(guild.id, 50).map(announcementView) };
    if (method === 'POST' && !itemId) {
      if (listAnnouncements(guild.id, 100).length >= MAX_ANNOUNCEMENTS) throw new ValidationError(`You can keep at most ${MAX_ANNOUNCEMENTS} announcements.`);
      const name = text(body.name, 80);
      const message = noPing(text(body.message, 1800));
      if (!name || !message) throw new ValidationError('An announcement needs a name and a message.');
      const channel = await textChannel(guild, body.channelId);
      const timezone = formatTimeZone(body.timezone);
      const [year, month, day] = String(body.date || '').split('-').map(Number);
      const [hour, minute] = String(body.time || '').split(':').map(Number);
      if (![year, month, day, hour, minute].every(Number.isFinite)) throw new ValidationError('Choose a date and a time.');
      const runAt = zonedTimeToUtc({ year, month, day, hour, minute }, timezone);
      const schedule = ['once', 'daily', 'weekly'].includes(body.schedule) ? body.schedule : 'once';
      if (schedule === 'once' && runAt < Date.now() + 30_000) throw new ValidationError('Choose a time in the future.');
      const draft = { schedule, run_at: runAt, timezone, weekdays: [], interval_seconds: null };
      const nextRunAt = schedule === 'once' ? runAt : runAt > Date.now() ? runAt : nextRunFor(draft);
      const row = createAnnouncement({ guildId: guild.id, name, message, channelId: channel.id, inGame: false, schedule, runAt, timezone, createdBy: actorId, nextRunAt });
      return { announcement: announcementView(row) };
    }
    const row = itemId ? getAnnouncement(itemId) : null;
    if (itemId && (!row || row.guild_id !== guild.id)) throw new ValidationError('That announcement no longer exists.');
    if (method === 'POST' && action === 'toggle') {
      const enable = Boolean(body.enabled);
      const updated = setAnnouncementEnabled(row.id, enable, enable ? nextRunFor(row) : null);
      return { announcement: announcementView(updated) };
    }
    if (method === 'POST' && action === 'send') {
      const result = await deliverAnnouncement({ client: runtime.client, rconManager: runtime.rconManager, announcement: row, preview: true, targets: { game: false } });
      if (!result.discord) throw new ValidationError('I could not post in that channel. Check my permissions there.');
      return { sent: true };
    }
    if (method === 'DELETE') {
      removeAnnouncement(row.id);
      return { removed: row.id };
    }
  }

  if (area === 'onboarding') {
    const config = settings.onboarding || {};
    if (method === 'GET') {
      return {
        welcome: { enabled: Boolean(config.welcome?.enabled), channelId: config.welcome?.channelId || null, title: config.welcome?.title || '', message: config.welcome?.message || '', dm: Boolean(config.welcome?.dm), dmMessage: config.welcome?.dmMessage || '' },
        leaver: { enabled: Boolean(config.leaver?.enabled), channelId: config.leaver?.channelId || null, message: config.leaver?.message || '' },
        autoroles: { enabled: Boolean(config.autoroles?.enabled), roleIds: config.autoroles?.roleIds || [], delaySeconds: Number(config.autoroles?.delaySeconds) || 0 },
        reactionRoles: { enabled: Boolean(config.reactionRoles?.enabled), channelId: config.reactionRoles?.channelId || null, entries: (config.reactionRoles?.entries || []).map((e) => ({ label: e.label || '', roleId: e.roleId })) },
        placeholders: ['{user}', '{server}', '{memberCount}'],
      };
    }
    if (method === 'PUT' && itemId === 'welcome') {
      const welcome = { ...(config.welcome || {}), enabled: Boolean(body.enabled), title: text(body.title, 200), message: noPing(text(body.message, 1500)), dm: Boolean(body.dm), dmMessage: noPing(text(body.dmMessage, 1500)) };
      if (body.channelId) welcome.channelId = (await textChannel(guild, body.channelId)).id;
      else if (welcome.enabled) throw new ValidationError('Choose a channel for welcome messages.');
      else welcome.channelId = null;
      patchGuildSetting(guild.id, 'onboarding.welcome', welcome, { actorId });
      return { saved: true };
    }
    if (method === 'PUT' && itemId === 'leaver') {
      const leaver = { ...(config.leaver || {}), enabled: Boolean(body.enabled), message: noPing(text(body.message, 1000)) };
      if (body.channelId) leaver.channelId = (await textChannel(guild, body.channelId)).id;
      else if (leaver.enabled) throw new ValidationError('Choose a channel for leave messages.');
      else leaver.channelId = null;
      patchGuildSetting(guild.id, 'onboarding.leaver', leaver, { actorId });
      return { saved: true };
    }
    if (method === 'PUT' && itemId === 'autoroles') {
      const roleIds = checkedRoles(guild, body.roleIds, { max: 10 });
      const enabled = Boolean(body.enabled);
      if (enabled && roleIds.length === 0) throw new ValidationError('Choose at least one role.');
      const delaySeconds = Math.min(3600, Math.max(0, Math.trunc(Number(body.delaySeconds) || 0)));
      patchGuildSetting(guild.id, 'onboarding.autoroles', { ...(config.autoroles || {}), enabled, roleIds, delaySeconds }, { actorId });
      return { saved: true };
    }
    if (method === 'PUT' && itemId === 'reaction-roles') {
      const entries = (Array.isArray(body.entries) ? body.entries : []).slice(0, 25).map((entry) => ({ label: text(entry.label, 100), roleId: String(entry.roleId || '') }));
      checkedRoles(guild, entries.map((e) => e.roleId), { max: 25 });
      const channelId = body.channelId ? (await textChannel(guild, body.channelId)).id : null;
      const enabled = Boolean(body.enabled);
      if (enabled && entries.length === 0) throw new ValidationError('Add at least one role.');
      patchGuildSetting(guild.id, 'onboarding.reactionRoles', { ...(config.reactionRoles || {}), enabled, channelId, entries }, { actorId });
      return { saved: true };
    }
    if (method === 'POST' && itemId === 'reaction-roles' && action === 'post') {
      const rr = config.reactionRoles;
      const entries = (rr?.entries || []).filter((e) => e?.roleId);
      if (!rr?.enabled || entries.length === 0) throw new ValidationError('Save at least one role with the menu turned on first.');
      checkedRoles(guild, entries.map((e) => e.roleId), { max: 25 });
      const channel = await textChannel(guild, rr.channelId);
      await channel.send({
        embeds: [buildEmbed({ title: 'Choose your roles', description: 'Use the menu below to add or remove a role. Your selection updates immediately.', color: COLORS.brand })],
        components: [roleMenuRow(entries)],
        allowedMentions: { parse: [] },
      });
      return { posted: channel.id };
    }
  }
  return null;
}
