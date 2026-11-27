// Kit and item drops, and gather/loot boosts.
// Run: node --experimental-sqlite --no-warnings --test scripts/boosts.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild, patchGuildSetting } from '../src/db/repositories/guilds.js';
import { addServer } from '../src/db/repositories/servers.js';
import { liveRoute } from '../src/services/bridge-live.js';
import { boostSettings, desiredRates, forgetApplied, tickBoosts, weeklyWindow } from '../src/services/boosts.js';
import { runTask } from '../src/services/task-runner.js';
import { getTask } from '../src/db/repositories/tasks.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });
const server = addServer({ guildId: '111', label: 'Main', host: 'a.example.com', port: 28016, password: 'x' });
const sent = [];
const connection = { serverId: server.id, guildId: '111', connected: true, send: async (line) => sent.push(line) };
const manager = { connections: new Map([[server.id, connection]]), connectionFor: () => connection };
const call = (method, area, { itemId, body = {} } = {}) => liveRoute({ guild: { id: '111', members: { cache: new Map() }, channels: { fetch: async () => null } }, method, area, itemId, body, query: new URLSearchParams(), actorId: 'site:Ada', manager });

test('kit and item drops are checked and give everyone online the kit or item', async () => {
  await assert.rejects(call('POST', 'schedules', { body: { name: 'Drop', kind: 'drop', everyMinutes: 60, dropKind: 'kit', kit: 'bad"; quit' } }), /kit name/);
  await assert.rejects(call('POST', 'schedules', { body: { name: 'Drop', kind: 'drop', everyMinutes: 60, dropKind: 'item', item: 'Rifle AK', amount: 1 } }), /shortname/);
  await assert.rejects(call('POST', 'schedules', { body: { name: 'Drop', kind: 'drop', everyMinutes: 60, dropKind: 'item', item: 'scrap', amount: 0 } }), /1 to 10000/);
  let res = await call('POST', 'schedules', { body: { name: 'Daily kit', kind: 'drop', everyMinutes: 1440, serverId: 'all', dropKind: 'kit', kit: 'Starter', message: 'Daily kit is here!' } });
  const kit = res.tasks.find((task) => task.name === 'Daily kit');
  assert.deepEqual(kit.drop, { kind: 'kit', kit: 'Starter', item: '', amount: 1, announce: 'Daily kit is here!' });
  await runTask(getTask(kit.id), { client: null, manager });
  assert.deepEqual(sent.splice(0), ['kit giveall "Starter"', 'say Daily kit is here!']);
  res = await call('POST', 'schedules', { body: { name: 'Scrap rain', kind: 'drop', everyMinutes: 60, serverId: server.id, dropKind: 'item', item: 'scrap', amount: 250 } });
  const scrap = res.tasks.find((task) => task.name === 'Scrap rain');
  await call('POST', 'schedules', { itemId: scrap.id, body: { action: 'run' } });
  assert.deepEqual(sent.splice(0), ['inventory.giveall "scrap" 250']);
});

test('weekly windows cover the right hours, including ones that cross into the next week', () => {
  const friday18 = Date.UTC(2026, 10, 27, 18, 30); // Friday
  const weekly = [{ day: 5, startHour: 18, hours: 54, gather: 2, loot: 1.5 }];
  assert.ok(weeklyWindow(weekly, friday18));
  assert.ok(weeklyWindow(weekly, Date.UTC(2026, 10, 29, 23, 0)), 'Sunday night is still inside');
  assert.equal(weeklyWindow(weekly, Date.UTC(2026, 10, 30, 1, 0)), null, 'Monday is outside');
  const saturdayNight = [{ day: 6, startHour: 22, hours: 4, gather: 2, loot: 2 }];
  assert.ok(weeklyWindow(saturdayNight, Date.UTC(2026, 10, 29, 1, 0)), 'Sunday 01:00 is inside a Saturday 22:00 + 4h window');
});

test('boosts start, apply once, announce, and return to normal when stopped', async () => {
  forgetApplied();
  await tickBoosts(manager);
  assert.deepEqual(sent.splice(0), ['server.d11gatherscale 1', 'server.d11lootscale 1'], 'the first sync sets normal rates quietly');
  await tickBoosts(manager);
  assert.equal(sent.length, 0, 'nothing is sent when nothing changed');
  await assert.rejects(call('POST', 'boosts', { itemId: 'start', body: { gather: 5, loot: 1, hours: 2 } }), /from 1 to 3/);
  let res = await call('POST', 'boosts', { itemId: 'start', body: { gather: 2, loot: 1.5, hours: 2 } });
  assert.equal(res.now[0].label, 'boost');
  await tickBoosts(manager);
  assert.deepEqual(sent.splice(0, 2), ['server.d11gatherscale 2', 'server.d11lootscale 1.5']);
  assert.match(sent.splice(0)[0], /^say Boost on: 2x gather, 1.5x loot for 2h!$/);
  res = await call('POST', 'boosts', { itemId: 'stop' });
  await tickBoosts(manager);
  assert.deepEqual(sent.splice(0), ['server.d11gatherscale 1', 'server.d11lootscale 1', 'say The boost has ended. Gather and loot are back to normal.']);
});

test('weekly boosts and normal rates are saved and checked', async () => {
  await assert.rejects(call('PUT', 'boosts', { body: { weekly: [{ day: 9, startHour: 18, hours: 5, gather: 2, loot: 2 }] } }), /day/);
  await assert.rejects(call('PUT', 'boosts', { body: { weekly: [{ day: 5, startHour: 18, hours: 500, gather: 2, loot: 2 }] } }), /168/);
  const res = await call('PUT', 'boosts', { body: { base: { gather: 1.2, loot: 1 }, announce: false, weekly: [{ day: 5, startHour: 18, hours: 54, gather: 2, loot: 2 }] } });
  assert.equal(res.settings.weekly.length, 1);
  assert.equal(desiredRates(boostSettings('111'), server.id, Date.UTC(2026, 10, 28, 12)).label, 'weekly');
  assert.deepEqual(desiredRates(boostSettings('111'), server.id, Date.UTC(2026, 11, 2, 12)), { gather: 1.2, loot: 1, label: 'normal', until: null });
  patchGuildSetting('111', 'boosts.weekly', []);
});
