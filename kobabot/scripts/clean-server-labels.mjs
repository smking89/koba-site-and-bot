#!/usr/bin/env node
// Cleans Rust chat markup out of server labels already in the database.
//
// Labels saved before the write path stripped markup still hold "<Color=red> ..."
// text, which shows up in RCON log lines and in panels. New saves are cleaned by
// db/repositories/servers.js; this fixes rows that already exist. Safe to re-run.
//
//   node --experimental-sqlite scripts/clean-server-labels.mjs           # report only
//   node --experimental-sqlite scripts/clean-server-labels.mjs --apply   # write changes

import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import { cleanServerLabel } from '../src/utils/format.js';

const apply = process.argv.includes('--apply');
const path = process.env.DB_PATH || 'data/kobabot.db';
if (!existsSync(path)) {
  console.error(`No database at ${path}`);
  process.exit(1);
}

const db = new DatabaseSync(path);
const rows = db.prepare('SELECT id, guild_id, label FROM servers ORDER BY guild_id, created_at').all();
let changed = 0;
for (const row of rows) {
  const clean = cleanServerLabel(row.label, 'Rust server');
  if (clean === row.label) continue;
  changed += 1;
  console.log(`${apply ? 'fixing ' : 'would fix '}${row.id}: ${JSON.stringify(row.label)} -> ${JSON.stringify(clean)}`);
  if (apply) db.prepare('UPDATE servers SET label = ? WHERE id = ?').run(clean, row.id);
}
console.log(`${rows.length} server(s), ${changed} with markup${apply ? '' : ' (dry run — pass --apply to write)'}`);
db.close();
