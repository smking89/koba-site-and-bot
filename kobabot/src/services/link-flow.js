import { env } from '../config/env.js';
import { COLORS } from '../config/constants.js';
import { createLogger } from '../core/logger.js';
import { buildEmbed } from '../ui/embeds.js';
import { getServer } from '../db/repositories/servers.js';
import { getLinkByGamertag, getLinkByKobaId, upsertLink } from '../db/repositories/links.js';
import {
  deleteStoredAttempt,
  listStoredAttempts,
  pruneStoredAttempts,
  saveStoredAttempt,
} from '../db/repositories/link-attempts.js';
import { QUICK_CHAT_PHRASES } from '../config/quick-chat.js';
import { stripRichText } from '../utils/format.js';

const log = createLogger('link-flow');

export const EMOTE_WINDOW_MS = 10 * 60 * 1000;
export const KOBA_ID_WINDOW_MS = 10 * 60 * 1000;
export const REGIONS = ['NA-East', 'NA-West', 'EU', 'SA', 'APAC'];
export const CONSOLES = ['PS5', 'PS4'];
/** Console quick-chat phrases the bot asks for. One is picked at random for each attempt. */
export const QUICKCHAT_PHRASES = QUICK_CHAT_PHRASES.map((phrase) => phrase.label);
// Player KOBAids start with P and are P plus eight characters (older ones are shorter); business IDs start with B and are refused here.
const KOBA_ID = /^\s*(?:koba\s*id\s*[:=-]?\s*)?([PB][2-9A-HJKMNP-Z]{5,8})\s*$/i;

/**
 * userId -> pending link. The database is the source of truth, so a restart in
 * the middle of the ten-minute window does not drop the player's attempt. The
 * map is a write-through cache that keeps object identity for this run.
 */
const pending = new Map();
let hydrated = false;

function hydrate() {
  if (hydrated) return;
  hydrated = true;
  pruneStoredAttempts();
  for (const stored of listStoredAttempts()) pending.set(stored.userId, stored);
}

const persistAttempt = (attempt) => saveStoredAttempt(attempt);

const normalise = (value) =>
  stripRichText(value).toLowerCase().replaceAll(/[^a-z0-9]+/g, ' ').trim();

/**
 * Console builds send a quick chat as its code (`d11_quick_chat_...`), typed
 * builds send the words, so a bind matches either the phrase or its code.
 */
export function matchesEmote(attempt, message) {
  const line = normalise(message);
  if (!line) return false;
  if (attempt?.emoteId && line.includes(normalise(attempt.emoteId))) return true;
  return Boolean(attempt?.emote) && line === normalise(attempt.emote);
}

export function startAttempt({ guildId, userId, platform, gamertag, region = null, console: consoleType = null, serverId = null }) {
  const existing = getLinkByGamertag(guildId, gamertag);
  if (existing && existing.user_id !== userId) return { error: 'That gamertag is already linked to another Discord account.' };

  // A catalogue phrase is used so the console's code (`d11_quick_chat_...`) can be
  // matched, not just the words a typed chat line would carry.
  const phrase = QUICK_CHAT_PHRASES[Math.floor(Math.random() * QUICK_CHAT_PHRASES.length)];
  const attempt = {
    guildId,
    userId,
    platform,
    gamertag,
    region,
    console: consoleType,
    serverId,
    // Both consoles prove the gamertag in game. Being online is not proof: anyone could type the
    // gamertag of a player who happens to be on the server.
    stage: 'emote',
    emote: phrase.label,
    emoteId: phrase.id,
    expiresAt: Date.now() + EMOTE_WINDOW_MS,
    tries: 0,
  };
  hydrate();
  pending.set(userId, persistAttempt(attempt));
  return { attempt };
}

export const getAttempt = (userId) => {
  hydrate();
  const attempt = pending.get(userId);
  if (attempt && attempt.expiresAt <= Date.now()) {
    pending.delete(userId);
    deleteStoredAttempt(userId);
    return null;
  }
  return attempt ?? null;
};

