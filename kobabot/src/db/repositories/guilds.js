import { getDb, transaction } from '../index.js';
import { DEFAULT_GUILD_SETTINGS } from '../../config/defaults.js';
import { deepMerge, getPath, setPath } from '../../utils/object.js';
import { createLogger } from '../../core/logger.js';
import { normalizePlanId } from '../../config/plans.js';

const log = createLogger('db:guilds');

/** Settings are read on nearly every interaction; cache merged per guild. */
const settingsCache = new Map();

export function ensureGuild({ id, name = null, icon = null }) {
  const db = getDb();
  db.prepare(
    `INSERT INTO guilds (id, name, icon, approved, plan, joined_at)
     VALUES (?, ?, ?, 0, 'basic', ?)
     ON CONFLICT(id) DO UPDATE SET name = COALESCE(excluded.name, guilds.name), icon = COALESCE(excluded.icon, guilds.icon)`,
  ).run(id, name, icon, Date.now());
  return getGuild(id);
}

export function getGuild(guildId) {
  return getDb().prepare('SELECT * FROM guilds WHERE id = ?').get(guildId) ?? null;
}

export function approveGuild(guildId, actorId) {
  getDb()
    .prepare('UPDATE guilds SET approved = 1, approved_at = ?, approved_by = ? WHERE id = ?')
    .run(Date.now(), actorId, guildId);
  return getGuild(guildId);
}

export function revokeGuild(guildId, actorId) {
  getDb()
    .prepare('UPDATE guilds SET approved = 0, approved_at = NULL, approved_by = ? WHERE id = ?')
    .run(actorId, guildId);
  return getGuild(guildId);
}

export function setGuildPlan(guildId, plan, { expiresAt = null, source = 'manual', ownerId = null } = {}) {
  getDb()
    .prepare('UPDATE guilds SET plan = ?, plan_expires_at = ?, plan_source = ?, plan_owner_id = ? WHERE id = ?')
    .run(normalizePlanId(plan), expiresAt, source, ownerId, guildId);
  return getGuild(guildId);
}

/** Extra game servers this guild's linked KOBA account pays for. Set only by the site plan sync. */
export function setGuildExtraServers(guildId, count) {
  getDb()
    .prepare('UPDATE guilds SET extra_servers = ? WHERE id = ?')
    .run(Math.max(0, Math.min(50, Math.trunc(Number(count) || 0))), guildId);
}

export function listGuilds({ approved = null, limit = 50 } = {}) {
  const cap = limit == null ? null : Math.max(1, Math.trunc(Number(limit) || 50));
  if (approved === null) {
    return cap === null
      ? getDb().prepare('SELECT * FROM guilds ORDER BY joined_at DESC').all()
      : getDb().prepare('SELECT * FROM guilds ORDER BY joined_at DESC LIMIT ?').all(cap);
  }
  return cap === null
    ? getDb().prepare('SELECT * FROM guilds WHERE approved = ? ORDER BY joined_at DESC').all(approved ? 1 : 0)
    : getDb()
        .prepare('SELECT * FROM guilds WHERE approved = ? ORDER BY joined_at DESC LIMIT ?')
        .all(approved ? 1 : 0, cap);
}

export function getGuildSettings(guildId) {
  if (!guildId) return deepMerge(DEFAULT_GUILD_SETTINGS, {});

  const cached = settingsCache.get(guildId);
  if (cached) return cached;

  const rows = getDb().prepare('SELECT key, value FROM guild_settings WHERE guild_id = ?').all(guildId);
  let merged = deepMerge(DEFAULT_GUILD_SETTINGS, {});

  for (const row of rows) {
    try {
      merged = { ...merged, [row.key]: deepMerge(DEFAULT_GUILD_SETTINGS[row.key] ?? {}, JSON.parse(row.value)) };
    } catch (error) {
      log.warn(`Ignoring corrupt settings row ${guildId}/${row.key}`, error);
    }
  }

  settingsCache.set(guildId, merged);
  return merged;
}

