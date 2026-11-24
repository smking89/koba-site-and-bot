import { PermissionFlagsBits } from 'discord.js';
import { ValidationError } from '../core/errors.js';
import { runtime } from '../core/runtime.js';
import { comboId, getPresetTemplate } from '../config/server-templates.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { addServer, listServers, updateServer } from '../db/repositories/servers.js';
import { createLogger } from '../core/logger.js';
import { getPath } from '../utils/object.js';
import { applyGuildTemplate, filterTemplateParts, planGuildTemplate } from './template-service.js';
import { assertCanBuild, botMember, wireFeeds } from './channel-wiring.js';
import { assertPlanLimit, countServers } from './plan-service.js';
import { CORE_PANELS, postCorePanels, runHealthChecks } from './health-service.js';

const log = createLogger('setup');

/**
 * Guided setup, shared by /setup and the site dashboard. It only adds: existing channels, roles and
 * settings that are not part of the chosen play style stay as they are, and nothing is deleted.
 */

export const LAYOUTS = Object.freeze([
  { id: 'keep', label: 'Keep my channels', description: 'Only add killfeeds, a staff log and the bot panels.', template: null },
  { id: 'essential', label: 'Essential', description: 'Start here, server feeds and a locked staff area.', template: comboId(['server']) },
  { id: 'standard', label: 'Standard server', description: 'Adds the shop, community and voice channels.', template: 'preset:rust-standard' },
  { id: 'full', label: 'Full community', description: 'Adds the casino, clans and support tickets.', template: 'preset:rust-community' },
]);

/** Each style is a short list of settings. The review step shows every value that would change. */
export const STYLES = Object.freeze([
  { id: 'keep', label: 'Keep my settings', description: 'Change no economy or game settings.', values: {} },
  { id: 'vanilla', label: 'Vanilla', description: 'Small rewards, low wagers, a light death penalty.', values: { 'economy.killRewardPlayer': 25, 'economy.killRewardScientist': 5, 'economy.dailyStreakBase': 50, 'economy.deathPenaltyPercent': 5, 'games.enabled': true, 'games.maxWager': 5000 } },
  { id: 'pvp', label: 'Boosted PvP', description: 'Big kill rewards, a heavy death penalty and higher bounties.', values: { 'economy.killRewardPlayer': 150, 'economy.killRewardScientist': 30, 'economy.dailyStreakBase': 150, 'economy.deathPenaltyPercent': 15, 'economy.bountyMinimum': 500 } },
  { id: 'casino', label: 'Casino-heavy', description: 'Larger daily coins, wagers and jackpot.', values: { 'economy.dailyStreakBase': 250, 'games.enabled': true, 'games.soloEnabled': true, 'games.multiplayerEnabled': true, 'games.maxWager': 250000, 'games.jackpot.seed': 10000 } },
  { id: 'nogames', label: 'No gambling', description: 'Turns the casino off. Rewards stay modest.', values: { 'economy.killRewardPlayer': 50, 'economy.killRewardScientist': 15, 'economy.dailyStreakBase': 100, 'games.enabled': false } },
]);

const SETTING_NAMES = Object.freeze({
  'economy.killRewardPlayer': 'Coins per player kill', 'economy.killRewardScientist': 'Coins per scientist kill', 'economy.dailyStreakBase': 'Daily reward',
  'economy.deathPenaltyPercent': 'Coins lost on death (%)', 'economy.bountyMinimum': 'Smallest bounty', 'games.enabled': 'Casino', 'games.soloEnabled': 'Solo games',
  'games.multiplayerEnabled': '1v1 games', 'games.maxWager': 'Largest wager', 'games.jackpot.seed': 'Jackpot starts at',
});
const show = (value) => (value === true ? 'on' : value === false ? 'off' : Number(value).toLocaleString('en-US'));

