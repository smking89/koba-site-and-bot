import { runtime } from '../core/runtime.js';
import { createLogger } from '../core/logger.js';
import { addItem, consumeItem, listItems } from '../db/repositories/inventory.js';
import { getLink } from '../db/repositories/links.js';
import { getGuildSettings } from '../db/repositories/guilds.js';
import { buildKitCommand } from './kit-service.js';
import { buildItemCommand } from './rust-items.js';

const log = createLogger('claims');

/**
 * Things a player wins or buys for the game (kits and items from daily rewards, crates, vouchers and kit purchases) are held
 * in their inventory as pending claims. They reach the game only when the player claims them while their gamertag is linked
 * and the Rust Console server is connected. Until then they simply wait: nothing is lost, and nothing needs a server to be
 * played, won or configured.
 *
 * Pending claims use their own inventory keys (claim:kit:<name>, claim:item:<shortname>) so they never mix with older
 * inventory rows, which stay as a record only.
 */

export const CLAIM_PREFIX = 'claim:';
export const claimKey = (type, name) => `${CLAIM_PREFIX}${type}:${name}`;

export function parseClaimKey(itemKey) {
  const match = /^claim:(kit|item):(.+)$/.exec(String(itemKey));
  return match ? { type: match[1], name: match[2] } : null;
}

/** Adds something to wait in the player's inventory. */
export function queueClaim({ guildId, userId, type, name, quantity = 1, source = 'reward' }) {
  const amount = Math.max(1, Math.trunc(Number(quantity) || 1));
  return addItem({ guildId, userId, itemKey: claimKey(type, name), quantity: amount, metadata: { source } });
}

/** What the player has waiting to claim. */
export function pendingClaims(guildId, userId) {
  return listItems(guildId, userId)
    .map((row) => ({ row, parsed: parseClaimKey(row.item_key) }))
    .filter((entry) => entry.parsed)
    .map(({ row, parsed }) => ({ itemKey: row.item_key, type: parsed.type, name: parsed.name, quantity: Number(row.quantity) }));
}

/** Whether a claim could be delivered right now, and if not, why. */
export function claimStatus(guildId, userId) {
  const link = getLink(guildId, userId);
  const connection = runtime.rconManager?.connectionFor(guildId) ?? null;
  const blocked = !link?.gamertag ? 'unlinked' : !connection ? 'offline' : null;
  return { linked: Boolean(link?.gamertag), gamertag: link?.gamertag ?? null, connected: Boolean(connection), blocked, connection };
}

export const blockedMessage = (blocked) =>
  blocked === 'unlinked'
    ? 'Link your gamertag with `/link` to claim items. They stay in your inventory until you do.'
    : blocked === 'offline'
      ? 'The game server is not connected right now. Your items stay in your inventory and can be claimed when it is.'
      : '';

/**
 * Delivers pending claims (one, or all) to the player's linked gamertag. A claim leaves the inventory only after its command
 * was sent, so a failure part-way leaves the rest waiting.
 * @returns {{ delivered: { type, name, quantity }[], remaining: number, blocked: 'unlinked'|'offline'|null, failed: boolean }}
 */
export async function claimPending({ guildId, userId, itemKey = null }) {
  const all = pendingClaims(guildId, userId);
  const todo = itemKey ? all.filter((c) => c.itemKey === itemKey) : all;
  const status = claimStatus(guildId, userId);
  const result = { delivered: [], remaining: todo.reduce((n, c) => n + c.quantity, 0), blocked: status.blocked, failed: false };
  if (status.blocked || todo.length === 0) return result;

  const settings = getGuildSettings(guildId);
  for (const claim of todo) {
    try {
      if (claim.type === 'kit') {
        const kit = (settings.misc.kits ?? []).find((k) => k.name === claim.name);
        let sent = 0;
        for (let i = 0; i < claim.quantity; i += 1) {
          await status.connection.send(
            buildKitCommand({
              kitName: claim.name,
              gamertag: status.gamertag,
              template: kit?.rconCommand || settings.misc?.autoKit?.commandTemplate,
            }),
          );
          consumeItem({ guildId, userId, itemKey: claim.itemKey, quantity: 1 });
          sent += 1;
        }
        result.delivered.push({ type: 'kit', name: claim.name, quantity: sent });
      } else {
        await status.connection.send(buildItemCommand({ gamertag: status.gamertag, shortname: claim.name, name: claim.name, quantity: claim.quantity, template: settings.shop.itemCommand }));
        consumeItem({ guildId, userId, itemKey: claim.itemKey, quantity: claim.quantity });
        result.delivered.push({ type: 'item', name: claim.name, quantity: claim.quantity });
      }
    } catch (error) {
      log.warn(`Claim of ${claim.name} failed for ${userId}`, error);
      result.failed = true;
      break;
    }
  }
  result.remaining = pendingClaims(guildId, userId).filter((c) => !itemKey || c.itemKey === itemKey).reduce((n, c) => n + c.quantity, 0);
  return result;
}
