import { env } from '../config/env.js';

/**
 * KOBAbot is invite-only while the business launch is private. The official
 * guild and the configured development guild are the only places it may run.
 * Set KOBABOT_PRIVATE=false to deliberately open it again.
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
  'KOBAbot is private right now. It only runs in the official KOBA Discord server.';
