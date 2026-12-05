import { env } from '../config/env.js';

/**
 * KOBAbot is open to any server by default. Set KOBABOT_PRIVATE=true to run it
 * only in the official guild and the configured development guild.
 */
export function privateGuildIds() {
  return [env.discord.officialGuildId, env.discord.devGuildId].filter(Boolean);
}

export function isPrivateGuild(guildId) {
  if (!env.runtime.privateMode) return false;
  const id = String(guildId || '');
  return !id || !privateGuildIds().includes(id);
}

export const PRIVATE_GUILD_MESSAGE =
  'KOBAbot is running in private mode. It only works in the official KOBA Discord server.';
