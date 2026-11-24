import { ValidationError } from '../core/errors.js';
import { claimKey, claimPending, queueClaim } from './inventory-claims.js';
import { balances, debit } from './economy-service.js';
import { getGuildSettings } from '../db/repositories/guilds.js';


/**
 * Gives a registered kit: charges the price and puts the kit in the player's inventory as a pending claim. If their gamertag is
 * linked and the server is connected it is delivered straight away; otherwise it waits in the inventory until they claim it.
 */
export async function provideKit({ guildId, userId, kit, gamertag = null }) {
  const price = Math.max(0, Number(kit.price) || 0);

  if (price > 0) {
    const account = balances(guildId, userId);
    if (account.wallet < price) throw new ValidationError('Insufficient funds for that kit.');
    debit({ guildId, userId, amount: price, kind: 'kit_purchase' });
  }

  queueClaim({ guildId, userId, type: 'kit', name: kit.name, quantity: 1, source: price > 0 ? 'kit_purchase' : 'kit_reward' });
  // Console Edition gifts kits by in-game name, so a player without a link waits instead of being sent an id the server cannot resolve.
  const result = await claimPending({ guildId, userId, itemKey: claimKey('kit', kit.name) });
  const delivered = result.delivered.length > 0;
  return { delivered, queued: !delivered, blocked: result.blocked };
}

/**
 * Console Edition gifts a single kit with `kit givetoplayer "<kit>" "<player>"`
 * (kit name first). {user}, {steamid}, {kit} and {name} are supported so owners
 * can point a kit at a custom command.
 */
export function buildKitCommand({ kitName, gamertag = null, template = null }) {
  const target = String(gamertag ?? '').replaceAll('"', '').trim();
  const name = String(kitName ?? '').replaceAll('"', '').trim();
  const source = String(template ?? '').trim() || 'kit givetoplayer "{kit}" "{user}"';

  return source
    .replaceAll('{user}', target)
    .replaceAll('{steamid}', target)
    .replaceAll('{kit}', name)
    .replaceAll('{name}', name)
    .trim();
}

export function kitsFor(guildId) {
  return getGuildSettings(guildId).misc.kits ?? [];
}
