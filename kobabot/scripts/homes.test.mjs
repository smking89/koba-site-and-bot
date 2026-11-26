// Home teleports: setting and using homes, team homes, cooldown, combat lock, chat triggers and the dashboard routes.
// Run: node --experimental-sqlite --no-warnings --test scripts/homes.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase, getDb } from '../src/db/index.js';
import { ensureGuild, patchGuildSetting } from '../src/db/repositories/guilds.js';
import { addServer } from '../src/db/repositories/servers.js';
import { chatAction, goHome, identityFor, parsePosition, recordCombat, setHome } from '../src/services/homes-service.js';
import { liveRoute } from '../src/services/bridge-live.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });
const server = addServer({ guildId: '111', label: 'Main', host: 'play.example.com', port: 28016, password: 'x' });
const sent = [];
let position = 'Position: (120.5, 30.25, -410.75)';
const connection = { serverId: server.id, guildId: '111', connected: true, request: async (command) => { sent.push(command); return position; }, send: async (command) => { sent.push(command); } };
const manager = { connections: new Map([[server.id, connection]]), online: new Map([[server.id, new Set(['ada'])]]) };
const db = getDb();
db.prepare('INSERT INTO player_links (guild_id, user_id, platform, gamertag, verified_at) VALUES (?, ?, ?, ?, ?)').run('111', '900000000000000002', 'xbox', 'Ada', Date.now());
db.prepare('INSERT INTO teams (id, guild_id, name, tag, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run('team1', '111', 'Wolves', 'WLF', '900000000000000003', Date.now());
db.prepare("INSERT INTO team_members (team_id, guild_id, user_id, rank, joined_at) VALUES ('team1', '111', '900000000000000002', 'member', ?)").run(Date.now());
const ada = () => identityFor('111', '900000000000000002');
const call = (method, area, { itemId, body = {} } = {}) => liveRoute({ guild: { id: '111' }, method, area, itemId, body, query: new URLSearchParams(), actorId: 'site:Owner', manager });

test('positions are read from the console reply in several shapes', () => {
  assert.deepEqual(parsePosition('(1.5, 2, -3.25)'), { x: 1.5, y: 2, z: -3.25 });
  assert.deepEqual(parsePosition('Ada position 10 20 30'), { x: 10, y: 20, z: 30 });
  assert.equal(parsePosition('No player found'), null);
  assert.equal(parsePosition('(99999, 1, 1)'), null, 'outside any map');
});

test('homes are off until the owner switches them on', async () => {
  await assert.rejects(setHome({ guildId: '111', who: ada(), manager }), /switched off/);
  patchGuildSetting('111', 'homes.enabled', true);
});

test('a player saves a home and teleports back to it', async () => {
  const saved = await setHome({ guildId: '111', who: ada(), manager });
  assert.match(saved.message, /Home saved on Main/);
  assert.equal(sent.at(-1), 'server.printpos "Ada"');
  const now = Date.now();
  const back = await goHome({ guildId: '111', who: ada(), manager, now });
  assert.match(back.message, /Teleporting home/);
  assert.equal(sent.at(-1), 'global.teleportpos (120.5,30.3,-410.7) "Ada"');
  await assert.rejects(goHome({ guildId: '111', who: ada(), manager, now: now + 60_000 }), /cooldown: 9 min left/);
  await goHome({ guildId: '111', who: ada(), manager, now: now + 11 * 60_000 });
});

test('a fight starts the combat lock', async () => {
  const now = Date.now() + 60 * 60_000;
  recordCombat('111', 'Ada', now - 30_000);
  await assert.rejects(goHome({ guildId: '111', who: ada(), manager, now }), /fight\. Teleports unlock in 2 min/);
  patchGuildSetting('111', 'homes.combatLockEnabled', false);
  await goHome({ guildId: '111', who: ada(), manager, now });
  patchGuildSetting('111', 'homes.combatLockEnabled', true);
});

test('team homes follow the team rank rule', async () => {
  await assert.rejects(setHome({ guildId: '111', who: ada(), team: true, manager }), /leader or officers/);
  patchGuildSetting('111', 'homes.teamHomeSetters', 'everyone');
  assert.match((await setHome({ guildId: '111', who: ada(), team: true, manager })).message, /Team home for Wolves/);
  const res = await goHome({ guildId: '111', who: ada(), team: true, manager, now: Date.now() + 3 * 60 * 60_000 });
  assert.match(res.message, /Wolves team home/);
  await assert.rejects(setHome({ guildId: '111', who: { gamertag: 'Solo', userId: null, team: null }, team: true, manager }), /not in a team/);
});

test('names that could change the console command are refused, not altered', async () => {
  manager.online.get(server.id).add('ada;');
  const before = sent.length;
  await assert.rejects(setHome({ guildId: '111', who: { gamertag: 'Ada;', userId: null, team: null }, manager }), /characters KOBAbot cannot send/);
  await assert.rejects(setHome({ guildId: '111', who: { gamertag: 'evil" quit', userId: null, team: null }, manager }), /cannot send/);
  assert.equal(sent.length, before, 'nothing was sent to the server');
});

test('a name made of numbers cannot become the saved position', () => {
  assert.deepEqual(parsePosition('Player (0, 0, 0) is at (120.5, 30, -410)', '(0, 0, 0)'), { x: 120.5, y: 30, z: -410 });
  assert.deepEqual(parsePosition('(5, 6, 7) (1, 2, 3)'), { x: 1, y: 2, z: 3 }, 'the last coordinates win');
});

test('a server that reports no position saves nothing', async () => {
  position = 'Player not found';
  await assert.rejects(setHome({ guildId: '111', who: ada(), manager }), /did not report/);
  position = '(1, 2, 3)';
});

test('chat commands and quick chat phrases map to actions', () => {
  assert.equal(chatAction('111', '!home'), 'home');
  assert.equal(chatAction('111', '!SETHOME'), 'set');
  assert.equal(chatAction('111', '!teamhome'), 'team');
  assert.equal(chatAction('111', 'going !home now'), null);
  patchGuildSetting('111', 'homes.quickChatHome', 'd11_quick_chat_location_slot_2');
  assert.equal(chatAction('111', 'd11_quick_chat_location_slot_2'), 'home');
});

test('dashboard routes save settings, list homes and remove one', async () => {
  let res = await call('GET', 'homes');
  assert.equal(res.homes.length, 2);
  await assert.rejects(call('PUT', 'homes', { body: { cooldownMinutes: 5000 } }), /from 0 to 1440/);
  await assert.rejects(call('PUT', 'homes', { body: { homeCommand: '!sethome' } }), /must be different/);
  await assert.rejects(call('PUT', 'homes', { body: { homeCommand: '! home' } }), /spaces/);
  res = await call('PUT', 'homes', { body: { cooldownMinutes: 3, combatLockMinutes: 1, teamHomeSetters: 'leader' } });
  assert.equal(res.settings.cooldownMinutes, 3);
  const team = res.homes.find((home) => home.ownerType === 'team');
  res = await call('POST', 'homes', { itemId: 'delete', body: { serverId: team.serverId, ownerType: 'team', ownerId: team.ownerId } });
  assert.equal(res.homes.length, 1);
  await assert.rejects(call('POST', 'homes', { itemId: 'delete', body: { serverId: team.serverId, ownerType: 'team', ownerId: team.ownerId } }), /already removed/);
});