/** The layouts also carry dozens of kit roles and shop kits. Those belong to the kit tools, not to a first setup. */
const PARTS = ['roles', 'staffRoles', 'categories', 'channels', 'panels'];

export const layoutById = (id) => LAYOUTS.find((entry) => entry.id === id) ?? null;
export const styleById = (id) => STYLES.find((entry) => entry.id === id) ?? null;

/** Exactly what Apply would add and change. */
export function previewSetup(guild, { layout = 'keep', style = 'keep' } = {}) {
  const chosenLayout = layoutById(layout);
  const chosenStyle = styleById(style);
  if (!chosenLayout || !chosenStyle) throw new ValidationError('Choose a layout and a play style.');
  const settings = getGuildSettings(guild.id);
  const changes = Object.entries(chosenStyle.values)
    .map(([path, to]) => ({ path, label: SETTING_NAMES[path] ?? path, from: getPath(settings, path), to }))
    .filter((change) => change.from !== change.to)
    .map((change) => ({ ...change, text: `${change.label}: ${show(change.from)} to ${show(change.to)}` }));
  const template = chosenLayout.template ? getPresetTemplate(chosenLayout.template) : null;
  const plan = template ? planGuildTemplate(guild, filterTemplateParts(template.payload, PARTS)) : null;
  return {
    layout: chosenLayout.label,
    style: chosenStyle.label,
    adds: plan ? { roles: plan.roles.length, categories: plan.categories.length, channels: plan.channels.length } : { roles: 0, categories: 0, channels: 0 },
    changes,
  };
}

const running = new Set();
export const setupRunning = (guildId) => running.has(guildId);

/**
 * Applies the choices. `staffRoleId` is only accepted from Discord, where the member's own access was
 * checked: whoever holds a staff role can use staff tools, so a dashboard role must not decide it.
 */
