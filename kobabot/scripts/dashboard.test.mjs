// Business dashboard routes on the bridge: tool switches, game servers, audit log.
// Run: node --experimental-sqlite --no-warnings --test scripts/dashboard.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild, getGuildSettings } from '../src/db/repositories/guilds.js';
import { getServer } from '../src/db/repositories/servers.js';
import { changedLeaves, dashboardRoute } from '../src/services/bridge-dashboard.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });
const guild = { id: '111', name: 'Test Guild', members: { cache: new Map([['300000000000000003', { displayName: 'Ada' }]]) } };
const manager = { syncs: 0, syncServers() { this.syncs += 1; }, connections: new Map() };
const probes = [];
let answer = { ok: true, hostname: 'KOBA Test', players: 3, maxPlayers: 50 };
const probe = async (target) => {
  probes.push(target);
  return answer;
};
const call = (method, area, { itemId, action, body = {}, query = new URLSearchParams(), actorId = 'site:Ada' } = {}) =>
  dashboardRoute({ guild, method, area, itemId, action, body, query, actorId, manager, probe });

test('tool switches flip real bot settings and are audited', async () => {
  let res = await call('GET', 'tools');
  const shop = res.tools.find((tool) => tool.id === 'shop');
  assert.equal(shop.enabled, true);
  res = await call('PUT', 'tools', { itemId: 'shop', body: { enabled: false } });
  assert.equal(getGuildSettings('111').shop.enabled, false);
  assert.match(res.message, /Shop is now off/);
  await assert.rejects(call('PUT', 'tools', { itemId: 'nope', body: { enabled: true } }), /no switch/);
  await assert.rejects(call('PUT', 'tools', { itemId: 'shop', body: { enabled: 'yes' } }), /on or off/);
  const log = await call('GET', 'audit');
  assert.equal(log.entries[0].actor, 'Ada (website)');
  assert.match(log.entries[0].detail, /shop\.enabled: on → off/);
});

test('a server is tested before it is saved, and a failed test saves nothing', async () => {
  answer = { ok: false, reason: 'password', text: 'The server rejected the RCON password.' };
  let res = await call('POST', 'game-servers', { body: { label: 'Main', host: 'play.example.com', port: 28016, password: 'wrong' } });
  assert.equal(res.test.ok, false);
  assert.match(res.test.error, /rejected/);
  assert.equal(res.servers.length, 0);
  await assert.rejects(call('POST', 'game-servers', { body: { label: 'Main', host: 'play.example.com', port: 28016, password: '' } }), /password/);
  await assert.rejects(call('POST', 'game-servers', { body: { label: 'Main', host: 'bad host!', port: 28016, password: 'x' } }), /IP address/);

  answer = { ok: true, hostname: 'KOBA Test', players: 3, maxPlayers: 50 };
  res = await call('POST', 'game-servers', { body: { label: 'Main', host: 'play.example.com', port: 28016, password: 'right' } });
  assert.equal(res.test.ok, true);
  assert.equal(res.servers.length, 1);
  assert.equal(res.servers[0].hasPassword, true);
  assert.equal('password' in res.servers[0], false, 'the password never goes back to the site');
  assert.equal(manager.syncs > 0, true);
  assert.equal(res.limit, 1);
  await assert.rejects(call('POST', 'game-servers', { body: { label: 'Second', host: 'b.example.com', port: 28016, password: 'x' } }), /plan allows 1/);
});

test('editing with a blank password keeps and tests the saved one', async () => {
  const [server] = (await call('GET', 'game-servers')).servers;
  probes.length = 0;
  probes.length = 0;
  await assert.rejects(call('PUT', 'game-servers', { itemId: server.id, body: { label: 'Main EU', host: 'evil.example.net', port: 28016, password: '' } }), /password again/);
  await assert.rejects(call('PUT', 'game-servers', { itemId: server.id, body: { label: 'Main EU', host: 'play.example.com', port: 28017, password: '' } }), /password again/);
  assert.equal(probes.length, 0, 'the saved password is never sent to a new address');
  const res = await call('PUT', 'game-servers', { itemId: server.id, body: { label: 'Main EU', host: 'PLAY.example.com', port: 28016, password: '' } });
  assert.equal(res.servers[0].label, 'Main EU');
  assert.equal(probes[0].password, 'right');
  const moved = await call('PUT', 'game-servers', { itemId: server.id, body: { label: 'Main EU', host: 'play.example.com', port: 28017, password: 'right' } });
  assert.equal(moved.servers[0].port, 28017, 'a new address works when the password is typed again');
  assert.equal(getServer(server.id, { withSecret: true }).password, 'right');
  assert.equal((await call('POST', 'game-servers', { itemId: server.id, action: 'test' })).test.ok, true);
});

