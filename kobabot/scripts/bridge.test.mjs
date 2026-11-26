// Run: DATABASE_PATH=$(mktemp -d)/t.db node --experimental-sqlite scripts/bridge.test.mjs
import './test-isolated-db.mjs';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/index.js';
import { ensureGuild } from '../src/db/repositories/guilds.js';
import { runtime } from '../src/core/runtime.js';
import { startBridge, claimLinkCode } from '../src/services/bridge-server.js';
import { listGiveawayEntries, addGiveawayEntry } from '../src/db/repositories/onboarding.js';
import { upsertLink } from '../src/db/repositories/links.js';
import { addProgress } from '../src/db/repositories/players.js';
import { addPassXp } from '../src/db/repositories/battlepass.js';

initDatabase();
ensureGuild({ id: '111', name: 'Test Guild' });
const sent = [];
const channel = { id: 'c1', name: 'general', type: 0, rawPosition: 0, isTextBased: () => true, send: async (m) => { sent.push(m); return { id: 'm' + sent.length }; } };
const guild = { id: '111', name: 'Test Guild', memberCount: 5, iconURL: () => null, channels: { cache: new Map([['c1', channel]]), fetch: async (id) => (id ? (id === 'c1' ? channel : null) : null) } };
runtime.client = { guilds: { cache: new Map([['111', guild]]) }, channels: { fetch: async (id) => (id === 'c1' ? channel : null) } };
const secret = 'x'.repeat(30); const port = 18791;
const stop = startBridge({ port, secret });
await new Promise((r) => setTimeout(r, 200));
const call = async (method, path, body, auth = secret) => {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json() };
};
let r = await call('GET', '/v1/guilds/111', null, 'wrong'); assert.equal(r.status, 401);
r = await call('GET', '/v1/guilds/999'); assert.equal(r.status, 400);
r = await call('GET', '/v1/guilds/111'); assert.equal(r.json.name, 'Test Guild');
r = await call('GET', '/v1/guilds/111/channels'); assert.deepEqual(r.json.channels, [{ id: 'c1', name: 'general' }]);
// link code flow
r = await call('POST', '/v1/link-codes', { accountId: 'acc1' }); const code = r.json.code; assert.match(code, /^[0-9A-F]{8}$/);
r = await call('GET', `/v1/link-codes/${code}`); assert.equal(r.json.status, 'waiting');
assert.equal(claimLinkCode('bad', { guildId: '111', userId: 'u' }), false);
assert.equal(claimLinkCode(code.toLowerCase(), { guildId: '111', userId: 'u' }), true);
assert.equal(claimLinkCode(code, { guildId: '222', userId: 'u2' }), false, 'a code claims once');
r = await call('GET', `/v1/link-codes/${code}`); assert.equal(r.json.status, 'claimed'); assert.equal(r.json.guildId, '111');
r = await call('GET', `/v1/link-codes/${code}`); assert.equal(r.json.status, 'unknown', 'read once');
// giveaways
r = await call('POST', '/v1/guilds/111/giveaways', { prize: '', channelId: 'c1' }); assert.equal(r.status, 400);
r = await call('POST', '/v1/guilds/111/giveaways', { prize: 'Rust skin', winners: 2, hours: 3, channelId: 'c1', actor: 'Ada' });
assert.equal(r.status, 200, JSON.stringify(r.json)); const gid = r.json.giveaway.id; assert.equal(sent.length, 1);
addGiveawayEntry(gid, '111', 'userA'); addGiveawayEntry(gid, '111', 'userB');
r = await call('GET', '/v1/guilds/111/giveaways'); assert.equal(r.json.giveaways[0].entries, 2);
r = await call('POST', `/v1/guilds/111/giveaways/${gid}/end`); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.winners.length, 2);
r = await call('POST', `/v1/guilds/111/giveaways/${gid}/end`); assert.equal(r.status, 400);
// polls
r = await call('POST', '/v1/guilds/111/polls', { question: 'Wipe day?', options: ['Thu', 'Fri'], hours: 2, channelId: 'c1', actor: 'Ada' });
assert.equal(r.status, 200, JSON.stringify(r.json)); const pid = r.json.poll.id; assert.equal(r.json.poll.options.length, 2);
r = await call('POST', '/v1/guilds/111/polls', { question: 'x', options: ['only one'], channelId: 'c1' }); assert.equal(r.status, 400);
r = await call('POST', `/v1/guilds/111/polls/${pid}/end`); assert.equal(r.json.poll.status, 'closed');
r = await call('GET', '/v1/guilds/111/polls'); assert.equal(r.json.polls.length, 1);