export async function applySetup(guild, { layout = 'keep', style = 'keep', staffRoleId = null, actorId = null, fromSite = false, manager = runtime.rconManager, fetchImpl = fetch } = {}) {
  const preview = previewSetup(guild, { layout, style });
  if (running.has(guild.id)) throw new ValidationError('Setup is already running for this server. Give it a minute.');
  if (staffRoleId && !fromSite) assertStaffRole(guild, staffRoleId);
  // Taken before the first wait, so two clicks cannot both start.
  running.add(guild.id);
  const done = [];
  const problems = [];
  try {
    assertCanBuild(await botMember(guild));
    if (staffRoleId && !fromSite) {
      const current = getGuildSettings(guild.id).access?.staffRoleIds ?? [];
      if (!current.includes(staffRoleId)) patchGuildSetting(guild.id, 'access.staffRoleIds', [...current, staffRoleId], { actorId });
      done.push(`Staff role set to <@&${staffRoleId}>.`);
    }
    const chosen = layoutById(layout);
    if (chosen.template) {
      const template = getPresetTemplate(chosen.template);
      // From the site, a role that happens to be called "Staff" must not be given the staff tools.
      const result = await applyGuildTemplate(guild, template.payload, { actorId, parts: PARTS, removeDuplicates: false, ensureAllPanels: false, grantStaff: !fromSite });
      done.push(`Added ${result.rolesCreated} roles, ${result.categoriesCreated} categories and ${result.channelsCreated} channels.`);
      problems.push(...result.errors);
    }
    const feeds = await wireFeeds(guild, { actorId, create: true });
    if (feeds.connected.length > 0) done.push(`Connected ${feeds.connected.map((entry) => `${entry.label} to <#${entry.channelId}>`).join(', ')}.`);
    problems.push(...feeds.problems);
    const panels = await postCorePanels(guild, CORE_PANELS);
    if (panels.posted.length > 0) done.push(`Posted panels in ${panels.posted.map((id) => `<#${id}>`).join(', ')}.`);
    problems.push(...panels.problems);
    for (const change of preview.changes) patchGuildSetting(guild.id, change.path, change.to, { actorId });
    if (preview.changes.length > 0) done.push(`Changed ${preview.changes.length} setting${preview.changes.length === 1 ? '' : 's'} for ${preview.style}.`);
    if (done.length === 0) done.push('Everything was already in place.');
    return { done, problems, changes: preview.changes, health: await runHealthChecks(guild, { manager, fetchImpl }) };
  } finally {
    running.delete(guild.id);
  }
}

/** A staff role must be a real role that ordinary members do not have. */
export function assertStaffRole(guild, roleId) {
  const role = guild.roles?.cache?.get?.(String(roleId));
  if (!role) throw new ValidationError('That role no longer exists.');
  if (role.id === guild.id) throw new ValidationError('Choose a staff role, not @everyone: everyone would get staff tools.');
  if (role.managed) throw new ValidationError('Choose a role your staff hold, not one that belongs to a bot or Discord.');
  return role;
}

/** Puts back the settings one setup run changed, unless someone has edited them since. Channels and roles are kept. */
export function undoSettings(guildId, changes, { actorId = null } = {}) {
  let restored = 0;
  for (const change of changes ?? []) {
    if (getPath(getGuildSettings(guildId), change.path) !== change.to) continue;
    patchGuildSetting(guildId, change.path, change.from, { actorId });
    restored += 1;
  }
  return restored;
}

/** Saves a tested game server: a new one, or new details for one this Discord already has. */
export function saveGameServer(guildId, { serverId = null, label, host, port, password }, { manager = runtime.rconManager } = {}) {
  let server;
  if (serverId) {
    if (!listServers(guildId).some((entry) => entry.id === serverId)) throw new ValidationError('That game server is no longer in this Discord.');
    server = updateServer(serverId, { label, host, port, password });
  } else {
    assertPlanLimit(guildId, 'rconServers', countServers(guildId), 'game servers');
    server = addServer({ guildId, label, host, port, password, game: 'rust-console' });
  }
  manager?.syncServers?.();
  return server;
}

export const canBuild = (me) => Boolean(me?.permissions?.has?.(PermissionFlagsBits.ManageChannels) && me?.permissions?.has?.(PermissionFlagsBits.ManageRoles));

// ---- one person's progress through the wizard
const STATE_TTL_MS = 30 * 60_000;
const states = new Map();
const fresh = () => ({ layout: 'keep', style: 'keep', staffRoleId: null, server: null, tested: null, result: null, at: Date.now() });

export function setupState(guildId, userId) {
  const key = `${guildId}:${userId}`;
  for (const [id, entry] of states) if (Date.now() - entry.at > STATE_TTL_MS) states.delete(id);
  if (!states.has(key)) states.set(key, fresh());
  const state = states.get(key);
  state.at = Date.now();
  return state;
}
export const resetSetup = (guildId, userId) => states.delete(`${guildId}:${userId}`);

// ---- the same run, started from the site: it takes longer than one web request
const jobs = new Map();
export function startSetupJob(guild, options) {
  previewSetup(guild, options);
  if (running.has(guild.id) || jobs.get(guild.id)?.status === 'running') throw new ValidationError('Setup is already running for this server. Give it a minute.');
  const job = { status: 'running', startedAt: Date.now(), done: [], problems: [] };
  jobs.set(guild.id, job);
  applySetup(guild, { ...options, staffRoleId: null, fromSite: true })
    .then((result) => Object.assign(job, { status: 'done', done: result.done, problems: result.problems }))
    .catch((error) => {
      if (!error?.userMessage && !(error instanceof ValidationError)) log.error(`Setup failed for ${guild.id}`, error);
      Object.assign(job, { status: 'failed', problems: [error?.userMessage ?? (error instanceof ValidationError ? error.message : 'Setup stopped because of an error. Try again.')] });
    });
  return job;
}
export const setupJob = (guildId) => jobs.get(guildId) ?? null;
