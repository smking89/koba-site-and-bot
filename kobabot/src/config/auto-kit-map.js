import { quickChatPhrase } from './quick-chat.js';

/**
 * The standard quick-chat kit map: each phrase delivers its kits twice.
 *
 * `direct` is what the quick chat gives on its own (elitekits 1-22 plus
 * FREEKIT, FREEKIT2 and VIPKIT). `ammo` is what the same quick chat gives when
 * the player presses "I'm outta ammo" first (elitekits 23-44, which mirror the
 * first 22 in the same order).
 *
 * Keys are the quick-chat ids from ./quick-chat.js, so a typo cannot silently
 * point at a phrase that does not exist — the check below throws instead.
 */
const need = (item) => `d11_quick_chat_i_need_phrase_format ${item}`;
const have = (item) => `d11_quick_chat_i_have_phrase_format ${item}`;
const activity = (item) => `d11_quick_chat_activities_phrase_format ${item}`;

export const QUICK_CHAT_KIT_MAP = Object.freeze({
  [need('metal_fragments')]: { direct: ['ELITEKIT1'], ammo: ['ELITEKIT23'] },
  [need('high_quality_metal')]: { direct: ['ELITEKIT2'], ammo: ['ELITEKIT24'] },
  [need('scrap')]: { direct: ['ELITEKIT3'], ammo: ['ELITEKIT25'] },
  [need('low_grade_fuel')]: { direct: ['ELITEKIT4'], ammo: ['ELITEKIT26'] },
  [need('food')]: { direct: ['ELITEKIT5'], ammo: ['ELITEKIT27'] },
  [need('water')]: { direct: ['FREEKIT2', 'ELITEKIT6'], ammo: ['ELITEKIT28'] },
  [need('stones')]: { direct: ['VIPKIT'], ammo: [] },
  [need('wood')]: { direct: ['FREEKIT'], ammo: [] },

  [have('d11_hatchet')]: { direct: ['ELITEKIT7'], ammo: ['ELITEKIT29'] },
  [have('d11_high_quality_metal')]: { direct: ['ELITEKIT8'], ammo: ['ELITEKIT30'] },
  [have('d11_scrap')]: { direct: ['ELITEKIT9'], ammo: ['ELITEKIT31'] },
  [have('d11_low_grade_fuel')]: { direct: ['ELITEKIT10'], ammo: ['ELITEKIT32'] },
  [have('d11_food')]: { direct: ['ELITEKIT11'], ammo: ['ELITEKIT33'] },
  [have('d11_water')]: { direct: ['ELITEKIT12'], ammo: ['ELITEKIT34'] },
  [have('d11_hunting_bow')]: { direct: ['ELITEKIT13'], ammo: ['ELITEKIT35'] },
  [have('d11_pickaxe')]: { direct: ['ELITEKIT14'], ammo: ['ELITEKIT36'] },

  [activity('d11_stone')]: { direct: ['ELITEKIT15'], ammo: ['ELITEKIT37'] },
  [activity('d11_wood')]: { direct: ['ELITEKIT16'], ammo: ['ELITEKIT38'] },
  [activity('d11_metal')]: { direct: ['ELITEKIT17'], ammo: ['ELITEKIT39'] },
  [activity('d11_food')]: { direct: ['ELITEKIT18'], ammo: ['ELITEKIT40'] },
  [activity('d11_water')]: { direct: ['ELITEKIT19'], ammo: ['ELITEKIT41'] },
  [activity('d11_scrap')]: { direct: ['ELITEKIT20'], ammo: ['ELITEKIT42'] },
  [activity('d11_metal_fragments')]: { direct: ['ELITEKIT21'], ammo: ['ELITEKIT43'] },
  [activity('d11_medicine')]: { direct: ['ELITEKIT22'], ammo: ['ELITEKIT44'] },
});

/**
 * Kit pairs the game will not let a player hold at the same time. When one of a
 * pair has already been delivered for the same quick chat, the other is skipped.
 */
export const CONFLICTING_KITS = Object.freeze([['FREEKIT2', 'ELITEKIT6']]);

for (const phraseId of Object.keys(QUICK_CHAT_KIT_MAP)) {
  if (!quickChatPhrase(phraseId)) throw new Error(`Quick-chat map points at an unknown phrase: ${phraseId}`);
}
