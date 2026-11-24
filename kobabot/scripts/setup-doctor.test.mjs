// Run: node --experimental-sqlite --test scripts/setup-doctor.test.mjs
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { ChannelType, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { WebSocketServer } from 'ws';

process.env.DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'kobabot-setup-')), 'test.db');
process.env.DISCORD_TOKEN ||= 'test';
process.env.DISCORD_CLIENT_ID ||= '1';
process.env.BOT_API_SECRET = 'bot-secret-for-tests';
process.env.BOT_ENCRYPTION_KEY ||= 'k'.repeat(40);

const { initDatabase } = await import('../src/db/index.js');
initDatabase();
const { ensureGuild, getGuildSettings, patchGuildSetting } = await import('../src/db/repositories/guilds.js');
const { addServer, getServer, listServers } = await import('../src/db/repositories/servers.js');
const { probeRcon, isInternalAddress, resolveGameHost } = await import('../src/services/rcon/probe.js');
const { RconConnection } = await import('../src/services/rcon/client.js');
const { RconManager } = await import('../src/services/rcon/manager.js');
const { wireFeeds } = await import('../src/services/channel-wiring.js');
const health = await import('../src/services/health-service.js');
const setup = await import('../src/services/setup-service.js');
const { runtime } = await import('../src/core/runtime.js');
const { startBridge } = await import('../src/services/bridge-server.js');
const setupPanel = (await import('../src/panels/setup.js')).default;
const doctorPanel = (await import('../src/panels/doctor.js')).default;
const wizard = (await import('../src/components/wizard.js')).default;

const ALL = Object.values(P).reduce((a, b) => a | b, 0n) & ~P.Administrator;
const siteOk = async () => new Response(JSON.stringify({ ok: false, error: 'This Discord account has not signed in to KOBA.' }), { status: 404 });

class Coll extends Map {
  find(fn) { for (const v of this.values()) if (fn(v)) return v; return undefined; }
  filter(fn) { const out = new Coll(); for (const [k, v] of this) if (fn(v)) out.set(k, v); return out; }
}
let nextId = 100000000000000000n;
const newId = () => String((nextId += 1n));

/** A Discord server good enough for these services, with real permission bits. */
function fakeGuild({ perms = ALL, botPosition = 50 } = {}) {
  const id = newId();
  const guild = { id, name: 'Test', ownerId: 'owner', features: new Set(), client: { user: { id: 'bot' } }, deleted: [] };
  const everyone = { id, name: '@everyone', position: 0, managed: false, permissions: new PermissionsBitField(0n) };
  guild.me = { id: 'bot', permissions: new PermissionsBitField(perms), roles: { highest: { position: botPosition } } };
  guild.members = { me: guild.me, fetch: async () => guild.me };
  const roles = new Coll([[id, everyone]]);
  guild.roles = { cache: roles, everyone, fetch: async () => roles, create: async (o) => { const r = { id: newId(), managed: false, position: 1, members: new Map(), delete: async () => guild.deleted.push(o.name), ...o }; roles.set(r.id, r); return r; } };
  const channels = new Coll();
  const make = (o) => {
    const messages = new Coll();
    const c = {
      id: newId(), type: ChannelType.GuildText, parentId: o.parent ?? null, permissionOverwrites: { cache: new Map() }, lastMessageId: null, client: guild.client, hiddenFromEveryone: false, ...o,
      isTextBased: () => true, delete: async () => { guild.deleted.push(o.name); channels.delete(c.id); },
      get hidden() { return c.hiddenFromEveryone || !new PermissionsBitField(resolve({ id })).has(P.ViewChannel); },
      permissionsFor: (who) => (who.id === 'bot' && c.botPerms !== undefined ? new PermissionsBitField(c.botPerms) : new PermissionsBitField(resolve(who))),
      messages: { fetch: async () => messages },
      send: async (payload) => { if (!c.permissionsFor(guild.me).has([P.ViewChannel, P.SendMessages])) throw new Error('Missing Access'); const embed = payload.embeds[0].toJSON?.() ?? payload.embeds[0]; const m = { id: newId(), author: { id: 'bot' }, embeds: [embed], components: payload.components, createdTimestamp: Date.now(), edit: async () => m }; messages.set(m.id, m); return m; },
    };
    // Discord's rules: base permissions, then @everyone's overwrite, then roles', then the member's. No list means the category's.
    const bitsOf = (v) => (Array.isArray(v) ? v.reduce((x, y) => x | y, 0n) : BigInt(v ?? 0n));
    const list = () => (Array.isArray(o.permissionOverwrites) ? o.permissionOverwrites : channels.get(o.parent)?.list?.() ?? []);
    const resolve = (who) => {
      let value = who.id === 'bot' ? perms : P.ViewChannel | P.SendMessages;
      if (c.hiddenFromEveryone && who.id !== 'bot') value = 0n;
      for (const target of [id, who.id]) for (const entry of list()) if (entry.id === target) value = (value & ~bitsOf(entry.deny)) | bitsOf(entry.allow);
      return value;
    };
    c.list = list; c.overwrites = list(); c.permissionOverwrites = { cache: new Map() };
    channels.set(c.id, c);
    return c;
  };
  guild.addChannel = make;
  guild.channels = { cache: channels, fetch: async (cid) => (cid ? channels.get(cid) ?? null : channels), create: async (o) => make(o) };
  ensureGuild({ id, name: 'Test' });
  return guild;
}
const byName = (guild, name) => [...guild.channels.cache.values()].filter((c) => c.name === name);
const check = (report, id) => report.checks.find((c) => c.id === id);

