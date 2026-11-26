// Kill feed by cause, world event messages and the events countdown.
// Run: node --experimental-sqlite --no-warnings --test scripts/death-messages.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ChannelType } from 'discord.js';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild, patchGuildSetting } from '../src/db/repositories/guilds.js';
import { addServer } from '../src/db/repositories/servers.js';
import { parseLine } from '../src/services/rcon/parser.js';
import { classifyDeath, classifyEvent, deliverCause, killerKey, unmatchedFor, rememberUnmatched } from '../src/services/death-messages.js';
import { countdownReply, recordEvent, activeEvents } from '../src/services/events-countdown.js';
import { liveRoute } from '../src/services/bridge-live.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });
const server = addServer({ guildId: '111', label: 'Main', host: 'play.example.com', port: 28016, password: 'x' });
const posts = [];
const channel = { id: '500000000000000005', name: 'pve-feed', guildId: '111', type: ChannelType.GuildText, send: async (message) => { posts.push(message); return { id: 'm' }; } };
const guild = { id: '111', members: { cache: new Map() }, channels: { fetch: async (id) => (id === channel.id ? channel : null) } };
const call = (method, area, { itemId, body = {} } = {}) => liveRoute({ guild, method, area, itemId, body, query: new URLSearchParams(), actorId: 'site:Ada' });
const kill = (line) => parseLine(line, { guildId: '111', serverId: server.id });

test('death causes are recognised from entity ids and plain words', () => {
  const cases = {
    'Ada was killed by landmine (entity)': 'landmine',
    'Ada was killed by autoturret_deployed': 'auto_turret',
    'Ada was killed by beartrap (entity)': 'bear_trap',
    'Ada was killed by guntrap.deployed (entity)': 'shotgun_trap',
    'Ada was killed by bradleyapc (entity)': 'bradley',
    'Ada was killed by patrolhelicopter (entity)': 'patrol_heli',
    'Ada was killed by ch47scientists.entity (entity)': 'chinook_guards',
    'Ada was killed by 1029384756': 'scientist',
    'Ada was killed by heavyscientist': 'heavy_scientist',
    'Ada was killed by wolf (wolf)': 'animal',
    'Ada was killed by minicopter.entity': 'minicopter',
    'Ada was killed by fall': 'fall',
    'scientist was killed by Ada': 'player_killed_scientist',
  };
  for (const [line, id] of Object.entries(cases)) assert.equal(classifyDeath(kill(line))?.id, id, line);
  assert.equal(classifyDeath(kill('Ada was killed by Bob')), null, 'player kills are not causes');
  assert.equal(classifyDeath(kill('Ada was killed by Bearded')), null, 'a player named Bearded is not a bear');
  assert.equal(classifyDeath(kill('Ada was killed by Landmine'), { knownPlayer: (name) => name === 'Landmine' }), null, 'a linked player keeps their name');
  assert.equal(killerKey('autoturret_deployed'), 'autoturret');
});

test('suicide lines, bracketed chat and [EVENT] lines are parsed', () => {
  const suicide = kill('Ada was suicide by Suicide');
  assert.equal(suicide.kind, 'suicide');
  assert.equal(suicide.cause, 'Suicide');
  const chat = kill('[CHAT TEAM] Ada : d11_quick_chat_combat_slot_0');
  assert.deepEqual([chat.kind, chat.channel, chat.quickChat, chat.player.name], ['chat', 'team', true, 'Ada']);
  assert.equal(kill('[CHAT LOCAL] Ada : bob was killed by me').kind, 'chat', 'chat that reads like a kill stays chat');
  assert.equal(kill('[EVENT] event_helicopter').kind, 'world_event');
});

test('world events are recognised, chat about them is not', () => {
  assert.equal(classifyEvent('[EVENT] event_helicopter')?.id, 'heli_spawn');
  assert.equal(classifyEvent('[EVENT] event_airdrop')?.id, 'airdrop');
  assert.equal(classifyEvent('[EVENT] event_cargoheli')?.id, 'chinook');
  assert.equal(classifyEvent('[EVENT] event_cargoship')?.id, 'cargo_ship');
  assert.equal(classifyEvent('Bradley APC has been destroyed')?.id, 'bradley_destroyed');
  assert.equal(classifyEvent('Large Oil Rig is under attack')?.id, 'large_oil_rig');
  assert.equal(classifyEvent('lol the cargo ship is mine'), null);
});

