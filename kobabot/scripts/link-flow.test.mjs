// Run: node --experimental-sqlite --test scripts/link-flow.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const SECRET = 'bot-shared-secret-for-tests';
const ME = '111111111111111111';
const OTHER = '222222222222222222';
const NO_PROFILE = '999999999999999999';
const GUILD = '333333333333333333';

// A stand-in for the KOBA site's bot endpoints.
const profiles = {
  [ME]: { ok: true, kobaId: 'P7K3QX', displayName: 'Koba', discordIds: [ME], region: 'eu', xbox: [{ xuid: '2535400000000001', gamertag: 'KOBA Gamer' }] },
  [OTHER]: { ok: true, kobaId: 'PEMA2T', displayName: 'Console', discordIds: [OTHER], xbox: [{ gamertag: 'Console Gamer' }] },
};
const kobaIds = { PEMA2T: { ok: true, provider: 'email', displayName: 'Mail', discordIds: [], xbox: [] }, P7K3QX: { ok: true, provider: 'discord', displayName: 'Koba', discordIds: [ME], region: 'eu', xbox: [] } };
const site = createServer((req, res) => {
  if (req.headers.authorization !== `Bearer ${SECRET}`) { res.writeHead(401).end('{}'); return; }
  const byDiscord = req.url.match(/^\/api\/profile\/bot\/discord\/(\d+)$/);
  const byKoba = req.url.match(/^\/api\/profile\/koba-id\/(\w+)\/verify$/);
  const body = byDiscord ? profiles[byDiscord[1]] : byKoba ? kobaIds[byKoba[1]] : null;
  res.writeHead(body ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(body || { ok: false }));
});
site.listen(0, '127.0.0.1');
await once(site, 'listening');
const origin = `http://127.0.0.1:${site.address().port}`;

process.env.SITE_API_URL = origin;
process.env.BOT_API_SECRET = SECRET;
process.env.DATABASE_PATH = path.join(mkdtempSync(path.join(tmpdir(), 'kobabot-link-')), 'test.db');
process.env.DISCORD_TOKEN ||= 'test';
process.env.DISCORD_CLIENT_ID ||= '1';

const { initDatabase } = await import('../src/db/index.js');
initDatabase();
const flow = await import('../src/services/link-flow.js');
const { getLink, listLinksForUser, upsertLink } = await import('../src/db/repositories/links.js');
const { getStoredAttempt } = await import('../src/db/repositories/link-attempts.js');
const { openLinkPanel } = await import('../src/components/link.js');

test.after(() => site.close());

test('a verified Xbox on the site links in one click', async () => {
  const profile = await flow.lookupByDiscord(ME);
  assert.equal(profile.kobaId, 'P7K3QX');
  const result = await flow.quickLinkXbox({ guildId: GUILD, userId: ME, xuid: '2535400000000001' });
  assert.ifError(result.error);
  const link = getLink(GUILD, ME);
  assert.equal(link.gamertag, 'KOBA Gamer');
  assert.equal(link.external_id, '2535400000000001');
  assert.equal(link.koba_id, 'P7K3QX');
  assert.equal(link.region, 'eu');
});

test('one Discord user can keep an Xbox and a PlayStation link', () => {
  const guild = '888888888888888888';
  upsertLink({ guildId: guild, userId: ME, platform: 'xbox', gamertag: 'KOBA Gamer', kobaId: 'P7K3QX' });
  upsertLink({ guildId: guild, userId: ME, platform: 'playstation', gamertag: 'KOBA_PSN', kobaId: 'P7K3QX' });
  const links = listLinksForUser(guild, ME);
  assert.equal(links.length, 2);
  assert.deepEqual(links.map((link) => link.platform).sort(), ['playstation', 'xbox']);
  assert.equal(getLink(guild, ME).koba_id, 'P7K3QX');
});

test('one-click link refuses an Xbox that is not on the profile or a player with no profile', async () => {
  assert.match((await flow.quickLinkXbox({ guildId: GUILD, userId: ME, xuid: '999' })).error, /no longer on your KOBA profile/);
  assert.match((await flow.quickLinkXbox({ guildId: GUILD, userId: NO_PROFILE, xuid: '2535400000000001' })).error, /could not be loaded/);
});

test('a dashboard-verified Xbox without an XUID links by gamertag', async () => {
  const guild = '777777777777777777';
  const result = await flow.quickLinkXbox({ guildId: guild, userId: OTHER, xuid: 'Console Gamer' });
  assert.ifError(result.error);
  assert.equal(result.link.gamertag, 'Console Gamer');
  assert.equal(result.link.external_id, null);
});

test('one-click link refuses a gamertag already linked to someone else', async () => {
  const guild = '444444444444444444';
  upsertLink({ guildId: guild, userId: OTHER, platform: 'xbox', gamertag: 'KOBA Gamer' });
  assert.match((await flow.quickLinkXbox({ guildId: guild, userId: ME, xuid: '2535400000000001' })).error, /already linked/);
});

