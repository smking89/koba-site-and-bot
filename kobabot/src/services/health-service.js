import { PermissionFlagsBits } from 'discord.js';
import { env } from '../config/env.js';
import { runtime } from '../core/runtime.js';
import { ValidationError } from '../core/errors.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { listServers } from '../db/repositories/servers.js';
import { getPath } from '../utils/object.js';
import { botMember, inspectFeeds, wireFeeds } from './channel-wiring.js';
import { PANEL_DEFINITIONS, PANEL_HOME, ensurePanelChannel, findPanelChannel, inspectPanelMessage } from './panel-deploy.js';
import { planSnapshot } from './plan-service.js';
import { describeRconProblem } from './rcon/probe.js';

/**
 * Server health: one list of checks shared by /doctor, the end of /setup and the site dashboard.
 * Each check is { id, label, status: 'ok' | 'warn' | 'fail', detail, fix? }. A fix is an id that
 * applyFix() runs; every fix is safe to press twice and never deletes anything in Discord.
 */

const REQUIRED = [
  ['ViewChannel', 'View Channels'],
  ['SendMessages', 'Send Messages'],
  ['EmbedLinks', 'Embed Links'],
  ['AttachFiles', 'Attach Files'],
  ['ReadMessageHistory', 'Read Message History'],
];
const USEFUL = [
  ['ManageRoles', 'Manage Roles', 'kits, free roles and rewards'],
  ['ManageChannels', 'Manage Channels', 'tickets, setup and live stats'],
  ['ManageMessages', 'Manage Messages', 'keeping panels tidy'],
  ['ModerateMembers', 'Timeout Members', 'moderation'],
  ['KickMembers', 'Kick Members', 'moderation'],
  ['BanMembers', 'Ban Members', 'moderation'],
];
/** Panels every server should have posted. */
export const CORE_PANELS = Object.freeze(['hub', 'link']);

/** Every place a setting holds a role, as [path, label, isList]. */
const ROLE_SETTINGS = [
  ['access.staffRoleIds', 'staff roles', true],
  ['access.adminRoleIds', 'admin roles', true],
  ['access.restrictedRoleIds', 'restricted roles', true],
  ['access.teamRoleIds', 'team roles', true],
  ['tickets.supportRoleIds', 'ticket support roles', true],
  ['onboarding.autoroles.roleIds', 'auto roles', true],
  ['onboarding.freeroles.roleIds', 'free roles', true],
];
/** Roles the bot has to hand out, so they must sit below its own. */
const GIVEN_ROLES = (settings) => [
  ...(settings.onboarding?.autoroles?.roleIds ?? []),
  ...(settings.onboarding?.freeroles?.roleIds ?? []),
  ...(settings.onboarding?.reactionRoles?.entries ?? []).map((entry) => entry.roleId),
  ...(settings.misc?.kits ?? []).map((kit) => kit.roleId),
  ...(settings.streak?.rewards ?? []).map((reward) => reward.roleId),
].filter(Boolean).map(String);

const rolesOf = async (guild) => {
  const fetched = typeof guild.roles?.fetch === 'function' ? await guild.roles.fetch().catch(() => null) : null;
  return fetched ?? guild.roles?.cache ?? null;
};

/** The invite that asks for exactly the permissions the bot uses. */
export function permissionInviteUrl(guildId) {
  const bits = [...REQUIRED, ...USEFUL].reduce((sum, [flag]) => sum | PermissionFlagsBits[flag], 0n);
  return `https://discord.com/oauth2/authorize?client_id=${env.discord.clientId}&scope=bot+applications.commands&permissions=${bits}&guild_id=${guildId}&disable_guild_select=true`;
}

