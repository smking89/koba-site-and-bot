import { ChannelType } from 'discord.js';
import { COMMUNITY_CATEGORY } from '../config/server-templates.js';
import { createLogger } from '../core/logger.js';
import { deployTemplatePanels } from './panel-deploy.js';
import { normalizeStructureName } from './template-builder.js';
import { isOfficialGuild } from './official-updates.js';

const log = createLogger('official-layout');
const keyOf = normalizeStructureName;

// Old sections that now live inside the single Community category.
const MERGE_INTO_COMMUNITY = ['koba-network', 'koba-rivals'].map(keyOf);

/**
 * Brings the live official guild in line with the layout without a wipe:
 * channels of the old KOBA network / rivals categories move into one
 * Community category, then those categories are deleted once empty. Also
 * removes empty duplicate categories. A category that still holds channels is
 * never deleted. Finally the link and wars panels are posted (idempotent).
 */
export async function syncOfficialLayout(guild) {
  if (!isOfficialGuild(guild)) return null;
  const channels = await guild.channels.fetch();
  const pool = [...channels.values()];
  const categories = pool.filter((channel) => channel.type === ChannelType.GuildCategory);
  const result = { moved: 0, removed: 0, errors: [] };

  const oldOnes = categories.filter((category) => MERGE_INTO_COMMUNITY.some((name) => keyOf(category.name).endsWith(name)));
  let community = categories.find((category) => keyOf(category.name) === keyOf(COMMUNITY_CATEGORY) || keyOf(category.name) === 'community');
  if (!community && oldOnes.length) {
    community = await guild.channels.create({ name: COMMUNITY_CATEGORY, type: ChannelType.GuildCategory, reason: 'KOBA layout: merge network and rivals into Community' });
  }

  for (const old of oldOnes) {
    for (const child of pool.filter((channel) => channel.parentId === old.id)) {
      try {
        await child.setParent(community.id, { lockPermissions: false, reason: 'KOBA layout: merge into Community' });
        result.moved += 1;
      } catch (error) {
        result.errors.push(`move ${child.name}: ${error.message}`);
      }
    }
  }

  // Empty old categories and empty duplicates (same name twice) go away. Non-empty ones are left alone.
  const fresh = [...(await guild.channels.fetch()).values()];
  const seen = new Set();
  for (const category of fresh.filter((channel) => channel.type === ChannelType.GuildCategory)) {
    const empty = !fresh.some((channel) => channel.parentId === category.id);
    const isOld = oldOnes.some((old) => old.id === category.id);
    const duplicate = seen.has(keyOf(category.name));
    seen.add(keyOf(category.name));
    if (empty && (isOld || duplicate)) {
      try {
        await category.delete('KOBA layout: remove old or duplicate category');
        result.removed += 1;
      } catch (error) {
        result.errors.push(`delete ${category.name}: ${error.message}`);
      }
    }
  }

  const panels = await deployTemplatePanels({
    guild,
    template: { panels: [{ type: 'link', channelName: 'link-account' }, { type: 'wars', channelName: 'wars' }] },
  });
  result.errors.push(...panels.errors);
  if (result.moved || result.removed || panels.posted) log.info(`Official layout: moved ${result.moved}, removed ${result.removed}, panels posted ${panels.posted}.`);
  if (result.errors.length) log.warn(`Official layout issues: ${result.errors.slice(0, 5).join('; ')}`);
  return result;
}