test('manual Xbox must send the quick chat in game, being online is not enough', () => {
  const started = flow.startAttempt({ guildId: GUILD, userId: OTHER, platform: 'xbox', gamertag: 'Someone Else', serverId: 's1' });
  assert.equal(started.attempt.stage, 'emote');
  assert.ok(flow.QUICKCHAT_PHRASES.includes(started.attempt.emote));
  // Chat from the right player but the wrong phrase does not advance it.
  flow.onGameChat({ serverId: 's1', player: { name: 'Someone Else' }, message: 'not the phrase' }, null);
  assert.equal(flow.getAttempt(OTHER).stage, 'emote');
  flow.cancelAttempt(OTHER);
});

test('the console quick-chat code advances the link and sends the KOBAid DM', async () => {
  const started = flow.startAttempt({ guildId: GUILD, userId: OTHER, platform: 'xbox', gamertag: 'Code Sender', serverId: 's1' });
  // Console Edition sends the phrase as a code, not as its words.
  const sends = [];
  const client = { users: { fetch: async () => ({ send: async (payload) => sends.push(payload) }) } };
  flow.onGameChat({ serverId: 's1', player: { name: 'Code Sender' }, message: started.attempt.emoteId }, client);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(flow.getAttempt(OTHER).stage, 'koba');
  assert.equal(sends.length, 1, 'the KOBAid prompt is DMed');
  flow.cancelAttempt(OTHER);
});

test('a link attempt is stored, so a restart does not lose the ten-minute window', () => {
  const started = flow.startAttempt({ guildId: GUILD, userId: OTHER, platform: 'xbox', gamertag: 'Restart Player', serverId: 's1' });
  const stored = getStoredAttempt(OTHER);
  assert.equal(stored.gamertag, 'Restart Player');
  assert.equal(stored.stage, 'emote');
  assert.equal(stored.emoteId, started.attempt.emoteId);
  flow.cancelAttempt(OTHER);
  assert.equal(getStoredAttempt(OTHER), null, 'cancelling clears the stored attempt');
});

test('a refused DM falls back to game chat and keeps the attempt usable', async () => {
  const started = flow.startAttempt({ guildId: GUILD, userId: OTHER, platform: 'xbox', gamertag: 'No DMs', serverId: 's1' });
  const said = [];
  const connection = { send: async (line) => said.push(line) };
  const client = {
    users: {
      fetch: async () => {
        const error = new Error('Cannot send messages to this user');
        error.code = 50007;
        throw error;
      },
    },
    isReady: () => false,
  };
  flow.onGameChat({ serverId: 's1', player: { name: 'No DMs' }, message: started.attempt.emoteId }, client, connection);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(said.length, 1, 'the player is told in game chat');
  assert.match(said[0], /No DMs/);
  assert.match(said[0], /DMs are closed/);
  assert.equal(flow.getAttempt(OTHER).stage, 'emote', 'they can send the quick chat again');
  flow.cancelAttempt(OTHER);
});

test("a KOBAid that belongs to another Discord account is refused", async () => {
  const replies = [];
  flow.startAttempt({ guildId: '555555555555555555', userId: OTHER, platform: 'xbox', gamertag: 'Thief', serverId: 's1' });
  const attempt = flow.getAttempt(OTHER);
  attempt.stage = 'koba';
  const handled = await flow.onDirectMessage({ author: { id: OTHER }, content: 'P7K3QX', reply: async (text) => replies.push(text) });
  assert.equal(handled, true);
  assert.match(String(replies[0]), /different Discord account/);
  assert.equal(getLink('555555555555555555', OTHER), null);
  flow.cancelAttempt(OTHER);
});

test('a KOBAid whose profile has no Discord is refused until Discord is linked; the owner can link', async () => {
  const guild = '666666666666666666';
  const replies = [];
  const send = (id, content) => flow.onDirectMessage({ author: { id }, content, reply: async (text) => { replies.push(text); } });
  flow.startAttempt({ guildId: guild, userId: NO_PROFILE, platform: 'xbox', gamertag: 'Mail Player', serverId: 's1' });
  flow.getAttempt(NO_PROFILE).stage = 'koba';
  await send(NO_PROFILE, 'PEMA2T');
  assert.match(String(replies[0]), /Link this Discord account/);
  assert.equal(getLink(guild, NO_PROFILE), null);
  flow.cancelAttempt(NO_PROFILE);
  flow.startAttempt({ guildId: guild, userId: ME, platform: 'playstation', gamertag: 'My PSN', serverId: 's1' });
  flow.getAttempt(ME).stage = 'koba';
  await send(ME, 'P7K3QX');
  assert.equal(getLink(guild, ME).koba_id, 'P7K3QX');
});

test('the link panel offers the verified gamertag and uses no emojis', () => {
  const panel = openLinkPanel(null, profiles[ME]);
  const json = JSON.stringify(panel.components.map((c) => c.toJSON()));
  assert.match(json, /Link Xbox: KOBA Gamer/);
  assert.doesNotMatch(json, /"emoji"/);
  assert.doesNotMatch(JSON.stringify(panel.embeds.map((e) => e.toJSON?.() ?? e)), /(?!\u00a9)\p{Extended_Pictographic}/u);
  const fallback = JSON.stringify(openLinkPanel(null, null).components.map((c) => c.toJSON()));
  assert.doesNotMatch(fallback, /"emoji"/);
});
