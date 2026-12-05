// Auto-kits: quick-chat binds, cooldowns, in-game messages, and the killfeed
// stripping Rust RichText colour tags. Run:
// node --experimental-sqlite --no-warnings --test scripts/auto-kit.test.mjs
import './test-isolated-db.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild, patchGuildSetting } from '../src/db/repositories/guilds.js';
import {
  applyQuickChatMap,
  autoKitFor,
  autoKitsFor,
  autoKitSettings,
  handleAutoKit,
  isAmmoSentinel,
  renderAutoKitMessage,
  resetAutoKitCooldowns,
} from '../src/services/auto-kit-service.js';
import { QUICK_CHAT_PHRASES, quickChatLabel, quickChatPhrase } from '../src/config/quick-chat.js';
import { KIT_COMMAND_PRESETS, kitCommandLabel } from '../src/config/kit-commands.js';
import { formatKillfeed } from '../src/services/rcon/killfeed.js';
import { chatLineFromFrame, parseLine } from '../src/services/rcon/parser.js';
import { RconManager } from '../src/services/rcon/manager.js';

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

test('chat sent as a JSON frame reaches binds like a console chat line', async () => {
  patchGuildSetting('111', 'misc.kits', [kit('Starter', 'd11_quick_chat_food')]);
  patchGuildSetting('111', 'misc.autoKit', {
    deliveredMessage: '{user}, your {kit} kit has been delivered.',
    cooldownMessage: '{user}, {kit} is on cooldown for another {minutes} min.',
    cooldownMinutes: 30,
  });
  resetAutoKitCooldowns();

  const frame = JSON.stringify({ Channel: 1, Username: 'Ada', Message: 'd11_quick_chat_food' });
  assert.equal(chatLineFromFrame(frame), '[CHAT TEAM] Ada : d11_quick_chat_food');
  assert.equal(chatLineFromFrame('{"Channel":0,"Username":"Ada","Message":"hello"}'), '[CHAT GLOBAL] Ada : hello');
  assert.equal(chatLineFromFrame('Ada : hello'), null, 'plain chat lines are left to the parser');
  assert.equal(chatLineFromFrame('{"Channel":0}'), null, 'a frame without a speaker is not chat');

  const parsed = parseLine(chatLineFromFrame(frame), { guildId: '111', serverId: 's1' });
  assert.equal(parsed.kind, 'chat');
  assert.equal(parsed.channel, 'team');
  assert.equal(parsed.player.name, 'Ada');

  const events = [];
  const manager = new RconManager({ client: {} });
  manager.router = { handle: async (connection, event) => void events.push(event) };
  manager.handleFrame({ serverId: 's1', guildId: '111' }, { type: 'chat', message: frame, raw: { Type: 'Chat', Message: frame } });
  assert.equal(events.length, 1, 'the JSON frame produces one chat event');
  assert.equal(events[0].message, 'd11_quick_chat_food');
  assert.equal(events[0].player.name, 'Ada');

  const c = connection();
  const delivered = await handleAutoKit({
    guildId: '111',
    serverId: 's1',
    gamertag: events[0].player.name,
    message: events[0].message,
    connection: c,
    now: Date.now(),
  });
  assert.equal(delivered.delivered, true);
  assert.equal(c.sent[0], 'kit givetoplayer "Starter" "Ada"');
});

test('the bind editor shows plain text and keeps the code internal', () => {
  assert.equal(QUICK_CHAT_PHRASES.length, 24, '24 quick-chat phrases, 8 per group');
  assert.equal(quickChatPhrase('d11_quick_chat_i_need_phrase_format food')?.label, 'I need Food');
  assert.equal(quickChatLabel('d11_quick_chat_i_have_phrase_format d11_hatchet'), 'I have Hatchet');
  assert.equal(quickChatLabel('D11_QUICK_CHAT_ACTIVITIES_PHRASE_FORMAT D11_MEDICINE'), "I'm going for Medicine");
  assert.equal(quickChatLabel('!wood'), '!wood', 'typed words read as themselves');
  assert.equal(quickChatLabel(''), '');
  assert.equal(quickChatPhrase('!wood'), null);

  // A phrase typed as plain text becomes the code the chat line actually carries.
  assert.equal(quickChatPhrase('I need Scrap')?.id, 'd11_quick_chat_i_need_phrase_format scrap');
  assert.equal(quickChatPhrase('i have hatchet')?.label, 'I have Hatchet');

  // Every label is unique enough for a Discord select menu, and none leaks a kit name.
  const labels = QUICK_CHAT_PHRASES.map((phrase) => phrase.label);
  assert.equal(new Set(labels).size, labels.length);
  assert.ok(labels.every((label) => !/elitekit|freekit|vipkit/i.test(label)));
});

