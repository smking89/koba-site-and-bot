import { getDb } from '../db/index.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { createLogger } from '../core/logger.js';
import { exportGuild } from './backup-service.js';
import { guildPlan } from './plan-service.js';

const log = createLogger('auto-backup');
const KEEP = 7;
const HOUR_MS = 3_600_000;

export function latestAutoBackup(guildId) {
  const row = getDb().prepare('SELECT * FROM guild_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT 1').get(guildId);
  return row ? { id: row.id, createdAt: row.created_at, data: JSON.parse(row.data) } : null;
}

export function listAutoBackups(guildId) {
  return getDb().prepare('SELECT id, created_at FROM guild_backups WHERE guild_id = ? ORDER BY created_at DESC').all(guildId);
}

/** Saves a snapshot now and trims the old ones. */
export function saveAutoBackup(guildId, now = Date.now()) {
  const db = getDb();
  db.prepare('INSERT INTO guild_backups (guild_id, created_at, data) VALUES (?, ?, ?)').run(guildId, now, JSON.stringify(exportGuild(guildId)));
  db.prepare('DELETE FROM guild_backups WHERE guild_id = ? AND id NOT IN (SELECT id FROM guild_backups WHERE guild_id = ? ORDER BY created_at DESC LIMIT ?)').run(guildId, guildId, KEEP);
}

/** One pass: every Max server whose last snapshot is older than its backup interval gets a new one. */
export function runAutoBackups(guildIds, now = Date.now()) {
  let saved = 0;
  for (const guildId of guildIds) {
    try {
      if (!guildPlan(guildId).features.autoBackups) continue;
      const hours = Number(getGuildSettings(guildId).backup?.autoBackupHours ?? 24);
      if (!(hours > 0)) continue;
      const last = latestAutoBackup(guildId);
      if (last && now - last.createdAt < hours * HOUR_MS) continue;
      saveAutoBackup(guildId, now);
      saved += 1;
    } catch (error) {
      log.warn(`Backup failed for ${guildId}: ${error.message}`);
    }
  }
  return saved;
}

export function startAutoBackupLoop(client, { intervalMs = HOUR_MS } = {}) {
  const run = () => {
    const saved = runAutoBackups([...client.guilds.cache.keys()]);
    if (saved) log.info(`Saved ${saved} automatic backup(s).`);
  };
  const first = setTimeout(run, 60_000);
  const timer = setInterval(run, intervalMs);
  first.unref?.();
  timer.unref?.();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
