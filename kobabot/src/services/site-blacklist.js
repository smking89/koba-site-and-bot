import { MessageFlags } from 'discord.js';
import { env } from '../config/env.js';
import { createLogger } from '../core/logger.js';

const log = createLogger('blacklist');

/**
 * The KOBA blacklist, as far as Discord is concerned: servers and users KOBA staff have blocked on the website.
 * The site is asked every few minutes (with the same shared secret as plan sync). If the site cannot be reached the last list is
 * kept, so a short outage never lets a blocked server back in or locks everyone out.
 */
let guilds = new Set();
let users = new Set();
let loadedAt = 0;

export const isBlockedGuild = (id) => guilds.has(String(id));
export const isBlockedUser = (id) => users.has(String(id));
export const blacklistState = () => ({ guilds: guilds.size, users: users.size, loadedAt });
export function setBlacklistForTests({ guilds: g = [], users: u = [] } = {}) { guilds = new Set(g.map(String)); users = new Set(u.map(String)); loadedAt = Date.now(); }

export const BLOCKED_MESSAGE = 'KOBAbot is not available to this account.';

/** Leaves every blocked server the bot is in. Returns how many it left. */
export async function leaveBlockedGuilds(client) {
  let left = 0;
  for (const guild of client?.guilds?.cache?.values?.() ?? []) {
    if (!isBlockedGuild(guild.id)) continue;
    log.warn(`Leaving blacklisted server ${guild.name} (${guild.id}).`);
    await guild.leave().then(() => { left += 1; }).catch((error) => log.warn(`Could not leave ${guild.id}: ${error.message}`));
  }
  return left;
}

export async function syncBlacklist({ client = null, fetchImpl = fetch, secret = env.site.botApiSecret, apiUrl = env.site.apiUrl } = {}) {
  if (!secret) return { ok: false, reason: 'not-configured' };
  const response = await fetchImpl(`${apiUrl}/api/internal/blacklist`, { headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10_000) });
  if (response.status === 404) { log.debug('The site has no blacklist endpoint.'); return { ok: false, reason: 'site-404' }; }
  if (!response.ok) { log.warn(`The site answered ${response.status} for the blacklist.`); return { ok: false, reason: `site-${response.status}` }; }
  const body = await response.json().catch(() => null);
  if (!body?.ok || !Array.isArray(body.guilds) || !Array.isArray(body.users)) return { ok: false, reason: 'bad-body' };
  guilds = new Set(body.guilds.map(String)); users = new Set(body.users.map(String)); loadedAt = Date.now();
  const left = client ? await leaveBlockedGuilds(client) : 0;
  return { ok: true, guilds: guilds.size, users: users.size, left };
}

export function startBlacklistLoop({ client = null, intervalMs = 3 * 60_000 } = {}) {
  const run = () => syncBlacklist({ client }).catch((error) => log.warn('Blacklist sync failed', error));
  const first = setTimeout(run, 15_000);
  const timer = setInterval(run, intervalMs);
  first.unref?.(); timer.unref?.();
  return () => { clearTimeout(first); clearInterval(timer); };
}

/** Answers a blocked user once and says whether the interaction was handled. */
export async function refuseIfBlocked(interaction) {
  if (!isBlockedUser(interaction.user?.id) && !(interaction.guildId && isBlockedGuild(interaction.guildId))) return false;
  if (!interaction.isAutocomplete?.()) await interaction.reply?.({ content: BLOCKED_MESSAGE, flags: MessageFlags.Ephemeral }).catch(() => null);
  else await interaction.respond?.([]).catch(() => null);
  return true;
}
