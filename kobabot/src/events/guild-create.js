import { ensureGuild } from '../db/repositories/guilds.js';
import { env } from '../config/env.js';
import { isPrivateGuild } from '../core/private.js';
import { createLogger } from '../core/logger.js';
import { isBlockedGuild } from '../services/site-blacklist.js';
import { buildEmbed } from '../ui/embeds.js';
import { COLORS } from '../config/constants.js';

const log = createLogger('events:guild');

/** Registers a guild on join and nudges the owner through install approval. */
export async function onGuildCreate(guild) {
  if (isBlockedGuild(guild.id)) {
    log.warn(`Leaving blacklisted guild ${guild.name} (${guild.id}).`);
    await guild.leave().catch((error) => log.warn(`Could not leave guild ${guild.id}: ${error.message}`));
    return;
  }
  if (isPrivateGuild(guild.id)) {
    log.warn(`Leaving private-mode guild ${guild.name} (${guild.id}).`);
    await guild.leave().catch((error) => log.warn(`Could not leave guild ${guild.id}: ${error.message}`));
    return;
  }

  ensureGuild({ id: guild.id, name: guild.name, icon: guild.icon });
  log.info(`Joined guild ${guild.name} (${guild.id}).`);

  if (!env.runtime.enforceGuildApproval) return;

  const owner = await guild.fetchOwner().catch(() => null);
  if (!owner) return;

  await owner
    .send({
      embeds: [
        buildEmbed({
          title: 'KOBAbot needs approval',
          description:
            'Thanks for adding KOBAbot! This server still needs to be approved before commands are unlocked.\n\n' +
            'An KOBAbot developer can approve it in the Developer Panel, or you can open a ticket in the official server.',
          color: COLORS.warning,
          footer: guild.name,
        }),
      ],
    })
    .catch(() => null);
}