test('a server-wide kit command is used when the kit has none of its own', async () => {
  patchGuildSetting('111', 'misc.kits', [
    { name: 'Starter', price: 0, rconCommand: null, roleId: null, bind: 'd11_quick_chat_food', cooldownMinutes: 0 },
  ]);
  patchGuildSetting('111', 'misc.autoKit', {
    deliveredMessage: '{user}, your {kit} kit has been delivered.',
    cooldownMessage: '{user}, {kit} is on cooldown for another {minutes} min.',
    cooldownMinutes: 30,
    commandTemplate: 'kit give {user} {kit}',
  });
  resetAutoKitCooldowns();
  const c = connection();
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: c });
  assert.equal(c.sent[0], 'kit give Ada Starter');

  // A kit's own command still wins over the server-wide one.
  patchGuildSetting('111', 'misc.kits', [
    { name: 'Starter', price: 0, rconCommand: 'kit givetoplayer "{kit}" "{user}"', roleId: null, bind: 'd11_quick_chat_food', cooldownMinutes: 0 },
  ]);
  resetAutoKitCooldowns();
  const own = connection();
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_food', connection: own });
  assert.equal(own.sent[0], 'kit givetoplayer "Starter" "Ada"');

  patchGuildSetting('111', 'misc.autoKit', { commandTemplate: '' });
});

test('one quick chat delivers every kit bound to it', async () => {
  patchGuildSetting('111', 'misc.kits', [
    { name: 'ELITEKIT3', price: 0, rconCommand: null, roleId: null, bind: 'd11_quick_chat_i_need_phrase_format scrap', bindVariant: 'direct', cooldownMinutes: 0 },
    { name: 'ELITEKIT25', price: 0, rconCommand: null, roleId: null, bind: 'd11_quick_chat_i_need_phrase_format scrap', bindVariant: 'direct', cooldownMinutes: 0 },
    { name: 'ELITEKIT2', price: 0, rconCommand: null, roleId: null, bind: 'd11_quick_chat_i_need_phrase_format high_quality_metal', bindVariant: 'direct', cooldownMinutes: 0 },
  ]);
  patchGuildSetting('111', 'misc.autoKit', { cooldownMinutes: 0, commandTemplate: 'kit give {user} {kit}' });
  resetAutoKitCooldowns();
  assert.equal(autoKitsFor('111', 'd11_quick_chat_i_need_phrase_format scrap').length, 2);
  const c = connection();
  const result = await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: 'd11_quick_chat_i_need_phrase_format scrap', connection: c });
  assert.equal(result.delivered, true);
  assert.deepEqual(c.sent.filter((line) => line.startsWith('kit give')).sort(), ['kit give Ada ELITEKIT25', 'kit give Ada ELITEKIT3']);
});