function checkPermissions(me) {
  const has = (flag) => Boolean(me?.permissions?.has?.(PermissionFlagsBits[flag]));
  if (!me) return { id: 'permissions', label: 'Bot permissions', status: 'fail', detail: 'I could not read my own permissions. Try again in a minute.' };
  const required = REQUIRED.filter(([flag]) => !has(flag)).map(([, label]) => label);
  if (required.length > 0) return { id: 'permissions', label: 'Bot permissions', status: 'fail', detail: `I am missing ${required.join(', ')}. Add them to my role in Server Settings, Roles.`, invite: true };
  const useful = USEFUL.filter(([flag]) => !has(flag));
  if (useful.length > 0) return { id: 'permissions', label: 'Bot permissions', status: 'warn', detail: `Missing: ${useful.map(([, label, use]) => `${label} (${use})`).join(', ')}.`, invite: true };
  return { id: 'permissions', label: 'Bot permissions', status: 'ok', detail: 'I have every permission I use.' };
}

function checkRoles(guild, me, settings, roles) {
  if (!roles) return [];
  const out = [];
  const gone = ROLE_SETTINGS.flatMap(([path, label]) => (getPath(settings, path) ?? []).filter((id) => !roles.get(String(id))).map(() => label));
  if (gone.length > 0) out.push({ id: 'deleted-roles', label: 'Deleted roles', status: 'warn', detail: `${gone.length} deleted role${gone.length === 1 ? ' is' : 's are'} still listed in ${[...new Set(gone)].join(', ')}.`, fix: { id: 'deleted-roles', label: 'Remove deleted roles' } });

  const top = Number(me?.roles?.highest?.position ?? 0);
  const tooHigh = [...new Set(GIVEN_ROLES(settings))].map((id) => roles.get(id)).filter((role) => role && Number(role.position) >= top);
  if (tooHigh.length > 0) out.push({ id: 'role-order', label: 'Role order', status: 'fail', detail: `I cannot give ${tooHigh.slice(0, 5).map((role) => `**${role.name}**`).join(', ')}${tooHigh.length > 5 ? ` and ${tooHigh.length - 5} more` : ''}. Drag my role above ${tooHigh.length === 1 ? 'it' : 'them'} in Server Settings, Roles.` });
  else out.push({ id: 'role-order', label: 'Role order', status: 'ok', detail: 'My role is above every role I hand out.' });

  const staff = (settings.access?.staffRoleIds ?? []).filter((id) => roles.get(String(id)));
  out.push(staff.length > 0
    ? { id: 'staff-role', label: 'Staff role', status: 'ok', detail: `${staff.length} staff role${staff.length === 1 ? '' : 's'} set.` }
    : { id: 'staff-role', label: 'Staff role', status: 'warn', detail: 'No staff role is set, so only people with Timeout Members can use staff tools. Choose one in `/setup`.' });
  return out;
}

