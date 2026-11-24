import { REST, Routes } from 'discord.js';
import { assertRuntimeEnv, env } from '../src/config/env.js';
import { initDatabase, closeDatabase } from '../src/db/index.js';
import { loadRegistry } from '../src/core/loader.js';
import { logger } from '../src/core/logger.js';

/**
 * Registers the command tree. Uses DISCORD_DEV_GUILD_ID for instant updates when
 * present, otherwise registers globally.
 */
async function main() {
  assertRuntimeEnv();
  initDatabase();

  const { payloads } = await loadRegistry();
  const rest = new REST({ version: '10' }).setToken(env.discord.token);

  const privateGuild = env.runtime.privateMode
    ? env.discord.officialGuildId || env.discord.devGuildId
    : env.discord.devGuildId;

  if (env.runtime.privateMode) {
    await rest.put(Routes.applicationCommands(env.discord.clientId), { body: [] });
    logger.info('Private mode: cleared global commands.');
  }

  if (privateGuild) {
    await rest.put(Routes.applicationGuildCommands(env.discord.clientId, privateGuild), { body: payloads });
    logger.info(`Registered ${payloads.length} commands to ${env.runtime.privateMode ? 'private' : 'dev'} guild ${privateGuild}.`);
  } else if (!env.runtime.privateMode) {
    await rest.put(Routes.applicationCommands(env.discord.clientId), { body: payloads });
    logger.info(`Registered ${payloads.length} global commands. Propagation can take up to one hour.`);
  } else {
    throw new Error('KOBABOT_PRIVATE is enabled but neither OFFICIAL_GUILD_ID nor DISCORD_DEV_GUILD_ID is set.');
  }

  closeDatabase();
}

main().catch((error) => {
  logger.error('Command deployment failed', error);
  process.exitCode = 1;
});
