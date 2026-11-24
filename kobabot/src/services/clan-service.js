import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { getTeamForUser, getTeamMemberRankPosition } from '../db/repositories/teams.js';
import {
  clearRankOverrides,
  getRankMeta,
  getRankPreset,
  insertRankPreset,
  listRankPresets,
  listRankSlots,
  replaceRankSlots,
  setRankMeta,
  upsertRankSlot,
  deleteRankPreset,
} from '../db/repositories/clan-ranks.js';
import { CLAN_RANK_ICONS, hasBadgeIcon, iconChoices } from '../ui/badge-assets.js';
import { ValidationError } from '../core/errors.js';
import { titleCase } from '../utils/format.js';
import {
  CLAN_RANK_MODES,
  CLAN_RANK_MODE_OPTIONS,
  CLAN_RANK_TEMPLATES,
  CLAN_TEMPLATE_OPTIONS,
  DEFAULT_TIER_PERMISSIONS,
  RANK_PERMISSION_KEYS,
  RANK_SLOT_COUNT,
  RANK_PERMISSIONS,
  builtInRankIcon,
  effectivePermissions,
  legacyRankPosition,
  normalizeTierPermissions,
  permissionDefinition,
  rankIconLabel,
  rankKey,
  templateById,
  templateRows,
  tierForPosition,
} from '../config/clan-ranks.js';

/**
 * Clan rank service.
 *
 * A guild has one server ladder in clan_rank_slots (team_id = ''). In Custom
 * and Full modes each clan may override individual slots; absent overrides fall
 * back to the server ladder. Permissions always come from the slot's tier, so
 * editing a tier changes every rank in that bracket at once.
 */

export const DEFAULT_CLAN_RANKS = Object.freeze(templateRows(1).map((rank) => ({ ...rank })));
export const RANK_ICON_CHOICES = Object.freeze(iconChoices(CLAN_RANK_ICONS));
export { CLAN_RANK_TEMPLATES, CLAN_RANK_MODE_OPTIONS, CLAN_TEMPLATE_OPTIONS, RANK_PERMISSIONS, RANK_PERMISSION_KEYS };

const MAX_RANKS = RANK_SLOT_COUNT;

function settingsFor(guildId, settings) {
  return settings ?? getGuildSettings(guildId);
}

function normaliseMode(value) {
  const mode = String(value ?? '').trim().toLowerCase();
  return Object.values(CLAN_RANK_MODES).includes(mode) ? mode : CLAN_RANK_MODES.CUSTOM;
}

export function clanRankMode(settings) {
  return normaliseMode(settings?.clan?.rankMode);
}

export function clanRankTemplate(settings) {
  const value = String(settings?.clan?.rankTemplate ?? '1');
  return value === 'custom' ? 'custom' : String(templateById(value)?.id ?? 1);
}

function slotMap(rows) {
  return new Map(rows.map((row) => [Number(row.position), row]));
}

/** Materialises the selected built-in template when the server setting changes. */
function ensureBaseLadder(guildId, settings) {
  const template = clanRankTemplate(settings);
  let rows = listRankSlots(guildId);
  const meta = getRankMeta(guildId);

  if (template !== 'custom') {
    const source = `template:${template}`;
    const legacy = meta?.source === 'legacy' && template === '1' && rows.length > 0;
    if (!legacy && (meta?.source !== source || rows.length !== RANK_SLOT_COUNT)) {
      rows = replaceRankSlots({ guildId, rows: templateRows(Number(template)) });
      setRankMeta(guildId, source);
    }
  } else if (rows.length === 0) {
    rows = replaceRankSlots({ guildId, rows: templateRows(1) });
    setRankMeta(guildId, 'template:1');
  }

  return rows;
}

function decorate(rows, settings, { source = 'server', teamId = '' } = {}) {
  const byPosition = slotMap(rows);
  const fallback = templateRows(1);
  return Array.from({ length: RANK_SLOT_COUNT }, (_, index) => {
    const position = index + 1;
    const slot = byPosition.get(position);
    const base = fallback[index];
    const tier = tierForPosition(position);
    const label = String(slot?.label ?? base.label);
    const icon = String(slot?.icon ?? base.icon);
    return {
      position,
      key: rankKey(position),
      label,
      icon,
      iconLabel: rankIconLabel(icon),
      tier: tier.tier,
      tierName: tier.name,
      tierMin: tier.min,
      tierMax: tier.max,
      visual: tier.visual,
      source: slot ? source : 'template',
      teamId: teamId || '',
      permissions: effectivePermissions(tier.tier, normalizeTierPermissions(settings?.clan?.tierPermissions)),
    };
  });
}

