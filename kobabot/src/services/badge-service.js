import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { env } from '../config/env.js';
import { uniqueId } from '../utils/random.js';
import { badgeIconPath } from '../ui/badge-assets.js';
import {
  deleteAwardedBadge,
  deleteAwardedBadgesFor,
  deleteClanBadgeRow,
  getClanBadgeRow,
  insertAwardedBadge,
  insertClanBadge,
  listAwardedBadges,
  listClanBadgeRows,
} from '../db/repositories/badges.js';
import {
  deleteRankIcon,
  getRankIconForGuild,
  insertRankIcon,
  insertRankReport,
  listRankIcons,
  listRankReports,
  listRankSlots,
  setRankIconStatus,
  upsertRankSlot,
} from '../db/repositories/clan-ranks.js';
import { clanRanks } from './clan-service.js';
import { builtInRankIcon } from '../config/clan-ranks.js';
import { ValidationError } from '../core/errors.js';

/**
 * Personal badges are awarded by staff and can also be uploaded by clan
 * leaders. Every badge renders as a real PNG, never an emoji.
 */

export const DEFAULT_BADGES = Object.freeze([
  { id: 'first_blood', label: 'First Blood', icon: 'first_blood', requirement: '1 kill' },
  { id: 'hunter', label: 'Hunter', icon: 'hunter', requirement: '100 kills' },
  { id: 'survivor', label: 'Survivor', icon: 'survivor', requirement: '7 day streak' },
  { id: 'banker', label: 'Banker', icon: 'banker', requirement: '1M banked' },
  { id: 'prestige', label: 'Prestige', icon: 'prestige', requirement: 'Reach level 1000' },
]);

export function clanBadgeDir(guildId) {
  return join(dirname(env.databasePath), 'clan-badges', String(guildId));
}

export function clanRankIconDir(guildId, teamId) {
  return join(dirname(env.databasePath), 'clan-rank-icons', String(guildId), String(teamId));
}

export function listClanBadges(guildId) {
  return listClanBadgeRows(guildId).map((row) => ({
    id: row.id,
    label: row.label,
    file: row.file,
    requirement: 'Clan badge',
    createdBy: row.created_by,
  }));
}

export function listBadges(guildId) {
  const builtins = DEFAULT_BADGES.map((badge) => ({ ...badge, file: badgeIconPath(badge.icon) }));
  return [...builtins, ...listClanBadges(guildId)];
}

/**
 * Autocomplete choices for the badge pickers: label + ID, filtered by input.
 * `onlyIds` narrows the catalogue to badges a specific member already owns, so
 * a revoke dropdown cannot offer something they do not have.
 */
export function badgeChoices(guildId, query = '', { limit = 25, onlyIds = null } = {}) {
  const needle = String(query ?? '').trim().toLowerCase();
  return listBadges(guildId)
    .filter((badge) => (onlyIds ? onlyIds.has(badge.id) : true))
    .filter((badge) => !needle || badge.id.toLowerCase().includes(needle) || badge.label.toLowerCase().includes(needle))
    .slice(0, limit)
    .map((badge) => ({ name: `${badge.label} · ${badge.id}`.slice(0, 100), value: badge.id }));
}

/** Badge IDs a member currently holds, for the revoke dropdown. */
export function ownedBadgeIds(guildId, userId) {
  return new Set(
    badgesFor(guildId, userId).map((row) => String(row.badge_id ?? row.badgeId ?? row.id ?? '')),
  );
}

export function badgeDefinition(guildId, value) {
  const needle = String(value ?? '').trim().toLowerCase();
  if (!needle) return null;
  return listBadges(guildId).find((badge) => badge.id.toLowerCase() === needle || badge.label.toLowerCase() === needle) ?? null;
}