export function saveGuildSettings(guildId, settings, { actorId = null, audit = true } = {}) {
  const before = getGuildSettings(guildId);
  const db = getDb();

  transaction((tx) => {
    const statement = tx.prepare(
      `INSERT INTO guild_settings (guild_id, key, value, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(guild_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    );

    for (const [key, value] of Object.entries(settings)) {
      if (!(key in DEFAULT_GUILD_SETTINGS)) continue;
      statement.run(guildId, key, JSON.stringify(value), Date.now());

      if (audit && JSON.stringify(before[key]) !== JSON.stringify(value)) {
        tx.prepare(
          `INSERT INTO settings_audit (guild_id, actor_id, key, old_value, new_value, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(guildId, actorId, key, JSON.stringify(before[key] ?? null), JSON.stringify(value), Date.now());
      }
    }
  });

  settingsCache.delete(guildId);
  return getGuildSettings(guildId);
}

/**
 * Edits a single dotted path (e.g. "economy.playtimeReward") and persists only
 * the affected root key. Returns { settings, previous }.
 */
export function patchGuildSetting(guildId, path, value, { actorId = null } = {}) {
  const current = getGuildSettings(guildId);
  const rootKey = path.split('.')[0];

  if (!(rootKey in DEFAULT_GUILD_SETTINGS)) throw new Error(`Unknown settings group "${rootKey}".`);

  const previous = getPath(current, path);
  const relativePath = path.slice(rootKey.length + 1);
  const nextRoot = relativePath
    ? setPath(current[rootKey] ?? {}, relativePath, value)
    : value;
  const settings = saveGuildSettings(guildId, { [rootKey]: nextRoot }, { actorId });

  return { settings, previous };
}

export function invalidateSettingsCache(guildId) {
  if (guildId) settingsCache.delete(guildId);
  else settingsCache.clear();
}

export function settingsAuditTrail(guildId, limit = 10) {
  return getDb()
    .prepare('SELECT * FROM settings_audit WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(guildId, limit);
}

/** Adds one row to this Discord's audit trail for a change that is not a settings value (a game server, say). */
export function recordSettingsAudit(guildId, actorId, key, oldValue, newValue) {
  getDb()
    .prepare('INSERT INTO settings_audit (guild_id, actor_id, key, old_value, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(guildId, actorId ?? null, key, JSON.stringify(oldValue ?? null), JSON.stringify(newValue ?? null), Date.now());
}

/** One page of this Discord's audit trail, newest first, with the areas it has entries for. */
export function searchSettingsAudit(guildId, { text = '', area = '', from = null, to = null, limit = 25, offset = 0 } = {}) {
  const where = ['guild_id = ?'];
  const args = [guildId];
  if (area) {
    where.push('key = ?');
    args.push(area);
  }
  if (from !== null) {
    where.push('created_at >= ?');
    args.push(from);
  }
  if (to !== null) {
    where.push('created_at < ?');
    args.push(to);
  }
  if (text) {
    const like = `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
    where.push("(key LIKE ? ESCAPE '\\' OR actor_id LIKE ? ESCAPE '\\' OR new_value LIKE ? ESCAPE '\\' OR old_value LIKE ? ESCAPE '\\')");
    args.push(like, like, like, like);
  }
  const db = getDb();
  const clause = where.join(' AND ');
  const total = Number(db.prepare(`SELECT COUNT(*) AS count FROM settings_audit WHERE ${clause}`).get(...args)?.count ?? 0);
  const rows = db.prepare(`SELECT * FROM settings_audit WHERE ${clause} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
  const areas = db.prepare('SELECT DISTINCT key FROM settings_audit WHERE guild_id = ? ORDER BY key').all(guildId).map((row) => row.key);
  return { rows, total, areas };
}