export const cancelAttempt = (userId) => {
  hydrate();
  deleteStoredAttempt(userId);
  return pending.delete(userId);
};

const siteHeaders = () => ({ Authorization: `Bearer ${env.site.botApiSecret}` });

/**
 * The KOBA profile this Discord account signed in to on the site, with the Xbox gamertags that
 * Xbox Live verified there. Returns null when there is none or the site cannot be reached, so
 * /link falls back to the in-game check.
 */
export async function lookupByDiscord(userId) {
  if (!env.site.botApiSecret || !/^\d{17,20}$/.test(String(userId))) return null;
  try {
    const response = await fetch(`${env.site.apiUrl}/api/profile/bot/discord/${encodeURIComponent(userId)}`, {
      headers: siteHeaders(),
      signal: AbortSignal.timeout(6_000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data?.ok || !data.kobaId) return null;
    return {
      kobaId: String(data.kobaId),
      displayName: String(data.displayName || data.username || ''),
      discordIds: Array.isArray(data.discordIds) ? data.discordIds.map(String) : [],
      region: data.region ? String(data.region) : null,
      xbox: Array.isArray(data.xbox)
        ? data.xbox
            .filter((entry) => entry?.gamertag)
            .slice(0, 3)
            .map((entry) => ({ gamertag: String(entry.gamertag), xuid: entry.xuid ? String(entry.xuid) : null }))
        : [],
    };
  } catch (error) {
    log.warn(`Discord profile lookup failed: ${error.message}`);
    return null;
  }
}

/**
 * One-click link for a player whose Xbox account is verified on the site. Everything comes from
 * the site again here, never from the button, so a stale or edited button cannot link anything else.
 */
export async function quickLinkXbox({ guildId, userId, xuid }) {
  const found = await lookupByDiscord(userId);
  if (!found) return { error: 'Your KOBA profile could not be loaded. Sign in on the site with Discord and Xbox, then try again.' };
  if (!found.discordIds.includes(String(userId))) return { error: 'This Discord account is not on that KOBA profile.' };
  // Verified console links from the dashboard may not have an XUID, so accept
  // the gamertag as the identifier for those entries too. The site is still the
  // source of truth, so a forged button value cannot link someone else.
  const wanted = String(xuid ?? '').trim().toLowerCase();
  const xbox = found.xbox.find(
    (entry) => (entry.xuid && String(entry.xuid) === String(xuid)) || entry.gamertag.toLowerCase() === wanted,
  );
  if (!xbox) return { error: 'That Xbox account is no longer on your KOBA profile. Run `/link` again.' };
  const byTag = getLinkByGamertag(guildId, xbox.gamertag);
  if (byTag && byTag.user_id !== userId) return { error: 'That gamertag is already linked to another Discord account here. Ask a staff member to check it.' };
  const byId = getLinkByKobaId(guildId, found.kobaId);
  if (byId && byId.user_id !== userId) return { error: 'Your KOBAid is already linked to another Discord account here. Ask a staff member to check it.' };
  cancelAttempt(userId);
  const link = upsertLink({
    guildId,
    userId,
    platform: 'xbox',
    gamertag: xbox.gamertag,
    externalId: xbox.xuid ? String(xbox.xuid) : null,
    kobaId: found.kobaId,
    region: found.region,
  });
  return { link, profile: found };
}

/** The in-game chat hook. Called for every chat line the WebRCON manager parses. */
export function onGameChat(event, client, connection = null) {
  if (!event?.player?.name) return;
  hydrate();
  for (const attempt of pending.values()) {
    if (attempt.stage !== 'emote' || attempt.expiresAt <= Date.now()) continue;
    if (attempt.serverId && attempt.serverId !== event.serverId) continue;
    if (normalise(event.player.name) !== normalise(attempt.gamertag)) continue;
    if (!matchesEmote(attempt, event.message)) continue;

    attempt.stage = 'koba';
    attempt.expiresAt = Date.now() + KOBA_ID_WINDOW_MS;
    persistAttempt(attempt);
    log.info(`Quick chat verified for ${attempt.gamertag} (user ${attempt.userId}).`);
    deliverKobaIdPrompt(client, attempt, connection).then((sent) => {
      if (sent || attempt.stage !== 'koba') return;
      // The DM was refused, so put the attempt back on the quick-chat step: the
      // player can open their DMs and send the same phrase again in the window.
      attempt.stage = 'emote';
      persistAttempt(attempt);
    });
  }
}

export const kobaIdPrompt = (attempt) =>
  buildEmbed({
    title: 'Last step: your KOBAid',
    color: COLORS.info,
    description: [
      attempt.platform === 'playstation'
        ? `We saw **${attempt.gamertag}** use the quick chat in game.`
        : `Let's link **${attempt.gamertag}** to your KOBA profile.`,
      '',
      `Open **${env.site.url.replace(/^https?:\/\//, '').replace(/\/+$/, '')}**, sign in, and copy the **KOBAid** from **Profile → Settings**.`,
      'Reply to this message with just your KOBAid: nine characters starting with **P**, like `P7K3QX9MA`.',
      '',
      `No account yet? Create one at ${env.site.url}/?register=1 — your KOBAid is generated automatically and stays tied to it.`,
      '',
      `You have **10 minutes**. Nobody else needs to see your KOBAid, so only send it here in this DM.`,
    ].join('\n'),
  });

export async function askForKobaId(client, attempt) {
  const user = await client.users.fetch(attempt.userId);
  await user.send({ embeds: [kobaIdPrompt(attempt)] });
}

/** userId -> last time a refused DM was reported, so the dev channel stays readable. */
const dmFailures = new Map();
const DM_REPORT_MS = 10 * 60 * 1000;

async function reportDmFailure(client, attempt, error) {
  const reason = error?.code === 50007 || /cannot send messages to this user/i.test(error?.message ?? '')
    ? 'DMs are closed for this user'
    : error?.message ?? 'unknown error';
  log.warn(`Could not DM ${attempt.userId} (${reason}).`);

  const last = dmFailures.get(attempt.userId) ?? 0;
  if (Date.now() - last < DM_REPORT_MS) return;
  dmFailures.set(attempt.userId, Date.now());

  if (!env.discord.developerLogChannelId || !client?.isReady?.()) return;
  try {
    const channel = await client.channels.fetch(env.discord.developerLogChannelId).catch(() => null);
    if (!channel?.isTextBased?.()) return;
    await channel.send({
      embeds: [
        buildEmbed({
          title: 'Link DM could not be sent',
          color: COLORS.warning,
          description: 'The player verified in game, but Discord refused the KOBAid DM. They were told in game chat instead.',
          fields: [
            { name: 'Discord user', value: `<@${attempt.userId}>`, inline: true },
            { name: 'Gamertag', value: attempt.gamertag, inline: true },
            { name: 'Reason', value: String(reason).slice(0, 1024) },
          ],
        }),
      ],
      allowedMentions: { parse: [] },
    });
  } catch (reportingError) {
    log.warn(`Could not report the refused DM: ${reportingError.message}`);
  }
}

/**
 * Sends the KOBAid prompt, and when Discord refuses the DM the player is told
 * in game chat (where they just spoke) and the failure is reported to the
 * developer channel. Returns false so the caller can reopen the quick-chat step.
 */
export async function deliverKobaIdPrompt(client, attempt, connection = null) {
  try {
    await askForKobaId(client, attempt);
    return true;
  } catch (error) {
    const closed = error?.code === 50007 || /cannot send messages to this user/i.test(error?.message ?? '');
    if (connection?.send) {
      const line = closed
        ? `${attempt.gamertag}, KOBAbot could not DM you: your Discord DMs are closed. Turn on "Allow direct messages from server members", then send the quick chat again.`
        : `${attempt.gamertag}, KOBAbot could not DM you. Run /link again in Discord.`;
      await connection.send(`say ${line.replace(/[\r\n;"]+/g, ' ').slice(0, 240)}`).catch(() => null);
    }
    await reportDmFailure(client, attempt, error);
    return false;
  }
}

/** Asks the site whether this KOBAid exists. */
export async function verifyKobaId(kobaId) {
  if (!env.site.botApiSecret) return { ok: false, reason: 'KOBAid checks are not configured yet. Ask a KOBA admin.' };
  try {
    const response = await fetch(`${env.site.apiUrl}/api/profile/koba-id/${encodeURIComponent(kobaId.toUpperCase())}/verify`, {
      headers: siteHeaders(),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 422) return { ok: false, reason: 'That is a **business** KOBAid. Use your player KOBAid from your profile (it starts with **P**).' };
    if (response.status === 404) return { ok: false, reason: 'That KOBAid was not found. Copy it again from your profile on the site.' };
    if (!response.ok) return { ok: false, reason: 'The KOBA site could not check that right now. Try again in a minute.' };
    const data = await response.json();
    return { ok: true, profile: data };
  } catch (error) {
    log.warn(`KOBAid check failed: ${error.message}`);
    return { ok: false, reason: 'The KOBA site could not be reached. Try again in a minute.' };
  }
}

/** DM reply handler: returns true when the message was part of a link attempt. */
export async function onDirectMessage(message) {
  const attempt = getAttempt(message.author.id);
  if (!attempt || attempt.stage !== 'koba') return false;

  const match = message.content.match(KOBA_ID);
  if (!match) {
    await message.reply('Send just your KOBAid on its own: nine characters starting with **P**, like `P7K3QX9MA`. Copy it from Profile → KOBAid on the site.').catch(() => null);
    return true;
  }
  attempt.tries += 1;
  persistAttempt(attempt);
  if (attempt.tries > 5) {
    cancelAttempt(attempt.userId);
    await message.reply('Too many tries. Run `/link` to start again.').catch(() => null);
    return true;
  }

  const kobaId = match[1].toUpperCase();
  const taken = getLinkByKobaId(attempt.guildId, kobaId);
  if (taken && taken.user_id !== attempt.userId) {
    await message.reply('That KOBAid is already linked to another Discord account.').catch(() => null);
    return true;
  }

  const result = await verifyKobaId(kobaId);
  if (!result.ok) {
    await message.reply(result.reason).catch(() => null);
    return true;
  }
  // A KOBAid is not a password, so it alone must not attach a profile to this Discord account. The
  // profile has to be signed in with this Discord on the site, which is the proof of ownership.
  const owners = Array.isArray(result.profile.discordIds) ? result.profile.discordIds.map(String) : [];
  if (!owners.includes(String(attempt.userId))) {
    await message
      .reply(
        owners.length > 0
          ? 'That KOBAid belongs to a profile signed in with a different Discord account. Use your own KOBAid.'
          : `Link this Discord account to your KOBA profile first: sign in on ${env.site.url.replace(/^https?:\/\//, '')}, choose **Link Discord** in your profile, then send your KOBAid here again.`,
      )
      .catch(() => null);
    return true;
  }

  const region = attempt.region || result.profile.region || null;
  upsertLink({
    guildId: attempt.guildId,
    userId: attempt.userId,
    platform: attempt.platform,
    gamertag: attempt.gamertag,
    kobaId,
    region,
    console: attempt.console,
  });
  cancelAttempt(attempt.userId);

  const fields = [
    { name: 'Platform', value: attempt.platform === 'playstation' ? `PlayStation${attempt.console ? ` (${attempt.console})` : ''}` : 'Xbox', inline: true },
    { name: 'Gamertag', value: attempt.gamertag, inline: true },
    ...(region ? [{ name: 'Region', value: region, inline: true }] : []),
    { name: 'KOBA profile', value: result.profile.displayName || result.profile.username || 'Verified', inline: true },
  ];
  await message.reply({
    embeds: [
      buildEmbed({ title: 'Account linked', color: COLORS.success, fields, footer: 'Killfeed attribution and playtime rewards are now active' }),
    ],
  }).catch(() => null);
  return true;
}

export const serverLabel = (serverId) => cleanServerLabel(getServer(serverId)?.label, 'the server');
