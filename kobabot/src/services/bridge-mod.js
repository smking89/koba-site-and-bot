import { ValidationError } from '../core/errors.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { activeCasesFor, appealQueue, casesForTarget, createCase, deactivateCase, findAltLinks, getCase, recentCases, staffCaseStats } from '../db/repositories/moderation.js';
import { isStaffMember, staffRoleIds } from './staff-service.js';
import { buildEmbed } from '../ui/embeds.js';
import { COLORS } from '../config/constants.js';

/**
 * Moderation and staff tools for the site dashboard. The dashboard cannot prove who outranks whom in
 * Discord, so these rules are stricter than the in-Discord panel: staff members, the server owner and
 * the bot itself can never be punished from the site, and Discord's own role hierarchy still applies.
 */

const SNOWFLAKE = /^\d{15,25}$/;
const MAX_TIMEOUT_MS = 28 * 86_400_000; // Discord's limit
const iso = (ms) => (ms ? new Date(Number(ms)).toISOString() : null);

const caseView = (row) => ({
  id: row.id,
  targetId: row.target_id,
  moderator: String(row.moderator_id).startsWith('site:') ? String(row.moderator_id).slice(5) : null,
  moderatorId: String(row.moderator_id).startsWith('site:') ? null : row.moderator_id,
  fromSite: String(row.moderator_id).startsWith('site:'),
  action: row.action,
  reason: row.reason,
  active: Boolean(row.active),
  createdAt: iso(row.created_at),
  expiresAt: iso(row.expires_at),
  appeal: row.appeal_status || 'none',
});

const memberView = (member, guildId) => ({
  id: member.id,
  name: member.displayName || member.user?.username,
  username: member.user?.username,
  avatar: member.displayAvatarURL?.({ size: 64 }) || null,
  bot: Boolean(member.user?.bot),
  staff: isStaffMember(member, guildId),
  joinedAt: iso(member.joinedTimestamp),
  timeoutUntil: member.communicationDisabledUntilTimestamp && member.communicationDisabledUntilTimestamp > Date.now() ? iso(member.communicationDisabledUntilTimestamp) : null,
});

async function fetchMember(guild, id) {
  if (!SNOWFLAKE.test(String(id))) throw new ValidationError('That is not a valid member id.');
  return guild.members.fetch(String(id)).catch(() => null);
}

async function writeLog(guild, record, actor) {
  const channelId = getGuildSettings(guild.id).channels?.modLog;
  const channel = channelId ? await guild.channels.fetch(channelId).catch(() => null) : null;
  if (!channel?.isTextBased?.()) return;
  await channel
    .send({
      embeds: [
        buildEmbed({
          title: `Case ${record.id} · from the dashboard`,
          color: COLORS.warning,
          fields: [
            { name: 'Action', value: record.action, inline: true },
            { name: 'Target', value: `<@${record.target_id}>`, inline: true },
            { name: 'Moderator', value: String(actor), inline: true },
            { name: 'Reason', value: record.reason || 'No reason recorded' },
          ],
        }),
      ],
      allowedMentions: { parse: [] },
    })
    .catch(() => null);
}

