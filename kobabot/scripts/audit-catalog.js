import { auditCatalogs } from '../src/services/game-catalog.js';

let bad = 0;
for (const row of auditCatalogs()) {
  const missing = row.items - row.withImage;
  console.log(`${row.label.padEnd(24)} ${String(row.items).padStart(5)} items · ${row.withImage} with pictures${missing ? ` (${missing} without)` : ''} · ${row.canGive ? 'delivers items' : 'no give command'}${row.problems.length ? ` · ${row.problems.length} PROBLEMS` : ''}`);
  for (const problem of row.problems.slice(0, 10)) console.log(`  - ${problem}`);
  bad += row.problems.length;
}
if (bad) { console.error(`${bad} catalog problems.`); process.exitCode = 1; } else console.log('Every catalog is complete.');