// moderation
const calls = [];
const mkMember = (id, { staff = false, moderatable = true, bannable = true } = {}) => ({
  id, displayName: 'User' + id, user: { username: 'u' + id, bot: false }, displayAvatarURL: () => null, joinedTimestamp: Date.now() - 1e6,
  communicationDisabledUntilTimestamp: null, moderatable, kickable: moderatable, bannable, guild,
  permissions: { has: () => staff }, roles: { cache: { has: () => false, some: () => false, values: () => [] } },
  timeout: async (ms) => { calls.push(['timeout', id, ms]); }, kick: async () => { calls.push(['kick', id]); },
});
const members = new Map([['222222222222222222', mkMember('222222222222222222')], ['333333333333333333', mkMember('333333333333333333', { staff: true })], ['444444444444444444', mkMember('444444444444444444', { moderatable: false, bannable: false })]]);
// The shared battle-pass test below gives this player the VIP role.
members.get('222222222222222222').roles.cache.has = (id) => id === '702222222222222222';
guild.members = {}; guild.ownerId = '999999999999999999'; guild.client = { user: { id: '888888888888888888' } };
guild.members.fetch = async (id) => (id ? members.get(String(id)) || null : members);
guild.members.cache = { values: () => members.values() };
guild.members.search = async () => new Map([['222222222222222222', members.get('222222222222222222')]]);
guild.members.ban = async (id) => { calls.push(['ban', id]); };
const act = (b) => call('POST', '/v1/guilds/111/moderation/actions', { actor: 'Ada', ...b });
r = await call('GET', '/v1/guilds/111/moderation/members?q=u'); assert.deepEqual(r.json.members, []);
r = await call('GET', '/v1/guilds/111/moderation/members?q=user'); assert.equal(r.json.members[0].id, '222222222222222222');
r = await act({ action: 'warn', targetId: '222222222222222222', reason: '' }); assert.equal(r.status, 400, 'a reason is required');
r = await act({ action: 'warn', targetId: '222222222222222222', reason: 'spam' }); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.case.moderator, 'Ada'); assert.equal(r.json.case.fromSite, true);
r = await act({ action: 'mute', targetId: '222222222222222222', reason: 'cool off', minutes: 60 }); assert.equal(r.status, 200); assert.deepEqual(calls.at(-1), ['timeout', '222222222222222222', 3600000]);
r = await act({ action: 'mute', targetId: '222222222222222222', reason: 'x', minutes: 999999 }); assert.equal(calls.at(-1)[2], 28 * 86400000, 'capped at Discord limit');
r = await act({ action: 'mute', targetId: '444444444444444444', reason: 'x', minutes: 5 }); assert.equal(r.status, 400, 'role hierarchy');
r = await act({ action: 'ban', targetId: '333333333333333333', reason: 'x' }); assert.equal(r.status, 400, 'staff are protected'); assert.match(r.json.error, /Staff/);
r = await act({ action: 'note', targetId: '333333333333333333', reason: 'fyi' }); assert.equal(r.status, 200, 'but notes are fine');
r = await act({ action: 'kick', targetId: '999999999999999999', reason: 'x' }); assert.equal(r.status, 400, 'owner is protected');
r = await act({ action: 'kick', targetId: '222222222222222222', reason: 'rules' }); assert.equal(r.status, 200); assert.deepEqual(calls.at(-1), ['kick', '222222222222222222']);
r = await act({ action: 'ban', targetId: '555555555555555555', reason: 'ban evader' }); assert.equal(r.status, 200, 'can ban someone who left'); assert.deepEqual(calls.at(-1), ['ban', '555555555555555555']);
r = await act({ action: 'explode', targetId: '222222222222222222', reason: 'x' }); assert.equal(r.status, 400);
r = await act({ action: 'warn', targetId: 'not-an-id', reason: 'x' }); assert.equal(r.status, 400);
r = await call('GET', '/v1/guilds/111/moderation/members/222222222222222222'); assert.ok(r.json.cases.length >= 4); assert.ok(r.json.active >= 1);
const open = r.json.cases.find((c) => c.active).id;
r = await call('POST', `/v1/guilds/111/moderation/cases/${open}/close`); assert.equal(r.json.case.active, false);
r = await call('GET', '/v1/guilds/111/moderation/cases'); assert.ok(r.json.cases.length >= 6);
r = await act({ action: 'unmute', targetId: '222222222222222222' }); assert.equal(r.status, 200); assert.deepEqual(calls.at(-1), ['timeout', '222222222222222222', null]);
r = await call('GET', '/v1/guilds/111/staff'); assert.equal(r.status, 200); assert.ok(r.json.staff.some((m) => m.id === '333333333333333333'), 'staff listed'); assert.ok(r.json.dashboardCases30d >= 6);