export async function moderationRoute({ guild, method, sub, itemId, action, body, query }) {
  // ---- finding people
  if (sub === 'members' && method === 'GET' && !itemId) {
    const q = String(query.get('q') || '').trim().slice(0, 40);
    if (q.length < 2) return { members: [] };
    const found = await guild.members.search({ query: q, limit: 10 }).catch(() => null);
    return { members: [...(found?.values?.() ?? [])].map((member) => memberView(member, guild.id)) };
  }
  if (sub === 'members' && method === 'GET' && itemId) {
    const member = await fetchMember(guild, itemId);
    const cases = casesForTarget(guild.id, itemId).slice(0, 50).map(caseView);
    return {
      member: member ? memberView(member, guild.id) : { id: itemId, name: null, inGuild: false },
      inGuild: Boolean(member),
      cases,
      active: activeCasesFor(guild.id, itemId).length,
      alts: findAltLinks(guild.id, itemId).slice(0, 10).map((row) => ({ userId: row.user_id, gamertag: row.gamertag, platform: row.platform })),
    };
  }

  // ---- cases
  if (sub === 'cases' && method === 'GET' && !itemId) {
    const limit = Math.min(100, Math.max(1, Number(query.get('limit')) || 25));
    return { cases: recentCases(guild.id, limit).map(caseView), appeals: appealQueue(guild.id, 25).map(caseView) };
  }
  if (sub === 'cases' && method === 'POST' && itemId && action === 'close') {
    const record = getCase(itemId);
    if (!record || record.guild_id !== guild.id) throw new ValidationError('Case not found.');
    return { case: caseView(deactivateCase(itemId)) };
  }

  // ---- acting on a member
  if (sub === 'actions' && method === 'POST') {
    const kind = String(body.action || '');
    if (!['warn', 'note', 'mute', 'unmute', 'kick', 'ban'].includes(kind)) throw new ValidationError('Unknown action.');
    const targetId = String(body.targetId || '');
    if (!SNOWFLAKE.test(targetId)) throw new ValidationError('Choose a member first.');
    const reason = String(body.reason || '').trim().slice(0, 500);
    if (!reason && kind !== 'unmute') throw new ValidationError('A reason is required.');
    const actor = `site:${String(body.actor || 'dashboard').slice(0, 60)}`;
    const member = await fetchMember(guild, targetId);

    if (targetId === guild.ownerId) throw new ValidationError('The server owner cannot be punished.');
    if (targetId === guild.client?.user?.id) throw new ValidationError('That is the bot.');
    if (member && isStaffMember(member, guild.id) && !['note', 'warn'].includes(kind)) {
      throw new ValidationError('Staff members cannot be punished from the dashboard. Use Discord.');
    }

    let durationMs = null;
    if (kind === 'mute') {
      const minutes = Number(body.minutes);
      if (!Number.isFinite(minutes) || minutes < 1) throw new ValidationError('Choose how long the timeout lasts.');
      durationMs = Math.min(MAX_TIMEOUT_MS, Math.trunc(minutes) * 60_000);
    }
    if (['mute', 'unmute', 'kick'].includes(kind) && !member) throw new ValidationError('That member is not in the server.');

    if (kind === 'mute') {
      if (!member.moderatable) throw new ValidationError('I cannot timeout that member because of their roles.');
      await member.timeout(durationMs, reason.slice(0, 400)).catch(() => {
        throw new ValidationError('Discord refused the timeout.');
      });
    } else if (kind === 'unmute') {
      await member.timeout(null, 'Timeout removed from the dashboard').catch(() => {
        throw new ValidationError('Discord refused to remove the timeout.');
      });
      for (const row of activeCasesFor(guild.id, targetId)) if (row.action === 'mute' || row.action === 'jail') deactivateCase(row.id);
      return { ok: true, member: memberView(member, guild.id) };
    } else if (kind === 'kick') {
      if (!member.kickable) throw new ValidationError('I cannot kick that member because of their roles.');
      await member.kick(reason.slice(0, 400)).catch(() => {
        throw new ValidationError('Discord refused the kick.');
      });
    } else if (kind === 'ban') {
      if (member && !member.bannable) throw new ValidationError('I cannot ban that member because of their roles.');
      await guild.members.ban(targetId, { reason: reason.slice(0, 400), deleteMessageSeconds: 0 }).catch(() => {
        throw new ValidationError('Discord refused the ban.');
      });
    }

    const record = createCase({ guildId: guild.id, targetId, moderatorId: actor, action: kind, reason, durationMs });
    await writeLog(guild, record, actor.slice(5));
    return { case: caseView(record) };
  }

  // ---- staff
  if (sub === 'staff' && method === 'GET') {
    await guild.members.fetch().catch(() => null);
    const staff = [...guild.members.cache.values()].filter((member) => !member.user.bot && isStaffMember(member, guild.id));
    const stats = new Map(staffCaseStats(guild.id, Date.now() - 30 * 86_400_000).map((row) => [row.moderator_id, row]));
    const configured = staffRoleIds(guild.id);
    return {
      staff: staff
        .map((member) => {
          const row = stats.get(member.id);
          return { ...memberView(member, guild.id), owner: member.id === guild.ownerId, roles: [...member.roles.cache.values()].filter((role) => configured.has(role.id)).map((role) => role.name).slice(0, 4), cases30d: Number(row?.total || 0), bans30d: Number(row?.bans || 0) };
        })
        .sort((a, b) => b.cases30d - a.cases30d)
        .slice(0, 100),
      dashboardCases30d: Number([...stats.entries()].filter(([id]) => String(id).startsWith('site:')).reduce((sum, [, row]) => sum + Number(row.total), 0)),
    };
  }
  return null;
}
