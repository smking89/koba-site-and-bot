import { setPremium } from '../db/repositories/battlepass.js';

/** Unlocks the premium battle pass track for a player. Called when the site confirms a payment for the pass. */
export function grantPremiumPass({ guildId, userId }) {
  setPremium(guildId, userId, true);
  return { guildId, userId, premium: true };
}