// shop + coins
r = await call('GET', '/v1/guilds/111/shop'); assert.equal(r.status, 200); assert.deepEqual(r.json.products, []); assert.equal(r.json.enabled, true);
r = await call('POST', '/v1/guilds/111/shop/products', { name: '', price: 5 }); assert.equal(r.status, 400);
r = await call('POST', '/v1/guilds/111/shop/products', { name: 'VIP Role', price: -1 }); assert.equal(r.status, 400, 'no negative price');
r = await call('POST', '/v1/guilds/111/shop/products', { name: 'VIP Role', description: 'Perks', price: 500, category: 'Roles', stock: 10, coins: 50, actor: 'Ada' });
assert.equal(r.status, 200, JSON.stringify(r.json)); const prodId = r.json.product.id; assert.equal(r.json.product.stock, 10);
r = await call('POST', '/v1/guilds/111/shop/products', { name: 'Free thing', price: 0, stock: null }); assert.equal(r.json.product.stock, null, 'null means unlimited');
r = await call('PATCH', `/v1/guilds/111/shop/products/${prodId}`, { price: 750, stock: 4, actor: 'Ada' }); assert.equal(r.json.product.price, 750); assert.equal(r.json.product.stock, 4); assert.equal(r.json.product.name, 'VIP Role', 'other fields untouched');
r = await call('PATCH', '/v1/guilds/111/shop/products/nope', { price: 1 }); assert.equal(r.status, 400);
r = await call('PATCH', `/v1/guilds/111/shop/products/${prodId}`, { roleId: 'bad' }); assert.equal(r.status, 400);
r = await call('GET', '/v1/guilds/111/shop'); assert.equal(r.json.products.length, 2);
r = await call('POST', '/v1/guilds/111/shop/toggle', { enabled: false }); assert.equal(r.json.enabled, false);
r = await call('GET', '/v1/guilds/111/shop'); assert.equal(r.json.enabled, false);
r = await call('DELETE', `/v1/guilds/111/shop/products/${prodId}`); assert.equal(r.status, 200);
r = await call('GET', '/v1/guilds/111/shop'); assert.equal(r.json.products.length, 1);
const uid = '222222222222222222';
r = await call('GET', `/v1/guilds/111/coins/${uid}`); assert.equal(r.json.wallet, 0);
r = await call('POST', '/v1/guilds/111/coins/give', { userId: uid, amount: 250, actor: 'Ada', reason: 'event prize' }); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.wallet, 250);
r = await call('POST', '/v1/guilds/111/coins/give', { userId: uid, amount: 5000000 }); assert.equal(r.status, 400, 'per-action cap');
r = await call('POST', '/v1/guilds/111/coins/give', { userId: uid, amount: 0 }); assert.equal(r.status, 400);
r = await call('POST', '/v1/guilds/111/coins/take', { userId: uid, amount: 100 }); assert.equal(r.json.wallet, 150);
r = await call('POST', '/v1/guilds/111/coins/take', { userId: uid, amount: 9999 }); assert.equal(r.status, 400, 'cannot take more than they hold');
r = await call('POST', '/v1/guilds/111/coins/give', { userId: '999999999999999998', amount: 5 }); assert.equal(r.status, 400, 'must be in the server');
r = await call('GET', '/v1/guilds/111/bounties'); assert.deepEqual(r.json.bounties, []);

