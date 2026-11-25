import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

/**
 * Versioned schema migrations.
 *
 * schema.sql creates the base tables idempotently; anything added after a
 * deployment ships as a numbered .sql file here. Each file runs exactly once
 * inside a transaction and is recorded in schema_migrations.
 */

const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

/**
 * A migration that only makes sense on a schema that still has a column it
 * removes can declare `-- guard: column memberships.site_seats`. When the
 * column is already gone the file is recorded as applied without running, so
 * the same file is safe on a fresh database, on one repaired by hand, and on
 * one where the column was dropped outside the migration runner.
 */
const COLUMN_GUARD = /^--\s*guard:\s*column\s+([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z_][A-Za-z0-9_]*)\s*$/im;

function guardAllows(db, sql) {
  const match = COLUMN_GUARD.exec(sql);
  if (!match) return true;
  const [, table, column] = match;
  return db.prepare('SELECT 1 AS ok FROM pragma_table_info(?) WHERE name = ?').get(table, column) !== undefined;
}

export function runMigrations(db) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name TEXT PRIMARY KEY,
       applied_at INTEGER NOT NULL
     )`,
  );

  if (!existsSync(MIGRATIONS_DIR)) return [];

  const applied = new Set(db.prepare('SELECT name FROM schema_migrations').all().map((row) => row.name));
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const appliedNow = [];
  for (const file of files) {
    if (applied.has(file)) continue;

    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    if (!guardAllows(db, sql)) {
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(file, Date.now());
      appliedNow.push(`${file} (skipped: guard not met)`);
      continue;
    }

    db.exec('BEGIN');
    try {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)').run(file, Date.now());
      db.exec('COMMIT');
      appliedNow.push(file);
    } catch (error) {
      db.exec('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${error.message}`);
    }
  }

  return appliedNow;
}
