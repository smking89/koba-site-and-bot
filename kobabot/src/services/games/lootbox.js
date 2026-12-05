import { ValidationError } from '../../core/errors.js';
import { rollInt } from '../../utils/random.js';

/**
 * Lucky Boxes: pick one of eight boxes, each with its own loot table, and open it.
 *
 * The boxes run from the steady Green Box to the all-or-nothing Angel Box. Weights are in thousandths and every table is
 * tuned to about a 3% house edge (the smoke test checks it). Box art is optional: an operator's
 * own images in assets/lootbox are used when present, and the box is drawn without them.
 */
export const LUCKY_BOXES = Object.freeze({
  green: {
    label: 'Green Box',
    colour: '#34c46a',
    blurb: 'Steady wins',
    table: [
      { key: 'empty', label: 'Empty box', multiplier: 0, weight: 44 },
      { key: 'prize1', label: 'Scrap', multiplier: 0.5, weight: 501 },
      { key: 'prize2', label: 'Supplies', multiplier: 1, weight: 211 },
      { key: 'prize3', label: 'Cache', multiplier: 1.5, weight: 127 },
      { key: 'prize4', label: 'Stash', multiplier: 2, weight: 89 },
      { key: 'prize5', label: 'Top prize', multiplier: 5, weight: 28 },
    ],
  },
  aqua: {
    label: 'Aqua Box',
    colour: '#22c7d6',
    blurb: 'Small wins, up to 10x',
    table: [
      { key: 'empty', label: 'Empty box', multiplier: 0, weight: 250 },
      { key: 'prize1', label: 'Scrap', multiplier: 0.5, weight: 390 },
      { key: 'prize2', label: 'Supplies', multiplier: 1, weight: 195 },
      { key: 'prize3', label: 'Cache', multiplier: 2, weight: 97 },
      { key: 'prize4', label: 'Stash', multiplier: 4, weight: 49 },
      { key: 'prize5', label: 'Top prize', multiplier: 10, weight: 19 },
    ],
  },
  gold: {
    label: 'Gold Box',
    colour: '#e0b400',
    blurb: 'Up to 20x',
    table: [
      { key: 'empty', label: 'Empty box', multiplier: 0, weight: 156 },
      { key: 'prize1', label: 'Scrap', multiplier: 0.5, weight: 485 },
      { key: 'prize2', label: 'Supplies', multiplier: 1, weight: 219 },
      { key: 'prize3', label: 'Cache', multiplier: 2, weight: 99 },
      { key: 'prize4', label: 'Stash', multiplier: 5, weight: 34 },
      { key: 'prize5', label: 'Top prize', multiplier: 20, weight: 7 },
    ],
  },
  red: {
    label: 'Red Box',
    colour: '#f80801',
    blurb: 'Up to 50x',
    table: [
      { key: 'empty', label: 'Empty box', multiplier: 0, weight: 386 },
      { key: 'prize1', label: 'Scrap', multiplier: 0.5, weight: 358 },
      { key: 'prize2', label: 'Supplies', multiplier: 1, weight: 173 },
      { key: 'prize3', label: 'Cache', multiplier: 3, weight: 55 },
      { key: 'prize4', label: 'Stash', multiplier: 8, weight: 19 },
      { key: 'prize5', label: 'Hoard', multiplier: 25, weight: 6 },
      { key: 'prize6', label: 'Top prize', multiplier: 50, weight: 3 },
    ],
  },
  rose: {
    label: 'Rose Box',
    colour: '#e08a8a',
    blurb: 'Up to 40x',
    table: [
      { key: 'empty', label: 'Empty box', multiplier: 0, weight: 387 },
      { key: 'prize1', label: 'Scrap', multiplier: 0.5, weight: 439 },
      { key: 'prize2', label: 'Supplies', multiplier: 2, weight: 102 },
      { key: 'prize3', label: 'Cache', multiplier: 4, weight: 49 },
      { key: 'prize4', label: 'Stash', multiplier: 10, weight: 19 },
      { key: 'prize5', label: 'Top prize', multiplier: 40, weight: 4 },
    ],
  },
  royal: {
    label: 'Royal Box',
    colour: '#5b3df5',
    blurb: 'Up to 100x',
    table: [
      { key: 'empty', label: 'Empty box', multiplier: 0, weight: 343 },
      { key: 'prize1', label: 'Scrap', multiplier: 0.5, weight: 515 },
      { key: 'prize2', label: 'Supplies', multiplier: 2, weight: 98 },
      { key: 'prize3', label: 'Cache', multiplier: 5, weight: 32 },
      { key: 'prize4', label: 'Stash', multiplier: 15, weight: 9 },
      { key: 'prize5', label: 'Hoard', multiplier: 60, weight: 2 },
      { key: 'prize6', label: 'Top prize', multiplier: 100, weight: 1 },
    ],
  },
  mystery: {
    label: 'Mystery Box',
    colour: '#2b2b33',
    blurb: 'Up to 250x',
    table: [
      { key: 'empty', label: 'Empty box', multiplier: 0, weight: 653 },
      { key: 'prize1', label: 'Scrap', multiplier: 1, weight: 273 },
      { key: 'prize2', label: 'Supplies', multiplier: 3, weight: 59 },
      { key: 'prize3', label: 'Cache', multiplier: 10, weight: 11 },
      { key: 'prize4', label: 'Stash', multiplier: 30, weight: 2 },
      { key: 'prize5', label: 'Hoard', multiplier: 100, weight: 1 },
      { key: 'prize6', label: 'Top prize', multiplier: 250, weight: 1 },
    ],
  },
  angel: {
    label: 'Angel Box',
    colour: '#3d7de0',
    blurb: 'All or nothing, up to 500x',
    table: [
      { key: 'empty', label: 'Empty box', multiplier: 0, weight: 683 },
      { key: 'prize1', label: 'Scrap', multiplier: 1, weight: 302 },
      { key: 'prize2', label: 'Supplies', multiplier: 3, weight: 11 },
      { key: 'prize3', label: 'Cache', multiplier: 10, weight: 1 },
      { key: 'prize4', label: 'Stash', multiplier: 25, weight: 1 },
      { key: 'prize5', label: 'Hoard', multiplier: 100, weight: 1 },
      { key: 'prize6', label: 'Top prize', multiplier: 500, weight: 1 },
    ],
  },
});

export const BOX_IDS = Object.freeze(Object.keys(LUCKY_BOXES));
export const DEFAULT_BOX = 'gold';
export const boxTotalWeight = (table) => table.reduce((sum, entry) => sum + entry.weight, 0);
/** Expected return per coin wagered. */
export const boxReturn = (table) => table.reduce((sum, entry) => sum + entry.multiplier * entry.weight, 0) / boxTotalWeight(table);
export const boxTop = (box) => Math.max(...LUCKY_BOXES[box].table.map((entry) => entry.multiplier));

export function openLootbox({ wager, box = DEFAULT_BOX }) {
  const spec = LUCKY_BOXES[box];
  if (!spec) throw new ValidationError('Pick one of the boxes.');
  const stake = Math.trunc(wager);
  let cursor = rollInt(1, boxTotalWeight(spec.table));
  let reward = spec.table[0];
  for (const entry of spec.table) {
    cursor -= entry.weight;
    if (cursor <= 0) { reward = entry; break; }
  }
  return {
    game: 'lootbox',
    wager: stake,
    box,
    boxLabel: spec.label,
    loot: reward,
    multiplier: reward.multiplier,
    won: reward.multiplier > 0,
    payout: Math.floor(stake * reward.multiplier),
  };
}
