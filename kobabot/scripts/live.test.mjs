// Business dashboard phase 2: live feed, console commands, health samples and player stats.
// Run: node --experimental-sqlite --no-warnings --test scripts/live.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType } from 'discord.js';
import { initDatabase, getDb } from '../src/db/index.js';
import { ensureGuild, searchSettingsAudit } from '../src/db/repositories/guilds.js';
import { addServer } from '../src/db/repositories/servers.js';
import { categorize, cleanLine, feedSince, recordFrame, recordHealthSamples, healthSamples } from '../src/services/live-feed.js';
import { liveRoute } from '../src/services/bridge-live.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });
const server = addServer({ guildId: '111', label: 'Main', host: 'play.example.com', port: 28016, password: 'x' });
const sent = [];
const connection = { serverId: server.id, guildId: '111', connected: true, request: async (command) => (command === 'status' ? 'hostname: Main\nplayers: 3' : '') };
const manager = { connections: new Map([[server.id, connection]]), serverInfo: () => ({ players: 3, maxPlayers: 50, queue: 0, fps: 58, entities: 120000, memory: 3100, at: Date.now() }) };
const owner = { id: '900000000000000001', displayName: 'Owner', permissions: { has: () => true }, guild: { ownerId: '900000000000000001' }, roles: { cache: new Map() } };
const player = { id: '900000000000000002', displayName: 'Ada', permissions: { has: () => false }, guild: { ownerId: '900000000000000001' }, roles: { cache: new Map() } };
const channel = { id: '500000000000000005', name: 'leaderboards', guildId: '111', type: ChannelType.GuildText, send: async (message) => sent.push(message) };
const guild = {
  id: '111',
  ownerId: owner.id,
  members: { cache: new Map([[owner.id, owner], [player.id, player]]), fetch: async (id) => (id === owner.id ? owner : id === player.id ? player : null) },
  channels: { fetch: async (id) => (id === channel.id ? channel : null) },
};
const call = (method, area, { itemId, body = {}, query = {} } = {}) =>
  liveRoute({ guild, method, area, itemId, body, query: new URLSearchParams(query), actorId: 'site:Ada', manager });

test('lines are sorted into types and IP addresses are hidden', () => {
  assert.equal(categorize('Ada was killed by Bob using AK47'), 'kill');
  assert.equal(categorize('Patrol helicopter inbound'), 'event');
  assert.equal(categorize('Ada joined the server'), 'join');
  assert.equal(categorize('Ada disconnected (timed out)'), 'leave');
  assert.equal(categorize('anything', 'Chat'), 'chat');
  assert.equal(categorize('[TEAM] Ada: push', 'Chat'), 'team');
  assert.equal(categorize('Saving 120000 entities'), 'server');
  assert.equal(cleanLine('Ada connected from 203.0.113.5:28015 <color=red>hi</color>'), 'Ada connected from [ip hidden] hi');
  assert.match(cleanLine('peer 2001:db8::1 joined'), /\[ip hidden\]/);
});

test('the feed keeps console and chat lines and filters by type', async () => {
  recordFrame(connection, { type: 'console', message: 'Ada joined the server\nBob was killed by Ada', raw: { Type: 'Generic' } });
  recordFrame(connection, { type: 'chat', message: JSON.stringify({ Channel: 1, Username: 'Ada', Message: 'push north' }), raw: { Type: 'Chat' } });
  const all = await call('GET', 'live');
  assert.deepEqual(all.entries.map((entry) => entry.type), ['join', 'kill', 'team']);
  assert.equal(all.entries[2].text, '[TEAM] Ada: push north');
  const kills = await call('GET', 'live', { query: { types: 'kill,nonsense' } });
  assert.deepEqual(kills.entries.map((entry) => entry.type), ['kill']);
  const newer = await call('GET', 'live', { query: { since: String(all.entries[1].id) } });
  assert.equal(newer.entries.length, 1);
  assert.equal(all.servers[0].connected, true);
  await assert.rejects(call('GET', 'live', { query: { server: 'srv_not_mine' } }), /not part of this Discord/);
});

