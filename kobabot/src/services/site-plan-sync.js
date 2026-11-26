import { env } from '../config/env.js';
import { createLogger } from '../core/logger.js';
import { getDb } from '../db/index.js';
import { getGuild, setGuildExtraServers, setGuildPlan } from '../db/repositories/guilds.js';
import { releaseSiteMembership, syncSiteMembership } from '../db/repositories/memberships.js';
import { normalizePlanId } from '../config/plans.js';

const log = createLogger('plan-sync');
const RANK = { basic: 0, pro: 1, max: 2 };
// A server that gave its seat up must not be upgraded again by the next poll,
// whatever wording the seat action used.
const RELEASED_SEAT_SOURCES = new Set(['detached', 'transferred', 'seat-released']);

/**
 * Keeps each Discord server's plan the same as the KOBA business account it is
 * linked to on the website (linked with /site-link). The site is asked for the
 * plan; a paid plan bought another way is never lowered by it.
 */
export function decidePlan(guild, sitePlan) {
  const site = normalizePlanId(sitePlan);
  const current = normalizePlanId(guild?.plan);
  const source = guild?.plan_source ?? null;
  if (site === current && source === 'site') return null;
  // A plan bought elsewhere, an active trial or one an admin set by hand is only raised, never replaced by a lower site plan.
  const protectedSource = source === 'tip4serv' || source === 'trial' || source === 'manual';
  if (protectedSource && RANK[site] <= RANK[current]) return null;
  if (site === current && source !== null && source !== 'manual') return null;
  if (site === current && source === 'manual') return null;
  return site;
}

