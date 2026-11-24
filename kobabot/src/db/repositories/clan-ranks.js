import { getDb, transaction } from '../index.js';
import { uniqueId } from '../../utils/random.js';

/** Persistent storage for the 25-slot clan ladder, presets, uploads and synced roles. */

export function listRankSlots(guildId, teamId = '') {
  return getDb()
    .prepare('SELECT position, label, icon, updated_at FROM clan_rank_slots WHERE guild_id = ? AND team_id = ? ORDER BY position')
    .all(guildId, String(teamId ?? ''));
}

export function upsertRankSlot({ guildId, teamId = '', position, label, icon }) {
  getDb()
    .prepare(
      `INSERT INTO clan_rank_slots (guild_id, team_id, position, label, icon, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (guild_id, team_id, position)
       DO UPDATE SET label = excluded.label, icon = excluded.icon, updated_at = excluded.updated_at`,
    )
    .run(guildId, String(teamId ?? ''), Number(position), label, icon, Date.now());
}

export function setRankSlotIcon({ guildId, teamId = '', position, icon }) {
  getDb()
    .prepare('UPDATE clan_rank_slots SET icon = ?, updated_at = ? WHERE guild_id = ? AND team_id = ? AND position = ?')
    .run(icon, Date.now(), guildId, String(teamId ?? ''), Number(position));
}

