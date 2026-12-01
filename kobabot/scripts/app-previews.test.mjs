// The #app-previews channel in the official guild: made read-only, the five pictures posted once, never twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

process.env.OFFICIAL_GUILD_ID = '200000000000000001';
process.env.DATABASE_PATH = ':memory:';

const { ChannelType, Collection, PermissionFlagsBits } = await import('discord.js');
const { initDatabase } = await import('../src/db/index.js').then((m) => ({ initDatabase: m.initDatabase ?? m.getDb }));
initDatabase();
const { syncAppPreviews, appPreviewsPayload, APP_PREVIEWS_CHANNEL } = await import('../src/services/official-updates.js');

const BOT = '300000000000000001';
let seq = 0;
function makeGuild(id) {
  const cache = new Collection();
  const guild = {
    id, features: new Set(),
    channels: {
      cache,
      fetch: async () => cache,
      create: async (options) => {
        const messages = new Collection();
        const channel = {
          id: `chan-${(seq += 1)}`, name: options.name, type: options.type, overwrites: options.permissionOverwrites, sent: [],
          messages: { fetch: async () => new Collection(messages) },
          async send(payload) {
            const message = { id: `msg-${(seq += 1)}`, author: { id: BOT }, embeds: payload.embeds.map((e) => e.data ?? e), files: payload.files, delete: async () => { messages.delete(message.id); } };
            messages.set(message.id, message);
            this.sent.push(message);
            return message;
          },
        };
        cache.set(channel.id, channel);
        return channel;
      },
    },
  };
  return guild;
}

test('app previews: read-only channel, five pictures, posted once', async () => {
  const guild = makeGuild('200000000000000001');
  const client = { user: { id: BOT } };
  assert.deepEqual(await syncAppPreviews(client, guild), { posted: true, replaced: 0 });
  const channel = [...guild.channels.cache.values()].find((c) => c.name === APP_PREVIEWS_CHANNEL);
  assert.ok(channel, 'channel created');
  const everyone = channel.overwrites.find((o) => o.id === guild.id);
  assert.ok(everyone.deny.includes(PermissionFlagsBits.SendMessages), 'members cannot post');
  assert.equal(channel.type, ChannelType.GuildText);
  assert.equal(channel.sent.length, 1);
  assert.equal(channel.sent[0].files.length, 5);
  assert.deepEqual(await syncAppPreviews(client, guild), { posted: false }, 'not posted twice');
  assert.equal(channel.sent.length, 1);
});

test('a new version replaces the older previews post', async () => {
  const guild = makeGuild('200000000000000001');
  const client = { user: { id: BOT } };
  await syncAppPreviews(client, guild);
  const channel = [...guild.channels.cache.values()].find((c) => c.name === APP_PREVIEWS_CHANNEL);
  const [first] = channel.sent;
  // The version rides hidden in the footer logo link; make this post look like an older version.
  const icon = new URL(first.embeds[0].footer.icon_url);
  icon.searchParams.set('koba', icon.searchParams.get('koba').replace(/previews · [^ ]+/, 'previews · 2020-01-01'));
  first.embeds[0].footer.icon_url = icon.toString();
  assert.deepEqual(await syncAppPreviews(client, guild), { posted: true, replaced: 1 });
  assert.equal((await channel.messages.fetch()).size, 1, 'only the new post is left');
});

test('app previews: every picture file exists and the footer says KOBA, not KOBAbot or BETA', () => {
  const payload = appPreviewsPayload();
  for (const file of payload.files) assert.ok(existsSync(file.attachment), `missing ${file.attachment}`);
  const footer = payload.embeds[0].data.footer.text;
  assert.match(footer, /© \d{4} KOBA\. All rights reserved\./);
  assert.doesNotMatch(footer, /KOBAbot|BETA/);
  assert.equal(footer, footer.match(/© \d{4} KOBA\. All rights reserved\./)[0], 'the footer is only the KOBA line');
  assert.match(new URL(payload.embeds[0].data.footer.icon_url).searchParams.get('koba'), /app previews/, 'the marker is kept out of sight');
});

test('footers show only the KOBA line; notes are hidden but still found', async () => {
  const { buildEmbed, footerKey } = await import('../src/ui/embeds.js');
  const embed = buildEmbed({ title: 'Shop', footer: 'KOBAbot panel · shop · v2' });
  assert.match(embed.data.footer.text, /^© \d{4} KOBA\. All rights reserved\.$/);
  assert.match(footerKey(embed), /panel · shop · v2/);
  // An older post with the marker in the visible text still matches.
  assert.match(footerKey({ footer: { text: 'KOBAbot panel · shop · © 2026 KOBA' } }), /panel · shop/);
});

test('other guilds never get the channel', async () => {
  const guild = makeGuild('999');
  assert.deepEqual(await syncAppPreviews({ user: { id: BOT } }, guild), { posted: false });
  assert.equal(guild.channels.cache.size, 0);
});