async function checkFeeds(guild) {
  const feeds = await inspectFeeds(guild);
  const pick = (state) => feeds.filter((feed) => feed.state === state);
  const problems = [];
  const deleted = pick('deleted');
  const blocked = pick('blocked');
  const open = pick('public');
  const unset = pick('unset').filter((feed) => feed.core);
  if (deleted.length > 0) problems.push(`Channel deleted: ${deleted.map((feed) => feed.label).join(', ')}.`);
  if (blocked.length > 0) problems.push(blocked.map((feed) => `I cannot post ${feed.label.toLowerCase()} in <#${feed.id}> (missing ${feed.missing.join(', ')}).`).join(' '));
  if (open.length > 0) problems.push(`Everyone can read ${open.map((feed) => `<#${feed.id}> (${feed.label.toLowerCase()})`).join(', ')}. Make ${open.length === 1 ? 'it' : 'them'} staff-only.`);
  if (unset.length > 0) problems.push(`Not connected: ${unset.map((feed) => feed.label).join(', ')}.`);
  const fixable = deleted.length + unset.length > 0;
  return {
    id: 'feeds', label: 'Feed channels',
    status: deleted.length + blocked.length > 0 ? 'fail' : problems.length > 0 ? 'warn' : 'ok',
    detail: problems.join(' ') || `${pick('ok').length} feeds connected and working.`,
    ...(fixable ? { fix: { id: 'feeds', label: 'Connect channels' } } : {}),
  };
}

function checkServers(guild, manager) {
  const servers = listServers(guild.id);
  if (servers.length === 0) return [{ id: 'server-none', label: 'Game server', status: 'fail', detail: 'No Rust server is connected, so there is no killfeed, linking, kit delivery or playtime. Add one in `/setup`.' }];
  return servers.map((server) => {
    const base = { id: `server-${server.id}`, label: server.label, serverId: server.id };
    if (!server.enabled) return { ...base, status: 'warn', detail: 'Switched off. Turn it on in `/server manage`.' };
    if (!server.hasPassword) return { ...base, status: 'fail', detail: 'No RCON password is saved.', edit: true };
    const connection = manager?.connections?.get?.(server.id);
    if (!connection) return { ...base, status: 'fail', detail: 'I could not open a connection. The saved password may be unreadable; enter it again.', edit: true };
    if (connection.connected) {
      const info = manager.serverInfo?.(server.id);
      return { ...base, status: 'ok', detail: info ? `Connected · ${Number(info.players ?? 0)} online` : 'Connected.' };
    }
    const problem = connection.lastProblem ? describeRconProblem(connection.lastProblem).text : 'Still connecting. Check again in a minute.';
    return { ...base, status: connection.lastProblem ? 'fail' : 'warn', detail: problem, fix: { id: `reconnect-${server.id}`, label: `Retry ${server.label}`.slice(0, 80) }, edit: true };
  });
}

async function checkPanels(guild) {
  const missing = [];
  for (const type of CORE_PANELS) {
    const channel = findPanelChannel(guild, PANEL_HOME[type].name);
    const state = channel ? await inspectPanelMessage(channel, PANEL_DEFINITIONS[type]) : { found: false };
    if (!state.unknown && (!state.found || !state.hasButtons)) missing.push(PANEL_HOME[type].name);
  }
  return missing.length === 0
    ? { id: 'panels', label: 'Player panels', status: 'ok', detail: 'The control panel and link panel are posted.' }
    : { id: 'panels', label: 'Player panels', status: 'warn', detail: `Not posted: ${missing.map((name) => `#${name}`).join(', ')}.`, fix: { id: 'panels', label: 'Post panels' } };
}

/** Whether the bot and the site can talk: account linking depends on it. */
async function checkSite(fetchImpl) {
  const base = { id: 'site', label: 'KOBA site' };
  if (!env.site.botApiSecret) return { ...base, status: 'warn', detail: 'Not connected, so one-click account linking is off. The bot host needs to set `BOT_API_SECRET`.' };
  try {
    const response = await fetchImpl(`${env.site.apiUrl}/api/profile/bot/discord/100000000000000000`, { headers: { Authorization: `Bearer ${env.site.botApiSecret}` }, signal: AbortSignal.timeout(5000) });
    if (response.status === 401) return { ...base, status: 'fail', detail: 'The site rejected the bot. `BOT_API_SECRET` must match on both.' };
    // 404 is the expected answer for an id nobody has; the JSON body tells it apart from a site without this route.
    const body = await response.json().catch(() => null);
    if (response.status === 503) return { ...base, status: 'fail', detail: 'The site is running without `BOT_API_SECRET`. Set the same value there and restart it.' };
    if ((response.ok || response.status === 404) && body && /not signed in|no koba profile/i.test(`${body.error ?? 'not signed in'}`)) return { ...base, status: 'ok', detail: 'Account linking works.' };
    return { ...base, status: 'warn', detail: 'The site answered, but not as expected. It may need updating.' };
  } catch {
    return { ...base, status: 'warn', detail: 'The site did not answer. Account linking will fall back to the in-game check.' };
  }
}

function checkPlan(guild) {
  try {
    const plan = planSnapshot(guild.id);
    const days = plan.expiresAt ? Math.ceil((Number(plan.expiresAt) - Date.now()) / 86_400_000) : null;
    const limit = Number(plan.limits?.rconServers);
    const used = listServers(guild.id).filter((server) => server.enabled).length;
    if (Number.isFinite(limit) && limit >= 0 && used > limit) return { id: 'plan', label: 'Plan', status: 'warn', detail: `${plan.label} covers ${limit} game server${limit === 1 ? '' : 's'}; ${used} are switched on.` };
    if (days !== null && days <= 7) return { id: 'plan', label: 'Plan', status: 'warn', detail: `${plan.label} ends in ${Math.max(0, days)} day${days === 1 ? '' : 's'}.` };
    return { id: 'plan', label: 'Plan', status: 'ok', detail: plan.label };
  } catch {
    return { id: 'plan', label: 'Plan', status: 'warn', detail: 'The plan could not be read.' };
  }
}

export async function runHealthChecks(guild, { manager = runtime.rconManager, fetchImpl = fetch } = {}) {
  const me = await botMember(guild);
  const settings = getGuildSettings(guild.id);
  const roles = await rolesOf(guild);
  const [feeds, panels, site] = await Promise.all([checkFeeds(guild), checkPanels(guild), checkSite(fetchImpl)]);
  const checks = [checkPermissions(me), ...checkServers(guild, manager), feeds, panels, ...checkRoles(guild, me, settings, roles), site, checkPlan(guild)];
  const count = (status) => checks.filter((check) => check.status === status).length;
  return { checks, ok: count('ok'), warn: count('warn'), fail: count('fail') };
}

/** Posts the core panels that are missing. Panels already posted are left alone. */
export async function postCorePanels(guild, types = CORE_PANELS) {
  const posted = [];
  const problems = [];
  for (const type of types) {
    const definition = PANEL_DEFINITIONS[type];
    try {
      const channel = findPanelChannel(guild, PANEL_HOME[type].name) ?? (await ensurePanelChannel(guild, { type, channelName: PANEL_HOME[type].name }, { staffRoleIds: getGuildSettings(guild.id)?.access?.staffRoleIds ?? [] }));
      const state = await inspectPanelMessage(channel, definition);
      if (state.unknown || (state.found && state.hasButtons)) continue;
      const payload = { ...definition.payload(), allowedMentions: { parse: [] } };
      if (state.found && state.message) await state.message.edit(payload);
      else await channel.send(payload);
      posted.push(channel.id);
    } catch (error) {
      problems.push(`#${PANEL_HOME[type].name}: ${error.message}`);
    }
  }
  return { posted, problems };
}

/** Runs one fix. Returns a sentence saying what happened. */
export async function applyFix(guild, fixId, { actorId = null, manager = runtime.rconManager } = {}) {
  if (fixId === 'feeds') {
    const { connected, created, problems } = await wireFeeds(guild, { actorId, create: true });
    const done = connected.length > 0 ? `Connected ${connected.map((entry) => `${entry.label} to <#${entry.channelId}>`).join(', ')}${created.length ? ` (${created.length} new)` : ''}.` : 'There was nothing to connect.';
    return [done, ...problems].join('\n');
  }
  if (fixId === 'panels') {
    const { posted, problems } = await postCorePanels(guild);
    return [posted.length > 0 ? `Posted ${posted.map((id) => `<#${id}>`).join(', ')}.` : 'Every panel was already posted.', ...problems].join('\n');
  }
  if (fixId === 'deleted-roles') {
    const roles = await guild.roles.fetch().catch(() => null);
    if (!roles?.get) throw new ValidationError('I could not read the roles. Try again in a minute.');
    const settings = getGuildSettings(guild.id);
    let removed = 0;
    for (const [path] of ROLE_SETTINGS) {
      const list = getPath(settings, path) ?? [];
      const kept = list.filter((id) => roles.get(String(id)));
      if (kept.length === list.length) continue;
      removed += list.length - kept.length;
      patchGuildSetting(guild.id, path, kept, { actorId });
    }
    return `Removed ${removed} deleted role${removed === 1 ? '' : 's'} from the settings.`;
  }
  const reconnect = /^reconnect-(.+)$/.exec(String(fixId));
  if (reconnect) {
    const server = listServers(guild.id).find((entry) => entry.id === reconnect[1]);
    if (!server) throw new ValidationError('That game server is no longer in this Discord.');
    if (!manager?.reconnect) throw new ValidationError('The game server connection is not running right now.');
    manager.reconnect(server.id);
    return `Trying ${server.label} again. Check again in a few seconds.`;
  }
  throw new ValidationError('That fix is no longer needed. Check again.');
}
