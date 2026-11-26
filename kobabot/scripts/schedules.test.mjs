// Scheduled messages, command groups and skip night.
// Run: node --experimental-sqlite --no-warnings --test scripts/schedules.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType } from 'discord.js';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild, patchGuildSetting } from '../src/db/repositories/guilds.js';
import { addServer } from '../src/db/repositories/servers.js';
import { liveRoute } from '../src/services/bridge-live.js';
import { runTask } from '../src/services/task-runner.js';
import { castVote, isSkipNightTrigger, resetSkipNight } from '../src/services/skip-night.js';
import { getTask } from '../src/db/repositories/tasks.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });
const a = addServer({ guildId: '111', label: 'Main', host: 'a.example.com', port: 28016, password: 'x' });
const b = addServer({ guildId: '111', label: 'Second', host: 'b.example.com', port: 28016, password: 'x' });
const sent = { [a.id]: [], [b.id]: [] };
const conn = (id) => ({ serverId: id, guildId: '111', connected: true, send: async (line) => sent[id].push(line) });
const manager = { connections: new Map([[a.id, conn(a.id)], [b.id, conn(b.id)]]), connectionFor: () => manager.connections.get(a.id) };
const posts = [];
const channel = { id: '500000000000000005', name: 'news', guildId: '111', type: ChannelType.GuildText, isTextBased: () => true, send: async (m) => { posts.push(m); return { id: 'm' }; } };
const guild = { id: '111', members: { cache: new Map() }, channels: { fetch: async (id) => (id === channel.id ? channel : null) } };
const call = (method, area, { itemId, body = {} } = {}) => liveRoute({ guild, method, area, itemId, body, query: new URLSearchParams(), actorId: 'site:Ada', manager });
const client = { channels: { fetch: async (id) => (id === channel.id ? channel : null) } };

test('in-game messages and command groups are saved, checked and run on the chosen servers', async () => {
  let res = await call('POST', 'schedules', { body: { name: 'Wipe notice', kind: 'say', everyMinutes: 30, serverId: 'all', message: 'Wipe Thursday; join Discord\nnow' } });
  const say = res.tasks.find((task) => task.name === 'Wipe notice');
  assert.equal(say.message, 'Wipe Thursday join Discord now', 'separators and line breaks are removed');
  assert.equal(say.everyMinutes, 30);
  res = await call('POST', 'schedules', { itemId: say.id, body: { action: 'run' } });
  assert.match(res.message, /2 sent/);
  assert.equal(sent[a.id].at(-1), 'say Wipe Thursday join Discord now');
  assert.equal(sent[b.id].at(-1), 'say Wipe Thursday join Discord now');

  await assert.rejects(call('POST', 'schedules', { body: { name: 'Bad', kind: 'command', manual: true, commands: 'say a; quit' } }), /own line/);
  res = await call('POST', 'schedules', { body: { name: 'Event start', kind: 'command', manual: true, serverId: b.id, commands: 'say Event starting\nglobal.say Good luck' } });
  const group = res.tasks.find((task) => task.name === 'Event start');
  assert.deepEqual([group.manual, group.enabled, group.commands.length, group.server], [true, false, 2, 'Second']);
  sent[a.id].length = 0;
  res = await call('POST', 'schedules', { itemId: group.id, body: { action: 'run' } });
  assert.deepEqual(sent[b.id].slice(-2), ['say Event starting', 'global.say Good luck']);
  assert.equal(sent[a.id].length, 0, 'only the chosen server');
  await assert.rejects(call('POST', 'schedules', { itemId: group.id, body: { action: 'toggle', enabled: true } }), /Run now/);
});

test('Discord posts need a channel in this Discord and cannot ping everyone', async () => {
  await assert.rejects(call('POST', 'schedules', { body: { name: 'News', kind: 'broadcast', everyMinutes: 60, message: 'hi', channelId: '500000000000000099' } }), /not in this Discord/);
  const res = await call('POST', 'schedules', { body: { name: 'News', kind: 'broadcast', everyMinutes: 60, message: 'Server news @everyone', channelId: channel.id } });
  const news = res.tasks.find((task) => task.name === 'News');
  await runTask(getTask(news.id), { client, manager });
  assert.match(posts.at(-1).content, /@​everyone/);
});

test('plan limits, ownership, toggling and deleting', async () => {
  await assert.rejects(call('POST', 'schedules', { body: { name: 'Fourth', kind: 'say', everyMinutes: 5, message: 'x' } }), /plan allows 3/);
  ensureGuild({ id: '222', name: 'Other' });
  const res = await call('GET', 'schedules');
  const say = res.tasks.find((task) => task.kind === 'say');
  await assert.rejects(liveRoute({ guild: { id: '222' }, method: 'DELETE', area: 'schedules', itemId: say.id, body: {}, query: new URLSearchParams(), actorId: 'site:Eve', manager }), /not part of this Discord/);
  let next = await call('POST', 'schedules', { itemId: say.id, body: { action: 'toggle', enabled: false } });
  assert.equal(next.tasks.find((task) => task.id === say.id).enabled, false);
  next = await call('DELETE', 'schedules', { itemId: say.id });
  assert.equal(next.tasks.some((task) => task.id === say.id), false);
});

test('legacy tasks without a server keep running on the first server, unknown kinds do nothing', async () => {
  const before = sent[a.id].length;
  await runTask({ guild_id: '111', kind: 'command', command: 'server.save', payload: null }, { client, manager });
  assert.equal(sent[a.id].at(-1), 'server.save');
  const result = await runTask({ guild_id: '111', kind: 'log', command: 'quit', payload: null }, { client, manager });
  assert.equal(result.ok, false);
  assert.equal(sent[a.id].length, before + 1);
});

test('skip night passes when enough online players vote, then cools down', async () => {
  assert.equal(isSkipNightTrigger('111', '!night'), false, 'off by default');
  await call('PUT', 'skip-night', { body: { enabled: true, percent: 50, minVotes: 2, hours: 9, cooldownMinutes: 30 } });
  assert.equal(isSkipNightTrigger('111', '!NIGHT'), true);
  resetSkipNight();
  const now = Date.now();
  let vote = castVote({ guildId: '111', serverId: a.id, voter: 'Ada', online: 6, now });
  assert.equal(vote.say, 'Ada voted to skip the night (1/3). Type !night to vote.');
  assert.equal(castVote({ guildId: '111', serverId: a.id, voter: 'ada', online: 6, now }), null, 'one vote each');
  castVote({ guildId: '111', serverId: a.id, voter: 'Bob', online: 6, now });
  vote = castVote({ guildId: '111', serverId: a.id, voter: 'Cy', online: 6, now });
  assert.deepEqual([vote.skip, vote.hours], [true, 9]);
  vote = castVote({ guildId: '111', serverId: a.id, voter: 'Dee', online: 6, now: now + 60_000 });
  assert.match(vote.say, /Next vote in 29 min/);
  await assert.rejects(call('PUT', 'skip-night', { body: { hours: 30 } }), /from 1 to 23/);
  await assert.rejects(call('PUT', 'skip-night', { body: { trigger: '! night' } }), /spaces/);
});

test('old votes expire after the vote window', () => {
  resetSkipNight();
  patchGuildSetting('111', 'skipNight.voteWindowMinutes', 5);
  const now = Date.now();
  castVote({ guildId: '111', serverId: b.id, voter: 'Ada', online: 2, now });
  const later = castVote({ guildId: '111', serverId: b.id, voter: 'Bob', online: 2, now: now + 6 * 60_000 });
  assert.equal(later.skip, false, 'Ada\'s vote expired');
});
