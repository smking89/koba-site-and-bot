import { ValidationError } from '../core/errors.js';
import { getGuildSettings, patchGuildSetting } from '../db/repositories/guilds.js';
import { recordStockEvent, salesTotals, topSellers, listStockEvents } from '../db/repositories/shop.js';
import { bountyBoard } from '../db/repositories/bounties.js';
import { assertManualMintAllowed, balances, credit, debit, currencyOf } from './economy-service.js';
import { stockOf, defaultStockValue } from './shop-stock.js';
import { guildGame, shopCatalog } from './shop-catalog.js';
import { QUICK_TIERS, SHOP_CATEGORIES, applyQuickSetup, autoPrice, priceMultipliers, quickSetupPreview } from './shop-quick-setup.js';
import { uniqueId } from '../utils/random.js';

/**
 * Shop and rewards tools for the site dashboard. Products live in the server's shop settings, so changes
 * here show up in Discord straight away. Coin changes are capped per action and always recorded.
 */

const SNOWFLAKE = /^\d{15,25}$/;
const MAX_PRODUCTS = 5000;
const MAX_COINS_PER_ACTION = 1_000_000;
const DAY = 86_400_000;

const int = (value, { min = 0, max = 1_000_000_000, label }) => {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n) || n < min || n > max) throw new ValidationError(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
};
const text = (value, max) => String(value ?? '').trim().slice(0, max);

const productView = (product) => ({
  id: String(product.id),
  name: product.name,
  description: product.description || '',
  category: product.category || 'General',
  price: Number(product.price) || 0,
  quantity: Number(product.quantity) || 1,
  stock: stockOf(product),
  coins: Number(product.coins) || 0,
  roleId: product.roleId || null,
  requiredRoleId: product.requiredRoleId || null,
  limitPerMember: Number(product.limitPerMember) || 0,
  limitWindowHours: Number(product.limitWindowHours) || 24,
  gameItem: Boolean(product.shortname),
  shortname: product.shortname || null,
  stackSize: Number(product.stackSize) || null,
  image: product.image || null,
});

/** The price the quick setup would give an item at the middle tier, so owners never have to guess one. */
const suggestedPrice = (item, settings) => Math.max(1, Math.round(autoPrice(item, item.category) * (priceMultipliers(settings).mid ?? 1)));
const flag = (value) => value === true || value === 'true' || value === '1' || value === 'on';

/** Only fields the dashboard may set; game-item fields stay as the bot set them. */
function readFields(body, { creating }) {
  const out = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
  if (creating || has('name')) {
    out.name = text(body.name, 80);
    if (!out.name) throw new ValidationError('A product needs a name.');
  }
  if (has('description')) out.description = text(body.description, 300);
  if (creating || has('category')) out.category = text(body.category, 40) || 'General';
  if (creating || has('price')) out.price = int(body.price ?? 0, { label: 'Price', max: 100_000_000 });
  if (creating || has('quantity')) out.quantity = int(body.quantity ?? 1, { label: 'Quantity', min: 1, max: 100_000 });
  if (has('stock')) out.stock = body.stock === null || body.stock === '' ? null : int(body.stock, { label: 'Stock', max: 1_000_000 });
  if (has('coins')) out.coins = int(body.coins || 0, { label: 'Bonus coins', max: MAX_COINS_PER_ACTION });
  if (has('roleId')) {
    if (body.roleId && !SNOWFLAKE.test(String(body.roleId))) throw new ValidationError('Choose a valid role.');
    out.roleId = body.roleId || null;
  }
  if (has('requiredRoleId')) {
    if (body.requiredRoleId && !SNOWFLAKE.test(String(body.requiredRoleId))) throw new ValidationError('Choose a valid role.');
    out.requiredRoleId = body.requiredRoleId || null;
  }
  if (has('limitPerMember')) out.limitPerMember = int(body.limitPerMember || 0, { label: 'Limit', max: 1000 });
  if (has('limitWindowHours')) out.limitWindowHours = int(body.limitWindowHours || 24, { label: 'Limit window', min: 1, max: 720 });
  return out;
}