/** A WebRCON server: right password answers, wrong one is closed. */
async function rconServer({ password = 'right pass', mute = false, greet = true } = {}) {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(wss, 'listening');
  wss.on('connection', (socket, req) => {
    if (decodeURIComponent(req.url.slice(1)) !== password) return socket.close();
    if (greet) socket.send(JSON.stringify({ Identifier: 0, Message: 'Welcome', Type: 'Welcome' }));
    socket.on('message', (raw) => { if (mute) return; const f = JSON.parse(raw); if (f.Message === 'serverinfo') socket.send(JSON.stringify({ Identifier: f.Identifier, Message: JSON.stringify({ Hostname: 'Test', Players: 7, MaxPlayers: 100 }), Type: 'Generic' })); });
  });
  return { port: wss.address().port, close: () => new Promise((r) => { for (const c of wss.clients) c.terminate(); wss.close(r); }) };
}

// ---- connection tester
test('the tester accepts good details and explains bad ones', async () => {
  const server = await rconServer();
  const at = { host: '127.0.0.1', port: server.port, allowPrivate: true, timeoutMs: 1500 };
  const good = await probeRcon({ ...at, password: 'right pass' });
  assert.deepEqual([good.ok, good.players, good.maxPlayers], [true, 7, 100]);
  assert.equal((await probeRcon({ ...at, password: 'wrong' })).reason, 'password');
  const port = server.port;
  await server.close();
  assert.equal((await probeRcon({ ...at, port, password: 'x' })).reason, 'refused');
  const quiet = await rconServer({ mute: true, greet: false });
  assert.equal((await probeRcon({ ...at, port: quiet.port, password: 'right pass', timeoutMs: 400 })).reason, 'silent');
  await quiet.close();
});

test('the tester never reaches private addresses, and refuses junk hosts', async () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.5', '172.16.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) assert.equal(isInternalAddress(address), true, address);
  for (const address of ['8.8.8.8', '203.0.114.9', '2606:4700::1111']) assert.equal(isInternalAddress(address), false, address);
  await assert.rejects(resolveGameHost('127.0.0.1', { allowPrivate: false }), /private network/);
  await assert.rejects(resolveGameHost('evil.example', { allowPrivate: false, lookup: async () => [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }] }), /private network/);
  for (const host of ['http://x.com', 'x.com:28016', 'a b', '', 'x.com/path', 'user@x.com']) await assert.rejects(resolveGameHost(host, { allowPrivate: false }), /host/i, host);
});

// ---- reconnecting
test('a game server that is down when first tried is retried until it is up', async () => {
  const seed = await rconServer(); const { port } = seed; await seed.close();
  const connection = new RconConnection({ guildId: 'g', serverId: 's', label: 't', host: '127.0.0.1', port, password: 'right pass', reconnectMs: 20 });
  connection.connect();
  await new Promise((resolve) => connection.on('disconnected', resolve));
  assert.ok(connection.attempts >= 1, 'a retry is scheduled');
  assert.equal(connection.lastProblem.code, 'ECONNREFUSED');
  connection.destroy();
});