test('console commands run one at a time, show the reply and are audited', async () => {
  const res = await call('POST', 'live', { itemId: 'command', body: { serverId: server.id, command: 'status' } });
  assert.equal(res.answered, true);
  assert.match(res.reply, /players: 3/);
  const feed = feedSince([server.id], { types: ['command'] });
  assert.equal(feed[0].text, '> status');
  await assert.rejects(call('POST', 'live', { itemId: 'command', body: { serverId: server.id, command: 'say hi; quit' } }), /one command at a time/);
  await assert.rejects(call('POST', 'live', { itemId: 'command', body: { serverId: server.id, command: 'say hi\nquit' } }), /one command at a time/);
  await assert.rejects(call('POST', 'live', { itemId: 'command', body: { serverId: 'all', command: 'status' } }), /one game server/);
  connection.connected = false;
  await assert.rejects(call('POST', 'live', { itemId: 'command', body: { serverId: server.id, command: 'status' } }), /not connected/);
  connection.connected = true;
  const audit = searchSettingsAudit('111', { area: 'console' });
  assert.equal(audit.total, 1);
  assert.match(audit.rows[0].new_value, /status/);
});

test('health samples are saved every pass and returned for a range', async () => {
  const now = Date.now();
  for (let i = 0; i < 3; i += 1) recordHealthSamples(manager, now - i * 300_000);
  getDb().prepare('INSERT INTO server_samples (server_id, guild_id, at, players) VALUES (?, ?, ?, ?)').run(server.id, '111', now - 40 * 86_400_000, 1);
  recordHealthSamples(manager, now);
  const res = await call('GET', 'sensor', { query: { server: server.id, range: '6h' } });
  assert.ok(res.samples.length >= 3);
  assert.equal(res.samples.at(-1).fps, 58);
  assert.equal(res.samples.at(-1).entities, 120000);
  assert.equal(res.latest.memory, 3100);
  assert.equal(getDb().prepare('SELECT COUNT(*) AS c FROM server_samples WHERE at < ?').get(now - 31 * 86_400_000).c, 0, 'samples older than 30 days are removed');
  assert.ok(healthSamples(server.id, { from: 0, points: 2 }).length <= 2, 'long ranges are thinned');
});

test('player stats total, rank and hide staff by default', async () => {
  const db = getDb();
  const insert = db.prepare('INSERT INTO players (guild_id, user_id, wallet, bank, xp, kills, deaths, playtime_seconds, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insert.run('111', owner.id, 900, 0, 50, 99, 1, 3600, Date.now());
  insert.run('111', player.id, 100, 50, 500, 12, 4, 7200, Date.now());
  let res = await call('GET', 'stats');
  assert.equal(res.hideStaff, true);
  assert.equal(res.totals.players, 1, 'the owner is staff and hidden');
  assert.equal(res.top.killer.name, 'Ada');
  assert.equal(res.players[0].currency, 150);
  await call('PUT', 'stats', { itemId: 'settings', body: { hideStaff: false } });
  res = await call('GET', 'stats', { query: { sort: 'kills' } });
  assert.equal(res.totals.players, 2);
  assert.equal(res.players[0].name, 'Owner');
  res = await call('GET', 'stats', { query: { q: 'ad' } });
  assert.deepEqual(res.players.map((row) => row.name), ['Ada']);
});

test('a leaderboard can be posted to a text channel in this Discord only', async () => {
  const res = await call('POST', 'stats', { itemId: 'print', body: { channelId: channel.id, metric: 'kills' } });
  assert.match(res.message, /posted in #leaderboards/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].files.length, 1);
  await assert.rejects(call('POST', 'stats', { itemId: 'print', body: { channelId: '500000000000000099', metric: 'kills' } }), /not in this Discord/);
  await assert.rejects(call('POST', 'stats', { itemId: 'print', body: { channelId: 'abc' } }), /Choose a channel/);
});
