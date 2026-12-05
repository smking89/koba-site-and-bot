import { REST, Routes } from 'discord.js';
import { assertRuntimeEnv, env } from '../src/config/env.js';
import { privateGuildIds } from '../src/core/private.js';
import { initDatabase, closeDatabase } from '../src/db/index.js';
import { loadRegistry } from '../src/core/loader.js';
import { logger } from '../src/core/logger.js';

/**
 * Registers the command tree. Private mode registers to the official and dev
 * servers only. Otherwise DISCORD_DEV_GUILD_ID gets an instant update when set,
 * and without it the commands are registered globally. `--global` forces the
 * global registration even when DISCORD_DEV_GUILD_ID is set, and clears the
 * guild copies so nothing shows up twice.
 */
async function main() {
  assertRuntimeEnv();
  initDatabase();

  const forceGlobal = process.argv.includes('--global');
  const { payloads } = await loadRegistry();
  const rest = new REST({ version: '10' }).setToken(env.discord.token);

  const guilds = env.runtime.privateMode
    ? privateGuildIds()
    : forceGlobal
      ? []
      : [env.discord.devGuildId].filter(Boolean);

  for (const guildId of new Set(guilds)) {
    await rest.put(Routes.applicationGuildCommands(env.discord.clientId, guildId), { body: payloads });
    logger.info(`Registered ${payloads.length} commands to ${env.runtime.privateMode ? 'private' : 'dev'} guild ${guildId}.`);
  }

  if (env.runtime.privateMode) {
    await rest.put(Routes.applicationCommands(env.discord.clientId), { body: [] });
    logger.info('Private mode: cleared global commands.');
  } else if (guilds.length === 0) {
    await rest.put(Routes.applicationCommands(env.discord.clientId), { body: payloads });
    logger.info(`Registered ${payloads.length} global commands. Propagation can take up to one hour.`);
    // Guild copies from an earlier private-mode or dev-guild deploy would show up
    // twice next to the global ones, so they are cleared here.
    const stale = [env.discord.devGuildId, env.discord.officialGuildId].filter(Boolean);
    for (const guildId of new Set(stale)) {
      await rest
        .put(Routes.applicationGuildCommands(env.discord.clientId, guildId), { body: [] })
        .catch((error) => logger.warn(`Could not clear old commands in ${guildId}: ${error.message}`));
    }
  }

  closeDatabase();
}

main().catch((error) => {
  logger.error('Command deployment failed', error);
  process.exitCode = 1;
});