test('changing a saved server reconnects with the new details', async () => {
  const guild = fakeGuild();
  const manager = new RconManager({ client: null });
  const one = addServer({ guildId: guild.id, label: 'Main', host: '127.0.0.1', port: 9, password: 'a' });
  manager.syncServers();
  const before = manager.connections.get(one.id);
  manager.syncServers();
  assert.equal(manager.connections.get(one.id), before, 'unchanged details keep the connection');
  setup.saveGameServer(guild.id, { serverId: one.id, label: 'Main', host: '127.0.0.1', port: 10, password: 'b' }, { manager });
  assert.notEqual(manager.connections.get(one.id), before);
  assert.equal(manager.connections.get(one.id).port, 10);
  assert.throws(() => setup.saveGameServer(fakeGuild().id, { serverId: one.id, label: 'x', host: 'x', port: 1, password: 'x' }, { manager }), /no longer in this Discord/, 'another Discord cannot edit it');
  assert.equal(getServer(one.id, { withSecret: true }).password, 'b');
  manager.shutdown();
});

// ---- connecting feeds
test('feeds connect to matching channels and never replace a chosen one', async () => {
  const guild = fakeGuild();
  const kills = guild.addChannel({ name: 'kill-feed' });
  const mine = guild.addChannel({ name: 'my-news' });
  guild.addChannel({ name: 'announcements' });
  patchGuildSetting(guild.id, 'channels.broadcasts', mine.id);
  await wireFeeds(guild, { create: true });
  const s = getGuildSettings(guild.id);
  assert.equal(s.channels.killfeed, kills.id);
  assert.equal(s.channels.broadcasts, mine.id, 'kept');
  assert.equal(byName(guild, 'killfeed').length, 0, 'no second killfeed');
  assert.deepEqual(guild.deleted, []);
});

test('staff feeds are never connected to a channel everyone can read', async () => {
  const guild = fakeGuild();
  const open = guild.addChannel({ name: 'mod-log' });
  const first = await wireFeeds(guild, { create: true });
  assert.equal(getGuildSettings(guild.id).channels.modLog, null);
  assert.match(first.problems.join(), /visible to everyone/);
  open.hiddenFromEveryone = true;
  await wireFeeds(guild, { create: true });
  assert.equal(getGuildSettings(guild.id).channels.modLog, open.id);
});

test('a staff log made by setup is hidden from players', async () => {
  const guild = fakeGuild();
  const staff = await guild.roles.create({ name: 'Crew', position: 5 });
  patchGuildSetting(guild.id, 'access.staffRoleIds', [staff.id, 'gone']);
  await wireFeeds(guild, { create: true });
  const [log] = byName(guild, 'mod-log');
  assert.equal(log.hidden, true);
  assert.deepEqual(log.overwrites.map((o) => o.id).sort(), [guild.id, 'bot', staff.id].sort());
  await wireFeeds(guild, { create: true });
  assert.equal(byName(guild, 'mod-log').length, 1, 'running twice adds nothing');
});

// ---- health checks and fixes
test('a brand-new server reports what is missing, and the fixes clear it', async () => {
  const guild = fakeGuild();
  const before = await health.runHealthChecks(guild, { manager: null, fetchImpl: siteOk });
  assert.equal(check(before, 'permissions').status, 'ok');
  assert.equal(check(before, 'server-none').status, 'fail');
  assert.equal(check(before, 'feeds').fix.id, 'feeds');
  assert.equal(check(before, 'panels').fix.id, 'panels');
  assert.equal(check(before, 'site').status, 'ok');
  await health.applyFix(guild, 'feeds');
  await health.applyFix(guild, 'panels');
  const after = await health.runHealthChecks(guild, { manager: null, fetchImpl: siteOk });
  assert.equal(check(after, 'feeds').status, 'ok', check(after, 'feeds').detail);
  assert.equal(check(after, 'panels').status, 'ok');
  assert.match(await health.applyFix(guild, 'panels'), /already posted/);
  assert.deepEqual(guild.deleted, []);
});

