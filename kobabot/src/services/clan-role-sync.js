import { getGuildSettings } from '../db/repositories/guilds.js';
import { getRankRole, listRankRoles, setRankRole } from '../db/repositories/clan-ranks.js';
import { clanRank } from './clan-service.js';
import { createLogger } from '../core/logger.js';

const log = createLogger('clan-roles');

function roleName(team, rank) {
  return `${team.tag} · ${rank.label}`.slice(0, 100);
}

async function ensureRankRole(guild, team, rank) {
  const name = roleName(team, rank);
  let roleId = getRankRole(team.id, rank.position);
  let role = roleId ? await guild.roles.fetch(roleId).catch(() => null) : null;
  if (role) return role;

  role =
    guild.roles.cache.find((entry) => entry.name === name && !entry.managed) ??
    (await guild.roles
      .create({
        name,
        color: team.color ?? undefined,
        reason: `KOBAbot clan rank: ${team.name}`,
      })
      .catch((error) => {
        log.warn(`Could not create rank role ${name} in ${guild.id}`, error);
        return null;
      }));
  if (role) setRankRole(team.id, rank.position, role.id);
  return role;
}

/**
 * Best-effort optional Discord role sync. A missing Manage Roles permission only
 * logs a warning; the clan rank itself still changes in the database.
 */
export async function syncMemberRankRole({ guild, team, userId, position }) {
  try {
    const settings = getGuildSettings(guild.id);
    if (!settings.clan.syncDiscordRoles || !guild?.roles || !team) return;
    const rank = clanRank(guild.id, position, team.id, settings);
    if (!rank) return;
    const role = await ensureRankRole(guild, team, rank);
    if (!role) return;

    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) return;

    const stale = listRankRoles(team.id)
      .filter((entry) => Number(entry.rank_position) !== rank.position && member.roles.cache.has(entry.role_id))
      .map((entry) => entry.role_id);
    if (stale.length) await member.roles.remove(stale, `Clan rank: ${rank.label}`).catch(() => null);
    if (!member.roles.cache.has(role.id)) await member.roles.add(role.id, `Clan rank: ${rank.label}`).catch(() => null);
  } catch (error) {
    log.warn(`Clan role sync failed for ${team?.id ?? 'unknown team'}`, error);
  }
}