/** Server ladder plus an optional clan overlay in Custom/Full modes. */
export function clanRanks(guildId, teamId = null, settings = null) {
  const config = settingsFor(guildId, settings);
  const baseRows = ensureBaseLadder(guildId, config);
  const mode = clanRankMode(config);
  if (!teamId || mode === CLAN_RANK_MODES.LOCKED) {
    return decorate(baseRows, config, { source: 'server' });
  }

  const overrides = slotMap(listRankSlots(guildId, teamId));
  const rows = baseRows.map((row) => overrides.get(Number(row.position)) ?? row);
  return decorate(rows, config, { source: 'clan', teamId });
}

export function clanRank(guildId, value, teamId = null, settings = null) {
  const ranks = clanRanks(guildId, teamId, settings);
  const raw = String(value ?? '').trim().toLowerCase();
  const byPosition = legacyRankPosition(raw, 0);
  if (byPosition > 0) return ranks[byPosition - 1] ?? null;
  return ranks.find((rank) => rank.key === raw || rank.label.toLowerCase() === raw) ?? null;
}

export function clanRankLabel(guildId, value, teamId = null, settings = null) {
  return clanRank(guildId, value, teamId, settings)?.label ?? titleCase(value);
}

export function ranksForTier(guildId, tier, teamId = null, settings = null) {
  return clanRanks(guildId, teamId, settings).filter((rank) => rank.tier === Number(tier));
}

export function permissionsForTier(tier, settings) {
  return effectivePermissions(Number(tier), normalizeTierPermissions(settings?.clan?.tierPermissions));
}

export function tierPermissionGrid(settings) {
  return normalizeTierPermissions(settings?.clan?.tierPermissions);
}

export function memberRankPosition(team, userId) {
  if (!team) return 1;
  if (team.owner_id === userId) return 25;
  return getTeamMemberRankPosition(team.id, userId);
}

export function clanRankForMember(guildId, team, userId, settings = null) {
  if (!team) return null;
  const config = settingsFor(guildId, settings);
  const position = memberRankPosition(team, userId);
  return clanRank(guildId, position, team.id, config) ?? clanRanks(guildId, team.id, config)[0] ?? null;
}

export function memberPermissions(guildId, team, userId, settings = null) {
  if (!team) return [];
  if (team.owner_id === userId) return [...RANK_PERMISSION_KEYS];
  const config = settingsFor(guildId, settings);
  return effectivePermissions(memberRankPosition(team, userId), normalizeTierPermissions(config.clan.tierPermissions));
}

export function hasClanPermission(guildId, team, userId, permission, settings = null) {
  if (!team) return false;
  if (team.owner_id === userId) return true;
  return memberPermissions(guildId, team, userId, settings).includes(permission);
}

export function assertClanPermission(ctx, permission, message = null) {
  const team = getTeamForUser(ctx.guildId, ctx.userId);
  if (!team) throw new ValidationError('You are not in a clan.');
  if (!hasClanPermission(ctx.guildId, team, ctx.userId, permission, ctx.guildConfig)) {
    const definition = permissionDefinition(permission);
    throw new ValidationError(
      message ?? `Your clan rank does not include ${definition?.label ?? permission}. Ask a Tier 4 officer or the clan leader.`,
    );
  }
  return team;
}

/** Rank management is the Tier 5 manage_tiers permission. */
export function assertClanLeader(ctx) {
  const team = assertClanPermission(ctx, 'manage_tiers', 'Only the clan leader (Tier 5) can manage ranks and badges.');
  return team;
}

export function assertClanOwner(ctx) {
  const team = getTeamForUser(ctx.guildId, ctx.userId);
  if (!team) throw new ValidationError('You are not in a clan.');
  if (team.owner_id !== ctx.userId) throw new ValidationError('Only the clan leader can do that.');
  return team;
}

export function validateRankLabel(value) {
  const label = String(value ?? '').trim().replace(/\s+/g, ' ');
  if (label.length < 2 || label.length > 24) throw new ValidationError('Rank names must be 2-24 characters.');
  return label;
}

export function validateRankIcon(value) {
  const icon = String(value ?? '').trim();
  if (!hasBadgeIcon(icon) || !(/^rank-[1-6]-\d{2}$/.test(icon) || CLAN_RANK_ICONS.includes(icon))) {
    throw new ValidationError('Pick a built-in rank badge or upload one in Full Freedom mode.');
  }
  return icon;
}

function resolvePosition(guildId, teamId, value, settings = null) {
  const ranks = clanRanks(guildId, teamId, settings);
  const raw = String(value ?? '').trim().toLowerCase();
  const numeric = legacyRankPosition(raw, 0);
  if (numeric > 0) return numeric;
  return ranks.find((rank) => rank.key === raw || rank.label.toLowerCase() === raw)?.position ?? 0;
}

/** Built-in style picker: style 1..6, optionally with another rank's artwork. */
export function rankIconForStyle(style, position) {
  const value = Number(style);
  if (!Number.isInteger(value) || value < 1 || value > 6) throw new ValidationError('Pick a style from 1 to 6.');
  return builtInRankIcon(value, position);
}

