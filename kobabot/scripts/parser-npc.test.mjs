// Entity kill lines: a bare entity id or prefab name must count as an NPC kill,
// so killfeed.showNpc decides whether it is posted.
// Run: node --experimental-sqlite --no-warnings --test --test-force-exit scripts/parser-npc.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild, patchGuildSetting } from '../src/db/repositories/guilds.js';
import { addServer } from '../src/db/repositories/servers.js';
import { isNpc, parseLine } from '../src/services/rcon/parser.js';
import { TelemetryRouter } from '../src/services/rcon/telemetry.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });
const server = addServer({ guildId: '111', label: 'Main', host: 'play.example.com', port: 28016, password: 'x' });
const kill = (line) => parseLine(line, { guildId: '111', serverId: server.id });

test('a bare entity id is an NPC on either side of a kill', () => {
  const victimEntity = kill('7029400 was killed by WelshReaper5988');
  assert.equal(victimEntity.kind, 'kill');
  assert.equal(victimEntity.victim.name, '7029400');
  assert.equal(victimEntity.weapon, 'Unknown');
  assert.equal(victimEntity.npc, true, 'a numeric victim is an entity, not a player kill');

  const killerEntity = kill('WelshReaper5988 killed 7029400');
  assert.equal(killerEntity.victim.name, '7029400');
  assert.equal(killerEntity.npc, true, 'killer-first lines are covered too');

  assert.equal(kill('Ada was killed by 1029384756').npc, true, 'numeric killer');
  assert.equal(kill('Ada was killed by assets/prefabs/npc/bear/bear.prefab').npc, true, 'prefab path');
  assert.equal(kill('Ada was killed by minicopter.entity').npc, true, 'prefab name');
});

test('real player kills and short numeric gamertags are left alone', () => {
  assert.equal(kill('Ada was killed by WelshReaper5988 using Assault Rifle').npc, false);
  assert.equal(kill('WelshReaper5988 killed Ada with Bolt Action Rifle').npc, false);
  assert.equal(kill('007 was killed by Ada').npc, false, 'a short all-digit gamertag is still a player');
  assert.equal(isNpc('scientist'), true);
  assert.equal(isNpc('7029400'), true);
  assert.equal(isNpc('007'), false);
});

test('entity kills respect the killfeed showNpc setting', async () => {
  patchGuildSetting('111', 'killfeed.enabled', true);
  patchGuildSetting('111', 'channels.killfeed', '500000000000000005');
  patchGuildSetting('111', 'killfeed.showNpc', false);

  const posts = [];
  const channel = {
    id: '500000000000000005',
    isTextBased: () => true,
    send: async (payload) => {
      posts.push(payload);
      return { id: 'm' };
    },
  };
  const router = new TelemetryRouter({
    client: {
      channels: { fetch: async (id) => (id === channel.id ? channel : null) },
      guilds: { cache: new Map(), fetch: async () => null },
    },
    rconManager: {},
  });
  const line = '7029400 was killed by WelshReaper5988';

  await router.handleKill({ id: server.id, label: 'Main' }, kill(line));
  assert.equal(posts.length, 0, 'an entity kill is hidden while showNpc is off');

  patchGuildSetting('111', 'killfeed.showNpc', true);
  await router.handleKill({ id: server.id, label: 'Main' }, kill(line));
  assert.equal(posts.length, 1, 'turning showNpc on posts the entity kill');
  assert.match(posts[0].content ?? posts[0].embeds?.[0]?.description ?? '', /7029400/);
});