test('map details are checked and kept per server', async () => {
  const [server] = (await call('GET', 'game-servers')).servers;
  await assert.rejects(call('PUT', 'game-servers', { itemId: server.id, action: 'profile', body: { mapSize: 99 } }), /Map size/);
  await assert.rejects(call('PUT', 'game-servers', { itemId: server.id, action: 'profile', body: { mapSeed: '12a' } }), /seed/);
  await assert.rejects(call('PUT', 'game-servers', { itemId: server.id, action: 'profile', body: { iconUrl: 'javascript:alert(1)' } }), /https/);
  const res = await call('PUT', 'game-servers', { itemId: server.id, action: 'profile', body: { mapSize: 3500, mapSeed: '123456', iconUrl: 'https://example.com/i.png' } });
  assert.deepEqual([res.servers[0].mapSize, res.servers[0].mapSeed, res.servers[0].iconUrl], [3500, '123456', 'https://example.com/i.png']);
  const entry = (await call('GET', 'audit', { query: new URLSearchParams({ area: 'serverProfiles' }) })).entries[0];
  assert.equal(entry.action, 'Map details changed');
  assert.match(entry.detail, /^Main EU: map size 3500, map seed 123456, icon https/);
});

test('another Discord cannot touch this server', async () => {
  const [server] = (await call('GET', 'game-servers')).servers;
  ensureGuild({ id: '222', name: 'Other' });
  const other = { id: '222', members: { cache: new Map() } };
  await assert.rejects(dashboardRoute({ guild: other, method: 'POST', area: 'game-servers', itemId: server.id, action: 'test', body: {}, query: new URLSearchParams(), actorId: 'site:Eve', manager, probe }), /not part of this Discord/);
  await assert.rejects(dashboardRoute({ guild: other, method: 'DELETE', area: 'game-servers', itemId: server.id, body: { confirm: server.label }, query: new URLSearchParams(), actorId: 'site:Eve', manager, probe }), /not part of this Discord/);
  assert.equal((await dashboardRoute({ guild: other, method: 'GET', area: 'audit', query: new URLSearchParams(), manager, probe })).total, 0, 'audit is per Discord');
});

test('switching off and removing a server, with name confirmation', async () => {
  const [server] = (await call('GET', 'game-servers')).servers;
  let res = await call('POST', 'game-servers', { itemId: server.id, action: 'toggle', body: { enabled: false } });
  assert.equal(res.servers[0].enabled, false);
  await assert.rejects(call('DELETE', 'game-servers', { itemId: server.id, body: { confirm: 'wrong' } }), /Type the server name/);
  res = await call('DELETE', 'game-servers', { itemId: server.id, body: { confirm: 'Main EU' } });
  assert.equal(res.servers.length, 0);
  assert.equal(getGuildSettings('111').serverProfiles[server.id], undefined, 'its map details go with it');
});

test('the audit log searches, filters and pages', async () => {
  let res = await call('GET', 'audit');
  const actions = res.entries.map((entry) => entry.action);
  for (const action of ['Server added', 'Server edited', 'Server switched off', 'Server removed']) assert.ok(actions.includes(action), action);
  assert.ok(res.areas.includes('gameServers'));
  res = await call('GET', 'audit', { query: new URLSearchParams({ q: 'Main EU' }) });
  assert.ok(res.entries.length >= 2 && res.entries.every((entry) => /Main EU/.test(entry.detail)));
  res = await call('GET', 'audit', { query: new URLSearchParams({ area: 'shop' }) });
  assert.equal(res.entries.length, 1);
  res = await call('GET', 'audit', { query: new URLSearchParams({ q: '100%_' }) });
  assert.equal(res.total, 0, 'search wildcards are taken literally');
  res = await call('GET', 'audit', { query: new URLSearchParams({ from: '2000-01-01', to: '2000-01-02' }) });
  assert.equal(res.total, 0);
  const edited = (await call('GET', 'audit', { query: new URLSearchParams({ q: 'passwordChanged' }) })).entries;
  assert.ok(edited.every((entry) => !/right/.test(entry.detail)), 'RCON passwords never appear');
});

test('the real connection test refuses addresses inside the bot network', async () => {
  for (const host of ['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1']) {
    await assert.rejects(dashboardRoute({ guild, method: 'POST', area: 'game-servers', body: { label: 'x', host, port: 28016, password: 'p' }, query: new URLSearchParams(), actorId: 'site:Ada', manager }), /private network|Enter only the host name or IP/, host);
  }
});

test('changed leaves hide secrets and list only what changed', () => {
  assert.deepEqual(changedLeaves({ a: 1, b: { c: true } }, { a: 1, b: { c: false } }, 'x'), [{ path: 'x.b.c', from: true, to: false }]);
});
