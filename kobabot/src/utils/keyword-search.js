/**
 * Keyword search for shop products and catalog items.
 *
 * "ak", "riffle", "assault rifel" and "ak47 ammo" all find what a player means:
 * the query is split into keywords, every keyword may match a word of the name,
 * shortname, category or id as a prefix, a known alias, or a near spelling.
 * Items that match every keyword rank first; items that match only some come after.
 */

/** Words players use for the same thing. Each group is interchangeable. */
const SYNONYMS = [
  ['ak', 'ak47', 'ak-47', 'kalashnikov', 'assault', 'rifle.ak'],
  ['rifle', 'riffle', 'rifel', 'rifl', 'gun', 'weapon', 'rifles'],
  ['lr', 'lr300', 'lr-300'],
  ['mp5', 'mp5a4', 'smg'],
  ['thompson', 'tommy'],
  ['pistol', 'handgun', 'pistols', 'revolver'],
  ['shotgun', 'shotty', 'pump', 'spas'],
  ['sniper', 'bolt', 'l96', 'm39'],
  ['ammo', 'ammunition', 'bullets', 'rounds', 'bullet'],
  ['armor', 'armour', 'armors', 'vest', 'plate'],
  ['med', 'medkit', 'medical', 'syringe', 'heal', 'bandage'],
  ['explosive', 'explosives', 'c4', 'rocket', 'grenade', 'boom'],
  ['tool', 'tools', 'pickaxe', 'hatchet', 'axe'],
  ['skin', 'skins', 'cosmetic'],
  ['kit', 'kits', 'bundle', 'pack'],
  ['vip', 'premium', 'rank'],
  ['coin', 'coins', 'currency', 'money'],
];

const GROUP_OF = new Map();
SYNONYMS.forEach((group, index) => group.forEach((word) => GROUP_OF.set(word, index)));

const tokens = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replaceAll(/[._\-/:]+/g, ' ')
    .replaceAll(/([a-z])(\d)/g, '$1 $2')
    .replaceAll(/(\d)([a-z])/g, '$1 $2')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** Edit distance counting a swap of two neighbouring letters as one edit; gives up past `max`. */
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = [];
  for (let i = 0; i <= a.length; i += 1) {
    rows.push([i]);
  }
  for (let j = 1; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

/** How well one query word matches one word of an item: 0 none, up to 4 exact. */
function wordScore(word, candidate) {
  if (word === candidate) return 4;
  if (candidate.startsWith(word) && word.length >= 2) return 3;
  const group = GROUP_OF.get(word);
  if (group !== undefined && GROUP_OF.get(candidate) === group) return 3;
  if (word.length >= 3 && candidate.includes(word)) return 2;
  const allowed = word.length >= 7 ? 2 : word.length >= 4 ? 1 : 0;
  if (allowed && distance(word, candidate, allowed) <= allowed) return 1.5;
  if (allowed && candidate.length > word.length && distance(word, candidate.slice(0, word.length), allowed) <= allowed) return 1;
  return 0;
}

/** Score for one item; 0 means it does not match at all. */
export function keywordScore(query, fields) {
  const words = tokens(query);
  if (words.length === 0) return 0;
  const candidates = [];
  fields.forEach((field, weight) => {
    for (const word of tokens(field)) candidates.push({ word, weight: fields.length - weight });
  });
  if (candidates.length === 0) return 0;

  let total = 0;
  let matched = 0;
  for (const word of words) {
    let best = 0;
    for (const candidate of candidates) {
      const score = wordScore(word, candidate.word) * (1 + candidate.weight / 10);
      if (score > best) best = score;
    }
    if (best > 0) matched += 1;
    total += best;
  }
  if (matched === 0) return 0;
  // Matching every keyword always outranks matching only some of them.
  return total + (matched === words.length ? 100 : 0) + matched * 5;
}

/**
 * Ranks `items` for `query`. `fieldsOf(item)` lists the texts to search, most important first.
 * Returns the best matches first, never more than `limit`.
 */
export function keywordSearch(items, query, fieldsOf, { limit = Infinity } = {}) {
  const scored = [];
  for (const item of items) {
    const score = keywordScore(query, fieldsOf(item));
    if (score > 0) scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((entry) => entry.item);
}
