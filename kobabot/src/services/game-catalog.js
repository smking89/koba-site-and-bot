import { keywordSearch } from '../utils/keyword-search.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * The item catalog KOBAbot works with, and what it takes to hand an item to a player.
 *
 * KOBAbot supports Rust Console. Rust PC is kept only because it shares the Rust catalog. The list holds each item's
 * name, id, stack size and picture, and a shop is built from it.
 */

export const GAMES = Object.freeze({
  'rust-console': { label: 'Rust Console', catalog: 'rust', platform: 'console', protocol: 'webrcon', giveItem: 'inventory.giveto "{user}" "{item}" {quantity}' },
  'rust-pc': { label: 'Rust (PC)', catalog: 'rust', platform: 'pc', protocol: 'webrcon', giveItem: 'inventory.giveto "{user}" "{item}" {quantity}' },
});

/** KOBAbot supports Rust Console Edition (RCE) only. Rust PC above is only the shared catalog; any stored game reads as Rust Console. */
export const SUPPORTED_GAMES = Object.freeze(['rust-console']);
export const GAME_IDS = SUPPORTED_GAMES;
export const isRustGame = (game) => game === 'rust-console' || game === 'rust-pc';
export const gameLabel = (game) => GAMES[game]?.label ?? 'Game';
export const normalizeGame = (game) => (SUPPORTED_GAMES.includes(game) ? game : 'rust-console');

const cache = new Map();

/** Several different items share one display name (seven "Sunglasses"). Tell them apart by id so none looks like a duplicate. */
function disambiguate(items) {
  const count = new Map();
  for (const item of items) count.set(item.name.trim().toLowerCase(), (count.get(item.name.trim().toLowerCase()) || 0) + 1);
  for (const item of items) {
    if ((count.get(item.name.trim().toLowerCase()) || 0) < 2) continue;
    item.name = `${item.name} (${String(item.id).split(':').pop().replace(/_+/g, ' ')})`;
    item.nameLower = item.name.toLowerCase();
  }
  return items;
}

/**
 * The shared `catalog.json` at the repository root, used when no dump has been
 * installed in `src/data/catalog/`. It carries one Rust list for both entries above,
 * so a fresh clone has a working catalogue with no untracked data file.
 */
function sharedCatalog() {
  const raw = JSON.parse(readFileSync(fileURLToPath(new URL('../../../catalog.json', import.meta.url)), 'utf8'));
  const labels = new Map((raw.categories ?? []).map((entry) => [String(entry.id ?? '').toLowerCase(), String(entry.label ?? entry.id ?? '')]));
  return {
    game: 'rust',
    label: 'Rust',
    note: raw._meta?.note ?? null,
    items: (raw.items ?? []).map((item) => ({
      id: String(item.shortname),
      name: String(item.name),
      category: labels.get(String(item.category ?? '').toLowerCase()) || 'Misc',
      platforms: ['console', 'pc'],
      stack: item.stack,
      image: item.image,
    })),
  };
}

function load(catalogId) {
  if (cache.has(catalogId)) return cache.get(catalogId);
  let raw;
  try {
    raw = JSON.parse(readFileSync(fileURLToPath(new URL(`../data/catalog/${catalogId}.json`, import.meta.url)), 'utf8'));
  } catch {
    if (catalogId !== 'rust') throw new Error(`No catalogue for ${catalogId}`);
    raw = sharedCatalog();
  }
  const items = (raw.items ?? []).map((item) => ({
    id: String(item.id),
    name: String(item.name),
    category: String(item.category || 'Misc'),
    platforms: Array.isArray(item.platforms) ? item.platforms : ['pc'],
    stack: Math.max(1, Number(item.stack) || 1),
    image: typeof item.image === 'string' && item.image.trim() ? item.image.trim() : null,
    nameLower: String(item.name).toLowerCase(),
    idLower: String(item.id).toLowerCase(),
  }));
  disambiguate(items);
  const byId = new Map(items.map((item) => [item.idLower, item]));
  const result = { meta: { game: raw.game, label: raw.label, count: items.length, note: raw.note ?? null }, items, byId };
  cache.set(catalogId, result);
  return result;
}

/** All items a server of this game can be sold (console Rust leaves out PC-only items). */
export function gameItems(game) {
  const spec = GAMES[normalizeGame(game)];
  return load(spec.catalog).items.filter((item) => item.platforms.includes(spec.platform));
}

export function findGameItem(game, query) {
  const spec = GAMES[normalizeGame(game)];
  const catalog = load(spec.catalog);
  const key = String(query ?? '').trim().toLowerCase();
  if (!key) return null;
  const hit = catalog.byId.get(key) ?? catalog.items.find((item) => item.nameLower === key) ?? null;
  return hit && hit.platforms.includes(spec.platform) ? hit : null;
}

export function searchGameItems(game, query, { limit = 25, category = '' } = {}) {
  const key = String(query ?? '').trim().toLowerCase();
  const pool = gameItems(game).filter((item) => !category || item.category === category);
  if (!key) return pool.slice(0, limit);
  const scored = [];
  for (const item of pool) {
    const at = item.nameLower.indexOf(key);
    const idAt = item.idLower.indexOf(key);
    if (at < 0 && idAt < 0) continue;
    scored.push({ item, score: at === 0 ? 0 : at > 0 ? 1 : 2 });
  }
  if (scored.length === 0) return keywordSearch(pool, query, (item) => [item.name, item.id, item.category], { limit });
  return scored.sort((a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name)).slice(0, limit).map((entry) => entry.item);
}

export const gameCategories = (game) => [...new Set(gameItems(game).map((item) => item.category))].sort();

/** The command that gives an item in this game, or null when the game has none. */
export function buildGiveCommand(game, { user, item, quantity }) {
  const template = GAMES[normalizeGame(game)].giveItem;
  if (!template) return null;
  return template.replaceAll('{user}', String(user)).replaceAll('{item}', String(item)).replaceAll('{quantity}', String(Math.max(1, Math.trunc(Number(quantity) || 1))));
}

/** A check that every item in the catalog has what a shop needs. Used by `npm run audit-catalog`. */
export function auditCatalogs() {
  const out = [];
  for (const [game, spec] of Object.entries(GAMES)) {
    const items = gameItems(game);
    const ids = new Set();
    const problems = [];
    for (const item of items) {
      if (ids.has(item.idLower)) problems.push(`duplicate id ${item.id}`);
      ids.add(item.idLower);
      if (!item.name.trim()) problems.push(`no name for ${item.id}`);
      if (!/^[A-Za-z0-9_.:\-/ ]{1,100}$/.test(item.id)) problems.push(`odd id ${item.id}`);
    }
    out.push({ game, label: spec.label, items: items.length, withImage: items.filter((i) => i.image).length, canGive: Boolean(spec.giveItem), problems });
  }
  return out;
}
