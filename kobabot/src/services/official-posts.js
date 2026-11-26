import { ensureLinksEmbed } from './links-embed.js';
import { isOfficialGuild, restoreOfficialUpdates } from './official-updates.js';

/**
 * Posts that only the official guild has: the KOBA links embed and the updates feed. They used to be posted only when the bot
 * started, so replacing the layout (which deletes their channels) left them missing. Runs after a template is applied and from
 * /deploy-panels. Safe to repeat: whatever is already there is kept.
 */
export async function deployOfficialPosts(client, guild) {
  const result = { posted: [], missing: [], errors: [] };
  if (!client || !isOfficialGuild(guild)) return result;

  const links = await ensureLinksEmbed(client);
  if (links.status === 'posted') result.posted.push(`KOBA links → <#${links.channelId}>`);
  else if (links.status === 'missing') result.missing.push('KOBA links: there is no `koba-links` channel');
  else if (links.status === 'error') result.errors.push(`KOBA links: ${links.error}`);

  try {
    const updates = await restoreOfficialUpdates(client, guild);
    if (updates.posted) result.posted.push(`KOBA updates (${updates.posted}) → <#${updates.channelId}>`);
  } catch (error) {
    result.errors.push(`KOBA updates: ${error.message}`);
  }
  return result;
}