test('missing permissions, deleted channels, blocked channels and role order are found', async () => {
  const weak = fakeGuild({ perms: P.ViewChannel | P.SendMessages });
  assert.equal(check(await health.runHealthChecks(weak, { manager: null, fetchImpl: siteOk }), 'permissions').status, 'fail');
  const guild = fakeGuild({ botPosition: 3 });
  patchGuildSetting(guild.id, 'channels.killfeed', '123456789012345678');
  const blocked = guild.addChannel({ name: 'secret', botPerms: P.ViewChannel });
  patchGuildSetting(guild.id, 'channels.broadcasts', blocked.id);
  const high = await guild.roles.create({ name: 'VIP', position: 9 });
  patchGuildSetting(guild.id, 'onboarding.autoroles.roleIds', [high.id, '999999999999999999']);
  const report = await health.runHealthChecks(guild, { manager: null, fetchImpl: siteOk });
  assert.equal(check(report, 'feeds').status, 'fail');
  assert.match(check(report, 'feeds').detail, /Channel deleted: Guild killfeed/);
  assert.match(check(report, 'feeds').detail, /missing Send Messages, Embed Links/);
  assert.match(check(report, 'role-order').detail, /VIP/);
  assert.equal(check(report, 'deleted-roles').status, 'warn');
  assert.match(await health.applyFix(guild, 'deleted-roles'), /Removed 1 deleted role /);
  assert.deepEqual(getGuildSettings(guild.id).onboarding.autoroles.roleIds, [high.id]);
});

test('game server problems are explained, and only this Discord can retry its own', async () => {
  const guild = fakeGuild();
  const one = addServer({ guildId: guild.id, label: 'Main', host: 'h', port: 1, password: 'p', enabled: false });
  patch(one.id);
  const other = fakeGuild();
  const manager = { connections: new Map([[one.id, { connected: false, lastProblem: { code: 'ECONNREFUSED' } }]]), serverInfo: () => null, reconnect: (id) => { manager.tried = id; } };
  const down = check(await health.runHealthChecks(guild, { manager, fetchImpl: siteOk }), `server-${one.id}`);
  assert.equal(down.status, 'fail'); assert.match(down.detail, /refused/);
  await assert.rejects(health.applyFix(other, `reconnect-${one.id}`, { manager }), /no longer in this Discord/);
  await health.applyFix(guild, `reconnect-${one.id}`, { manager });
  assert.equal(manager.tried, one.id);
  manager.connections.set(one.id, { connected: true }); manager.serverInfo = () => ({ players: 4 });
  assert.match(check(await health.runHealthChecks(guild, { manager, fetchImpl: siteOk }), `server-${one.id}`).detail, /4 online/);
  await assert.rejects(health.applyFix(guild, 'nonsense', { manager }), /no longer needed/);
});
const { updateServer } = await import('../src/db/repositories/servers.js');
function patch(id) { updateServer(id, { enabled: 1 }); }

test('the site check tells a wrong secret, an old site and no answer apart', async () => {
  const guild = fakeGuild();
  const site = async (fetchImpl) => check(await health.runHealthChecks(guild, { manager: null, fetchImpl }), 'site');
  assert.equal((await site(async () => new Response('{}', { status: 401 }))).status, 'fail');
  assert.match((await site(async () => new Response('<html>', { status: 404 }))).detail, /updating/);
  assert.match((await site(async () => { throw new Error('down'); })).detail, /did not answer/);
});

// ---- setup
test('setup adds the layout, connects feeds, applies the style, and undo puts settings back', async () => {
  const guild = fakeGuild();
  const keep = guild.addChannel({ name: 'general' });
  guild.addChannel({ name: 'general' });
  const crew = await guild.roles.create({ name: 'Crew', position: 5 });
  const preview = setup.previewSetup(guild, { layout: 'standard', style: 'pvp' });
  assert.ok(preview.adds.roles < 15, `roles: ${preview.adds.roles}`); assert.ok(preview.adds.channels > 5); assert.ok(preview.changes.length > 0);
  const result = await setup.applySetup(guild, { layout: 'standard', style: 'pvp', staffRoleId: crew.id, manager: null, fetchImpl: siteOk });
  const s = getGuildSettings(guild.id);
  assert.equal(s.economy.killRewardPlayer, 150);
  assert.ok(s.access.staffRoleIds.includes(crew.id));
  assert.equal(guild.channels.cache.get(s.channels.killfeed).name, 'killfeed');
  const log = guild.channels.cache.get(s.channels.modLog);
  assert.equal(log.hidden, true, 'players cannot open the staff log');
  assert.ok(log.permissionsFor(guild.me).has(P.SendMessages), 'the bot can post in it');
  assert.ok(new PermissionsBitField(log.list().filter((o) => o.id === crew.id).reduce((x, o) => x | BigInt(o.allow), 0n)).has(P.ViewChannel), 'the chosen staff role can read it');
  assert.ok(guild.channels.cache.has(keep.id)); assert.deepEqual(guild.deleted, [], 'nothing is deleted, not even duplicates');
  assert.equal(check(result.health, 'feeds').status, 'ok', check(result.health, 'feeds').detail);
  const count = guild.channels.cache.size;
  await setup.applySetup(guild, { layout: 'standard', style: 'pvp', manager: null, fetchImpl: siteOk });
  assert.equal(guild.channels.cache.size, count, 'a second run adds nothing');
  patchGuildSetting(guild.id, 'economy.bountyMinimum', 777);
  assert.deepEqual(s.misc.kits, [], 'no shop kits appear');
  const restored = setup.undoSettings(guild.id, result.changes);
  assert.equal(getGuildSettings(guild.id).economy.killRewardPlayer, 50);
  assert.equal(getGuildSettings(guild.id).economy.bountyMinimum, 777, 'a later edit is kept');
  assert.equal(restored, result.changes.length - 1);
});