const ALLOWED_TYPES = Object.freeze({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' });
const MAX_UPLOAD_BYTES = 512 * 1024;

export function validateBadgeUpload({ contentType, size } = {}) {
  if (Number(size) > MAX_UPLOAD_BYTES) throw new ValidationError('Badge icons must be 512 KB or smaller.');
  const extension = ALLOWED_TYPES[String(contentType ?? '').toLowerCase()];
  if (!extension) throw new ValidationError('Upload a PNG, JPEG or WebP image.');
  return extension;
}

export function addClanBadge({ guildId, label, buffer, contentType, actorId = null }) {
  const name = String(label ?? '').trim().slice(0, 40);
  if (name.length < 2) throw new ValidationError('Give the badge a name of at least 2 characters.');

  const extension = validateBadgeUpload({ contentType, size: buffer?.length });
  const id = uniqueId('badge');
  const directory = clanBadgeDir(guildId);
  mkdirSync(directory, { recursive: true });

  const file = join(directory, `${id}.${extension}`);
  writeFileSync(file, buffer);
  insertClanBadge({ id, guildId, label: name, file, createdBy: actorId });

  return { id, label: name, file, requirement: 'Clan badge' };
}

const RANK_TYPES = Object.freeze({ 'image/png': 'png', 'image/webp': 'webp' });
const MAX_RANK_UPLOAD_BYTES = 512 * 1024;
const RANK_ICON_SIZE = 256;

/**
 * Normalises a clan rank badge to a square 256x256 PNG. Non-square uploads are
 * centre-cropped instead of stretched, and tiny source images are rejected so
 * the ladder never shows a blurry badge.
 */
export async function normaliseRankIcon({ buffer, contentType } = {}) {
  if (!buffer?.length) throw new ValidationError('Attach the rank badge image.');
  if (buffer.length > MAX_RANK_UPLOAD_BYTES) throw new ValidationError('Rank badges must be 512 KB or smaller.');
  if (!RANK_TYPES[String(contentType ?? '').toLowerCase()]) {
    throw new ValidationError('Upload a PNG or WebP rank badge.');
  }

  let image;
  try {
    image = await loadImage(buffer);
  } catch {
    throw new ValidationError('That file is not a readable PNG or WebP image.');
  }
  if (image.width < 128 || image.height < 128) {
    throw new ValidationError('Rank badges must be at least 128x128 pixels.');
  }

  const side = Math.min(image.width, image.height);
  const sourceX = Math.floor((image.width - side) / 2);
  const sourceY = Math.floor((image.height - side) / 2);
  const canvas = createCanvas(RANK_ICON_SIZE, RANK_ICON_SIZE);
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, sourceX, sourceY, side, side, 0, 0, RANK_ICON_SIZE, RANK_ICON_SIZE);
  return { buffer: canvas.toBuffer('image/png'), width: RANK_ICON_SIZE, height: RANK_ICON_SIZE };
}

export async function addClanRankIcon({
  guildId,
  teamId,
  position,
  buffer,
  contentType,
  actorId = null,
  requireApproval = false,
}) {
  const rank = Math.min(25, Math.max(1, Number(position) || 1));
  const normalised = await normaliseRankIcon({ buffer, contentType });
  const id = uniqueId('rankicon');
  const directory = clanRankIconDir(guildId, teamId);
  mkdirSync(directory, { recursive: true });
  const file = join(directory, `${id}.png`);
  writeFileSync(file, normalised.buffer);
  const row = insertRankIcon({
    guildId,
    teamId: String(teamId ?? ''),
    position: rank,
    file,
    status: requireApproval ? 'pending' : 'approved',
    uploadedBy: actorId,
  });
  if (row.status === 'approved') {
    const current = clanRanks(guildId, teamId || null)[rank - 1];
    upsertRankSlot({
      guildId,
      teamId: String(teamId ?? ''),
      position: rank,
      label: current?.label ?? `Rank ${rank}`,
      icon: `upload:${row.id}`,
    });
  }
  return { ...row, requireApproval };
}

export function listClanRankIcons(guildId, { teamId = null, status = null } = {}) {
  return listRankIcons(guildId, { teamId, status });
}

export function approveClanRankIcon(guildId, id, { actorId = null } = {}) {
  const row = getRankIconForGuild(guildId, id);
  if (!row) throw new ValidationError('No rank badge upload with that ID.');
  setRankIconStatus(row.id, 'approved');
  const current = clanRanks(row.guild_id, row.team_id || null)[Number(row.rank_position) - 1];
  upsertRankSlot({
    guildId: row.guild_id,
    teamId: row.team_id,
    position: Number(row.rank_position),
    label: current?.label ?? `Rank ${row.rank_position}`,
    icon: `upload:${row.id}`,
  });
  return { ...row, status: 'approved', actorId };
}

export function rejectClanRankIcon(guildId, id, { actorId = null } = {}) {
  const row = getRankIconForGuild(guildId, id);
  if (!row) throw new ValidationError('No rank badge upload with that ID.');
  const position = Number(row.rank_position);
  const slot = listRankSlots(row.guild_id, row.team_id || '').find((entry) => Number(entry.position) === position);
  if (slot?.icon === `upload:${row.id}`) {
    const base = clanRanks(row.guild_id, null)[position - 1];
    const fallback = base && !String(base.icon).startsWith('upload:') ? base.icon : builtInRankIcon(1, position);
    upsertRankSlot({
      guildId: row.guild_id,
      teamId: row.team_id,
      position,
      label: slot.label,
      icon: fallback,
    });
  }
  deleteRankIcon(row.id);
  if (row.file && existsSync(row.file)) unlinkSync(row.file);
  return { ...row, actorId };
}

export function reportClanRankIcon({ guildId, iconId, reporterId = null, reason }) {
  const row = getRankIconForGuild(guildId, iconId);
  if (!row) throw new ValidationError('No rank badge upload with that ID.');
  const text = String(reason ?? '').trim().slice(0, 300);
  if (text.length < 3) throw new ValidationError('Describe what is wrong with the badge.');
  return { id: insertRankReport({ guildId, iconId: row.id, reporterId, reason: text }), row };
}

export function listClanRankReports(guildId, { iconId = null } = {}) {
  return listRankReports(guildId, { iconId });
}

export function removeClanBadge(guildId, id, { actorId = null } = {}) {
  const row = getClanBadgeRow(guildId, String(id ?? ''));
  if (!row) throw new ValidationError('No clan badge with that ID.');

  deleteClanBadgeRow(guildId, row.id);
  // Awards point at the badge id, so leaving them behind would hand members a
  // badge that no longer exists and cannot be revoked from the picker.
  const awardsRemoved = deleteAwardedBadgesFor(guildId, row.id);
  if (row.file && existsSync(row.file)) unlinkSync(row.file);
  return { id: row.id, label: row.label, actorId, awardsRemoved };
}

export function awardBadge({ guildId, userId, badgeId, awardedBy = null }) {
  return { created: insertAwardedBadge({ guildId, userId, badgeId, awardedBy }) };
}

export function revokeBadge({ guildId, userId, badgeId }) {
  return deleteAwardedBadge(guildId, userId, badgeId);
}

export function badgesFor(guildId, userId) {
  return listAwardedBadges(guildId, userId);
}
