// Auto-kits: quick-chat binds, cooldowns, in-game messages, and the killfeed
// stripping Rust RichText colour tags. Run:
// node --experimental-sqlite --no-warnings --test scripts/auto-kit.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild, patchGuildSetting } from '../src/db/repositories/guilds.js';
import {
  autoKitFor,
  autoKitSettings,
  handleAutoKit,
  renderAutoKitMessage,
  resetAutoKitCooldowns,
} from '../src/services/auto-kit-service.js';
import { formatKillfeed } from '../src/services/rcon/killfeed.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });

const kit = (name, bind, cooldownMinutes = null) => ({
  name,
  price: 0,
  rconCommand: 'kit givetoplayer "{kit}" "{user}"',
  roleId: null,
  bind,
  cooldownMinutes,
});

const connection = () => {
  const sent = [];
  return { sent, connected: true, send: async (command) => void sent.push(command) };
};

test('binds match quick-chat codes anywhere and typed words exactly', () => {
  patchGuildSetting('111', 'misc.kits', [kit('Starter', 'd11_quick_chat_food'), kit('Wood', '!wood')]);
  assert.equal(autoKitFor('111', 'd11_quick_chat_food')?.name, 'Starter');
  assert.equal(autoKitFor('111', '[CHAT TEAM] Ada : d11_quick_chat_food')?.name, 'Starter');
  assert.equal(autoKitFor('111', '!wood')?.name, 'Wood');
  assert.equal(autoKitFor('111', 'can I have !wood please'), null, 'typed words need the whole message');
  assert.equal(autoKitFor('111', 'morning all'), null);
  assert.equal(autoKitFor('111', ''), null);
});

test('a bound kit is delivered in game and the delivered message is posted', async () => {
  resetAutoKitCooldowns();
  const now = Date.now();
  const c = connection();
  const result = await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now });
  assert.equal(result.delivered, true);
  assert.equal(c.sent[0], 'kit givetoplayer "Starter" "Ada"');
  assert.equal(c.sent[1], 'say Ada, your Starter kit has been delivered.');
});

test('a second trigger inside the cooldown answers with the cooldown message', async () => {
  resetAutoKitCooldowns();
  const now = Date.now();
  const c = connection();
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now });
  const blocked = await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now: now + 10 * 60_000 });
  assert.equal(blocked.delivered, false);
  assert.equal(blocked.minutesLeft, 20);
  assert.equal(c.sent.at(-1), 'say Ada, Starter is on cooldown for another 20 min.');
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now: now + 31 * 60_000 });
  assert.equal(c.sent.at(-2), 'kit givetoplayer "Starter" "Ada"');
});

test('a kit can use its own cooldown, and 0 removes the wait', async () => {
  patchGuildSetting('111', 'misc.kits', [kit('Starter', 'd11_quick_chat_food', 0)]);
  resetAutoKitCooldowns();
  const c = connection();
  const now = Date.now();
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now });
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now: now + 1_000 });
  assert.equal(c.sent.filter((line) => line.startsWith('kit givetoplayer')).length, 2);
});

test('the auto-kit switch and custom messages are respected', async () => {
  patchGuildSetting('111', 'misc.kits', [kit('Starter', 'd11_quick_chat_food')]);
  patchGuildSetting('111', 'misc.autoKit', {
    deliveredMessage: '{user} opened {kit}',
    cooldownMessage: '{user} wait {minutes}m for {kit}',
    cooldownMinutes: 5,
  });
  resetAutoKitCooldowns();
  const c = connection();
  const now = Date.now();
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now });
  assert.equal(c.sent.at(-1), 'say Ada opened Starter');
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now: now + 60_000 });
  assert.equal(c.sent.at(-1), 'say Ada wait 4m for Starter');

  patchGuildSetting('111', 'misc.autoKitsEnabled', false);
  assert.equal(autoKitSettings('111').enabled, false);
  assert.equal(await handleAutoKit({ guildId: '111', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c, now }), null);
  patchGuildSetting('111', 'misc.autoKitsEnabled', true);
});

test('message tokens are filled and cannot break the say command', () => {
  assert.equal(renderAutoKitMessage('{user}: {kit} in {minutes}m', { user: 'Ada', kit: 'Starter', minutes: 5 }), 'Ada: Starter in 5m');
  assert.equal(renderAutoKitMessage('{user}\n{kit}; quit', { user: 'Ada', kit: 'Starter', minutes: 5 }), 'Ada Starter quit');
});

test('Rust RichText colour tags never reach Discord', () => {
  const settings = {
    killfeed: { layout: '', embed: false },
    channels: {},
    economy: { currency: 'coins' },
    battlePass: { ranks: [], xpPerTier: 1000 },
  };
  const content = formatKillfeed(
    {
      guildId: '111',
      killer: { name: '<Color=red>WelshReaper5988</Color>' },
      victim: { name: '7029400' },
      weapon: 'Unknown',
      coordinates: null,
      at: Date.now(),
    },
    {
      settings,
      serverLabel: 'Lost Red Nights',
      layout: '<Color=red>{server}\n<Color=Green>{killer} eliminated {victim} with {weapon} · {distance}m · Grid {grid}',
    },
  );
  assert.doesNotMatch(content, /<Color|<\/Color/i);
  assert.match(content, /^Lost Red Nights/);
  assert.match(content, /WelshReaper5988 eliminated 7029400/);
});
