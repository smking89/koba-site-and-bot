import { runtime } from '../core/runtime.js';
import { listServers } from '../db/repositories/servers.js';
import { allRustItems, getRustItem, searchRustItems } from './rust-items.js';
import { GAMES, normalizeGame } from './game-catalog.js';

/**
 * The item list a guild's shop is built from. It follows the game the guild's server runs.
 * KOBAbot is Rust Console only, so every shop uses the Rust Console list (with item ids and descriptions).
 * Every item comes back in the one shape the shop uses: { name, shortname, itemId, image, description, stackSize, category }.
 */

/** The game of the server a guild has connected (the first enabled one), or Rust Console when there is none yet. */
export function guildGame(guildId) {
  const live = runtime.rconManager?.connectionFor?.(guildId);
  if (live?.game) return live.game;
  const server = listServers(guildId).find((entry) => entry.enabled);
  return normalizeGame(server?.game);
}

export function shopCatalog(game) {
  const id = normalizeGame(game);
  return { game: id, label: GAMES[id].label, all: allRustItems, get: getRustItem, search: searchRustItems };
}