// server tools
const CH = '123456789012345678';
const origFetch = guild.channels.fetch; guild.channels.fetch = async (id) => (id === CH ? { ...channel, id: CH } : origFetch(id));
const origClientFetch = runtime.client.channels.fetch; runtime.client.channels.fetch = async (id) => (id === CH ? { ...channel, id: CH } : origClientFetch(id));

const mkRole = (id, name, position, { managed = false, dangerous = false } = {}) => ({ id, name, position, managed, hexColor: '#ff0000', permissions: { bitfield: dangerous ? 8n : 0n, has: () => dangerous } });
const roles = new Map([['111', mkRole('111', '@everyone', 0)], ['701111111111111111', mkRole('701111111111111111', 'Member', 2)], ['702222222222222222', mkRole('702222222222222222', 'Admin', 3, { dangerous: true })], ['703333333333333333', mkRole('703333333333333333', 'Bot role', 4, { managed: true })], ['704444444444444444', mkRole('704444444444444444', 'Above me', 50)], ['705555555555555555', mkRole('705555555555555555', 'Raider', 1)]]);
guild.roles = { cache: roles }; guild.members.me = { roles: { highest: { position: 10 } } };
  r = await call('GET', '/v1/guilds/111/roles'); assert.equal(r.json.roles.length, 5); assert.equal(r.json.roles.find((x) => x.name === 'Member').assignable, true); assert.equal(r.json.roles.find((x) => x.name === 'Admin').assignable, false);
  r = await call('GET', '/v1/guilds/111/setup'); assert.equal(r.status, 200); assert.ok(r.json.layouts.length >= 4); assert.ok(r.json.styles.length >= 5);
