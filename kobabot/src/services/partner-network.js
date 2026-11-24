import { getDb } from '../db/index.js';
import { getGuild, getGuildSettings } from '../db/repositories/guilds.js';
import { listServers } from '../db/repositories/servers.js';

/**
 * Partner currency is one wallet shared by every server in a partner network,
 * so anything a player spends it on has to be able to reach every partner's
 * game servers too. These helpers answer "which guilds and servers share this
 * guild's currency?".
 */

/** The guild itself first, then every partner that shares its currency network. */
export function networkGuildIds(guildId) {
  const settings = getGuildSettings(guildId);
  const networkId = settings?.economy?.scope === 'partner' ? settings.economy.partnerNetworkId : null;
  if (!networkId) return [guildId];

  const ids = [guildId];
  const rows = getDb().prepare('SELECT id FROM guilds').all();
  for (const { id } of rows) {
    if (id === guildId) continue;
    const other = getGuildSettings(id);
    if (other?.economy?.scope === 'partner' && other.economy.partnerNetworkId === networkId) ids.push(id);
  }
  return ids;
}

/**
 * Game servers a player of this guild can use their coins on: this Discord's
 * own servers, then the partners'. Each entry says which Discord it belongs to.
 */
export function networkServers(guildId, { enabledOnly = false } = {}) {
  const out = [];
  for (const id of networkGuildIds(guildId)) {
    const own = id === guildId;
    const guildName = own ? null : getGuild(id)?.name ?? 'Partner server';
    for (const server of listServers(id)) {
      if (enabledOnly && !server.enabled) continue;
      out.push({ ...server, guildName, own, displayLabel: own ? server.label : `${guildName} · ${server.label}` });
    }
  }
  return out;
}

export function networkHasPartners(guildId) {
  return networkGuildIds(guildId).length > 1;
}