export async function shopRoute({ guild, method, sub, itemId, action, body, query = null }) {
  const settings = getGuildSettings(guild.id);

  if (sub === 'shop' && method === 'GET' && !itemId) {
    const since = Date.now() - 30 * DAY;
    const names = new Map((settings.shop.products ?? []).map((p) => [String(p.id), p.name]));
    const totals = salesTotals(guild.id, since);
    return {
      enabled: Boolean(settings.shop.enabled),
      currency: currencyOf(guild.id),
      minted: Boolean(settings.economy?.minted),
      products: (settings.shop.products ?? []).map(productView),
      sales30d: { purchases: Number(totals?.purchases || 0), units: Number(totals?.units || 0), revenue: Number(totals?.revenue || 0) },
      top: topSellers(guild.id, since, 5).map((row) => ({ productId: row.product_id, name: names.get(String(row.product_id)) || row.product_id, purchases: Number(row.purchases), revenue: Number(row.revenue) })),
    };
  }
  if (sub === 'shop' && method === 'POST' && itemId === 'toggle') {
    patchGuildSetting(guild.id, 'shop.enabled', Boolean(body.enabled), { actorId: `site:${body.actor || 'dashboard'}` });
    return { enabled: Boolean(body.enabled) };
  }
  // ---- the same item catalog and categories the Discord shop uses, so nothing is typed by hand
  if (sub === 'shop' && method === 'GET' && itemId === 'catalog') {
    const catalog = shopCatalog(guildGame(guild.id));
    const q = String(query?.get?.('q') ?? '').trim().slice(0, 60);
    const category = String(query?.get?.('category') ?? '').trim().slice(0, 40);
    const all = catalog.all();
    const listed = new Set((settings.shop.products ?? []).map((p) => p.shortname).filter(Boolean));
    let found = [];
    if (q.length >= 2) found = catalog.search(q, { limit: 40 });
    else if (SHOP_CATEGORIES.includes(category)) found = all.filter((item) => item.category === category).slice(0, 80);
    const counts = new Map();
    for (const item of all) counts.set(item.category, (counts.get(item.category) || 0) + 1);
    return {
      game: catalog.game, label: catalog.label, currency: currencyOf(guild.id),
      categories: SHOP_CATEGORIES.filter((name) => counts.has(name)).map((name) => ({ name, count: counts.get(name) })),
      items: found.map((item) => ({ name: item.name, shortname: item.shortname, category: item.category, image: item.image || null, stackSize: item.stackSize, price: suggestedPrice(item, settings), listed: listed.has(item.shortname) })),
    };
  }
  // ---- quick setup: the one-click shop builder, with the same tiers and prices as /shop-panel
  if (sub === 'shop' && itemId === 'quick-setup') {
    const readState = (src) => ({
      tier: Object.hasOwn(QUICK_TIERS, src.tier) ? src.tier : 'mid',
      currency: settings.economy.currency ?? 'coins',
      roleId: null,
      tier3: flag(src.tier3),
      explosives: flag(src.explosives),
    });
    if (method === 'GET') {
      const state = readState({ tier: query?.get?.('tier'), tier3: query?.get?.('tier3'), explosives: query?.get?.('explosives') });
      const game = guildGame(guild.id);
      const preview = quickSetupPreview(state, priceMultipliers(settings), defaultStockValue(settings), game);
      const listed = new Set((settings.shop.products ?? []).map((p) => p.shortname).filter(Boolean));
      const fresh = preview.products.filter((p) => !listed.has(p.shortname)).length;
      return {
        game, tiers: Object.entries(QUICK_TIERS).map(([id, t]) => ({ id, label: t.label, description: t.description, multiplier: priceMultipliers(settings)[id] ?? t.multiplier })),
        state: { tier: state.tier, tier3: state.tier3, explosives: state.explosives }, currency: currencyOf(guild.id),
        categories: preview.categories, total: preview.products.length, willAdd: fresh, alreadyListed: preview.products.length - fresh, existing: (settings.shop.products ?? []).length,
      };
    }
    if (method === 'POST') {
      const actorId = `site:${String(body.actor || 'dashboard').slice(0, 60)}`;
      const state = readState(body);
      const done = applyQuickSetup({ guildId: guild.id, state, actorId, multipliers: priceMultipliers(settings) });
      return { added: done.added, skipped: done.skipped, total: done.total };
    }
  }
  if (sub === 'shop' && itemId === 'products') {
    const products = settings.shop.products ?? [];
    const actorId = `site:${String(body.actor || 'dashboard').slice(0, 60)}`;
    const productId = action;
    if (method === 'POST' && !productId) {
      if (products.length >= MAX_PRODUCTS) throw new ValidationError(`A shop holds at most ${MAX_PRODUCTS} products.`);
      // A game item is picked from the catalog: name, picture, category and shortname come from it, and the price starts at the suggestion.
      if (body.shortname) {
        const item = shopCatalog(guildGame(guild.id)).get(String(body.shortname));
        if (!item) throw new ValidationError('Pick an item from the list.');
        if (products.some((p) => p.shortname === item.shortname)) throw new ValidationError('That item is already in your shop.');
        const fields = readFields({ ...body, name: body.name || item.name, category: item.category, price: body.price ?? suggestedPrice(item, settings) }, { creating: true });
        const product = { id: item.shortname, requiredRoleId: null, coins: 0, stock: null, shortname: item.shortname, itemId: item.itemId, image: item.image, description: item.description, stackSize: item.stackSize, ...fields, category: item.category };
        patchGuildSetting(guild.id, 'shop.products', [...products, product], { actorId });
        recordStockEvent({ guildId: guild.id, productId: product.id, delta: 0, stockAfter: stockOf(product), kind: 'created', actorId });
        return { product: productView(product) };
      }
      const fields = readFields(body, { creating: true });
      const product = { id: uniqueId('prod'), requiredRoleId: null, coins: 0, stock: null, ...fields };
      patchGuildSetting(guild.id, 'shop.products', [...products, product], { actorId });
      recordStockEvent({ guildId: guild.id, productId: product.id, delta: 0, stockAfter: stockOf(product), kind: 'created', actorId });
      return { product: productView(product) };
    }
    const index = products.findIndex((p) => String(p.id) === String(productId));
    if (index === -1) throw new ValidationError('That product no longer exists.');
    if (method === 'PATCH') {
      const fields = readFields(body, { creating: false });
      const updated = { ...products[index], ...fields };
      patchGuildSetting(guild.id, 'shop.products', products.map((p, i) => (i === index ? updated : p)), { actorId });
      if ('stock' in fields) recordStockEvent({ guildId: guild.id, productId: updated.id, delta: 0, stockAfter: stockOf(updated), kind: 'adjust', actorId, note: 'dashboard' });
      return { product: productView(updated) };
    }
    if (method === 'DELETE') {
      patchGuildSetting(guild.id, 'shop.products', products.filter((_, i) => i !== index), { actorId });
      return { removed: String(productId) };
    }
  }
  if (sub === 'shop' && method === 'GET' && itemId === 'stock') {
    return { events: listStockEvents(guild.id, action, 10).map((e) => ({ delta: e.delta, stockAfter: e.stock_after, kind: e.kind, at: new Date(Number(e.created_at)).toISOString() })) };
  }

  // ---- coins
  if (sub === 'coins' && method === 'GET' && itemId) {
    if (!SNOWFLAKE.test(itemId)) throw new ValidationError('Choose a member first.');
    const member = await guild.members.fetch(itemId).catch(() => null);
    const account = balances(guild.id, itemId);
    return { member: member ? { id: member.id, name: member.displayName } : { id: itemId, name: null }, wallet: account.wallet, bank: account.bank, currency: account.currency, walletCap: account.walletCap };
  }
  if (sub === 'coins' && method === 'POST' && (itemId === 'give' || itemId === 'take')) {
    const userId = String(body.userId || '');
    if (!SNOWFLAKE.test(userId)) throw new ValidationError('Choose a member first.');
    const amount = int(body.amount, { label: 'Amount', min: 1, max: MAX_COINS_PER_ACTION });
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) throw new ValidationError('That member is not in the server.');
    if (member.user.bot) throw new ValidationError('Bots do not hold coins.');
    const actor = text(body.actor, 60) || 'dashboard';
    if (itemId === 'give') {
      assertManualMintAllowed(guild.id);
      credit({ guildId: guild.id, userId, amount, kind: 'give', respectCap: false, metadata: { source: 'dashboard', actor, reason: text(body.reason, 100) } });
    } else {
      debit({ guildId: guild.id, userId, amount, kind: 'burn', allowBank: true });
    }
    const account = balances(guild.id, userId);
    return { wallet: account.wallet, bank: account.bank, currency: account.currency };
  }

  // ---- bounties (read only)
  if (sub === 'bounties' && method === 'GET') {
    const rows = bountyBoard(guild.id, 15);
    const out = [];
    for (const row of rows) {
      const member = await guild.members.fetch(String(row.target_id)).catch(() => null);
      out.push({ targetId: row.target_id, name: member?.displayName || null, total: Number(row.total), backers: Number(row.backers) });
    }
    return { bounties: out, currency: currencyOf(guild.id) };
  }
  return null;
}