const ann = (b) => call('POST', '/v1/guilds/111/announcements', { actor: 'Ada', name: 'Wipe', message: 'Wipe tonight @everyone!', channelId: CH, schedule: 'once', timezone: 'UTC', ...b });
r = await ann({ date: '2020-01-01', time: '10:00' }); assert.equal(r.status, 400, 'past time refused');
r = await ann({ date: '', time: '' }); assert.equal(r.status, 400);
r = await ann({ date: '2099-01-01', time: '18:30', channelId: 'zzz' }); assert.equal(r.status, 400);
r = await ann({ date: '2099-01-01', time: '18:30', schedule: 'daily', timezone: 'Europe/London' }); assert.equal(r.status, 200, JSON.stringify(r.json)); const aid = r.json.announcement.id;
assert.equal(r.json.announcement.fromSite, true); assert.ok(!r.json.announcement.message.includes('@everyone'.replace('@', '@') + '!') || r.json.announcement.message.includes('\u200b'), 'pings are defused');
r = await call('GET', '/v1/guilds/111/announcements'); assert.equal(r.json.announcements.length, 1);
const before = sent.length; r = await call('POST', `/v1/guilds/111/announcements/${aid}/send`, {}); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(sent.length, before + 1);
r = await call('POST', `/v1/guilds/111/announcements/${aid}/toggle`, { enabled: false }); assert.equal(r.json.announcement.enabled, false);
r = await call('POST', `/v1/guilds/111/announcements/${aid}/toggle`, { enabled: true }); assert.equal(r.json.announcement.enabled, true);
r = await call('DELETE', `/v1/guilds/111/announcements/${aid}`); assert.equal(r.status, 200);
r = await call('DELETE', `/v1/guilds/111/announcements/${aid}`); assert.equal(r.status, 400);
r = await call('GET', '/v1/guilds/111/onboarding'); assert.ok(Array.isArray(r.json.autoroles.roleIds));
const put = (area, b) => call('PUT', `/v1/guilds/111/onboarding/${area}`, { actor: 'Ada', ...b });
r = await put('welcome', { enabled: true, message: 'Hi {user}', title: 'Hello' }); assert.equal(r.status, 400, 'channel needed');
r = await put('welcome', { enabled: true, channelId: CH, title: 'Welcome to {server}', message: 'Hi {user} @here' }); assert.equal(r.status, 200);
r = await call('GET', '/v1/guilds/111/onboarding'); assert.equal(r.json.welcome.channelId, CH); assert.ok(r.json.welcome.message.includes('\u200b'));
r = await put('leaver', { enabled: true, channelId: CH, message: 'bye {user}' }); assert.equal(r.status, 200);
r = await put('autoroles', { enabled: true, roleIds: ['702222222222222222'] }); assert.equal(r.status, 400); assert.match(r.json.error, /management/);
r = await put('autoroles', { enabled: true, roleIds: ['703333333333333333'] }); assert.equal(r.status, 400); assert.match(r.json.error, /integration/);
r = await put('autoroles', { enabled: true, roleIds: ['704444444444444444'] }); assert.equal(r.status, 400); assert.match(r.json.error, /not below/);
r = await put('autoroles', { enabled: true, roleIds: ['111'] }); assert.equal(r.status, 400, 'everyone refused');
r = await put('autoroles', { enabled: true, roleIds: [] }); assert.equal(r.status, 400);
r = await put('autoroles', { enabled: true, roleIds: ['701111111111111111', '705555555555555555'], delaySeconds: 99999 }); assert.equal(r.status, 200);
r = await call('GET', '/v1/guilds/111/onboarding'); assert.deepEqual(r.json.autoroles.roleIds, ['701111111111111111', '705555555555555555']); assert.equal(r.json.autoroles.delaySeconds, 3600);
r = await call('POST', '/v1/guilds/111/onboarding/reaction-roles/post', {}); assert.equal(r.status, 400, 'nothing to post yet');
r = await put('reaction-roles', { enabled: true, channelId: CH, entries: [{ label: 'Raider', roleId: '705555555555555555', emoji: '⚔️' }, { label: 'Nope', roleId: '702222222222222222' }] }); assert.equal(r.status, 400);
r = await put('reaction-roles', { enabled: true, channelId: CH, entries: [{ label: 'Raider', roleId: '705555555555555555', emoji: '⚔️' }] }); assert.equal(r.status, 200, JSON.stringify(r.json));
const n = sent.length; r = await call('POST', '/v1/guilds/111/onboarding/reaction-roles/post', {}); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(sent.length, n + 1);