test('the ammo variant only fires after "I\'m outta ammo"', async () => {
  const phrase = 'd11_quick_chat_i_need_phrase_format high_quality_metal';
  patchGuildSetting('111', 'misc.kits', [
    { name: 'ELITEKIT2', price: 0, rconCommand: null, roleId: null, bind: phrase, bindVariant: 'direct', cooldownMinutes: 0 },
    { name: 'ELITEKIT24', price: 0, rconCommand: null, roleId: null, bind: phrase, bindVariant: 'ammo', cooldownMinutes: 0 },
  ]);
  patchGuildSetting('111', 'misc.autoKit', { cooldownMinutes: 0, commandTemplate: 'kit give {user} {kit}' });
  resetAutoKitCooldowns();

  assert.ok(isAmmoSentinel("I'm outta ammo"));
  assert.ok(isAmmoSentinel('Out of ammo'));
  assert.ok(isAmmoSentinel('d11_quick_chat_combat_slot_6'));
  assert.equal(isAmmoSentinel(phrase), false);

  const direct = connection();
  await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: phrase, connection: direct });
  assert.deepEqual(direct.sent.filter((line) => line.startsWith('kit give')), ['kit give Ada ELITEKIT2']);

  const armed = connection();
  const sentinel = await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: "I'm outta ammo", connection: armed });
  assert.equal(sentinel.sentinel, true);
  assert.equal(armed.sent.length, 0, 'the sentinel posts nothing by itself');
  const result = await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: phrase, connection: armed });
  assert.equal(result.variant, 'ammo');
  assert.deepEqual(armed.sent.filter((line) => line.startsWith('kit give')), ['kit give Ada ELITEKIT24'], 'only the 23-44 kit fires');
});

test('FREEKIT2 and ELITEKIT6 are never handed out together', async () => {
  const water = 'd11_quick_chat_i_need_phrase_format water';
  patchGuildSetting('111', 'misc.kits', [
    { name: 'FREEKIT2', price: 0, rconCommand: null, roleId: null, bind: water, bindVariant: 'direct', cooldownMinutes: 0 },
    { name: 'ELITEKIT6', price: 0, rconCommand: null, roleId: null, bind: water, bindVariant: 'direct', cooldownMinutes: 0 },
  ]);
  patchGuildSetting('111', 'misc.autoKit', { cooldownMinutes: 0, commandTemplate: 'kit give {user} {kit}' });
  resetAutoKitCooldowns();
  const c = connection();
  const result = await handleAutoKit({ guildId: '111', serverId: 's1', gamertag: 'Ada', message: water, connection: c });
  assert.deepEqual(c.sent.filter((line) => line.startsWith('kit give')), ['kit give Ada FREEKIT2']);
  assert.equal(result.kits.find((entry) => entry.kit === 'ELITEKIT6')?.skipped, 'conflict');
});

test('delivery presets are plain menus that carry both tokens', () => {
  for (const preset of KIT_COMMAND_PRESETS) {
    assert.match(preset.template, /\{kit\}/);
    assert.match(preset.template, /\{user\}/);
    assert.ok(preset.label.length <= 100, 'select labels fit Discord');
    assert.ok(preset.description.length <= 100, 'select descriptions fit Discord');
  }
  assert.equal(kitCommandLabel(KIT_COMMAND_PRESETS[0].template), KIT_COMMAND_PRESETS[0].label);
  assert.equal(kitCommandLabel('kit whatever "{kit}" "{user}"'), 'Custom command');
});

test('applying the quick-chat map binds registered kits and reports the rest', () => {
  patchGuildSetting('111', 'misc.kits', [
    { name: 'elitekit24', price: 0, rconCommand: null, roleId: null, bind: '', cooldownMinutes: null },
    { name: 'FREEKIT', price: 0, rconCommand: null, roleId: null, bind: '', cooldownMinutes: null },
    { name: 'Custom Kit', price: 0, rconCommand: null, roleId: null, bind: '', cooldownMinutes: null },
  ]);
  const result = applyQuickChatMap('111');
  assert.equal(result.bound, 2);
  assert.ok(result.missing.includes('ELITEKIT1'));
  const kits = autoKitSettings('111') && autoKitsFor('111', 'd11_quick_chat_i_need_phrase_format high_quality_metal');
  const mapped = kits.find((entry) => entry.name === 'elitekit24');
  assert.equal(mapped?.bindVariant, 'ammo', '23-44 kits wait for the ammo line');
  assert.deepEqual(autoKitsFor('111', 'd11_quick_chat_i_need_phrase_format wood').map((entry) => entry.name), ['FREEKIT']);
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