export async function syncGuildPlan(guildId, { fetchImpl = fetch, client = null } = {}) {
  if (!env.site.botApiSecret) return { ok: false, reason: 'not-configured' };
  // Telling the site who owns the server lets it connect the server to that person's KOBA account
  // by itself, so nobody has to run a command or paste a code.
  const discordGuild = client?.guilds?.cache?.get(guildId);
  const query = new URLSearchParams();
  if (discordGuild?.ownerId) query.set('owner', discordGuild.ownerId);
  if (discordGuild?.name) query.set('name', discordGuild.name);
  const response = await fetchImpl(`${env.site.apiUrl}/api/internal/guild-plan/${encodeURIComponent(guildId)}?${query}`, {
    headers: { Authorization: `Bearer ${env.site.botApiSecret}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    log.warn(`The site answered ${response.status} when asked about guild ${guildId}.`);
    return { ok: false, reason: `site-${response.status}` };
  }
  const body = await response.json().catch(() => null);
  if (!body?.ok) return { ok: true, linked: false };
  if (!body.linked) {
    if (body.disconnected) {
      // A dashboard disconnect removes the site's entitlement for this server.
      // Keep plans bought or set elsewhere untouched; only downgrade plans that
      // came from this site (including its trial).
      const guild = getGuild(guildId);
      if (guild && (guild.plan_source === 'site' || guild.plan_source === 'site-trial')) {
        setGuildPlan(guildId, 'basic', { expiresAt: null, source: 'site' });
        if (Number(guild.extra_servers ?? 0) !== 0) setGuildExtraServers(guildId, 0);
        log.info(`Guild ${guildId} was disconnected from its KOBA account and is back on Basic.`);
        return { ok: true, linked: false, disconnected: true, changed: true };
      }
    }
    return { ok: true, linked: false };
  }
  if (body.auto) log.info(`Guild ${guildId} was connected to its owner's KOBA account automatically.`);
  const guild = getGuild(guildId);
  // A server released from the seat list on purpose stays on Basic until it is
  // attached again; the site must not re-apply the plan behind the owner's back.
  if (RELEASED_SEAT_SOURCES.has(String(guild?.plan_source ?? '')) && normalizePlanId(body.plan) !== 'basic') {
    if (Number(guild?.extra_servers ?? 0) !== 0) setGuildExtraServers(guildId, 0);
    return { ok: true, linked: true, plan: 'basic', changed: false, detached: true, extraServers: 0 };
  }
  const next = decidePlan(guild, body.plan);
  // A trial on the site is capped at 1 Discord server and 1 game server, the same as a trial started in Discord.
  const source = body.trial ? 'site-trial' : 'site';
  // The site is the billing source of truth for its plans, so carry its period
  // end through. Without this a cancelled or lapsed subscription would stay
  // active in the bot until someone manually changed it.
  const expiresAt = Number(body.planExpiresAt) || null;
  if (next) {
    setGuildPlan(guildId, next, { expiresAt, source });
    log.info(`Guild ${guildId} is now on the ${next} plan (from its linked KOBA account).`);
  } else if (guild?.plan_source === 'site' || guild?.plan_source === 'site-trial') {
    // Refresh the expiry even when the tier has not changed (for example a
    // renewal or a trial that is still running).
    setGuildPlan(guildId, normalizePlanId(guild.plan), { expiresAt, source });
  }
  // Extra servers only count on a paid plan that is not a trial.
  const paid = normalizePlanId(body.plan) !== 'basic' && !body.trial;
  const extra = paid ? Math.max(0, Number(body.extraServers) || 0) : 0;
  if (Number(guild?.extra_servers ?? 0) !== extra) setGuildExtraServers(guildId, extra);
  // The plan's included Discord seats live on the buyer's membership so `/plan`
  // works without a purchase step. Extra servers are game servers only.
  const seatOwner = String(body.ownerDiscordId || '').trim();
  if (seatOwner) {
    try {
      if (paid) {
        syncSiteMembership({
          userId: seatOwner,
          tier: body.plan,
          expiresAt: Number(body.planExpiresAt) || null,
          grantedBy: 'site',
        });
      } else {
        releaseSiteMembership(seatOwner);
      }
    } catch (error) {
      log.warn(`Could not sync Discord seats for ${seatOwner}`, error);
    }
  }
  return { ok: true, linked: true, plan: next ?? normalizePlanId(guild?.plan), changed: Boolean(next), extraServers: extra };
}

export async function syncAllGuildPlans(options = {}) {
  const ids = getDb().prepare('SELECT id FROM guilds').all().map((row) => row.id);
  let changed = 0;
  for (const id of ids) {
    try {
      const result = await syncGuildPlan(id, options);
      if (result.changed) changed += 1;
    } catch (error) {
      log.warn(`Plan sync failed for ${id}`, error);
    }
  }
  return changed;
}

const SNOWFLAKE = /^\d{15,25}$/;

/**
 * Gives the Founder role in the official KOBA Discord to every founder lifetime owner the site lists, and takes it
 * back from anyone no longer listed (a refunded lifetime). Does nothing until FOUNDER_ROLE_ID and OFFICIAL_GUILD_ID are set.
 */
export async function syncFounderRoles({ client = null, fetchImpl = fetch } = {}) {
  const roleId = env.discord.founderRoleId;
  const guildId = env.discord.officialGuildId;
  if (!roleId || !guildId || !env.site.botApiSecret) return { ok: false, reason: 'not-configured' };
  const guild = client?.guilds?.cache?.get(guildId);
  if (!guild) return { ok: false, reason: 'no-guild' };
  const role = guild.roles?.cache?.get(roleId);
  if (!role) return { ok: false, reason: 'no-role' };
  const response = await fetchImpl(`${env.site.apiUrl}/api/internal/founders`, {
    headers: { Authorization: `Bearer ${env.site.botApiSecret}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return { ok: false, reason: `site-${response.status}` };
  const body = await response.json().catch(() => null);
  if (!body?.ok || !Array.isArray(body.discordIds)) return { ok: false, reason: 'bad-answer' };
  const founders = new Set(body.discordIds.map(String).filter((id) => SNOWFLAKE.test(id)));
  let added = 0;
  let removed = 0;
  for (const id of founders) {
    const member = await guild.members.fetch(id).catch(() => null);
    if (!member || member.roles.cache.has(roleId)) continue;
    await member.roles.add(roleId, 'KOBA founder lifetime').then(() => { added += 1; }).catch((error) => log.warn(`Could not give the Founder role to ${id}`, error));
  }
  for (const member of role.members?.values?.() ?? []) {
    if (founders.has(member.id)) continue;
    await member.roles.remove(roleId, 'No longer a KOBA founder').then(() => { removed += 1; }).catch((error) => log.warn(`Could not take the Founder role from ${member.id}`, error));
  }
  if (added || removed) log.info(`Founder roles: ${added} given, ${removed} taken back.`);
  return { ok: true, added, removed };
}

export function startPlanSyncLoop({ client = null, intervalMs = 3 * 60_000 } = {}) {
  const run = () =>
    syncAllGuildPlans({ client })
      .catch((error) => log.warn('Plan sync failed', error))
      .then(() => syncFounderRoles({ client }))
      .catch((error) => log.warn('Founder role sync failed', error));
  const first = setTimeout(run, 20_000);
  const timer = setInterval(run, intervalMs);
  first.unref?.();
  timer.unref?.();
  return () => { clearTimeout(first); clearInterval(timer); };
}