// game / server settings (the bot's /config sections)
r = await call('GET', '/v1/guilds/111/config'); assert.equal(r.status, 200);
const ids = r.json.sections.map((x) => x.id);
for (const hidden of ['checkout', 'staff', 'partnerships', 'backup', 'giveaway-portal']) assert.ok(!ids.includes(hidden), `${hidden} stays in Discord`);
assert.ok(ids.includes('killfeed') && ids.includes('streak') && ids.includes('economy'));
const allPaths = r.json.sections.flatMap((x) => x.fields.map((f) => f.path));
assert.ok(!allPaths.some((p) => /^access\.|economy\.scope|checkoutUrl|tip4serv/.test(p)), 'no privilege or payment paths');
const kf = r.json.sections.find((x) => x.id === 'killfeed'); assert.equal(kf.fields.find((f) => f.path === 'killfeed.enabled').type, 'boolean');
const saveCfg = (section, values) => call('PUT', `/v1/guilds/111/config/${section}`, { actor: 'Ada', values });
r = await saveCfg('checkout', { 'checkout.enabled': true }); assert.equal(r.status, 400, 'hidden section refused');
r = await saveCfg('killfeed', { 'killfeed.enabled': false, 'killfeed.rewardCoins': 'abc' }); assert.equal(r.status, 400);
r = await call('GET', '/v1/guilds/111/config'); assert.equal(r.json.sections.find((x) => x.id === 'killfeed').fields.find((f) => f.path === 'killfeed.enabled').value, true, 'a bad value saves nothing');
r = await saveCfg('killfeed', { 'access.teamRoleIds': ['701111111111111111'] }); assert.equal(r.status, 400, 'paths outside the section are refused');
r = await saveCfg('killfeed', { 'killfeed.enabled': false, 'killfeed.rewardCoins': 12, 'channels.killfeed': CH, 'killfeed.layout': 'x killed y @everyone' }); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.saved, 4);
r = await call('GET', '/v1/guilds/111/config'); const kf2 = r.json.sections.find((x) => x.id === 'killfeed').fields; assert.equal(kf2.find((f) => f.path === 'killfeed.enabled').value, false); assert.equal(kf2.find((f) => f.path === 'killfeed.rewardCoins').value, 12); assert.equal(kf2.find((f) => f.path === 'channels.killfeed').value, CH); assert.ok(kf2.find((f) => f.path === 'killfeed.layout').value.includes('\u200b'));
r = await saveCfg('killfeed', { 'channels.killfeed': '12345' }); assert.equal(r.status, 400);
r = await saveCfg('killfeed', { 'channels.killfeed': '999999999999999999' }); assert.equal(r.status, 400, 'channel must exist');
r = await saveCfg('killfeed', { 'channels.killfeed': '' }); assert.equal(r.status, 200, 'a channel can be cleared');
r = await saveCfg('streak', { 'streak.graceHours': 5 }); assert.equal(r.status, 400, 'min respected');
r = await saveCfg('streak', { 'streak.graceHours': 48, 'streak.rewards': '[{"day":1,"coins":5}]' }); assert.equal(r.status, 200, JSON.stringify(r.json));
r = await saveCfg('streak', { 'streak.rewards': 'not json' }); assert.equal(r.status, 400);
r = await saveCfg('streak', {}); assert.equal(r.status, 400);
const econ = (await call('GET', '/v1/guilds/111/config')).json.sections.find((x) => x.id === 'economy').fields; assert.ok(econ.length > 0);
r = await call('GET', '/v1/guilds/111/servers'); assert.equal(r.status, 200); assert.deepEqual(r.json.servers, []);
// optional clan rank -> Discord role sync is controlled from the site and saved into the bot
r = await call('GET', '/v1/guilds/111/clan-ranks'); assert.equal(r.status, 200); assert.equal(r.json.syncDiscordRoles, false);
r = await call('PUT', '/v1/guilds/111/clan-ranks', { syncDiscordRoles: 'yes' }); assert.equal(r.status, 400);
r = await call('PUT', '/v1/guilds/111/clan-ranks', { syncDiscordRoles: true, actor: 'Ada' }); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.syncDiscordRoles, true);
r = await call('GET', '/v1/guilds/111/clan-ranks'); assert.equal(r.json.syncDiscordRoles, true);
r = await call('PUT', '/v1/guilds/111/clan-ranks', { syncDiscordRoles: false, actor: 'Ada' }); assert.equal(r.status, 200, JSON.stringify(r.json)); assert.equal(r.json.syncDiscordRoles, false);

