import test from 'node:test';
import assert from 'node:assert/strict';

process.env.OFFICIAL_GUILD_ID = '200000000000000001';
process.env.DATABASE_PATH = ':memory:';
process.env.LINKS_CHANNEL_ID = '200000000000000099';

const { ChannelType, Collection } = await import('discord.js');
const { initDatabase } = await import('../src/db/index.js').then((m) => ({ initDatabase: m.initDatabase ?? m.getDb }));
initDatabase();
const { getDb } = await import('../src/db/index.js');
const { deployOfficialPosts } = await import('../src/services/official-posts.js');
const { refreshLeaderboards } = await import('../src/services/leaderboard-feed.js');
const { OFFICIAL_UPDATES } = await import('../src/config/updates.js');
const { LEADERBOARD_METRICS } = await import('../src/services/leaderboard-service.js');

const BOT = '300000000000000001';
let seq = 0;
function makeChannel(guildId, name, { delay = 0 } = {}) {
  const messages = new Collection();
  return {
    id: `chan-${(seq += 1)}`, name, guildId, type: ChannelType.GuildText, isTextBased: () => true, isThread: () => false, sent: 0, store: messages,
    messages: { fetch: async (arg) => { if (typeof arg === 'string') { const m = messages.get(arg); if (!m) throw new Error('Unknown Message'); return m; } return new Collection(messages); } },
    async send(payload) {
      if (delay) await new Promise((r) => setTimeout(r, delay));
      this.sent += 1;
      const id = `msg-${(seq += 1)}`;
      const embed = payload.embeds[0].data ?? payload.embeds[0];
      const message = { id, author: { id: BOT }, embeds: [embed], edits: 0, edit: async () => { message.edits += 1; }, delete: async () => messages.delete(id) };
      messages.set(id, message);
      return message;
    },
  };
}
function makeGuild(id, channels) {
  const cache = new Collection(channels.map((c) => [c.id, c]));
  return { id, name: id, channels: { cache, fetch: async () => cache }, features: new Set() };
}
const makeClient = (...guilds) => ({
  user: { id: BOT }, guilds: { cache: new Collection(guilds.map((g) => [g.id, g])) },
  channels: { fetch: async (id) => guilds.flatMap((g) => [...g.channels.cache.values()]).find((c) => c.id === id) ?? Promise.reject(new Error('Unknown Channel')) },
});
const official = process.env.OFFICIAL_GUILD_ID;
const layout = () => ['link-account', 'koba-links', 'koba-updates', 'recommendations'].map((n) => makeChannel(official, n));

test('a rebuilt official guild gets its KOBA links and updates back, once', async () => {
  for (const entry of OFFICIAL_UPDATES) {
    getDb().prepare('INSERT INTO official_updates (id, source, title, message_id, posted_at) VALUES (?, ?, ?, ?, ?)').run(entry.id, entry.source, entry.title, `gone-${entry.id}`, 1);
  }
  const [account, links, updates, recs] = layout();
  const guild = makeGuild(official, [account, links, updates, recs]);
  const client = makeClient(guild);
  const first = await deployOfficialPosts(client, guild);
  assert.deepEqual(first.errors, []);
  assert.equal(links.sent, 1);
  assert.equal(account.sent, 0);
  assert.equal(updates.sent, Math.min(5, OFFICIAL_UPDATES.length));
  const again = await deployOfficialPosts(client, guild);
  assert.deepEqual(again.posted, []);
  assert.equal(links.sent, 1);
  assert.equal(updates.sent, Math.min(5, OFFICIAL_UPDATES.length));

  // Another rebuild: new channels, so everything is posted again, even when two runs overlap.
  const rebuilt = layout();
  const next = makeGuild(official, rebuilt);
  await Promise.all([deployOfficialPosts(makeClient(next), next), deployOfficialPosts(makeClient(next), next).catch(() => {})]);
  assert.equal(rebuilt[1].sent, 1);
});

test('KOBA links never go to another server, or to link-account', async () => {
  const other = makeGuild('200000000000000002', [makeChannel('200000000000000002', 'koba-links')]);
  const own = makeGuild(official, layout().filter((c) => c.name !== 'koba-links'));
  const client = makeClient(other, own);
  assert.deepEqual(await deployOfficialPosts(client, other), { posted: [], missing: [], errors: [] });
  const result = await deployOfficialPosts(client, own);
  assert.equal(result.missing.length, 1);
  assert.equal([...other.channels.cache.values()][0].sent, 0);
  assert.equal([...own.channels.cache.values()].find((c) => c.name === 'link-account').sent, 0);
});

test('overlapping leaderboard refreshes post each board once, and old copies are removed', async () => {
  const channel = makeChannel('200000000000000003', 'leaderboard', { delay: 5 });
  const guild = makeGuild('200000000000000003', [channel]);
  guild.members = { cache: new Collection(), fetch: async () => new Collection() };
  const client = makeClient(guild);
  client.users = { cache: new Collection(), fetch: async () => null };
  await Promise.all([refreshLeaderboards({ client }), refreshLeaderboards({ client })]);
  assert.equal(channel.store.size, LEADERBOARD_METRICS.length);
  for (const message of [...channel.store.values()]) await channel.send({ embeds: [message.embeds[0]] });
  assert.equal(channel.store.size, LEADERBOARD_METRICS.length * 2);
  await refreshLeaderboards({ client, force: true });
  assert.equal(channel.store.size, LEADERBOARD_METRICS.length);
});