export function replaceRankSlots({ guildId, teamId = '', rows }) {
  const db = getDb();
  transaction((tx) => {
    tx.prepare('DELETE FROM clan_rank_slots WHERE guild_id = ? AND team_id = ?').run(guildId, String(teamId ?? ''));
    const insert = tx.prepare(
      'INSERT INTO clan_rank_slots (guild_id, team_id, position, label, icon, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const now = Date.now();
    for (const row of rows) insert.run(guildId, String(teamId ?? ''), Number(row.position), row.label, row.icon, now);
  });
  return listRankSlots(guildId, teamId);
}

export function deleteRankOverride({ guildId, teamId, position }) {
  return (
    getDb()
      .prepare('DELETE FROM clan_rank_slots WHERE guild_id = ? AND team_id = ? AND position = ?')
      .run(guildId, String(teamId ?? ''), Number(position)).changes > 0
  );
}

export function clearRankOverrides(guildId) {
  return getDb().prepare("DELETE FROM clan_rank_slots WHERE guild_id = ? AND team_id <> ''").run(guildId).changes;
}

export function getRankMeta(guildId) {
  return getDb().prepare('SELECT * FROM clan_rank_meta WHERE guild_id = ?').get(guildId) ?? null;
}

export function setRankMeta(guildId, source) {
  getDb()
    .prepare(
      `INSERT INTO clan_rank_meta (guild_id, source, synced_at) VALUES (?, ?, ?)
       ON CONFLICT (guild_id) DO UPDATE SET source = excluded.source, synced_at = excluded.synced_at`,
    )
    .run(guildId, String(source), Date.now());
}

export function listRankPresets(guildId) {
  return getDb()
    .prepare('SELECT * FROM clan_rank_presets WHERE guild_id = ? ORDER BY created_at DESC')
    .all(guildId)
    .map((row) => ({ ...row, ranks: JSON.parse(row.ranks_json) }));
}

export function getRankPreset(guildId, idOrName) {
  const needle = String(idOrName ?? '').trim();
  const row =
    getDb()
      .prepare('SELECT * FROM clan_rank_presets WHERE guild_id = ? AND (id = ? OR LOWER(name) = LOWER(?))')
      .get(guildId, needle, needle) ?? null;
  return row ? { ...row, ranks: JSON.parse(row.ranks_json) } : null;
}

export function insertRankPreset({ guildId, name, ranks, createdBy = null }) {
  const id = uniqueId('rankpreset');
  getDb()
    .prepare(
      'INSERT INTO clan_rank_presets (id, guild_id, name, ranks_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run(id, guildId, name, JSON.stringify(ranks), createdBy, Date.now());
  return getRankPreset(guildId, id);
}

export function renameRankPreset({ guildId, id, name }) {
  return getDb().prepare('UPDATE clan_rank_presets SET name = ? WHERE guild_id = ? AND id = ?').run(name, guildId, id).changes > 0;
}

export function deleteRankPreset(guildId, id) {
  return getDb().prepare('DELETE FROM clan_rank_presets WHERE guild_id = ? AND id = ?').run(guildId, id).changes > 0;
}

export function insertRankIcon({ guildId, teamId, position, file, status, uploadedBy = null }) {
  const id = uniqueId('rankicon');
  getDb()
    .prepare(
      `INSERT INTO clan_rank_icons (id, guild_id, team_id, rank_position, file, status, uploaded_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, guildId, String(teamId), Number(position), file, status, uploadedBy, Date.now());
  return getRankIcon(id);
}

export function getRankIcon(id) {
  return getDb().prepare('SELECT * FROM clan_rank_icons WHERE id = ?').get(String(id ?? '')) ?? null;
}

export function getRankIconForGuild(guildId, id) {
  return getDb().prepare('SELECT * FROM clan_rank_icons WHERE guild_id = ? AND id = ?').get(guildId, String(id ?? '')) ?? null;
}

export function listRankIcons(guildId, { teamId = null, status = null } = {}) {
  const filters = ['guild_id = ?'];
  const values = [guildId];
  if (teamId !== null) {
    filters.push('team_id = ?');
    values.push(String(teamId));
  }
  if (status !== null) {
    filters.push('status = ?');
    values.push(String(status));
  }
  return getDb()
    .prepare(`SELECT * FROM clan_rank_icons WHERE ${filters.join(' AND ')} ORDER BY created_at DESC`)
    .all(...values);
}

export function setRankIconStatus(id, status) {
  return getDb().prepare('UPDATE clan_rank_icons SET status = ? WHERE id = ?').run(status, String(id)).changes > 0;
}

export function deleteRankIcon(id) {
  return getDb().prepare('DELETE FROM clan_rank_icons WHERE id = ?').run(String(id)).changes > 0;
}

export function insertRankReport({ guildId, iconId, reporterId = null, reason }) {
  const id = uniqueId('rankreport');
  getDb()
    .prepare('INSERT INTO clan_rank_reports (id, guild_id, icon_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, guildId, iconId, reporterId, reason, Date.now());
  return id;
}

export function listRankReports(guildId, { iconId = null } = {}) {
  const sql = iconId
    ? 'SELECT * FROM clan_rank_reports WHERE guild_id = ? AND icon_id = ? ORDER BY created_at DESC'
    : 'SELECT * FROM clan_rank_reports WHERE guild_id = ? ORDER BY created_at DESC';
  return iconId ? getDb().prepare(sql).all(guildId, iconId) : getDb().prepare(sql).all(guildId);
}

export function getMemberRankPosition(teamId, userId) {
  const row = getDb()
    .prepare('SELECT rank_position FROM team_member_ranks WHERE team_id = ? AND user_id = ?')
    .get(teamId, userId);
  return row ? Number(row.rank_position) : null;
}

export function setMemberRankPosition(teamId, userId, position) {
  getDb()
    .prepare(
      `INSERT INTO team_member_ranks (team_id, user_id, rank_position, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (team_id, user_id) DO UPDATE SET rank_position = excluded.rank_position, updated_at = excluded.updated_at`,
    )
    .run(teamId, userId, Number(position), Date.now());
}

export function deleteMemberRankPosition(teamId, userId) {
  getDb().prepare('DELETE FROM team_member_ranks WHERE team_id = ? AND user_id = ?').run(teamId, userId);
}

export function listMemberRankPositions(teamId) {
  return getDb().prepare('SELECT * FROM team_member_ranks WHERE team_id = ?').all(teamId);
}

export function getRankRole(teamId, position) {
  return (
    getDb()
      .prepare('SELECT role_id FROM team_rank_roles WHERE team_id = ? AND rank_position = ?')
      .get(teamId, Number(position))?.role_id ?? null
  );
}

export function setRankRole(teamId, position, roleId) {
  getDb()
    .prepare(
      `INSERT INTO team_rank_roles (team_id, rank_position, role_id) VALUES (?, ?, ?)
       ON CONFLICT (team_id, rank_position) DO UPDATE SET role_id = excluded.role_id`,
    )
    .run(teamId, Number(position), roleId);
}

export function listRankRoles(teamId) {
  return getDb().prepare('SELECT * FROM team_rank_roles WHERE team_id = ?').all(teamId);
}

export function deleteRankRoles(teamId) {
  getDb().prepare('DELETE FROM team_rank_roles WHERE team_id = ?').run(teamId);
}