// shared battle pass ranks, pools, drops and player claims
r = await call('GET', '/v1/guilds/111/battle-pass');
assert.equal(r.status, 200);
assert.equal(r.json.ranks.length, 25, 'default ladder is 25 ranks');
assert.equal(r.json.ranks[0].icon, 'rank-2-01');
const bpBody = {
  actor: 'Ada',
  xpPerTier: 1000,
  vipRoleId: '702222222222222222',
  ranks: [
    {
      position: 1,
      name: 'Rookie',
      icon: 'rank-2-01',
      xp: 0,
      freeMode: 'pool',
      freePoolId: 'weekly',
      freeRewards: [{ type: 'coins', amount: 100 }],
      vipMode: 'fixed',
      vipRewards: [{ type: 'coins', amount: 200 }],
      requirements: [],
    },
    {
      position: 2,
      name: 'Veteran',
      icon: 'rank-2-02',
      xp: 100,
      freeMode: 'pool',
      freeRewards: [{ type: 'coins', amount: 500 }],
      vipMode: 'fixed',
      vipRewards: [{ type: 'coins', amount: 600 }],
      requirements: [{ type: 'level', amount: 1 }],
    },
  ],
  pools: [
    {
      id: 'weekly',
      name: 'Weekly pool',
      mode: 'random',
      allRanks: true,
      ranks: [],
      rewards: [{ type: 'coins', amount: 999 }],
    },
  ],
  drops: [
    {
      id: 'launch-drop',
      name: 'Launch drop',
      enabled: true,
      startsAt: 1,
      endsAt: null,
      onlineOnly: false,
      mode: 'drop',
      maxClaims: 100,
      rewards: [{ type: 'coins', amount: 50 }],
    },
    {
      id: 'prize-drop',
      name: 'Prize drop',
      enabled: true,
      startsAt: 1,
      endsAt: null,
      onlineOnly: false,
      mode: 'prize',
      maxClaims: 100,
      rewards: [{ type: 'coins', amount: 900 }],
    },
    {
      id: 'online-drop',
      name: 'Online drop',
      enabled: true,
      startsAt: 1,
      endsAt: null,
      onlineOnly: true,
      mode: 'drop',
      maxClaims: 10,
      rewards: [{ type: 'coins', amount: 75 }],
    },
  ],
};
r = await call('PUT', '/v1/guilds/111/battle-pass', bpBody);
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.json.ranks.length, 2);
assert.equal(r.json.ranks[1].name, 'Veteran');
assert.equal(r.json.ranks[1].vipRewards[0].amount, 600);
assert.equal(r.json.drops[0].id, 'launch-drop');
assert.equal(r.json.ranks[0].freeMode, 'pool');
r = await call('GET', '/v1/guilds/111/battle-pass');
assert.equal(r.json.ranks[0].freeRewards[0].amount, 100);
assert.equal(r.json.pools[0].allRanks, true);
r = await call('PUT', '/v1/guilds/111/battle-pass', { ...bpBody, ranks: [{ ...bpBody.ranks[0], freePoolId: 'missing' }] });
assert.equal(r.status, 400, 'a rank cannot reference a missing pool');

