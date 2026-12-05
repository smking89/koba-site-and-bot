import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * The tracked item catalogue at the repository root (`catalog.json`).
 *
 * It is the one list of Rust items the project ships: 1,203 entries with a display
 * name, a shortname (the id the game's give command takes), a category, a stack size
 * and a local icon under `public/assets/items/`. The bot's shop and the site's item
 * pages both build from it, so the mapping from its shape to each caller's shape
 * lives here instead of being repeated.
 *
 * `kobabot/src/data/rust-items.json` is a different thing: an optional owner-supplied
 * dump (untracked, see README) that a self-hoster can drop in to add their own items.
 */

const SHARED_PATH = fileURLToPath(new URL('../../../catalog.json', import.meta.url));

let shared = null;

/**
 * @typedef {{ name: string, shortname: string, category: string, categoryId: string, stack: number, image: string | null, wear: boolean }} SharedItem
 */

/** Every item in the tracked catalogue, in file order. Reads the file once. */
export function sharedItems() {
  if (shared) return shared;

  const raw = JSON.parse(readFileSync(SHARED_PATH, 'utf8'));
  const labels = new Map(
    (raw.categories ?? []).map((entry) => [String(entry.id ?? '').toLowerCase(), String(entry.label ?? entry.id ?? '')]),
  );

  const items = (raw.items ?? [])
    .map((item) => {
      const name = String(item.name ?? '').trim();
      const shortname = String(item.shortname ?? '').trim();
      if (!name || !shortname) return null;
      const categoryId = String(item.category ?? '').trim().toLowerCase() || 'misc';
      return {
        name,
        shortname,
        category: labels.get(categoryId) || 'Misc',
        categoryId,
        stack: Math.max(1, Number.parseInt(String(item.stack ?? '1'), 10) || 1),
        image: typeof item.image === 'string' && item.image.trim() ? item.image.trim() : null,
        wear: item.wear === true,
      };
    })
    .filter(Boolean);

  shared = { meta: raw._meta ?? {}, categories: raw.categories ?? [], items };
  return shared;
}