test('every layout and style applies cleanly', async () => {
  for (const layout of setup.LAYOUTS) {
    const guild = fakeGuild();
    const result = await setup.applySetup(guild, { layout: layout.id, style: 'keep', manager: null, fetchImpl: siteOk });
    assert.deepEqual(result.problems, [], layout.id);
  }
  for (const style of setup.STYLES) {
    const guild = fakeGuild();
    await setup.applySetup(guild, { layout: 'keep', style: style.id, manager: null, fetchImpl: siteOk });
    assert.equal(setup.previewSetup(guild, { layout: 'keep', style: style.id }).changes.length, 0, style.id);
  }
});

test('setup refuses without permissions, refuses bad roles, and does not run twice at once', async () => {
  await assert.rejects(setup.applySetup(fakeGuild({ perms: P.SendMessages }), { manager: null }), /Manage Channels.*Manage Roles/);
  const guild = fakeGuild();
  const managed = await guild.roles.create({ name: 'Bot', managed: true });
  assert.throws(() => setup.assertStaffRole(guild, guild.id), /everyone/);
  assert.throws(() => setup.assertStaffRole(guild, managed.id), /belongs to a bot/);
  assert.throws(() => setup.previewSetup(guild, { layout: 'nope', style: 'keep' }), /Choose/);
  const first = setup.applySetup(guild, { manager: null, fetchImpl: siteOk });
  await assert.rejects(setup.applySetup(guild, { manager: null, fetchImpl: siteOk }), /already running/);
  await first;
});

test('setup from the site cannot hand out staff access', async () => {
  const guild = fakeGuild();
  const staff = await guild.roles.create({ name: 'Staff', position: 5 });
  await setup.applySetup(guild, { layout: 'standard', style: 'keep', staffRoleId: staff.id, fromSite: true, manager: null, fetchImpl: siteOk });
  assert.deepEqual(getGuildSettings(guild.id).access.staffRoleIds, []);
});

// ---- panels and wizard
const context = (guild, extra = {}) => {
  const ctx = { guild, guildId: guild.id, userId: 'user1', args: [], values: [], shown: [], modals: [], isModal: false, deferUpdate: async () => { ctx.didDefer = true; }, panel: async (id, params) => { ctx.shown.push({ id, params }); }, modal: async (m) => { ctx.modals.push(m); }, option: () => null, ...extra };
  return ctx;
};
const checkPayload = (payload) => {
  assert.ok(payload.components.length <= 5, `rows: ${payload.components.length}`);
  const ids = [];
  for (const entry of payload.components) for (const c of entry.toJSON().components) if (c.custom_id) { ids.push(c.custom_id); assert.ok(c.custom_id.length <= 100); }
  assert.equal(new Set(ids).size, ids.length, `duplicate ids: ${ids}`);
  const embed = payload.embeds[0].toJSON?.() ?? payload.embeds[0];
  assert.ok(embed.description.length <= 4096);
  assert.doesNotMatch(JSON.stringify(payload.components.map((c) => c.toJSON())) + embed.title + embed.description, /(?!©)\p{Extended_Pictographic}/u);
};