upsertLink({ guildId: '111', userId: uid, platform: 'xbox', gamertag: 'User222', kobaId: 'TESTK1' });
addProgress('111', uid, { xp: 250, level: 2 });
addPassXp('111', uid, 100, 1000, [{ xp: 0 }, { xp: 100 }]);
r = await call('GET', '/v1/players/TESTK1/pass/111');
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.json.tier, 2);
assert.equal(r.json.ranks.length, 2);
assert.equal(r.json.vip, true);
r = await call('POST', '/v1/players/TESTK1/pass/111/claim', {});
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.json.claimed.length, 4, 'two ranks on both tracks');
assert.equal(r.json.coins, 2798, 'both regular tracks came from the same all-ranks pool');
r = await call('POST', '/v1/players/TESTK1/pass/111/claim', {});
assert.equal(r.status, 200);
assert.equal(r.json.claimed.length, 0, 'claims are not paid twice');
r = await call('POST', '/v1/players/TESTK1/pass/111/claim', { dropId: 'launch-drop' });
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.json.drop, 'Launch drop');
r = await call('POST', '/v1/players/TESTK1/pass/111/claim', { dropId: 'launch-drop' });
assert.equal(r.status, 400, 'a drop claims once per player');
r = await call('POST', '/v1/players/TESTK1/pass/111/claim', { dropId: 'online-drop' });
assert.equal(r.status, 400, 'online-only drops need the linked player in game');
runtime.rconManager = {
  connectionsFor: () => [{ serverId: 's1' }],
  online: new Map([['s1', new Set(['user222'])]]),
};
r = await call('POST', '/v1/players/TESTK1/pass/111/claim', { dropId: 'online-drop' });
assert.equal(r.status, 200, JSON.stringify(r.json));
r = await call('POST', '/v1/players/TESTK1/pass/111/claim', { dropId: 'prize-drop' });
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.json.drop, 'Prize drop');
r = await call('GET', '/v1/players/TESTK1/pass/111');
assert.equal(r.json.drops.length, 0, 'claimed drops disappear from the player view');
// who may manage a server from the site
const savedMembers = guild.members;
guild.ownerId = '555555555555555555';
guild.members = { fetch: async (id) => ({ '555555555555555555': { permissions: { has: () => false } }, '666666666666666666': { permissions: { has: () => true } }, '777777777777777777': { permissions: { has: () => false } } })[id] ?? Promise.reject(new Error('Unknown Member')) };
for (const [id, expected] of [['555555555555555555', true], ['666666666666666666', true], ['777777777777777777', false], ['888888888888888888', false]]) {
  r = await call('GET', `/v1/guilds/111/access/${id}`); assert.equal(r.json.canManage, expected, id);
}
guild.members = savedMembers;
// one allow-listed console command per call
for (const command of ['teleport "a" "b"; quit', 'teleport "a"\nquit', 'quit']) {
  r = await call('POST', '/v1/guilds/111/console', { command }); assert.equal(r.status, 400, command); assert.match(r.json.error, /cannot contain|not allowed/);
}
// the access route lists a member's role IDs (the staff dashboard reads levels from them), never the @everyone role
members.get('333333333333333333').roles.cache.keys = () => ['111', '600000000000000003'].values();
r = await call('GET', '/v1/guilds/111/access/333333333333333333'); assert.equal(r.status, 200); assert.deepEqual(r.json.roles, ['600000000000000003']); assert.equal(r.json.member, true);
r = await call('GET', '/v1/guilds/111/access/555555555555555555'); assert.equal(r.status, 200); assert.equal(r.json.member, false); assert.deepEqual(r.json.roles, []);
// the Kit Builder route: servers and currencies, and only kit-manager commands
r = await call('GET', '/v1/guilds/111/kits'); assert.equal(r.status, 200); assert.ok(Array.isArray(r.json.servers)); assert.equal(r.json.currencies[0]?.main, true); assert.ok(r.json.currencies[0]?.name);
r = await call('POST', '/v1/guilds/111/kits/command', { command: 'say hello', serverId: 'all' }); assert.equal(r.status, 400); assert.match(r.json.error, /kit commands/);
r = await call('POST', '/v1/guilds/111/kits/command', { command: 'kit list; quit', serverId: 'all' }); assert.equal(r.status, 400);
r = await call('POST', '/v1/guilds/111/kits/command', { command: 'kit list', serverId: 'not-a-server' }); assert.equal(r.status, 400); assert.match(r.json.error, /game server/);
// a seat change trusts only the actor in the body: a query string cannot choose whose seats move
r = await call('POST', '/v1/guilds/111/plan/attach?actor=222222222222222222', {}); assert.equal(r.status, 400); assert.match(r.json.error, /Link Discord/);
stop(); console.log('bridge: all passed'); process.exit(0);