test('messages fill placeholders and go to game chat and the chosen Discord channel', async () => {
  const said = [];
  patchGuildSetting('111', 'deathMessages', { enabled: true, channels: { pve: channel.id, pvp: null, events: null }, causes: { landmine: { inGame: '{name} hit a mine; at {grid}', discord: '**{name}** stepped on a mine', color: '#123456', image: 'https://example.com/boom.png' } } });
  const result = await deliverCause({ guildId: '111', causeId: 'landmine', values: { name: 'Ada', grid: 'G7' }, connection: { send: async (c) => said.push(c) }, resolveChannel: async () => channel });
  assert.deepEqual(result, { sent: true, inGame: true, discord: true });
  assert.equal(said[0], 'say Ada hit a mine at G7', 'separators are removed so the message stays one command');
  const embed = posts.at(-1).embeds[0].toJSON();
  assert.equal(embed.description, '**Ada** stepped on a mine');
  assert.equal(embed.color, 0x123456);
  assert.equal(embed.image.url, 'https://example.com/boom.png');
  patchGuildSetting('111', 'deathMessages.causes.landmine.enabled', false);
  assert.equal((await deliverCause({ guildId: '111', causeId: 'landmine', values: { name: 'Ada' }, connection: { send: async () => {} }, resolveChannel: async () => channel })).sent, false, 'a switched-off cause sends nothing');
});

test('killer names nothing matches are remembered for the dashboard, player names are not', () => {
  rememberUnmatched('111', 'spikes_wooden_new (entity)', 'Ada was killed by spikes_wooden_new (entity)');
  rememberUnmatched('111', 'Bob', 'Ada was killed by Bob');
  const list = unmatchedFor('111');
  assert.equal(list.length, 1);
  assert.equal(list[0].key, 'spikes_wooden_new');
});

test('the dashboard routes save, check and test the messages', async () => {
  let res = await call('GET', 'death-messages');
  assert.ok(res.causes.length >= 30);
  assert.ok(res.groups.some((group) => group.id === 'monument'));
  await assert.rejects(call('PUT', 'death-messages', { body: { causes: { landmine: { color: 'red' } } } }), /colour/);
  await assert.rejects(call('PUT', 'death-messages', { body: { causes: { landmine: { image: 'http://x.example/a.png' } } } }), /https/);
  await assert.rejects(call('PUT', 'death-messages', { body: { channels: { pve: '500000000000000099' } } }), /not in this Discord/);
  await assert.rejects(call('PUT', 'death-messages', { body: { causes: { nope: {} } } }), /Unknown/);
  res = await call('PUT', 'death-messages', { body: { channels: { pve: channel.id, events: '' }, causes: { bear_trap: { inGame: 'Snap! {name}', discord: 'Snap @everyone', channel: 'pve', enabled: true } } } });
  const bear = res.causes.find((entry) => entry.id === 'bear_trap');
  assert.equal(bear.inGame, 'Snap! {name}');
  assert.match(bear.discord, /@​everyone/, '@everyone cannot ping');
  const before = posts.length;
  res = await call('POST', 'death-messages', { itemId: 'test', body: { causeId: 'bear_trap' } });
  assert.match(res.message, /Test sent/);
  assert.equal(posts.length, before + 1);
  await assert.rejects(call('POST', 'death-messages', { itemId: 'test', body: { causeId: 'heli_spawn' } }), /channel for Events/);
});

test('the events countdown answers the trigger once per player every 5 minutes', async () => {
  const now = Date.now();
  assert.equal(countdownReply({ guildId: '111', serverId: server.id, player: 'Ada', message: '!events', now }), null, 'off by default');
  await assert.rejects(call('PUT', 'countdown', { body: { enabled: true, trigger: '', quickChat: '' } }), /trigger word/);
  await call('PUT', 'countdown', { body: { enabled: true, trigger: '!events', quickChat: 'd11_quick_chat_questions_slot_3', chatType: 'any' } });
  assert.equal(countdownReply({ guildId: '111', serverId: server.id, player: 'Ada', message: '!events', now }), 'No server events are running right now.');
  recordEvent(server.id, 'heli_spawn', now - 4 * 60_000);
  recordEvent(server.id, 'cargo_ship', now - 90 * 60_000);
  assert.equal(countdownReply({ guildId: '111', serverId: server.id, player: 'Ada', message: '!events', now: now + 1000 }), null, 'cooldown');
  assert.equal(countdownReply({ guildId: '111', serverId: server.id, player: 'Bob', message: 'd11_quick_chat_questions_slot_3', now }), 'Events running: Patrol helicopter spawned (4m ago)', 'old events have ended');
  assert.equal(countdownReply({ guildId: '111', serverId: server.id, player: 'Cy', message: 'what events?', now }), null);
  recordEvent(server.id, 'bradley_respawn', now);
  recordEvent(server.id, 'bradley_destroyed', now);
  assert.deepEqual(activeEvents(server.id, now).map((event) => event.id), ['heli_spawn', 'bradley_destroyed']);
  const view = await call('GET', 'countdown');
  assert.equal(view.enabled, true);
  assert.equal(view.active[0].events.length, 2);
});