test('every wizard step and the doctor report are valid Discord messages', async () => {
  const guild = fakeGuild({ perms: P.ViewChannel });
  for (let i = 0; i < 12; i += 1) addServer({ guildId: guild.id, label: `Server ${i}`, host: 'h', port: 1, password: 'p', enabled: true });
  const ctx = context(guild);
  for (const step of ['start', 'server', 'layout', 'style', 'staff', 'review', 'done', 'junk']) checkPayload(await setupPanel.render({ ctx, params: { step, notice: 'Note' } }));
  const manager = { connections: new Map(listServers(guild.id).map((s) => [s.id, { connected: false, lastProblem: { code: 'ETIMEDOUT' } }])), serverInfo: () => null };
  const report = await health.runHealthChecks(guild, { manager, fetchImpl: siteOk });
  checkPayload(await doctorPanel.render({ ctx, params: { report, notice: 'Done' } }));
  checkPayload(await doctorPanel.render({ ctx }));
  setup.setupState(guild.id, 'user1').result = { done: ['x'], problems: ['p'.repeat(500), 'q', 'r', 's', 't', 'u', 'v'], changes: [{}], health: report };
  checkPayload(await setupPanel.render({ ctx, params: { step: 'done' } }));
});

test('the wizard tests a server before saving it, and forgets a failed password', async () => {
  const guild = fakeGuild();
  const fields = { label: 'Main', host: '127.0.0.1', port: '28016', password: 'secret' };
  const ctx = context(guild, { isModal: true, args: ['server', 'new', 'setup'], option: (k) => fields[k] });
  await assert.rejects(wizard.execute(ctx), /private network/);
  assert.equal(listServers(guild.id).length, 0);
  const state = setup.setupState(guild.id, 'user1');
  state.tested = { ...fields, port: 28016 };
  await wizard.execute(context(guild, { args: ['step', 'layout'] }));
  assert.equal(setup.setupState(guild.id, 'user1').tested, null, 'forgotten when the step closes');
  await assert.rejects(wizard.execute(context(guild, { args: ['saveanyway'] })), /expired/);
  const modalCtx = context(guild, { args: ['server', 'new', 'doctor'] });
  await wizard.execute(modalCtx);
  assert.equal(modalCtx.modals.length, 1);
  await assert.rejects(wizard.execute(context(guild, { args: ['server', 'srv_other', 'setup'] })), /no longer in this Discord/);
  await assert.rejects(wizard.execute(context(guild, { args: ['layout'], values: ['nope'] })), /Choose a layout/);
  assert.equal(wizard.access, 'admin');
});

// ---- site bridge
test('the site can read the check, run fixes and run setup through the bridge', async (t) => {
  const guild = fakeGuild();
  const { guild: g } = { guild };
  runtime.client = { guilds: { cache: new Map([[g.id, g]]) }, channels: { fetch: async () => null } };
  runtime.rconManager = null;
  const realFetch = globalThis.fetch;
  const secret = 'x'.repeat(30); const port = 18877;
  const stop = startBridge({ port, secret }); await new Promise((r) => setTimeout(r, 150)); t.after(() => stop());
  const call = async (method, route, body, auth = secret) => { const r = await realFetch(`http://127.0.0.1:${port}/v1/guilds/${g.id}${route}`, { method, headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() }; };
  globalThis.fetch = siteOk; t.after(() => { globalThis.fetch = realFetch; });
  assert.equal((await call('GET', '/health', null, 'wrong')).status, 401);
  const first = await call('GET', '/health');
  assert.equal(check(first.body.report, 'server-none').status, 'fail');
  const fixed = await call('POST', '/health/fix', { fix: 'feeds', actor: 'Ada' });
  assert.match(fixed.body.message, /Connected/); assert.equal(check(fixed.body.report, 'feeds').status, 'ok');
  assert.equal((await call('POST', '/health/fix', { fix: 'bad' })).status, 400);
  const options = await call('GET', '/setup');
  assert.deepEqual(options.body.layouts.map((l) => l.id), ['keep', 'essential', 'standard', 'full']);
  assert.equal(JSON.stringify(options.body).includes('template'), false);
  assert.ok((await call('POST', '/setup/preview', { layout: 'standard', style: 'casino' })).body.preview.changes.length > 0);
  assert.equal((await call('POST', '/setup/apply', { layout: 'x', style: 'keep' })).status, 400);
  assert.equal((await call('POST', '/setup/apply', { layout: 'standard', style: 'keep', staffRoleId: 'sneaky', actor: 'Ada' })).body.job.status, 'running');
  let job; for (let i = 0; i < 50; i += 1) { job = (await call('GET', '/setup')).body.job; if (job.status !== 'running') break; await new Promise((r) => setTimeout(r, 50)); }
  assert.equal(job.status, 'done', JSON.stringify(job));
  assert.deepEqual(getGuildSettings(g.id).access.staffRoleIds, []);
});
