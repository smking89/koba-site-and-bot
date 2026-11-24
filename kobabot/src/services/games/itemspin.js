import { rollInt } from '../../utils/random.js';
import { findGameItem } from '../game-catalog.js';

/**
 * Item Spin: spin the reel and win a real Rust item, delivered through the player's inventory claims.
 *
 * Each spin lands on one of five tiers (weights in thousandths). Admins can add two optional groups to the pool:
 *   - explosives (satchels, C4, grenades, rockets, explosive ammo)
 *   - tier 3 weapons (the rifles, LMGs and SMGs that need a tier 3 workbench)
 * Both are off by default. With them off, those items never appear.
 */
export const ITEM_TIERS = Object.freeze([
  { id: 'common', label: 'Common', weight: 580, colour: '#9aa4b8' },
  { id: 'uncommon', label: 'Uncommon', weight: 280, colour: '#34c46a' },
  { id: 'rare', label: 'Rare', weight: 100, colour: '#3d7de0' },
  { id: 'epic', label: 'Epic', weight: 35, colour: '#a855f7' },
  { id: 'legendary', label: 'Legendary', weight: 5, colour: '#ffc21f' },
]);

/** group: undefined = always in the pool; 'explosives' or 'tier3' = only when an admin turns it on. */
const POOL = [
  { tier: 'common', id: 'wood', quantity: 500 }, { tier: 'common', id: 'stones', quantity: 500 }, { tier: 'common', id: 'metal.fragments', quantity: 200 },
  { tier: 'common', id: 'cloth', quantity: 100 }, { tier: 'common', id: 'lowgradefuel', quantity: 50 }, { tier: 'common', id: 'scrap', quantity: 40 },
  { tier: 'common', id: 'charcoal', quantity: 300 }, { tier: 'common', id: 'bandage', quantity: 5 },

  { tier: 'uncommon', id: 'metal.refined', quantity: 25 }, { tier: 'uncommon', id: 'ammo.rifle', quantity: 64 }, { tier: 'uncommon', id: 'ammo.pistol', quantity: 64 },
  { tier: 'uncommon', id: 'syringe.medical', quantity: 5 }, { tier: 'uncommon', id: 'sulfur', quantity: 200 }, { tier: 'uncommon', id: 'gears', quantity: 10 },
  { tier: 'uncommon', id: 'ammo.shotgun', quantity: 32 }, { tier: 'uncommon', id: 'shotgun.waterpipe', quantity: 1 }, { tier: 'uncommon', id: 'pistol.revolver', quantity: 1 },

  { tier: 'rare', id: 'smg.thompson', quantity: 1 }, { tier: 'rare', id: 'pistol.python', quantity: 1 }, { tier: 'rare', id: 'shotgun.pump', quantity: 1 },
  { tier: 'rare', id: 'rifle.semiauto', quantity: 1 }, { tier: 'rare', id: 'smg.2', quantity: 1 }, { tier: 'rare', id: 'crossbow', quantity: 1 },
  { tier: 'rare', id: 'largemedkit', quantity: 3 }, { tier: 'rare', id: 'techparts', quantity: 5 }, { tier: 'rare', id: 'ammo.rifle.hv', quantity: 64 },

  { tier: 'epic', id: 'rifle.bolt', quantity: 1 }, { tier: 'epic', id: 'supply.signal', quantity: 1 }, { tier: 'epic', id: 'techparts', quantity: 20 },
  { tier: 'epic', id: 'metal.refined', quantity: 200 },
  { tier: 'epic', id: 'grenade.f1', quantity: 5, group: 'explosives' }, { tier: 'epic', id: 'explosive.satchel', quantity: 2, group: 'explosives' },
  { tier: 'epic', id: 'ammo.rifle.explosive', quantity: 64, group: 'explosives' },
  { tier: 'epic', id: 'smg.mp5', quantity: 1, group: 'tier3' }, { tier: 'epic', id: 'rifle.m39', quantity: 1, group: 'tier3' },

  { tier: 'legendary', id: 'metal.refined', quantity: 500 }, { tier: 'legendary', id: 'supply.signal', quantity: 3 },
  { tier: 'legendary', id: 'explosive.timed', quantity: 2, group: 'explosives' }, { tier: 'legendary', id: 'rocket.launcher', quantity: 1, group: 'explosives' },
  { tier: 'legendary', id: 'ammo.rocket.basic', quantity: 4, group: 'explosives' },
  { tier: 'legendary', id: 'rifle.ak', quantity: 1, group: 'tier3' }, { tier: 'legendary', id: 'rifle.lr300', quantity: 1, group: 'tier3' },
  { tier: 'legendary', id: 'rifle.l96', quantity: 1, group: 'tier3' }, { tier: 'legendary', id: 'lmg.m249', quantity: 1, group: 'tier3' },
  { tier: 'legendary', id: 'hmlmg', quantity: 1, group: 'tier3' },
];

export const ITEM_SPIN_DEFAULTS = Object.freeze({ explosives: false, tier3: false, minWager: 500 });

/** Items that can drop with these options, with their catalog names. Anything missing from the item list is skipped. */
export function itemSpinPool({ explosives = false, tier3 = false } = {}) {
  const on = { explosives, tier3 };
  const out = [];
  for (const entry of POOL) {
    if (entry.group && !on[entry.group]) continue;
    const found = findGameItem('rust-console', entry.id);
    if (!found) continue;
    out.push({ ...entry, name: found.name, image: found.image });
  }
  return out;
}

export function spinItem({ wager, options = {} }) {
  const pool = itemSpinPool(options);
  let cursor = rollInt(1, ITEM_TIERS.reduce((sum, tier) => sum + tier.weight, 0));
  let tier = ITEM_TIERS[0];
  for (const entry of ITEM_TIERS) { cursor -= entry.weight; if (cursor <= 0) { tier = entry; break; } }
  const items = pool.filter((item) => item.tier === tier.id);
  const item = items[rollInt(0, items.length - 1)] ?? pool[0];
  // The reel shows a run of items on its way to the winner; they are drawn from the same pool.
  const reel = Array.from({ length: 24 }, () => pool[rollInt(0, pool.length - 1)]);
  return { game: 'itemspin', wager: Math.trunc(wager), tier: tier.id, tierLabel: tier.label, colour: tier.colour, item, reel, won: true, multiplier: 0, payout: 0 };
}
