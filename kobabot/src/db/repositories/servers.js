import { getDb } from '../index.js';
import { uniqueId } from '../../utils/random.js';
import { decryptSecret, encryptSecret } from '../../utils/crypto.js';
import { cleanServerLabel } from '../../utils/format.js';

/** Connected game servers (Rust Console). Passwords are encrypted at rest by utils/crypto. */

export function listServers(guildId) {
  return getDb()
    .prepare('SELECT * FROM servers WHERE guild_id = ? ORDER BY created_at ASC')
    .all(guildId)
    .map((row) => ({ ...row, password: undefined, hasPassword: Boolean(row.password) }));
}

export function listEnabledServers() {
  return getDb().prepare('SELECT * FROM servers WHERE enabled = 1').all();
}

export function getServer(serverId, { withSecret = false } = {}) {
  const row = getDb().prepare('SELECT * FROM servers WHERE id = ?').get(serverId) ?? null;
  if (!row) return null;
  return withSecret ? { ...row, password: decryptSecret(row.password) } : { ...row, password: undefined };
}

export function addServer({ guildId, label, host, port, password, enabled = true, game = 'rust-console' }) {
  const id = uniqueId('srv');
  // Owners paste labels straight from game chat, colour tags and all; the tag text is never shown.
  label = cleanServerLabel(label, 'Rust server');
  getDb()
    .prepare(
      `INSERT INTO servers (id, guild_id, label, host, port, password, enabled, created_at, game)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, guildId, label, host, port, encryptSecret(password), enabled ? 1 : 0, Date.now(), game);
  return getServer(id);
}

export function updateServer(serverId, fields) {
  const allowed = ['label', 'host', 'port', 'enabled', 'game'];
  if (typeof fields.label === 'string') fields = { ...fields, label: cleanServerLabel(fields.label, 'Rust server') };
  const entries = Object.entries(fields).filter(([key]) => allowed.includes(key));
  if (fields.password !== undefined) entries.push(['password', encryptSecret(fields.password)]);
  if (entries.length === 0) return getServer(serverId);

  getDb()
    .prepare(`UPDATE servers SET ${entries.map(([key]) => `${key} = ?`).join(', ')} WHERE id = ?`)
    .run(...entries.map(([, value]) => value), serverId);
  return getServer(serverId);
}

export function removeServer(serverId) {
  const result = getDb().prepare('DELETE FROM servers WHERE id = ?').run(serverId);
  return result.changes > 0;
}