export function updateClanRank(guildId, teamId, value, { label, icon, actorId = null, server = false } = {}, settings = null) {
  const config = settingsFor(guildId, settings);
  const mode = clanRankMode(config);
  if (!server && mode === CLAN_RANK_MODES.LOCKED) {
    throw new ValidationError('This server uses a locked rank template. Only the server owner can change rank names and icons.');
  }

  const effectiveTeam = server ? '' : String(teamId ?? '');
  const ranks = clanRanks(guildId, effectiveTeam, config);
  const position = resolvePosition(guildId, effectiveTeam, value, config);
  const current = ranks.find((rank) => rank.position === position);
  if (!current) throw new ValidationError('Pick a rank from 1 to 25.');

  const nextLabel = label === undefined || label === null || String(label).trim() === '' ? current.label : validateRankLabel(label);
  // Keep an existing upload intact when only the name changes.
  const nextIcon = icon === undefined || icon === null || String(icon).trim() === '' ? current.icon : validateRankIcon(icon);

  upsertRankSlot({ guildId, teamId: effectiveTeam, position, label: nextLabel, icon: nextIcon });
  if (server) {
    patchGuildSetting(guildId, 'clan.rankTemplate', 'custom', { actorId });
    setRankMeta(guildId, 'custom:server');
  }
  return { ...current, label: nextLabel, icon: nextIcon, iconLabel: rankIconLabel(nextIcon), actorId };
}

export function applyClanTemplate(guildId, templateId, { actorId = null, clearClanOverrides = true } = {}) {
  const template = templateById(templateId);
  if (!template) throw new ValidationError('Pick one of the six built-in templates.');
  replaceRankSlots({ guildId, rows: templateRows(template.id) });
  if (clearClanOverrides) clearRankOverrides(guildId);
  patchGuildSetting(guildId, 'clan.rankTemplate', String(template.id), { actorId });
  setRankMeta(guildId, `template:${template.id}`);
  return { template, ranks: clanRanks(guildId) };
}

export function setClanRankMode(guildId, mode, { actorId = null } = {}) {
  const value = normaliseMode(mode);
  patchGuildSetting(guildId, 'clan.rankMode', value, { actorId });
  return value;
}

export function saveClanPreset(guildId, name, { actorId = null } = {}) {
  const label = String(name ?? '').trim().slice(0, 40);
  if (label.length < 2) throw new ValidationError('Give the preset a name of at least 2 characters.');
  const rows = clanRanks(guildId).map(({ position, label: rankLabel, icon }) => ({ position, label: rankLabel, icon }));
  const preset = insertRankPreset({ guildId, name: label, ranks: rows, createdBy: actorId });
  patchGuildSetting(guildId, 'clan.rankTemplate', 'custom', { actorId });
  setRankMeta(guildId, `preset:${preset.id}`);
  return preset;
}

export function listClanPresets(guildId) {
  return listRankPresets(guildId);
}

export function applyClanPreset(guildId, value, { actorId = null } = {}) {
  const preset = getRankPreset(guildId, value);
  if (!preset) throw new ValidationError('No saved server preset with that name.');
  if (!Array.isArray(preset.ranks) || preset.ranks.length !== RANK_SLOT_COUNT) {
    throw new ValidationError('That saved preset is incomplete.');
  }
  replaceRankSlots({ guildId, rows: preset.ranks });
  clearRankOverrides(guildId);
  patchGuildSetting(guildId, 'clan.rankTemplate', 'custom', { actorId });
  setRankMeta(guildId, `preset:${preset.id}`);
  return preset;
}

export function deleteClanPreset(guildId, id) {
  return deleteRankPreset(guildId, id);
}

export function setTierPermission(guildId, tier, permission, enabled, { actorId = null } = {}) {
  const tierNumber = Number(tier);
  const definition = permissionDefinition(permission);
  if (!definition) throw new ValidationError('Unknown clan permission.');
  if (definition.tier !== tierNumber) {
    throw new ValidationError(`${definition.label} belongs to Tier ${definition.tier}, not Tier ${tierNumber}.`);
  }
  patchGuildSetting(guildId, `clan.tierPermissions.${tierNumber}.${permission}`, Boolean(enabled), { actorId });
  return { tier: tierNumber, permission, enabled: Boolean(enabled), ranks: ranksForTier(guildId, tierNumber).length };
}

export function tierDefaults(tier) {
  return DEFAULT_TIER_PERMISSIONS[String(tier)] ?? {};
}

export function maxRanks() {
  return MAX_RANKS;
}

export function clanTemplateName(settings) {
  const template = clanRankTemplate(settings);
  if (template === 'custom') return 'Saved server preset';
  return templateById(template)?.name ?? 'Minimalist Silver';
}

export { normalizeTierPermissions, templateRows, tierForPosition, legacyRankPosition };
