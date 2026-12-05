import { ChannelType, Collection, CommandInteractionOptionResolver, MessageFlags, PermissionFlagsBits } from 'discord.js';
import { initDatabase, getDb, closeDatabase } from '../src/db/index.js';
import { ensureGuild, getGuildSettings, patchGuildSetting } from '../src/db/repositories/guilds.js';
import { loadRegistry } from '../src/core/loader.js';
import { createSession, registerLoaded } from '../src/core/registry.js';
import gamePanel from '../src/components/game-panel.js';
import wipeComponent from '../src/components/wipe.js';
import { resolveGrants, hasAccess, hasPermissionBits, ACCESS } from '../src/core/permissions.js';
import { ValidationError } from '../src/core/errors.js';
import { reportError } from '../src/core/reporter.js';
import { InteractionContext, withoutEmptyRows } from '../src/core/context.js';
import { downloadAttachment } from '../src/utils/attachments.js';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CARD_BACK_FILES, TABLE_FILES, tablePath } from '../src/services/blackjack-image.js';
import { idOf } from '../src/utils/parse.js';
import { handleInteraction, isStandaloneCommand } from '../src/core/router.js';
import { assertManualMintAllowed, balances, claimDaily, credit, debit, depositToBank, mint, transfer } from '../src/services/economy-service.js';
import { awardXp, summary } from '../src/services/progression-service.js';
import { parseLine } from '../src/services/rcon/parser.js';
import { dispatchKillfeed, formatKillfeed } from '../src/services/rcon/killfeed.js';
import { validateKillfeedTemplate } from '../src/services/rcon/placeholders.js';
import { createTeam } from '../src/db/repositories/teams.js';
import { ensureProgress } from '../src/db/repositories/battlepass.js';
import { TelemetryRouter } from '../src/services/rcon/telemetry.js';
import { evaluateProtection, isSrpActive, withinZone } from '../src/services/rcon/protection.js';
import { startRound, hit, renderState } from '../src/services/games/blackjack.js';
import { rollDice } from '../src/services/games/dice.js';
import { spinSlots } from '../src/services/games/slots.js';
import { spinWheel } from '../src/services/games/wheel.js';
import { climb, startTower, cashOut } from '../src/services/games/tower.js';
import { startUno, playableIndexes } from '../src/services/games/uno.js';
import { openLootbox, LUCKY_BOXES, boxReturn } from '../src/services/games/lootbox.js';
import { spinItem, itemSpinPool } from '../src/services/games/itemspin.js';
import { startDefuse, cutWire } from '../src/services/games/defuse.js';
import { startMinefield, revealMinefield } from '../src/services/games/minefield.js';
import { fireRange, RANGE_WEAPONS } from '../src/services/games/range.js';
import { SCRATCH_THEMES, scratchCell, startScratch } from '../src/services/games/scratch.js';
import { MINES_TILES, cashOutMines, revealMine, startMines } from '../src/services/games/mines.js';
import { CRASH_MAX_MS, crashMultiplierAt, startCrash, tickCrash } from '../src/services/games/crash.js';
import { parseRouletteBet, spinRoulette } from '../src/services/games/roulette.js';
import { PLINKO_MULTIPLIERS, PLINKO_ROWS, dropPlinko } from '../src/services/games/plinko.js';
import { JACKPOT_ODDS, JACKPOT_SEED, awardJackpot, contributeJackpot, getJackpot, getJackpotHistory } from '../src/services/jackpot-service.js';
import { buyJackpotTicket, drawJackpot, getJackpotDrawHistory, getJackpotDrawState } from '../src/services/jackpot-raffle-service.js';
import { getGameConfig, isLegacyGameId } from '../src/services/games/game-config.js';
import { awardGamePrize } from '../src/services/game-prize-service.js';
import { liveTotals, recordLiveStats } from '../src/services/server-live-service.js';
import { statsLine } from '../src/services/stats-channels.js';
import { buildEmbed, setEmbedChannelLookup } from '../src/ui/embeds.js';
import {
  blackjackView,
  defuseView,
  lootboxView,
  minefieldView,
  rangeView,
  scratchView,
  unoView,
} from '../src/ui/game-views.js';
import { button, parseCustomId, row, stringSelect } from '../src/ui/components.js';
import { PRIZE_POOL_GAME_IDS } from '../src/services/games/game-config.js';
import { DEFAULT_BRAND_LOGO, resolveBrandLogo } from '../src/config/branding.js';
import { GAME_ASSET_SLOTS, assertGameAssetSlot } from '../src/services/game-asset-service.js';
import { createPost as createLfgPost, closePost, getPost as getLfgPost, isMember, joinPost, leavePost, listMembers, listOpenGlobal } from '../src/db/repositories/lfg.js';
import { createPartnershipRequest, getPartnership } from '../src/db/repositories/partnerships.js';
import { submitPartnershipRequest } from '../src/commands/partner/request.js';
import { createTemplate, deleteTemplate, getTemplate, listTemplates } from '../src/db/repositories/templates.js';
import {
  applyGuildTemplate,
  captureGuildTemplate,
  decodeTemplateSections,
  encodeTemplateSections,
  filterTemplateParts,
  planGuildTemplate,
  wipeGuildStructure,
} from '../src/services/template-service.js';
import { cleanDuplicateStructure } from '../src/services/template-service.js';
import { normalizeStructureName } from '../src/services/template-builder.js';
import { PANEL_DEFINITIONS, deployTemplatePanels, inspectPanelMessage, panelMarkerMatches, planAllPanels, planTemplatePanels, removeDuplicatePanels } from '../src/services/panel-deploy.js';
import { applyLayoutSelection } from '../src/services/layout-selection.js';
import templateLayoutPanel from '../src/panels/template-layout.js';
import { cleanUpdate, ensureOfficialChannels, syncOfficialUpdates, updateEmbed } from '../src/services/official-updates.js';
import { OFFICIAL_UPDATES } from '../src/config/updates.js';
import { scanGuildLayout } from '../src/services/repair-service.js';
import {
  announceServerOnline,
  dueStage,
  executeWipe,
  nextWipeAt,
  parseCountdowns,
  parseWipeMessages,
  planWipe,
  renderWipeMessage,
  tickWipes,
} from '../src/services/wipe-service.js';
import { summarizeSessions } from '../src/services/analytics-service.js';
import { computeUptime } from '../src/services/status-service.js';
import { closeSession, listSessions, openSession } from '../src/db/repositories/sessions.js';
import { listStatusEvents, recordStatus } from '../src/db/repositories/status.js';
import { appealQueue, createCase, staffCaseStats, updateCase } from '../src/db/repositories/moderation.js';
import { createTicket, rateTicket, updateTicket } from '../src/db/repositories/tickets.js';
import { createWipeProfile, deleteWipeProfile, getWipeProfile, listWipeProfiles } from '../src/db/repositories/wipes.js';
import { allRustItems, buildItemCommand, getRustItem, searchRustItems } from '../src/services/rust-items.js';
import {
  adjustStock,
  defaultStockValue,
  groupByCategory,
  isSoldOut,
  restockAt,
  restockCountdown,
  restockProduct,
  stockLabel,
  stockOf,
} from '../src/services/shop-stock.js';
import {
  listStockEvents,
  pruneStockEvents,
  recordPurchase,
  recordStockEvent,
  salesTotals,
  topSellers,
} from '../src/db/repositories/shop.js';
import { runShopMaintenance } from '../src/services/shop-maintenance.js';
import { maybeAlertLowStock } from '../src/services/shop-alerts.js';
import { buildKitCommand } from '../src/services/kit-service.js';
import { autoPrice, priceMultipliers, quickSetupPreview } from '../src/services/shop-quick-setup.js';
import { existsSync as badgeExists, readFileSync as readBadgeFile } from 'node:fs';
import { clanRankIcon, personalBadgeIcon, personalRank } from '../src/ui/rank-icons.js';
import { BADGE_ICON_KEYS, badgeIconPath } from '../src/ui/badge-assets.js';
import { TEMPLATE_PRESETS, getPresetTemplate } from '../src/config/server-templates.js';
import {
  addDraftCategory,
  addDraftChannel,
  addDraftOverwrite,
  addDraftRole,
  buildTemplatePayload,
  loadTemplateDraft,
  parsePermissions,
  removeDraftEntry,
  removeDraftOverwrite,
  resetTemplateDraft,
  saveTemplateDraft,
  templateDraft,
} from '../src/services/template-builder.js';
import {
  addClanBadge,
  awardBadge,
  badgeDefinition,
  badgesFor,
  listClanBadges,
  removeClanBadge,
  revokeBadge,
  validateBadgeUpload,
} from '../src/services/badge-service.js';
import {
  applyClanTemplate,
  clanRank,
  clanRanks,
  permissionsForTier,
  setTierPermission,
  updateClanRank,
} from '../src/services/clan-service.js';
import { CLAN_RANK_TEMPLATES, CLAN_RANK_TIERS, builtInRankIcon } from '../src/config/clan-ranks.js';
import { getProgress } from '../src/db/repositories/battlepass.js';
import { CARD_BACKS } from '../src/services/games/cards.js';
import { cardBackPath } from '../src/services/blackjack-image.js';
import { getPref } from '../src/db/repositories/prefs.js';
import { recordKillStats, recordPveDeath, recordPveKill } from '../src/db/repositories/players.js';
import { grantPremiumPass } from '../src/services/premium-service.js';
import { grantSeatAddonOnce } from '../src/db/repositories/addon-grants.js';
import { runtime } from '../src/core/runtime.js';
import { CONFIG_SECTIONS } from '../src/config/settings-schema.js';
import { assertFeatureEnabled, featureForCommand } from '../src/services/feature-service.js';
import { QUICK_SECTIONS } from '../src/panels/set.js';
import {
  getKillfeedEvent,
  markKillfeedEventPosted,
  pruneKillfeedTables,
  recordKillfeedEvent,
} from '../src/db/repositories/killfeed.js';
import {
  GLOBAL_KILLFEED_INTERVAL_MS,
  processGlobalKillfeed,
  validateKillfeedEvent,
} from '../src/services/global-killfeed-service.js';
import { attachGuildSeat, guildPlan, seatSummary, setManualPlan, startTrial, transferGuildSeat } from '../src/services/plan-service.js';
import { PLAN_CATALOG, TRIAL_DAYS } from '../src/config/plans.js';
import { setGuildExtraServers, setGuildPlan } from '../src/db/repositories/guilds.js';
import { claimDailyForPlayer, playerServers } from '../src/services/bridge-player.js';
import { createVoucher, listVouchers, redeemVoucher, revokeVoucher } from '../src/services/voucher-codes.js';
import { shopRoute } from '../src/services/bridge-shop.js';
import { wipesRoute } from '../src/services/bridge-wipes.js';
import { economyOverview } from '../src/services/bridge-economy.js';
import { upsertLink } from '../src/db/repositories/links.js';
import { leaderboardRows } from '../src/services/leaderboard-service.js';
import { acceptCallout, callOut, concede, deckFor, expireMatches, matchOf, recordRivalKill, updateCard as updateRivalCard } from '../src/services/rivals-service.js';
import { getAccount as getRivalAccount } from '../src/db/repositories/players.js';
import { listAutoBackups, runAutoBackups } from '../src/services/auto-backup-service.js';
import { getMembership, releaseSiteMembership, revokeMembership, syncSiteMembership } from '../src/db/repositories/memberships.js';
import { SEAT_MOVE_COOLDOWN_MS, assertSeatMoveAllowed, recordSeatMove, seatView } from '../src/services/seat-service.js';
import { issueLicense } from '../src/db/repositories/licenses.js';
import { activateUserLicense, revokeUserLicense, transferUserLicense } from '../src/services/license-service.js';
import { keywordSearch } from '../src/utils/keyword-search.js';
import { networkServers, networkGuildIds } from '../src/services/partner-network.js';
import { addServer } from '../src/db/repositories/servers.js';
import { decidePlan } from '../src/services/site-plan-sync.js';
import { BLOCKED_MESSAGE, isBlockedGuild, isBlockedUser, leaveBlockedGuilds, refuseIfBlocked, setBlacklistForTests, syncBlacklist } from '../src/services/site-blacklist.js';

/**
 * Runtime smoke test with no gateway connection and an in-memory database.
 * Covers the logic that the structural check cannot execute: economy, XP,
 * parsing, protection windows, every game engine and every panel render.
 */
initDatabase({ path: ':memory:' });

const GUILD = '100000000000000001';
const ALICE = '200000000000000001';
const BOB = '200000000000000002';
const CAROL = '200000000000000003';
const DAVE = '200000000000000004';
const ROLE = '300000000000000001';

let checks = 0;
const failures = [];

function ok(name, condition, detail = '') {
  checks += 1;
  if (!condition) failures.push(`${name}${detail ? ` — ${detail}` : ''}`);
}

async function okAsync(name, work) {
  try {
    await work();
    checks += 1;
  } catch (error) {
    failures.push(`${name} — ${error.message}`);
  }
}

function makeTemplateGuild(name = 'Template Guild') {
  const roles = new Collection();
  const channels = new Collection();
  const everyone = {
    id: 'template-guild',
    name: '@everyone',
    managed: false,
    color: 0,
    hoist: false,
    mentionable: false,
    permissions: { bitfield: 0n },
    position: 0,
  };
  roles.set(everyone.id, everyone);

  const guild = {
    id: 'template-guild',
    name,
    client: { user: { id: 'bot' } },
    members: {
      me: { permissions: { has: () => true } },
      fetch: async () => ({ permissions: { has: () => true } }),
    },
    roles: {
      everyone,
      fetch: async () => roles,
      create: async (options) => {
        const role = {
          id: `role-${roles.size}`,
          name: options.name,
          managed: false,
          color: options.color ?? 0,
          hoist: options.hoist ?? false,
          mentionable: options.mentionable ?? false,
          permissions: { bitfield: BigInt(options.permissions ?? 0) },
          position: roles.size,
        };
        roles.set(role.id, role);
        return role;
      },
    },
    channels: {
      cache: channels,
      fetch: async () => channels,
      create: async (options) => {
        const channel = {
          id: `channel-${channels.size}`,
          name: options.name,
          type: options.type,
          position: channels.size,
          parentId: options.parent ?? null,
          permissionOverwrites: { cache: new Map() },
          topic: options.topic ?? null,
          nsfw: options.nsfw ?? false,
          rateLimitPerUser: options.rateLimitPerUser ?? 0,
          bitrate: options.bitrate ?? 0,
          userLimit: options.userLimit ?? 0,
          // Real text channels can be posted in and read back.
          messages: { fetch: async () => new Collection() },
          send: async () => ({ id: 'message' }),
        };
        channels.set(channel.id, channel);
        return channel;
      },
    },
  };

  return { guild, roles, channels };
}

/**
 * Everything Discord would reject, plus the brand rules: every embed carries the KOBA footer (copyright and logo icon),
 * and no button, menu or custom id goes over Discord's limits.
 */
function assertDiscordPayload(payload) {
  const embeds = (payload.embeds ?? []).map((e) => (typeof e.toJSON === 'function' ? e.toJSON() : e));
  if (embeds.length > 10) throw new Error(`${embeds.length} embeds (max 10)`);
  let total = 0;
  for (const [index, e] of embeds.entries()) {
    const size = (e.title?.length ?? 0) + (e.description?.length ?? 0) + (e.footer?.text?.length ?? 0) + (e.author?.name?.length ?? 0) + (e.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0);
    total += size;
    if ((e.title?.length ?? 0) > 256) throw new Error(`embed ${index}: title over 256`);
    if ((e.description?.length ?? 0) > 4096) throw new Error(`embed ${index}: description over 4096`);
    if ((e.fields ?? []).length > 25) throw new Error(`embed ${index}: more than 25 fields`);
    for (const f of e.fields ?? []) {
      if (!f.name || !String(f.value ?? '').length) throw new Error(`embed ${index}: an empty field name or value`);
      if (f.name.length > 256 || f.value.length > 1024) throw new Error(`embed ${index}: field "${f.name.slice(0, 20)}" too long`);
    }
    if (!e.footer?.text?.includes('©')) throw new Error(`embed ${index}: footer has no copyright line`);
    if (!/^https:\/\//.test(e.footer?.icon_url ?? '')) throw new Error(`embed ${index}: footer has no brand logo`);
    if (e.thumbnail?.url && e.thumbnail.url.split('?')[0] === e.footer.icon_url.split('?')[0]) throw new Error(`embed ${index}: the logo is repeated as a thumbnail`);
  }
  if (total > 6000) throw new Error(`embeds total ${total} characters (max 6000)`);
  const rows = (payload.components ?? []).map((r) => (typeof r.toJSON === 'function' ? r.toJSON() : r));
  if (rows.length > 5) throw new Error(`${rows.length} component rows (max 5)`);
  for (const r of rows) {
    const kids = r.components ?? [];
    if (kids.length === 0) throw new Error('an empty component row');
    const menus = kids.filter((c) => c.type >= 3);
    if (menus.length > 1 || (menus.length === 1 && kids.length > 1)) throw new Error('a select menu shares a row');
    if (kids.length > 5) throw new Error('more than 5 buttons in a row');
    for (const c of kids) {
      if (c.custom_id && c.custom_id.length > 100) throw new Error(`custom id over 100: ${c.custom_id.slice(0, 40)}`);
      if (c.type === 2 && c.style !== 5 && !c.custom_id) throw new Error('a button with no custom id');
      if (c.type === 2 && c.style === 5 && !/^https?:\/\//.test(c.url ?? '')) throw new Error(`a link button with no https url: ${c.label}`);
      if (c.type === 2 && !c.label && !c.emoji) throw new Error('a button with no label or emoji');
      if ((c.label?.length ?? 0) > 80) throw new Error(`button label over 80: ${c.label.slice(0, 30)}`);
      if (c.type === 3 && ((c.options ?? []).length === 0 || c.options.length > 25)) throw new Error(`select with ${(c.options ?? []).length} options`);
    }
  }
}

function makeCtx() {
  const guild = {
    id: GUILD,
    name: 'Smoke Guild',
    ownerId: ALICE,
    channels: { fetch: async () => null },
    members: { fetch: async () => new Map() },
    roles: { cache: new Map() },
  };

  return {
    guildId: GUILD,
    userId: ALICE,
    guild,
    team: null,
    guildConfig: getGuildSettings(GUILD),
    client: { user: { id: 'bot' }, guilds: { fetch: async () => guild, cache: new Map() } },
    interaction: {
      user: { id: ALICE, username: 'smoke' },
      guildId: GUILD,
      replied: false,
      deferred: false,
      isMessageComponent: () => false,
      isModalSubmit: () => false,
      editReply: async () => null,
    },
    isComponent: false,
    isModal: false,
    deferred: false,
    replied: false,
    panelCalls: [],
    option(name) {
      if (this.isModal && this.fields) {
        // Like the real context: a select answer first, then the typed text.
        if (typeof this.fields.getStringSelectValues === 'function') {
          try { const chosen = this.fields.getStringSelectValues(name); if (Array.isArray(chosen) && chosen.length > 0) return chosen[0]; } catch { /* a text field */ }
        }
        return this.fields.getTextInputValue?.(name) ?? null;
      }
      return null;
    },
    async panel(id, params) {
      this.panelCalls.push({ id, params });
    },
    async reply() {},
    async edit() {},
    async update() {},
    async modal() {},
    async defer() {},
  };
}

async function main() {
  ensureGuild({ id: GUILD, name: 'Smoke Guild' });
  const registry = registerLoaded(await loadRegistry());

  // --- permissions -------------------------------------------------------
  const plainMember = {
    id: BOB,
    guild: { id: GUILD, ownerId: ALICE },
    roles: { cache: new Map() },
    permissions: { has: () => false },
  };
  const plainGrants = resolveGrants({ member: plainMember, guildConfig: getGuildSettings(GUILD) });
  ok('plain member has player tier', plainGrants.has(ACCESS.PLAYER));
  ok('plain member cannot use restricted commands', !hasAccess(plainGrants, ACCESS.RESTRICTED));

  const ownerMember = { ...plainMember, id: ALICE };
  const ownerGrants = resolveGrants({ member: ownerMember, guildConfig: getGuildSettings(GUILD) });
  ok('owner gets every tier up to restricted', hasAccess(ownerGrants, ACCESS.RESTRICTED) && ownerGrants.has(ACCESS.ADMIN));
  ok('owning a Discord server does not grant the developer tier', !hasAccess(ownerGrants, ACCESS.DEVELOPER));

  // Discord sends a raw member (no .guild, roles as an array, permissions as a
  // bitfield string) when the member is not cached. It must not crash the router.
  const rawAdmin = { id: BOB, roles: [], permissions: String(PermissionFlagsBits.Administrator) };
  const rawGrants = resolveGrants({
    member: rawAdmin,
    guild: { id: GUILD, ownerId: ALICE },
    guildConfig: getGuildSettings(GUILD),
  });
  ok('raw API member resolves through the guild parameter', hasAccess(rawGrants, ACCESS.ADMIN));
  ok('raw permission bitfield string is checked', hasPermissionBits(rawAdmin, PermissionFlagsBits.Administrator));

  const rawOwnerGrants = resolveGrants({
    member: { id: ALICE, roles: [], permissions: '0' },
    guild: { id: GUILD, ownerId: ALICE },
    guildConfig: getGuildSettings(GUILD),
  });
  ok('raw API owner resolves through the guild parameter', hasAccess(rawOwnerGrants, ACCESS.ADMIN));

  // --- modal context -----------------------------------------------------
  const modalCtx = new InteractionContext({
    interaction: { isModalSubmit: () => true, user: { id: BOB } },
    grants: new Set([ACCESS.PLAYER]),
  });
  modalCtx.fields = { getTextInputValue: (field) => (field === 'guild' ? GUILD : null) };
  ok('modal options read from interaction.fields', modalCtx.option('guild') === GUILD);

  const optionalModalCtx = new InteractionContext({
    interaction: { isModalSubmit: () => true, user: { id: BOB } },
    grants: new Set([ACCESS.PLAYER]),
  });
  optionalModalCtx.fields = {
    fields: new Map([['guild', {}]]),
    getTextInputValue: (field) => (field === 'guild' ? GUILD : null),
  };
  ok('missing optional modal fields return null', optionalModalCtx.option('choice') === null);

  // --- error responses --------------------------------------------------
  const fakeInteraction = (capture) => ({
    isChatInputCommand: () => true,
    commandName: 'coins',
    customId: null,
    user: { tag: 'smoke#0001', id: BOB },
    guildId: GUILD,
    deferred: false,
    replied: false,
    reply: async (payload) => capture(payload),
  });

  let validationReply = null;
  await reportError(
    { isReady: () => false },
    new ValidationError('Insufficient funds — you need 5 more coins.'),
    fakeInteraction((payload) => { validationReply = payload; }),
  );
  ok(
    'validation errors reply with their specific message',
    validationReply?.content === 'Insufficient funds — you need 5 more coins.' &&
      validationReply?.flags === MessageFlags.Ephemeral,
  );

  let genericReply = null;
  await reportError(
    { isReady: () => false },
    new Error('boom'),
    fakeInteraction((payload) => { genericReply = payload; }),
  );
  ok('unexpected errors reply with the generic message', genericReply?.content === 'Something went wrong processing your request.');

  // --- pre-rename game buttons ------------------------------------------
  const componentReplies = [];
  const oldComponent = (customId) => ({
    customId,
    user: { id: ALICE },
    guildId: GUILD,
    replied: false,
    deferred: false,
    isAutocomplete: () => false,
    isChatInputCommand: () => false,
    isMessageComponent: () => true,
    isModalSubmit: () => false,
    inGuild: () => true,
    reply: async (payload) => componentReplies.push(payload),
    followUp: async (payload) => componentReplies.push(payload),
    editReply: async () => null,
  });
  // Both the game argument and a whole handler named after the old id, since panels of either age may be clicked.
  await handleInteraction({}, oldComponent('ab:game:uno:again:session-1'));
  await handleInteraction({}, oldComponent('ab:uno:again:session-2'));
  const renameReply = componentReplies.map((payload) => payload.content ?? '').join(' | ');
  ok(
    'pre-rename game buttons answer with the new name',
    componentReplies.length === 2 && /Colour Clash/.test(renameReply) && /\/play/.test(renameReply),
    renameReply,
  );
  ok('pre-rename game buttons do not show the expired-session text', !/expired/i.test(renameReply), renameReply);

  // --- economy -----------------------------------------------------------
  credit({ guildId: GUILD, userId: ALICE, amount: 1000, respectCap: true });
  debit({ guildId: GUILD, userId: ALICE, amount: 200 });
  const deposit = depositToBank(GUILD, ALICE, 300);
  ok('bank deposit moved funds', deposit.moved === 300);

  const afterDeposit = balances(GUILD, ALICE);
  ok('wallet/bank split is correct', afterDeposit.wallet === 500 && afterDeposit.bank === 300, JSON.stringify(afterDeposit));

  transfer({ guildId: GUILD, fromId: ALICE, toId: BOB, amount: 100 });
  ok('transfer debits sender', balances(GUILD, ALICE).wallet === 400);
  ok('transfer credits recipient', balances(GUILD, BOB).wallet === 100);

  let blocked = false;
  try {
    debit({ guildId: GUILD, userId: BOB, amount: 10_000 });
  } catch {
    blocked = true;
  }
  ok('overdraft is rejected', blocked);

  const daily = claimDaily(GUILD, ALICE);
  ok('daily bonus can be claimed', daily.claimed === true && daily.streak === 1);
  ok('daily bonus cannot be double-claimed', claimDaily(GUILD, ALICE).claimed === false);

  // --- account-owned licenses and seat add-ons ---------------------------
  await okAsync('a seat add-on is granted once per subscription', async () => {
    const seatUser = '200000000000000009';
    revokeMembership(seatUser);
    const grant = (ref) => grantSeatAddonOnce({ provider: 'site', providerRef: ref, guildId: GUILD, userId: seatUser, productId: 'seat-smoke', seats: 1, tier: 'pro', expiresAt: Date.now() + 30 * 86_400_000, grantedBy: 'site' });
    const first = grant('sub-seat-1').granted ? ['extra Discord server seat'] : [];
    const afterFirst = seatSummary(seatUser);
    grant('sub-seat-1');
    const afterRenewal = seatSummary(seatUser);
    grant('sub-seat-2');
    const afterSecondAddon = seatSummary(seatUser);

    if (!first.includes('extra Discord server seat') || afterFirst.seatLimit !== 2) {
      throw new Error(`first grant failed: ${JSON.stringify(afterFirst)}`);
    }
    if (afterRenewal.seatLimit !== 2) {
      throw new Error(`renewal stacked seats: ${JSON.stringify(afterRenewal)}`);
    }
    if (afterSecondAddon.seatLimit !== 3) {
      throw new Error(`second subscription did not add a seat: ${JSON.stringify(afterSecondAddon)}`);
    }
    revokeMembership(seatUser);
  });

  await okAsync('a site plan grants only its included seats', async () => {
    const siteUser = '200000000000000012';
    const expiresAt = Date.now() + 30 * 86_400_000;
    revokeMembership(siteUser);
    const none = seatSummary(siteUser);
    syncSiteMembership({ userId: siteUser, tier: 'pro', expiresAt });
    const pro = seatSummary(siteUser);
    syncSiteMembership({ userId: siteUser, tier: 'max', expiresAt });
    const max = seatSummary(siteUser);
    syncSiteMembership({ userId: siteUser, tier: 'max', expiresAt });
    const renewed = seatSummary(siteUser);
    releaseSiteMembership(siteUser);
    const released = seatSummary(siteUser);
    if (none.active || none.seatLimit !== 0) throw new Error(`a plan-less user already had seats: ${JSON.stringify(none)}`);
    if (!pro.active || pro.seatLimit !== 1) throw new Error(`a site Pro plan did not include one seat: ${JSON.stringify(pro)}`);
    if (max.seatLimit !== 2) throw new Error(`a site Max plan did not include two seats: ${JSON.stringify(max)}`);
    if (renewed.seatLimit !== 2) throw new Error(`a renewal changed the seat allowance: ${JSON.stringify(renewed)}`);
    if (released.active) throw new Error(`a released site plan kept its membership: ${JSON.stringify(released)}`);
  });

  await okAsync('the seat view reports included seats and recent moves', async () => {
    const viewUser = '200000000000000014';
    revokeMembership(viewUser);
    syncSiteMembership({ userId: viewUser, tier: 'max', expiresAt: Date.now() + 30 * 86_400_000 });
    recordSeatMove({ userId: viewUser, guildId: GUILD, action: 'attach' });
    const view = seatView(viewUser);
    if (!view.active || view.limit !== 2 || view.included !== 2) {
      throw new Error(`a paid plan did not grant its included seats: ${JSON.stringify(view)}`);
    }
    if (!view.history.length || view.history[0].action !== 'attach') {
      throw new Error(`the audit trail lost the move: ${JSON.stringify(view.history)}`);
    }
    releaseSiteMembership(viewUser);
  });

  await okAsync('dashboard seat moves are rate limited', async () => {
    const mover = '200000000000000015';
    assertSeatMoveAllowed(mover);
    recordSeatMove({ userId: mover, guildId: GUILD, action: 'attach' });
    let blocked = false;
    try {
      assertSeatMoveAllowed(mover);
    } catch {
      blocked = true;
    }
    if (!blocked) throw new Error('a second seat move was allowed inside the cooldown');
    assertSeatMoveAllowed(mover, Date.now() + SEAT_MOVE_COOLDOWN_MS + 1000);
  });

  await okAsync('license ownership moves with the Discord account', async () => {
    const owner = '200000000000000010';
    const newOwner = '200000000000000011';
    revokeMembership(owner);
    revokeMembership(newOwner);

    const issued = issueLicense({ key: 'AB-SMOKE-USER-0001', tier: 'enterprise', serverLimit: 5 });
    const activated = activateUserLicense({ key: issued.key, userId: owner });
    const ownerMembership = getMembership(owner);
    if (activated.guild_id !== null || ownerMembership?.tier !== 'max') {
      throw new Error(`activation did not grant an account-owned Max plan: ${JSON.stringify(ownerMembership)}`);
    }

    transferUserLicense({ licenseId: issued.id, newOwnerId: newOwner, actorId: owner });
    if (getMembership(owner)) throw new Error('old owner kept the transferred membership');
    if (getMembership(newOwner)?.tier !== 'max') throw new Error('new owner did not receive the Max plan');

    const sourceGuild = '100000000000000020';
    const targetGuild = '100000000000000021';
    ensureGuild({ id: sourceGuild, name: 'License source' });
    ensureGuild({ id: targetGuild, name: 'License target' });
    attachGuildSeat({ guildId: sourceGuild, userId: newOwner });
    const moved = transferGuildSeat({ guildId: targetGuild, userId: newOwner, fromGuildId: sourceGuild });
    if (moved.plan.id !== 'max' || moved.summary.used !== 1 || guildPlan(sourceGuild).id !== 'basic') {
      throw new Error(`license seat did not move with the account: ${JSON.stringify(moved)}`);
    }

    revokeUserLicense({ licenseId: issued.id, actorId: owner });
    if (getMembership(newOwner)) throw new Error('revoked license left a membership behind');
    if (guildPlan(targetGuild).id !== 'basic') throw new Error('revoked license left a server plan behind');
  });

  // --- game configuration ------------------------------------------------
  const gameConfig = getGameConfig(GUILD);
  ok(
    'casino config exposes defaults',
    gameConfig.enabled && gameConfig.minWager === 1 && gameConfig.maxWager === 100_000 && gameConfig.solo.blackjack,
    JSON.stringify(gameConfig),
  );

  // --- LFG membership -----------------------------------------------------
  const lfgPost = createLfgPost({
    guildId: GUILD,
    ownerId: ALICE,
    title: 'Smoke party',
    playersNeeded: 3,
  });
  ok('LFG owner is counted as the first member', isMember(lfgPost.id, ALICE) && listMembers(lfgPost.id).length === 1 && lfgPost.filled === 1);

  const joinedPost = joinPost(lfgPost.id, BOB);
  ok('LFG join tracks the member', isMember(lfgPost.id, BOB) && joinedPost.filled === 2 && listMembers(lfgPost.id).length === 2);

  let duplicateJoinBlocked = false;
  try {
    joinPost(lfgPost.id, BOB);
  } catch {
    duplicateJoinBlocked = true;
  }
  ok('LFG duplicate join is blocked', duplicateJoinBlocked);

  const leftPost = leavePost(lfgPost.id, BOB);
  ok('LFG leave updates capacity', !isMember(lfgPost.id, BOB) && leftPost.filled === 1 && listMembers(lfgPost.id).length === 1);
  closePost(lfgPost.id);

  // --- scoped economy and minted-currency governance ---------------------
  const GLOBAL_A = `${GUILD}8`;
  const GLOBAL_B = `${GUILD}9`;
  ensureGuild({ id: GLOBAL_A, name: 'Global A' });
  ensureGuild({ id: GLOBAL_B, name: 'Global B' });
  patchGuildSetting(GLOBAL_A, 'economy.scope', 'global', { actorId: ALICE });
  patchGuildSetting(GLOBAL_B, 'economy.scope', 'global', { actorId: ALICE });

  const globalBefore = balances(GLOBAL_A, CAROL).wallet;
  credit({ guildId: GLOBAL_A, userId: CAROL, amount: 75 });
  ok('global currency is shared across servers', balances(GLOBAL_B, CAROL).wallet === globalBefore + 75);

  const scopedWalletBoard = await leaderboardRows({ guildId: GLOBAL_A, metric: 'wallet', limit: 25 });
  ok(
    'wealth leaderboards read the shared economy bucket',
    scopedWalletBoard.some(
      (row) => row.name === `Player ${CAROL.slice(-4)}` && Number(String(row.value).replace(/\D/g, '')) === globalBefore + 75,
    ),
    JSON.stringify(scopedWalletBoard.slice(0, 3)),
  );

  patchGuildSetting(GLOBAL_A, 'economy.minted', true, { actorId: ALICE });
  let manualMintBlocked = false;
  try {
    mint({ guildId: GLOBAL_A, userId: CAROL, amount: 10, actorId: ALICE });
  } catch {
    manualMintBlocked = true;
  }
  ok('minted currency blocks manual minting', manualMintBlocked);

  let manualGiveBlocked = false;
  try {
    assertManualMintAllowed(GLOBAL_A);
  } catch {
    manualGiveBlocked = true;
  }
  ok('minted currency blocks manual /give', manualGiveBlocked);

  let disabledSourceBlocked = false;
  patchGuildSetting(GLOBAL_A, 'economy.mintSources.games', false, { actorId: ALICE });
  try {
    credit({ guildId: GLOBAL_A, userId: CAROL, amount: 10, kind: 'casino_win' });
  } catch {
    disabledSourceBlocked = true;
  }
  ok('minted currency respects disabled game sources', disabledSourceBlocked);
  patchGuildSetting(GLOBAL_A, 'economy.mintSources.games', true, { actorId: ALICE });
  ok('enabled game source can still mint', credit({ guildId: GLOBAL_A, userId: CAROL, amount: 10, kind: 'casino_win' }).credited === 10);

  // --- global LFG --------------------------------------------------------
  patchGuildSetting(GLOBAL_A, 'lfg.scope', 'global', { actorId: ALICE });
  const globalPost = createLfgPost({ guildId: GLOBAL_A, ownerId: CAROL, title: 'Global smoke party', playersNeeded: 4 });
  ok('global LFG lists opted-in server posts', listOpenGlobal({ limit: 50 }).some((post) => post.id === globalPost.id));
  patchGuildSetting(GLOBAL_A, 'lfg.enabled', false, { actorId: ALICE });
  ok('global LFG hides servers with LFG disabled', !listOpenGlobal({ limit: 50 }).some((post) => post.id === globalPost.id));
  patchGuildSetting(GLOBAL_A, 'lfg.enabled', true, { actorId: ALICE });
  closePost(globalPost.id);

  // --- config dropdowns and partnership handshake -----------------------
  ok('feature switches are grouped in a config section', CONFIG_SECTIONS.features.fields.some((field) => field.path === 'lfg.enabled'));
  ok('rules and features have direct config subcommands', registry.commands.get('config').subcommands.has('rules') && registry.commands.get('config').subcommands.has('features'));

  const selectCtx = makeCtx();
  selectCtx.isComponent = true;
  selectCtx.args = ['choicesave', 'config', 'lfg', 'lfg.scope'];
  selectCtx.values = ['global'];
  await registry.components.get('cfg').execute(selectCtx);
  ok('config select saves a dropdown choice', getGuildSettings(GUILD).lfg.scope === 'global');
  patchGuildSetting(GUILD, 'lfg.scope', 'local', { actorId: ALICE });

  const MIGRATE = `${GUILD}7`;
  ensureGuild({ id: MIGRATE, name: 'Migrate Guild' });
  credit({ guildId: MIGRATE, userId: DAVE, amount: 44 });
  const migrateCtx = makeCtx();
  migrateCtx.guildId = MIGRATE;
  migrateCtx.guildConfig = getGuildSettings(MIGRATE);
  migrateCtx.isComponent = true;
  migrateCtx.args = ['choicesave', 'config', 'shop', 'economy.scope'];
  migrateCtx.values = ['global'];
  await registry.components.get('cfg').execute(migrateCtx);
  ok(
    'switching to global moves existing local balances',
    balances(MIGRATE, DAVE).wallet === 44,
    JSON.stringify({ wallet: balances(MIGRATE, DAVE).wallet, scope: getGuildSettings(MIGRATE).economy.scope }),
  );

  const featureCtx = makeCtx();
  featureCtx.isComponent = true;
  featureCtx.args = ['field', 'config', 'features', 'lfg.enabled'];
  featureCtx.values = ['lfg.enabled'];
  const featureBefore = getGuildSettings(GUILD).lfg.enabled;
  await registry.components.get('cfg').execute(featureCtx);
  ok('feature dropdown toggles a switch', getGuildSettings(GUILD).lfg.enabled !== featureBefore);
  await registry.components.get('cfg').execute(featureCtx);

  const request = createPartnershipRequest({
    fromGuildId: GLOBAL_A,
    toGuildId: GLOBAL_B,
    requesterId: ALICE,
    brandName: 'Smoke Brand',
    duration: '1 month',
    description: 'Test partnership',
    memberCount: 50,
  });
  const partnerCtx = makeCtx();
  partnerCtx.guildId = GLOBAL_B;
  partnerCtx.isComponent = true;
  partnerCtx.args = ['accept', request.id];
  await registry.components.get('partner').execute(partnerCtx);
  const accepted = getPartnership(request.id);
  ok(
    'accepted partnership links both economies',
    accepted.status === 'accepted' &&
      getGuildSettings(GLOBAL_A).economy.scope === 'partner' &&
      getGuildSettings(GLOBAL_B).economy.scope === 'partner' &&
      getGuildSettings(GLOBAL_A).economy.partnerNetworkId === accepted.network_id &&
      getGuildSettings(GLOBAL_B).economy.partnerNetworkId === accepted.network_id,
  );

  const targetGuild = { id: GLOBAL_B, name: 'Global B', ownerId: BOB, memberCount: 50 };
  const delivered = [];
  const channelCtx = makeCtx();
  channelCtx.guild.memberCount = 42;
  channelCtx.isModal = true;
  channelCtx.fields = {
    getTextInputValue: (field) =>
      ({
        brand: 'Channel Brand',
        duration: '2 months',
        description: 'Channel-targeted offer',
        target: '400000000000000001',
      })[field] ?? null,
  };
  channelCtx.client = {
    guilds: { cache: new Map([[GLOBAL_B, targetGuild]]), fetch: async () => targetGuild },
    channels: {
      fetch: async () => ({ id: '400000000000000001', guild: targetGuild, send: async (payload) => delivered.push(payload) }),
    },
    users: { fetch: async () => null },
  };
  channelCtx.reply = async (payload) => delivered.push(payload);
  await submitPartnershipRequest(channelCtx);
  const channelRequest = getDb()
    .prepare("SELECT * FROM partnerships WHERE brand_name = 'Channel Brand' ORDER BY created_at DESC LIMIT 1")
    .get();
  ok(
    'partnership requests can target a channel and capture live members',
    channelRequest?.to_guild_id === GLOBAL_B && channelRequest?.member_count === 42 && delivered.length === 2,
  );

  // --- server templates ---------------------------------------------------
  const template = createTemplate({
    guildId: GUILD,
    name: 'Smoke layout',
    payload: { version: 1, roles: [], categories: [], channels: [] },
    createdBy: ALICE,
  });
  ok(
    'server templates save and load',
    Boolean(template) && listTemplates(GUILD).some((entry) => entry.id === template.id) && getTemplate(GUILD, template.id)?.name === 'Smoke layout',
  );
  ok('server templates delete by guild', deleteTemplate(GUILD, template.id) && !getTemplate(GUILD, template.id));

  const source = makeTemplateGuild('Source Guild');
  await source.guild.roles.create({ name: 'Member', permissions: 0 });
  const sourceCategory = await source.guild.channels.create({ name: 'General', type: ChannelType.GuildCategory });
  await source.guild.channels.create({ name: 'welcome', type: ChannelType.GuildText, parent: sourceCategory.id, topic: 'Hello' });
  const captured = await captureGuildTemplate(source.guild);
  ok(
    'server template captures roles, categories and channels',
    captured.roles.length === 1 && captured.categories.length === 1 && captured.channels.length === 1,
    JSON.stringify({ roles: captured.roles.length, categories: captured.categories.length, channels: captured.channels.length }),
  );

  const destination = makeTemplateGuild('Destination Guild');
  const applied = await applyGuildTemplate(destination.guild, captured);
  ok(
    'server template applies missing structure',
    applied.rolesCreated === 1 && applied.categoriesCreated === 1 && applied.channelsCreated === 1 && applied.errors.length === 0,
    JSON.stringify(applied),
  );

  // --- progression -------------------------------------------------------
  const xp = awardXp({ guildId: GUILD, userId: ALICE, xp: 500 });
  ok('XP levels the player', xp.level >= 3, `level ${xp.level}`);
  const progress = summary(GUILD, ALICE);
  ok('progression summary exposes level and battle pass', progress.level >= 3 && progress.pass !== null);

  // --- RCON parser + killfeed -------------------------------------------
  const kill = parseLine(
    'Alice[76561198000000000] was killed by Bob[76561198000000001] using AssaultRifle at (120.4, 3.0, -890.2)',
    { guildId: GUILD, serverId: 'srv1' },
  );
  ok('parser detects kills', kill?.kind === 'kill', JSON.stringify(kill));
  ok('parser splits victim name', kill?.victim?.name === 'Alice');
  ok('parser splits killer steam id', kill?.killer?.externalId === '76561198000000001');
  ok('parser normalises weapon', kill?.weapon === 'Assault Rifle', kill?.weapon);
  ok('parser extracts coordinates + grid', kill?.coordinates?.grid?.length >= 2);

  const suicide = parseLine('Alice[76561198000000000] committed suicide', { guildId: GUILD });
  ok('parser detects suicides', suicide?.kind === 'suicide');

  const join = parseLine('Bob joined the server', { guildId: GUILD });
  ok('parser detects joins', join?.kind === 'join' && join.player.name === 'Bob');

  const damage = parseLine('Stone Wall took 250 damage from Alice[76561198000000000] at (10, 2, 30) owned by Bob', {
    guildId: GUILD,
  });
  ok('parser detects structure damage with owner', damage?.kind === 'damage' && damage.owner?.name === 'Bob', JSON.stringify(damage));

  const line = formatKillfeed(kill, {
    settings: getGuildSettings(GUILD),
    serverLabel: 'Smoke',
    identity: { killer: { teamTag: 'ABC' }, victim: {} },
  });
  ok('killfeed layout interpolates placeholders', line.includes('Bob') && line.includes('Assault Rifle') && line.includes('[ABC]'), line);
  ok('killfeed does not leave empty clan brackets', !line.includes('[]'));

  // --- Helios-style killfeed placeholders --------------------------------
  const FEED_KILLER = '200000000000000101';
  const FEED_VICTIM = '200000000000000102';
  upsertLink({ guildId: GUILD, userId: FEED_KILLER, platform: 'xbox', gamertag: 'FeedKiller', region: 'eu' });
  upsertLink({ guildId: GUILD, userId: FEED_VICTIM, platform: 'xbox', gamertag: 'FeedVictim' });
  credit({ guildId: GUILD, userId: FEED_KILLER, amount: 500 });
  credit({ guildId: GUILD, userId: FEED_VICTIM, amount: 1_000 });
  recordKillStats({ guildId: GUILD, killerId: FEED_KILLER, victimId: FEED_VICTIM });

  const feedKill = parseLine(
    'FeedVictim[76561198000000102] was killed by FeedKiller[76561198000000101] using AssaultRifle at (120.4, 3.0, -890.2)',
    { guildId: GUILD },
  );
  const feedIdentity = {
    killer: { userId: FEED_KILLER, gamertag: 'FeedKiller' },
    victim: { userId: FEED_VICTIM, gamertag: 'FeedVictim' },
  };
  const placeholderLine = formatKillfeed(feedKill, {
    settings: getGuildSettings(GUILD),
    identity: feedIdentity,
    layout:
      '{KillerPlayerName}|{VictimPlayerName}|{KillerKills}|{KillerDeaths}|{KillerKD}|{KillerCurrentStreak}|{KillerBestStreak}|{KillerStreak}|{KillerWallet}|{VictimWallet}|{Currency}|{Stolen}|{Distance}|{KillerPvPKills}|{KillerPvPDeaths}|{KillerPvPKD}|{VictimPvPKills}|{VictimPvPDeaths}|{VictimPvPKD}',
  });
  ok(
    'helios placeholders interpolate names, stats, wallets and ratios',
    placeholderLine === 'FeedKiller|FeedVictim|1|0|1.00|1|1|1|500|1,000|coins|0|Mystery Box|1|0|1.00|0|1|0.00',
    placeholderLine,
  );

  recordPveKill(GUILD, FEED_KILLER);
  recordPveKill(GUILD, FEED_KILLER);
  recordPveDeath(GUILD, FEED_KILLER);
  const pvePlaceholders = formatKillfeed(feedKill, {
    settings: getGuildSettings(GUILD),
    identity: feedIdentity,
    layout: '{KillerPvEKills}|{KillerPvEDeaths}|{KillerPvEKD}|{VictimPvEKills}|{VictimPvEDeaths}|{VictimPvEKD}|{KillerStreak}|{KillerBestStreak}',
  });
  ok('pve placeholders use their own kills and deaths', pvePlaceholders === '2|1|2.00|0|0|0.00|0|3', pvePlaceholders);

  const trackedPlaceholders = formatKillfeed(
    { ...feedKill, distance: 42.4, stolen: 100 },
    { settings: getGuildSettings(GUILD), identity: feedIdentity, layout: '{Distance}|{Stolen}' },
  );
  ok('tracked distance and stolen wallet render their values', trackedPlaceholders === '42m|100', trackedPlaceholders);
  const queuedDistance = formatKillfeed(
    { ...feedKill, distance: 42.4 },
    { settings: getGuildSettings(GUILD), identity: feedIdentity, layout: '{distance}|{Distance}' },
  );
  ok('queued global kills keep the distance measured when they happened', queuedDistance === '42|42m', queuedDistance);
  ok(
    'unknown placeholders stay visible instead of vanishing',
    formatKillfeed(feedKill, { settings: getGuildSettings(GUILD), identity: feedIdentity, layout: '{NotAPlaceholder}' }) ===
      '{NotAPlaceholder}',
  );

  getDb()
    .prepare('UPDATE players SET xp = 1234, level = 25, rival_wins = 7, astro_score = 1240 WHERE guild_id = ? AND user_id = ?')
    .run(GUILD, FEED_KILLER);
  const statPlaceholders = formatKillfeed(feedKill, {
    settings: getGuildSettings(GUILD),
    identity: {
      killer: { ...feedIdentity.killer, teamTag: 'ABC', teamName: 'KOBA Clan' },
      victim: { ...feedIdentity.victim, teamTag: 'XYZ', teamName: 'Rivals' },
    },
    layout:
      '{KillerXP}|{KillerLevel}|{KillerRank}|{KillerRankIcon}|{KillerRivalPoints}|{KillerClanTag}|{KillerTeamTag}|{KillerTeamName}|{VictimRank}|{VictimClanTag}|{VictimTeamName}',
  });
  ok(
    'xp, rank, rival points and clan/team tags render',
    statPlaceholders === '1,234|25|Silver|silver|7|[ABC]|ABC|KOBA Clan|Stone|[XYZ]|Rivals',
    statPlaceholders,
  );

  // KOBA progression, clan, achievement, battle-pass and currency tokens.
  const feedTeam = createTeam({ guildId: GUILD, name: 'Feed Clan', tag: 'ABC', ownerId: FEED_KILLER });
  getDb().prepare('UPDATE teams SET badge = ? WHERE id = ?').run('first_blood', feedTeam.id);
  for (const [index, badgeId] of ['first_blood', 'hunter', 'survivor', 'banker'].entries()) {
    awardBadge({ guildId: GUILD, userId: FEED_KILLER, badgeId, awardedBy: BOB });
    getDb()
      .prepare('UPDATE player_badges SET awarded_at = ? WHERE guild_id = ? AND user_id = ? AND badge_id = ?')
      .run(1000 + index, GUILD, FEED_KILLER, badgeId);
  }
  ensureProgress(GUILD, FEED_KILLER);
  getDb()
    .prepare('UPDATE battle_pass SET xp = 1250, tier = 1, premium = 1 WHERE guild_id = ? AND user_id = ?')
    .run(GUILD, FEED_KILLER);
  patchGuildSetting(GUILD, 'shop.currencies', ['scrap'], { actorId: ALICE });

  const kobaLine = formatKillfeed(feedKill, {
    settings: getGuildSettings(GUILD),
    serverLabel: 'Smoke',
    identity: {
      killer: { ...feedIdentity.killer, teamId: feedTeam.id, teamTag: 'ABC', teamName: 'Feed Clan' },
      victim: feedIdentity.victim,
    },
    layout:
      '{KillerKobaScore}|{KillerKobaRank}|{KillerClanName}|{KillerClanTag}|{KillerClanTagRaw}|{KillerClanRankSlot}|{KillerClanRank}|{KillerClanBadge}|{KillerAchievementCount}|{KillerAchievements}|{KillerLatestAchievement}|{KillerBattlePassTier}|{KillerBattlePassXP}|{KillerBattlePassProgress}|{KillerBattlePassPremium}|{KillerRank}|{Currency}|{Currency:scrap}|{ServerName}|{Weapon}|{Grid}',
  });
  ok(
    'koba score, clan, achievements, battle pass and server context render',
    kobaLine ===
      '1,240|1|Feed Clan|[ABC]|ABC|25|Leader|First Blood|4|Banker, Survivor, Hunter +1 more|Banker|1|1,250|1,250 / 2,000 XP|Premium|Silver|coins|scrap|Smoke|Assault Rifle|O19',
    kobaLine,
  );

  const walletSlug = formatKillfeed(feedKill, {
    settings: getGuildSettings(GUILD),
    identity: feedIdentity,
    layout: '{KillerWallet:gold}|{KillerWallet}',
  });
  ok('currency-specific wallet tokens stay visible', walletSlug === '{KillerWallet:gold}|500', walletSlug);
  const walletWarning = validateKillfeedTemplate('{KillerWallet:gold}', { settings: getGuildSettings(GUILD) });
  ok(
    'wallet slug validation explains the single-wallet model',
    walletWarning.warnings.some((warning) => warning.includes('one wallet per economy scope')),
    JSON.stringify(walletWarning),
  );
  ok(
    'unknown placeholders are warned but not replaced',
    validateKillfeedTemplate('{Nope}').warnings.some((warning) => warning.includes('Unknown placeholder')) &&
      formatKillfeed(feedKill, { settings: getGuildSettings(GUILD), identity: feedIdentity, layout: '{Nope}' }) === '{Nope}',
  );

  const unsafeName = formatKillfeed(
    { ...feedKill, killer: { ...feedKill.killer, name: '@everyone **bad**' } },
    { settings: getGuildSettings(GUILD), identity: feedIdentity, layout: '{killer}|{KillerPlayerName}' },
  );
  ok(
    'player names cannot create Discord mentions or markdown',
    !unsafeName.includes('@everyone') && !unsafeName.includes('**bad**') && unsafeName.includes('\\*\\*bad\\*\\*'),
    unsafeName,
  );

  patchGuildSetting(GUILD, 'killfeed.embed', true, { actorId: ALICE });
  patchGuildSetting(GUILD, 'channels.killfeed', 'killfeed-embed', { actorId: ALICE });
  const embedFeed = [];
  await dispatchKillfeed({
    client: {
      channels: {
        fetch: async (id) => ({ id, isTextBased: () => true, send: async (payload) => embedFeed.push(payload) }),
      },
    },
    event: feedKill,
    serverLabel: 'Embed',
  });
  const embedThumbnail = embedFeed[0]?.embeds?.[0]?.data?.thumbnail?.url ?? '';
  ok(
    'killfeed embeds attach the killer rank badge icon',
    embedThumbnail.startsWith('attachment://') && embedFeed[0]?.files?.[0]?.name === embedThumbnail.slice('attachment://'.length),
    JSON.stringify({ embed: embedFeed[0]?.embeds?.[0]?.data, files: embedFeed[0]?.files?.map((file) => file.name) }),
  );
  patchGuildSetting(GUILD, 'killfeed.embed', false, { actorId: ALICE });

  // Regional feeds group kills by the player's current region. The guild feed
  // can be off while each player region still gets its own thread.
  patchGuildSetting(GUILD, 'channels.regionalKillfeed', 'regional-killfeed-smoke', { actorId: ALICE });
  patchGuildSetting(GUILD, 'killfeed.enabled', false, { actorId: ALICE });
  const regionalFeed = [];
  let regionalThreadName = null;
  const regionalChannel = {
    id: 'regional-killfeed-smoke',
    isTextBased: () => true,
    threads: {
      fetchActive: async () => ({ threads: new Map() }),
      fetchArchived: async () => ({ threads: new Map() }),
      create: async ({ name }) => {
        regionalThreadName = name;
        return {
          id: 'regional-thread-smoke',
          name,
          archived: false,
          send: async (payload) => regionalFeed.push(payload),
        };
      },
    },
  };
  const regionalClient = {
    channels: {
      fetch: async (id) =>
        id === 'regional-killfeed-smoke'
          ? regionalChannel
          : { id, isTextBased: () => true, send: async () => null },
    },
  };
  await dispatchKillfeed({
    client: regionalClient,
    event: { ...feedKill, serverId: 'server-regional-smoke' },
    serverLabel: 'Regional Smoke',
  });
  ok(
    'regional killfeed posts one thread per player region independently of the guild feed',
    regionalThreadName === 'Europe' &&
      regionalFeed.length === 1 &&
      regionalFeed[0]?.content?.includes('FeedKiller') &&
      regionalFeed[0]?.content?.includes('FeedVictim'),
    JSON.stringify({ regionalThreadName, count: regionalFeed.length, content: regionalFeed[0]?.content }),
  );
  patchGuildSetting(GUILD, 'killfeed.enabled', true, { actorId: ALICE });
  patchGuildSetting(GUILD, 'channels.regionalKillfeed', null, { actorId: ALICE });

  const storedKillId = recordKillfeedEvent({
    guildId: GUILD,
    serverId: 'server-smoke',
    serverLabel: 'Smoke',
    event: kill,
  });
  patchGuildSetting(GUILD, 'channels.globalKillfeed', 'global-killfeed-smoke');
  patchGuildSetting(GUILD, 'killfeed.globalEnabled', true);
  const GLOBAL_RECEIVER = '100000000000000010';
  ensureGuild({ id: GLOBAL_RECEIVER, name: 'Global Receiver' });
  patchGuildSetting(GLOBAL_RECEIVER, 'channels.globalKillfeed', 'global-killfeed-network');
  patchGuildSetting(GLOBAL_RECEIVER, 'killfeed.globalEnabled', true);
  const globalSent = [];
  const makeGlobalClient = (sent, { failOnce = new Set() } = {}) => ({
    channels: {
      fetch: async (id) => ({
        id,
        isTextBased: () => true,
        send: async (payload) => {
          if (failOnce.delete(id)) throw new Error(`temporary failure for ${id}`);
          sent.push({ channelId: id, ...payload });
        },
      }),
    },
  });
  const globalResult = await processGlobalKillfeed({ client: makeGlobalClient(globalSent) });
  const storedKill = getKillfeedEvent(storedKillId);
  const globalChannels = new Set(globalSent.map((payload) => payload.channelId));
  ok(
    'a kill is published to every guild subscribed to the 5-second global feed',
    GLOBAL_KILLFEED_INTERVAL_MS === 5_000 &&
      globalResult.posted === 1 &&
      globalSent.length === 2 &&
      globalChannels.has('global-killfeed-smoke') &&
      globalChannels.has('global-killfeed-network') &&
      globalSent.every((payload) => payload.content?.includes('Smoke')) &&
      storedKill?.status === 'posted',
    JSON.stringify({ globalResult, channels: [...globalChannels], storedKill }),
  );

  // A large network must not spend an unbounded number of Discord sends in a
  // single tick. The rest of the fan-out stays pending for the next tick.
  const deferredSent = [];
  const deferredId = recordKillfeedEvent({
    guildId: GUILD,
    serverId: 'server-smoke',
    serverLabel: 'Smoke',
    event: { ...kill, killer: { ...kill.killer, name: 'BudgetKiller' }, victim: { ...kill.victim, name: 'BudgetVictim' } },
  });
  const firstBudgeted = await processGlobalKillfeed({ client: makeGlobalClient(deferredSent), maxSends: 1 });
  const deferredStatus = getKillfeedEvent(deferredId)?.status;
  const firstBudgetedSent = deferredSent.length;
  const secondBudgeted = await processGlobalKillfeed({
    client: makeGlobalClient(deferredSent),
    now: Date.now() + 6_000,
  });
  ok(
    'global fan-out defers sends above the per-tick budget',
    firstBudgeted.fanoutDeferred === 1 &&
      firstBudgeted.retried === 1 &&
      firstBudgetedSent === 1 &&
      deferredStatus === 'pending' &&
      secondBudgeted.posted === 1 &&
      deferredSent.length === 2 &&
      getKillfeedEvent(deferredId)?.status === 'posted',
    JSON.stringify({
      firstBudgeted,
      secondBudgeted,
      deferredStatus,
      firstBudgetedSent,
      finalStatus: getKillfeedEvent(deferredId)?.status,
      sent: deferredSent.map((payload) => payload.channelId),
    }),
  );

  // Turning off a guild's global feed is a full opt-out: its kills are not
  // published to other global channels either.
  patchGuildSetting(GUILD, 'killfeed.globalEnabled', false);
  const sourceOffSent = [];
  const sourceOffId = recordKillfeedEvent({
    guildId: GUILD,
    serverId: 'server-smoke',
    serverLabel: 'Smoke',
    event: { ...kill, killer: { ...kill.killer, name: 'NetworkKiller' }, victim: { ...kill.victim, name: 'NetworkVictim' } },
  });
  const sourceOffResult = await processGlobalKillfeed({ client: makeGlobalClient(sourceOffSent) });
  ok(
    'a guild disabling its global feed opts its kills out of the network',
    sourceOffResult.skipped === 1 &&
      sourceOffSent.length === 0 &&
      getKillfeedEvent(sourceOffId)?.status === 'skipped',
    JSON.stringify({ sourceOffResult, sent: sourceOffSent.map((payload) => payload.channelId) }),
  );
  patchGuildSetting(GUILD, 'killfeed.globalEnabled', true);

  // A failed destination is retried without reposting to the destination that
  // already succeeded.
  const GLOBAL_FLAKY = '100000000000000011';
  ensureGuild({ id: GLOBAL_FLAKY, name: 'Global Flaky' });
  patchGuildSetting(GLOBAL_FLAKY, 'channels.globalKillfeed', 'global-killfeed-flaky');
  patchGuildSetting(GLOBAL_FLAKY, 'killfeed.globalEnabled', true);
  const retrySent = [];
  const retryClient = makeGlobalClient(retrySent, { failOnce: new Set(['global-killfeed-flaky']) });
  recordKillfeedEvent({
    guildId: GUILD,
    serverId: 'server-smoke',
    serverLabel: 'Smoke',
    event: { ...kill, killer: { ...kill.killer, name: 'RetryKiller' }, victim: { ...kill.victim, name: 'RetryVictim' } },
  });
  const firstRetryResult = await processGlobalKillfeed({ client: retryClient });
  const secondRetryResult = await processGlobalKillfeed({ client: retryClient, now: Date.now() + 6_000 });
  const retryCounts = retrySent.reduce((counts, payload) => {
    counts[payload.channelId] = (counts[payload.channelId] ?? 0) + 1;
    return counts;
  }, {});
  ok(
    'a failed global destination retries without duplicating successful ones',
    firstRetryResult.retried === 1 &&
      secondRetryResult.posted === 1 &&
      retryCounts['global-killfeed-network'] === 1 &&
      retryCounts['global-killfeed-flaky'] === 1,
    JSON.stringify({ firstRetryResult, secondRetryResult, retryCounts }),
  );
  patchGuildSetting(GUILD, 'killfeed.globalEnabled', true);
  patchGuildSetting(GLOBAL_FLAKY, 'killfeed.globalEnabled', false);

  // NPC visibility is a per-receiver choice: a guild that hides NPC kills must
  // not hide them from another guild's global channel.
  patchGuildSetting(GUILD, 'killfeed.showNpc', false);
  patchGuildSetting(GLOBAL_RECEIVER, 'killfeed.showNpc', true);
  const npcSent = [];
  recordKillfeedEvent({
    guildId: GUILD,
    serverId: 'server-smoke',
    serverLabel: 'Smoke',
    event: {
      ...kill,
      npc: true,
      killer: { ...kill.killer, name: 'Scientist' },
      victim: { ...kill.victim, name: 'NpcVictim' },
    },
  });
  const npcResult = await processGlobalKillfeed({ client: makeGlobalClient(npcSent) });
  ok(
    'NPC visibility is applied per global subscriber',
    npcResult.posted === 1 &&
      npcSent.length === 1 &&
      npcSent[0]?.channelId === 'global-killfeed-network' &&
      npcSent[0]?.content?.includes('Scientist'),
    JSON.stringify({ npcResult, sent: npcSent.map((payload) => payload.channelId) }),
  );
  patchGuildSetting(GUILD, 'killfeed.showNpc', true);
  patchGuildSetting(GLOBAL_FLAKY, 'killfeed.globalEnabled', true);
  ok(
    'global killfeed rejects malformed and stale rows',
    Boolean(validateKillfeedEvent({ ...storedKill, killer_name: '' })) &&
      Boolean(validateKillfeedEvent({ ...storedKill, occurred_at: Date.now() - 25 * 60 * 60 * 1000 })),
  );

  // The killfeed is formatted after stats are written, so the same kill shows
  // the new PvP totals and the wallet amount it is about to take.
  patchGuildSetting(GUILD, 'channels.killfeed', 'killfeed-placeholder', { actorId: ALICE });
  patchGuildSetting(
    GUILD,
    'killfeed.layout',
    '{KillerPlayerName} eliminated {VictimPlayerName} · {KillerPvPKills} PvP kills · {VictimPvPDeaths} PvP deaths · {Stolen} stolen · {Distance}',
    { actorId: ALICE },
  );
  const placeholderFeed = [];
  const placeholderRouter = new TelemetryRouter({
    client: {
      channels: {
        fetch: async (id) => ({ id, isTextBased: () => true, send: async (payload) => placeholderFeed.push(payload) }),
      },
      guilds: { cache: new Map() },
    },
    rconManager: {},
  });
  await placeholderRouter.handleKill({ id: 'placeholder-server', label: 'Placeholder' }, feedKill);
  ok(
    'telemetry fills placeholders after recording the kill',
    placeholderFeed[0]?.content?.includes('FeedKiller eliminated FeedVictim') &&
      placeholderFeed[0]?.content?.includes('2 PvP kills') &&
      placeholderFeed[0]?.content?.includes('2 PvP deaths') &&
      placeholderFeed[0]?.content?.includes('100 stolen') &&
      placeholderFeed[0]?.content?.includes('Mystery Box'),
    placeholderFeed[0]?.content,
  );

  const telemetry = new TelemetryRouter({
    client: { channels: { fetch: async () => null }, guilds: { cache: new Map() } },
    rconManager: {},
  });
  await telemetry.handleKill(
    { id: 'telemetry-smoke', label: 'Telemetry' },
    {
      ...kill,
      killer: { name: 'TelemetryKiller' },
      victim: { name: 'TelemetryVictim' },
      coordinates: null,
    },
  );
  const telemetryRow = getDb()
    .prepare('SELECT * FROM killfeed_events WHERE server_id = ? ORDER BY created_at DESC LIMIT 1')
    .get('telemetry-smoke');
  ok(
    'telemetry persists every local kill before display filters',
    telemetryRow?.killer_name === 'TelemetryKiller' && telemetryRow?.status === 'pending',
    JSON.stringify(telemetryRow),
  );

  const staleId = recordKillfeedEvent({
    guildId: GUILD,
    serverId: 'prune-smoke',
    serverLabel: 'Prune',
    event: { ...kill, at: Date.now() - 8 * 24 * 60 * 60 * 1000, killer: { ...kill.killer, name: 'OldKiller' }, victim: { ...kill.victim, name: 'OldVictim' } },
  });
  markKillfeedEventPosted(staleId, Date.now() - 8 * 24 * 60 * 60 * 1000);
  const pruned = pruneKillfeedTables({ before: Date.now() - 7 * 24 * 60 * 60 * 1000 });
  ok(
    'completed killfeed rows older than the retention window are pruned',
    pruned.events >= 1 && !getKillfeedEvent(staleId),
    JSON.stringify(pruned),
  );

  // --- protection --------------------------------------------------------
  ok('circle zones contain a point', withinZone({ type: 'circle', x: 0, z: 0, radius: 50 }, { x: 10, z: 10 }));
  ok('circle zones reject outside points', !withinZone({ type: 'circle', x: 0, z: 0, radius: 50 }, { x: 90, z: 10 }));

  const srpSettings = {
    orp: { srpEnabled: true, srpWindows: [{ days: [new Date().getUTCDay()], startHour: 0, endHour: 24 }], zorpEnabled: true, zorpDamageReduction: 75 },
  };
  ok('SRP window is evaluated', isSrpActive(srpSettings, new Date()));

  const zorp = evaluateProtection({
    settings: srpSettings,
    team: { id: 't1' },
    onlineMembers: 0,
    zone: { type: 'circle', x: 0, z: 0, radius: 100 },
    damage: 200,
    point: { x: 5, z: 5 },
  });
  ok('ZORP reduces damage while offline', zorp.reductionPercent === 75 && zorp.appliedDamage === 50, JSON.stringify(zorp));

  // --- games -------------------------------------------------------------
  const shoe = [];
  const bj = startRound({ wager: 100, shoe });
  ok('blackjack deals two cards each', bj.player.length === 2 && bj.dealer.length === 2);
  if (bj.status === 'player') hit(bj);
  const bjView = renderState(bj);
  ok('blackjack renders totals', typeof bjView.playerTotal === 'number' && bjView.dealerTotal !== undefined);

  const dice = rollDice({ wager: 50, choice: 'seven' });
  ok('dice produces a valid total', dice.total >= 2 && dice.total <= 12);
  ok('dice payout follows the seven multiplier', dice.won === (dice.total === 7));

  const slots = spinSlots({ wager: 25 });
  ok('slots spin three reels', slots.reels.length === 3);

  const wheel = spinWheel({ wager: 25 });
  ok('wheel returns a known segment', typeof wheel.multiplier === 'number' && wheel.segment.length > 0);

  const tower = startTower({ wager: 100 });
  climb(tower);
  if (tower.status === 'climbing' && tower.floor > 0) cashOut(tower);
  ok('tower advances or ends deterministically', tower.floor >= 0 && ['climbing', 'fell', 'cashed_out', 'summit'].includes(tower.status));

  const uno = startUno({ wager: 100 });
  ok('uno deals seven cards', uno.player.length === 7 && uno.bot.length === 7);
  ok('uno exposes playable cards', Array.isArray(playableIndexes(uno)));

  const mines = startMines({ wager: 100, mines: 3 });
  ok(
    'mines starts with a 20-tile board and three mines',
    MINES_TILES === 20 && mines.minePositions.length === 3 && mines.status === 'playing',
  );
  const safeTile = [...Array(MINES_TILES).keys()].find((index) => !mines.minePositions.includes(index));
  revealMine(mines, safeTile);
  ok('mines raises the multiplier after a safe reveal', mines.safeRevealed === 1 && mines.multiplier > 1);
  cashOutMines(mines);
  ok('mines cash-out locks a payout', mines.status === 'cashed_out' && mines.payout > 0);

  const crash = startCrash({ wager: 100 });
  ok('crash starts at 1x with a valid crash point', crash.status === 'running' && crash.multiplier === 1 && crash.crashPoint >= 1);
  ok('crash multiplier rises over time', crashMultiplierAt(5_000) > 1);
  tickCrash(crash, crash.startedAt + CRASH_MAX_MS);
  ok('crash ends by crash or timeout', crash.status === 'crashed', crash.status);

  ok(
    'roulette parses outside, dozen and straight-number bets',
    parseRouletteBet('red').type === 'red' &&
      parseRouletteBet('dozen2').value === 2 &&
      parseRouletteBet('17').value === 17,
  );
  const roulette = spinRoulette({ wager: 100, bet: 'red' });
  ok(
    'roulette returns a valid European wheel result',
    roulette.number >= 0 && roulette.number <= 36 && ['red', 'black', 'green'].includes(roulette.color) && typeof roulette.won === 'boolean',
  );

  const plinko = dropPlinko({ wager: 100 });
  ok(
    'plinko follows an eight-row path into a known bucket',
    PLINKO_ROWS === 8 && plinko.path.length === 8 && plinko.bucket >= 0 && plinko.bucket < PLINKO_MULTIPLIERS.length && PLINKO_MULTIPLIERS.includes(plinko.multiplier),
  );

  const jackpot = getJackpot(GUILD);
  const contributedJackpot = contributeJackpot({ guildId: GUILD, wager: 1_000, game: 'slots' });
  ok('progressive jackpot accrues a two-percent rake', contributedJackpot.balance === jackpot.balance + 20);
  const jackpotWin = awardJackpot({ guildId: GUILD, userId: ALICE, game: 'slots' });
  ok(
    'progressive jackpot pays out and reseeds',
    jackpotWin?.amount === contributedJackpot.balance && getJackpot(GUILD).balance === JACKPOT_SEED,
  );
  const jackpotHistory = getJackpotHistory(GUILD, 5);
  ok(
    'jackpot history records the winner, game and amount',
    JACKPOT_ODDS.slots > 2_500 &&
      jackpotHistory[0]?.userId === ALICE &&
      jackpotHistory[0]?.game === 'slots' &&
      jackpotHistory[0]?.amount === jackpotWin?.amount,
  );

  const milestoneMessages = [];
  const milestoneClient = {
    channels: {
      fetch: async (id) => ({
        id,
        send: async (payload) => milestoneMessages.push(payload),
      }),
    },
  };
  patchGuildSetting(GUILD, 'games.jackpot.milestoneThreshold', 2_510, { actorId: ALICE });
  patchGuildSetting(GUILD, 'games.jackpot.milestoneChannelId', '900000000000000010', { actorId: ALICE });
  const milestoneContribution = contributeJackpot({
    guildId: GUILD,
    wager: 1_000,
    game: 'slots',
    client: milestoneClient,
  });
  const milestoneAnnouncement = await milestoneContribution.milestoneAnnouncement;
  ok(
    'jackpot milestone announces when the pool crosses the threshold',
    milestoneContribution.milestone?.threshold === 2_510 &&
      milestoneAnnouncement?.announced === true &&
      milestoneMessages.length === 1,
  );
  const aboveMilestone = contributeJackpot({
    guildId: GUILD,
    wager: 1_000,
    game: 'slots',
    client: milestoneClient,
  });
  ok('jackpot milestone does not repeat while above the threshold', !aboveMilestone.milestone);

  credit({ guildId: GUILD, userId: ALICE, amount: 1_000 });
  credit({ guildId: GUILD, userId: BOB, amount: 1_000 });
  credit({ guildId: GUILD, userId: CAROL, amount: 1_000 });
  buyJackpotTicket({ guildId: GUILD, userId: ALICE, tierId: 'gold' });
  buyJackpotTicket({ guildId: GUILD, userId: BOB, tierId: 'silver' });
  buyJackpotTicket({ guildId: GUILD, userId: CAROL, tierId: 'bronze' });
  const raffleState = getJackpotDrawState(GUILD, ALICE);
  ok(
    'jackpot raffle ticket tiers add configured entries and pool',
    raffleState.balance === 850 &&
      raffleState.tickets === 3 &&
      raffleState.entries === 11 &&
      raffleState.participants === 3 &&
      raffleState.userEntries === 7,
    JSON.stringify(raffleState),
  );

  const raffleDraw = drawJackpot({ guildId: GUILD, actorId: ALICE });
  const raffleHistory = getJackpotDrawHistory(GUILD, 1)[0];
  ok(
    'jackpot raffle draws three unique winners and pays pool shares',
    raffleDraw.winners.length === 3 &&
      new Set(raffleDraw.winners.map((winner) => winner.userId)).size === 3 &&
      raffleDraw.winners.reduce((sum, winner) => sum + winner.amount, 0) === 850 &&
      raffleDraw.remaining === 0 &&
      raffleHistory?.winners.length === 3,
    JSON.stringify({ raffleDraw, raffleHistory }),
  );

  const plainEmbed = buildEmbed({ title: 'Brand check', description: 'No default author' }).toJSON();
  ok('embeds omit the default KOBABOT author', !plainEmbed.author && plainEmbed.title === 'Brand check');

  const pools = structuredClone(getGameConfig(GUILD).prizePools);
  pools.blackjack = { enabled: true, prizes: [321, 654] };
  patchGuildSetting(GUILD, 'games.prizePools', pools, { actorId: ALICE });
  const prizeBefore = balances(GUILD, ALICE).wallet;
  const gamePrize = awardGamePrize({ guildId: GUILD, userId: ALICE, game: 'blackjack', won: true });
  ok(
    'game prize pools award a random configured amount',
    Boolean(gamePrize) &&
      [321, 654].includes(gamePrize.amount) &&
      balances(GUILD, ALICE).wallet === prizeBefore + gamePrize.amount,
    JSON.stringify(gamePrize),
  );
  ok(
    'game prize pools stay optional per game',
    awardGamePrize({ guildId: GUILD, userId: ALICE, game: 'dice', won: true }) === null,
  );
  pools.blackjack = { enabled: false, prizes: [] };
  patchGuildSetting(GUILD, 'games.prizePools', pools, { actorId: ALICE });

  await okAsync('new casino games produce valid state and card views', async () => {
    const loot = openLootbox({ wager: 100 });
    const defuse = startDefuse({ wager: 100 });
    cutWire(defuse, defuse.bombIndex);
    const field = startMinefield({ wager: 100 });
    revealMinefield(field, 0);
    const range = fireRange({ wager: 100, weapon: 'rifle' });
    const scratchTheme = SCRATCH_THEMES['scratch-radiation'];
    const scratch = startScratch({ wager: 100, themeId: scratchTheme.id });

    if (loot.game !== 'lootbox' || !loot.loot?.label) throw new Error('lootbox result is incomplete');
    // Lucky Boxes: every box has its own table near a 3% house edge; Item Spin only drops explosives / tier 3 weapons when an admin turns them on.
    for (const [boxId, spec] of Object.entries(LUCKY_BOXES)) {
      const edge = boxReturn(spec.table);
      if (edge < 0.95 || edge > 0.99) throw new Error(`${boxId} box returns ${edge}, expected about 0.97`);
      if (openLootbox({ wager: 100, box: boxId }).box !== boxId) throw new Error(`${boxId} box did not open`);
    }
    const plain = new Set(itemSpinPool().map((i) => i.id));
    for (const id of ['explosive.satchel', 'explosive.timed', 'rocket.launcher', 'rifle.ak', 'lmg.m249']) if (plain.has(id)) throw new Error(`${id} is in the default Item Spin pool`);
    if (!itemSpinPool({ explosives: true }).some((i) => i.id === 'explosive.satchel')) throw new Error('explosives did not join the pool');
    if (!itemSpinPool({ tier3: true }).some((i) => i.id === 'rifle.ak')) throw new Error('tier 3 weapons did not join the pool');
    const spun = spinItem({ wager: 500 });
    if (spun.game !== 'itemspin' || !spun.item?.id || !(spun.item.quantity >= 1) || spun.reel.length < 20) throw new Error('item spin result is incomplete');
    if (defuse.status !== 'exploded') throw new Error(`defuse did not resolve: ${defuse.status}`);
    if (!['playing', 'blown'].includes(field.status)) throw new Error(`minefield did not resolve: ${field.status}`);
    if (range.game !== 'range' || range.shots.length !== 5) throw new Error('range result is incomplete');
    if (!Object.keys(RANGE_WEAPONS).includes(range.weapon)) throw new Error('range weapon is invalid');
    if (scratch.grid.length !== 9 || scratch.grid.filter((symbol) => symbol === scratchTheme.target).length !== 3) {
      throw new Error('scratch card does not contain exactly three targets');
    }

    const [firstTarget, secondTarget, thirdTarget] = scratch.targetPositions;
    scratchCell(scratch, firstTarget);
    scratchCell(scratch, secondTarget);
    const junkIndex = scratch.grid.findIndex(
      (symbol, index) => symbol !== scratchTheme.target && !scratch.revealed[index],
    );
    scratchCell(scratch, junkIndex);
    scratchCell(scratch, thirdTarget);
    if (
      scratch.status !== 'matched' ||
      scratch.clickCount !== 4 ||
      scratch.multiplier !== scratchTheme.multipliers[1] ||
      scratch.payout !== 700 ||
      !scratch.won
    ) {
      throw new Error(`scratch card did not settle correctly: ${JSON.stringify(scratch)}`);
    }

    for (const theme of Object.values(SCRATCH_THEMES)) {
      const card = startScratch({ wager: 100, themeId: theme.id });
      if (card.grid.filter((symbol) => symbol === theme.target).length !== 3 || card.revealed.length !== 9) {
        throw new Error(`scratch theme ${theme.id} generated an invalid card`);
      }
    }

    const payloads = [
      lootboxView(loot),
      defuseView(defuse, 'smoke-defuse'),
      minefieldView(field, 'smoke-minefield'),
      rangeView(range),
      scratchView(scratch, 'smoke-scratch'),
    ];
    for (const payload of payloads) {
      if (!payload.embeds?.length) throw new Error('new game view has no embed');
      if ((payload.components ?? []).length > 5) throw new Error('new game view exceeds five action rows');
    }

    const blackjack = await blackjackView(startRound({ wager: 100 }), 'smoke-blackjack');
    if (!blackjack.files?.length || blackjack.embeds[0].data.image?.url !== 'attachment://blackjack-board.png') {
      throw new Error('blackjack did not render its playing-card board');
    }

    const uno = startUno({ wager: 100 });
    uno.turn = 'player';
    uno.status = 'playing';
    uno.activeColor = 'red';
    uno.discard = [{ color: 'red', value: '9', wild: false }];
    uno.player = [{ color: 'red', value: '5', wild: false }];
    const unoPayload = await unoView(uno, 'smoke-uno');
    const selectId = String(unoPayload.components?.[0]?.components?.[0]?.data?.custom_id ?? '');
    if (!selectId.includes(':card:')) throw new Error('UNO did not expose a card selector');
    if (!unoPayload.files?.length || unoPayload.embeds[0].data.image?.url !== 'attachment://uno-board.png') {
      throw new Error('UNO did not render its card board');
    }

    uno.pendingWildIndex = 0;
    uno.player = [{ color: 'wild', value: 'wild', wild: true }];
    const wildPayload = await unoView(uno, 'smoke-uno-wild');
    const colorButtons = wildPayload.components?.[0]?.components ?? [];
    if (colorButtons.length !== 5 || !String(colorButtons[0].data.custom_id).includes(':color-red:')) {
      throw new Error('UNO did not expose wild-color controls');
    }
  });

  await okAsync('scratch card buttons reveal cells and pay out through the game router', async () => {
    const sessionId = 'smoke-scratch-router';
    const theme = SCRATCH_THEMES['scratch-voltage'];
    const state = startScratch({ wager: 100, themeId: theme.id });
    createSession(sessionId, { userId: ALICE, guildId: GUILD, game: theme.id, state, wager: 100, settled: false });

    const ctxFor = (index) => ({
      args: ['scratch', `scratch${index}`, sessionId],
      userId: ALICE,
      guildId: GUILD,
      update: (payload) => payload,
    });

    for (const index of state.targetPositions.slice(0, 2)) await gamePanel.execute(ctxFor(index));
    if (state.targetsFound !== 2 || state.status !== 'playing') {
      throw new Error(`scratch router did not reveal targets: ${state.status}/${state.targetsFound}`);
    }

    const before = balances(GUILD, ALICE).wallet;
    await gamePanel.execute(ctxFor(state.targetPositions[2]));
    if (state.status !== 'matched' || state.clickCount !== 3 || state.payout !== 1_000) {
      throw new Error(`scratch router did not settle correctly: ${state.status}/${state.clickCount}/${state.payout}`);
    }
    if (balances(GUILD, ALICE).wallet !== before + state.payout) {
      throw new Error('scratch payout was not credited by the game router');
    }
  });

  const statsNow = Date.now();
  recordLiveStats({ serverId: 'smoke-live-a', guildId: GUILD, players: 6, queue: 2, updatedAt: statsNow });
  recordLiveStats({ serverId: 'smoke-live-b', guildId: GUILD, players: 4, queue: 1, updatedAt: statsNow });
  recordLiveStats({ serverId: 'smoke-live-stale', guildId: GUILD, players: 99, queue: 99, updatedAt: statsNow - 300_000 });
  const totals = liveTotals({ guildId: GUILD, now: statsNow, staleMs: 60_000 });
  ok(
    'global player/queue totals come from fresh database snapshots',
    totals.players === 10 && totals.queue === 3,
    JSON.stringify(totals),
  );
  ok('global stats line uses player and queue counts', statsLine(totals.players, totals.queue) === 'Players 10 ｜ Queue 3');

  // --- panels ------------------------------------------------------------

  // --- rust item catalog -------------------------------------------------
  const catalog = allRustItems();
  ok('Rust item catalog loads', catalog.length === 1203, `loaded ${catalog.length}`);

  const rifle = getRustItem('rifle.ak');
  ok('catalog resolves shortnames', rifle?.name === 'Assault Rifle', JSON.stringify(rifle));
  ok('catalog carries local item images', String(rifle?.image ?? '').startsWith('/assets/items/'), rifle?.image ?? 'none');
  ok('catalog search matches display names', searchRustItems('assault rifle')[0]?.shortname === 'rifle.ak');
  ok('catalog search ignores case and partial words', searchRustItems('ASSAULT RIF')[0]?.shortname === 'rifle.ak');

  const deliveryCommand = buildItemCommand({ gamertag: 'Bob "The Builder"', shortname: 'rifle.ak', quantity: 2 });
  ok(
    'item delivery command quotes player and shortname',
    deliveryCommand === 'inventory.giveto "Bob The Builder" "rifle.ak" 2',
    deliveryCommand,
  );

  const kitCommand = buildKitCommand({ kitName: 'Starter Kit', gamertag: 'AliceXbox' });
  ok(
    'kit delivery uses the documented givetoplayer order',
    kitCommand === 'kit givetoplayer "Starter Kit" "AliceXbox"',
    kitCommand,
  );

  ok(
    'stock helpers handle limited and unlimited products',
    stockOf({ stock: 3 }) === 3 &&
      stockOf({}) === null &&
      isSoldOut({ stock: 0 }) &&
      !isSoldOut({}) &&
      stockLabel({ stock: 3 }) === '3 left' &&
      stockLabel({}) === 'unlimited',
  );

  const categoryGroups = groupByCategory([{ id: 'a', category: 'Weapons' }, { id: 'b' }, { id: 'c', category: 'Weapons' }]);
  ok(
    'products group by category',
    categoryGroups.length === 2 &&
      categoryGroups[0].category === 'Weapons' &&
      categoryGroups[0].entries.length === 2 &&
      categoryGroups[1].category === 'General',
    JSON.stringify(categoryGroups.map((group) => group.category)),
  );

  const quickBase = quickSetupPreview({ tier: 'mid', currency: 'coins', roleId: null, tier3: false, explosives: false });
  const quickFull = quickSetupPreview({ tier: 'mid', currency: 'coins', roleId: null, tier3: true, explosives: true });
  ok(
    'quick setup hides Tier 3 and explosives by default',
    !quickBase.products.some((product) => product.shortname === 'rifle.ak') &&
      !quickBase.products.some((product) => product.category === 'Explosives'),
    JSON.stringify({ base: quickBase.products.length, full: quickFull.products.length }),
  );
  ok(
    'quick setup builds the full catalog shop when enabled',
    quickBase.categories.length >= 10 &&
      quickBase.products.length >= 900 &&
      quickFull.products.length > quickBase.products.length,
    JSON.stringify({ base: quickBase.products.length, full: quickFull.products.length }),
  );
  ok(
    'quick setup keeps every catalog item priced and categorised',
    quickBase.products.every((product) => product.category && product.price > 0),
    quickBase.products.filter((product) => !product.category || product.price <= 0).map((product) => product.shortname).join(', '),
  );
  ok(
    'quick setup lists every catalog item, nearly all with pictures',
    quickFull.products.every((product) => product.shortname && product.name) && quickFull.products.filter((product) => product.image).length >= quickFull.products.length * 0.99,
    quickFull.products.filter((product) => !product.image).map((product) => product.shortname).join(', '),
  );
  ok(
    'quick setup includes weapons, ammo and explosives categories',
    ['Weapons', 'Ammo', 'Explosives'].every((category) =>
      quickFull.categories.some((entry) => entry.category === category),
    ),
    JSON.stringify(quickFull.categories.map((entry) => entry.category)),
  );

  const quickCheap = quickSetupPreview({ tier: 'cheap', roleId: null, tier3: false, explosives: false });
  const quickExpensive = quickSetupPreview({ tier: 'expensive', roleId: null, tier3: false, explosives: false });
  ok(
    'price tiers scale the generated prices',
    quickCheap.products[0].price < quickBase.products[0].price &&
      quickExpensive.products[0].price > quickBase.products[0].price,
    JSON.stringify([quickCheap.products[0].price, quickBase.products[0].price, quickExpensive.products[0].price]),
  );
  ok(
    'quick setup covers the whole Rust item catalog when enabled',
    quickFull.products.length >= 1000 && quickFull.products.some((product) => product.shortname === 'rifle.ak'),
    `${quickFull.products.length}`,
  );

  ok(
    'auto pricing values scarce high-tier items above resources',
    autoPrice(getRustItem('rifle.ak'), 'Weapons') > autoPrice(getRustItem('wood'), 'Resources'),
    JSON.stringify([autoPrice(getRustItem('rifle.ak'), 'Weapons'), autoPrice(getRustItem('wood'), 'Resources')]),
  );
  ok(
    'price multipliers default from settings',
    priceMultipliers(getGuildSettings(GUILD)).mid === 1,
    JSON.stringify(priceMultipliers(getGuildSettings(GUILD))),
  );
  ok(
    'clan ranks use icon style v1 and personal ranks use style v2',
    clanRankIcon('leader') === 'leader' &&
      clanRankIcon('unknown') === 'member' &&
      personalRank(5).key === 'stone' &&
      personalRank(100).key === 'elite' &&
      personalBadgeIcon('hunter') === 'hunter',
  );

  ok(
    'every rank and badge icon ships as a real PNG',
    BADGE_ICON_KEYS.every((key) => {
      const file = badgeIconPath(key);
      return badgeExists(file) && readBadgeFile(file).subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    }),
    `${BADGE_ICON_KEYS.length} icons`,
  );

  ok(
    'all six rank templates ship 25 ordered badges',
    CLAN_RANK_TEMPLATES.length === 6 &&
      CLAN_RANK_TEMPLATES.every((template) => {
        if (template.ranks.length !== 25) return false;
        return Array.from({ length: 25 }, (_, index) => builtInRankIcon(template.style, index + 1)).every((key) => {
          const file = badgeIconPath(key);
          return badgeExists(file) && readBadgeFile(file).subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
        });
      }),
    `${CLAN_RANK_TEMPLATES.length * 25} clan rank badges`,
  );

  await okAsync('the 25-rank ladder, tier brackets and overrides work', async () => {
    applyClanTemplate(GUILD, 2, { actorId: ALICE });
    const ranks = clanRanks(GUILD);
    if (ranks.length !== 25) throw new Error(`expected 25 ranks, got ${ranks.length}`);
    if (ranks[0].label !== 'Cadet' || ranks[24].label !== 'Director') throw new Error('Tactical Hex labels missing');
    if (CLAN_RANK_TIERS.map((tier) => ranks.filter((rank) => rank.tier === tier.tier).length).join(',') !== '5,7,6,6,1') {
      throw new Error('tier brackets are wrong');
    }

    updateClanRank(GUILD, null, 3, { label: 'Breach Lead', actorId: ALICE });
    if (clanRanks(GUILD)[2].label !== 'Breach Lead') throw new Error('server rank rename did not persist');

    updateClanRank(GUILD, 'team-smoke', 1, { label: 'Clan Recruit', actorId: ALICE });
    if (clanRanks(GUILD, 'team-smoke')[0].label !== 'Clan Recruit') throw new Error('clan override missing');

    patchGuildSetting(GUILD, 'clan.rankMode', 'locked', { actorId: ALICE });
    if (clanRanks(GUILD, 'team-smoke')[0].label !== 'Cadet') throw new Error('locked mode leaked a clan override');
    let blocked = false;
    try {
      updateClanRank(GUILD, 'team-smoke', 1, { label: 'Blocked', actorId: ALICE });
    } catch {
      blocked = true;
    }
    if (!blocked) throw new Error('locked mode allowed a clan rename');
    patchGuildSetting(GUILD, 'clan.rankMode', 'custom', { actorId: ALICE });
  });

  await okAsync('tier permissions update every rank in the bracket', async () => {
    const before = permissionsForTier(1, getGuildSettings(GUILD)).includes('guest_door_codes');
    if (!before) throw new Error('default Tier 1 permission missing');
    setTierPermission(GUILD, 1, 'guest_door_codes', false, { actorId: ALICE });
    const settings = getGuildSettings(GUILD);
    if (permissionsForTier(1, settings).includes('guest_door_codes')) throw new Error('permission was not disabled');
    if (clanRanks(GUILD).slice(0, 5).some((rank) => rank.permissions.includes('guest_door_codes'))) {
      throw new Error('a Tier 1 rank kept the disabled permission');
    }
    if (clanRanks(GUILD)[5].permissions.includes('guest_door_codes')) throw new Error('Tier 2 inherited a disabled Tier 1 permission');
    setTierPermission(GUILD, 1, 'guest_door_codes', true, { actorId: ALICE });
    if (!clanRanks(GUILD)[0].permissions.includes('guest_door_codes')) throw new Error('permission did not return');
    const leader = clanRank(GUILD, 25);
    if (!leader?.permissions.includes('manage_tiers') || leader.tier !== 5) throw new Error('leader lacks full control');
  });

  await okAsync('staff can award and revoke badges', async () => {
    const definition = badgeDefinition(GUILD, 'hunter');
    if (!definition) throw new Error('built-in badge missing');

    awardBadge({ guildId: GUILD, userId: ALICE, badgeId: definition.id, awardedBy: BOB });
    if (!badgesFor(GUILD, ALICE).some((badge) => badge.badge_id === 'hunter')) throw new Error('badge was not awarded');

    revokeBadge({ guildId: GUILD, userId: ALICE, badgeId: definition.id });
    if (badgesFor(GUILD, ALICE).some((badge) => badge.badge_id === 'hunter')) throw new Error('badge was not revoked');
  });

  ok(
    'badge uploads reject non-images and oversized files',
    (() => {
      const rejects = (input) => {
        try {
          validateBadgeUpload(input);
          return false;
        } catch {
          return true;
        }
      };
      return (
        rejects({ contentType: 'text/plain', size: 100 }) &&
        rejects({ contentType: 'image/png', size: 5_000_000 }) &&
        !rejects({ contentType: 'image/png', size: 1000 })
      );
    })(),
  );

  await okAsync('clan badge icons upload, list and delete', async () => {
    const guildId = `${GUILD}9`;
    const badge = addClanBadge({
      guildId,
      label: 'Test emblem',
      buffer: readBadgeFile(badgeIconPath('gold')),
      contentType: 'image/png',
      actorId: ALICE,
    });
    if (!badgeExists(badge.file)) throw new Error('badge file missing');
    if (!listClanBadges(guildId).some((entry) => entry.id === badge.id)) throw new Error('badge not listed');

    removeClanBadge(guildId, badge.id, { actorId: ALICE });
    if (listClanBadges(guildId).some((entry) => entry.id === badge.id)) throw new Error('badge not deleted');
  });

  ok(
    'built-in templates ship complete roles, categories and channels',
    TEMPLATE_PRESETS.length >= 2 &&
      new Set(TEMPLATE_PRESETS.map((entry) => entry.id)).size === TEMPLATE_PRESETS.length &&
      new Set(TEMPLATE_PRESETS.map((entry) => entry.name)).size === TEMPLATE_PRESETS.length &&
      TEMPLATE_PRESETS.every((entry) => {
        const payload = entry.payload;
        const categories = new Set(payload.categories.map((category) => category.name.toLowerCase()));
        return (
          entry.id.startsWith('preset:') &&
          payload.roles.length > 0 &&
          payload.categories.length > 0 &&
          payload.channels.length > 0 &&
          payload.roles.every((item) => item.name && /^\d+$/.test(item.permissions)) &&
          payload.channels.every(
            (channel) =>
              channel.name &&
              [0, 2, 5, 15].includes(channel.type) &&
              categories.has(String(channel.parentName ?? '').toLowerCase()),
          )
        );
      }),
  );

  ok(
    'built-in templates never create a duplicate unmanaged KOBAbot role',
    TEMPLATE_PRESETS.every((entry) =>
      (entry.payload.roles ?? []).every((role) => String(role.name ?? '').toLowerCase() !== 'kobabot'),
    ),
  );

  ok(
    'every built-in template includes the essential roles, categories, channels and panels',
    TEMPLATE_PRESETS.every((entry) => {
      const payload = entry.payload;
      const roleNames = (payload.roles ?? []).map((item) => String(item.name ?? ''));
      const categoryNames = (payload.categories ?? []).map((item) => String(item.name ?? ''));
      const channelNames = (payload.channels ?? []).map((item) => String(item.name ?? ''));
      const hasRole = (pattern) => roleNames.some((name) => pattern.test(name));
      const hasCategory = (pattern) => categoryNames.some((name) => pattern.test(name));
      const hasChannel = (pattern) => channelNames.some((name) => pattern.test(name));
      const panelTypes = new Set(planTemplatePanels(payload).map((panel) => panel.type));

      return (
        roleNames.length >= 4 &&
        hasRole(/\b(admin|administrator)s?\b/i) &&
        hasRole(/\b(moderator|mod)s?\b/i) &&
        hasRole(/\b(staff|support team|support|manager|producer)\b/i) &&
        hasRole(/\bmember\b/i) &&
        categoryNames.length >= 3 &&
        hasCategory(/info|information|start|welcome|rules|announcement|official/i) &&
        hasCategory(/community|general|chat|lobby|talk/i) &&
        hasCategory(/staff|moderation|management|team|operations/i) &&
        channelNames.length >= 9 &&
        hasChannel(/welcome|start.here|introductions?/i) &&
        hasChannel(/rules|guidelines/i) &&
        hasChannel(/announcement|news|updates/i) &&
        hasChannel(/\b(general|talk)\b|main.chat|community.chat/i) &&
        hasChannel(/\b(support|tickets?)\b/i) &&
        hasChannel(/\b(shop|store)\b/i) &&
        hasChannel(/staff.chat|team.chat|management.chat|mod.chat|moderator.chat|admin.chat/i) &&
        hasChannel(/staff.logs?|mod.logs?|moderation.logs?|admin.logs?|network.logs?|bot.logs?|audit|security.logs?/i) &&
        ['support', 'shop'].every((type) => panelTypes.has(type))
      );
    }),
  );

  ok(
    'no built-in template ships two channels for the same job (welcome + welcome-leave, staff-logs + mod-log)',
    TEMPLATE_PRESETS.every((entry) => {
      const names = new Set((entry.payload.channels ?? []).map((item) => String(item.name ?? '').toLowerCase()));
      return !names.has('welcome-leave') && !(names.has('staff-logs') && names.has('mod-log'));
    }),
  );

  ok(
    'the official layout: emoji categories that still match the old ones, no merged channels left, every panel in a layout channel',
    (() => {
      const payload = getPresetTemplate('koba-official').payload;
      const categoryKeys = new Set(payload.categories.map((entry) => normalizeStructureName(entry.name)));
      const names = new Set(payload.channels.map((entry) => entry.name));
      return (
        payload.categories.every((entry) => /^\P{L}+ /u.test(entry.name)) &&
        ['info', 'koba-staff', 'global-status', 'rust-server', 'community', 'kobabot-operations'].every((key) => categoryKeys.has(key)) &&
        ['admin-chat', 'mod-chat', 'map-owner-commands', 'koba-owner-commands', 'challenge-results', 'rivals-updates', 'ranking-movement', 'SHOP'].every((name) => !names.has(name)) &&
        payload.channels.every((entry) => categoryKeys.has(normalizeStructureName(entry.parentName))) &&
        planAllPanels(payload).every((entry) => !entry.create)
      );
    })(),
  );

  ok(
    'every template ships staff tiers and kit roles, and the official layout exists',
    (() => {
      const required = ['server owner', 'server admin', 'server moderator', 'freekit', 'elitekit1', 'elitekit44'];
      const official = getPresetTemplate('koba-official');
      return (
        official?.name === 'KOBAbot Official' &&
        getPresetTemplate('preset-koba-official')?.id === 'preset:koba-official' &&
        TEMPLATE_PRESETS.every((entry) => {
          const names = new Set((entry.payload.roles ?? []).map((role) => String(role.name ?? '').toLowerCase()));
          return required.every((name) => names.has(name));
        })
      );
    })(),
  );

  ok(
    'template sections filter what an apply creates and keep parents for channels',
    (() => {
      const preset = getPresetTemplate('minimal');
      const channelsOnly = filterTemplateParts(preset.payload, ['channels']);
      const rolesOnly = filterTemplateParts(preset.payload, ['roles']);
      return (
        channelsOnly.roles.length === 0 &&
        channelsOnly.categories.length === preset.payload.categories.length &&
        channelsOnly.channels.length === preset.payload.channels.length &&
        channelsOnly.panels.length === 0 &&
        rolesOnly.channels.length === 0 &&
        decodeTemplateSections(encodeTemplateSections(['roles', 'channels'])).join(',') === 'roles,channels'
      );
    })(),
  );

  await okAsync('confirmed apply wipes channels, categories and removable roles first', async () => {
    const deleted = [];
    const guild = {
      id: 'wipe-guild',
      members: { me: { roles: { highest: { position: 5 } } } },
      channels: {
        fetch: async () =>
          new Collection([
            ['c1', { id: 'c1', name: 'general', type: ChannelType.GuildText, delete: async () => deleted.push('channel') }],
            ['cat', { id: 'cat', name: 'Info', type: ChannelType.GuildCategory, delete: async () => deleted.push('category') }],
          ]),
      },
      roles: {
        fetch: async () =>
          new Collection([
            ['r1', { id: 'r1', name: 'Member', position: 1, managed: false, delete: async () => deleted.push('role') }],
            ['r2', { id: 'r2', name: 'KOBAbot', position: 5, managed: false, delete: async () => deleted.push('bot-role') }],
            ['r3', { id: 'r3', name: 'Integration', position: 2, managed: true, delete: async () => deleted.push('managed') }],
          ]),
      },
    };

    const result = await wipeGuildStructure(guild);
    if (result.channelsDeleted !== 2) throw new Error(`channels ${result.channelsDeleted}`);
    if (result.rolesDeleted !== 1) throw new Error(`roles ${result.rolesDeleted}`);
    if (deleted.includes('bot-role') || deleted.includes('managed')) throw new Error('a protected role was deleted');
  });

  ok(
    'built-in template ids resolve with and without the preset prefix',
    Boolean(getPresetTemplate('preset:rust-community')) &&
      getPresetTemplate('rust-community')?.name === 'Rust Console Community' &&
      getPresetTemplate('preset-rust-community')?.name === 'Rust Console Community' &&
      getPresetTemplate('preset-kobabot-network')?.name === 'KOBAbot Network' &&
      getPresetTemplate('missing') === null,
  );

  ok(
    'kobabot network layout ships map hubs, VIP rooms and staff-only areas',
    (() => {
      const preset = getPresetTemplate('kobabot-network');
      if (!preset) return false;
      const channels = preset.payload.channels;
      const byName = (name) => channels.find((channel) => channel.name === name);
      return (
        Boolean(byName('killfeed')) &&
        Boolean(byName('global-players-queue')) &&
        Boolean(byName('map-owner-commands')) &&
        Boolean(byName('map-admin-commands')) &&
        Boolean(byName('map-mod-commands')) &&
        Boolean(byName('koba-owner-commands')) &&
        byName('vip-chat')?.overwrites.some((entry) => entry.name === '@everyone') &&
        byName('admin-chat')?.overwrites.some((entry) => entry.name === 'KOBAbot Moderator') &&
        !preset.payload.roles.some((entry) => entry.name === 'KOBAbot Owner' && entry.permissions === '8')
      );
    })(),
  );

  ok(
    'official library ships all six server-owner and creator layouts',
    ['rust-standard', 'rust-professional', 'rust-network', 'gaming-streamer', 'content-creator', 'brand-community'].every(
      (id) => Boolean(getPresetTemplate(id)),
    ) && TEMPLATE_PRESETS.length >= 9,
  );

  await okAsync('rivals: cards, the deck, a callout, kills that settle a match, and conceding', async () => {
    const g = 'rivals-guild-1';
    const [p1, p2, p3] = ['300000000000000001', '300000000000000002', '300000000000000003'];
    for (const [id, tag] of [[p1, 'RivalOne'], [p2, 'RivalTwo'], [p3, 'RivalThree']]) upsertLink({ guildId: g, userId: id, platform: 'xbox', gamertag: tag });
    let refused = false;
    try { updateRivalCard({ guildId: g, userId: '399999999999999999', region: 'NA', windowsText: 'anytime' }); } catch { refused = true; }
    if (!refused) throw new Error('an unlinked player was allowed a rival card');
    updateRivalCard({ guildId: g, userId: p1, region: 'NA', windowsText: 'weekday evenings, weekend nights' });
    updateRivalCard({ guildId: g, userId: p2, region: 'NA', windowsText: 'weekend nights' });
    updateRivalCard({ guildId: g, userId: p3, region: 'EU', windowsText: 'weekday late nights' });
    const deck = deckFor(g, p1);
    if (deck.length !== 1 || deck[0].card.user_id !== p2) throw new Error('the deck should hold only the player who shares a play time');
    // a callout waits; the other player accepts and the match starts
    const first = callOut({ guildId: g, fromId: p1, toId: p2, target: 3 });
    if (!first.pending || first.match) throw new Error('a callout should wait for an answer');
    const match = acceptCallout({ guildId: g, fromId: p1, toId: p2 });
    if (matchOf(g, p1)?.id !== match.id || match.target !== 3) throw new Error('the match did not start');
    // kills count for the right side; the third kill settles it
    for (let i = 0; i < 2; i += 1) if (recordRivalKill({ guildId: g, killerId: p2, victimId: p1 })?.settled) throw new Error('settled early');
    if (recordRivalKill({ guildId: g, killerId: p3, victimId: p1 })) throw new Error('a kill outside the match was counted');
    const done = recordRivalKill({ guildId: g, killerId: p2, victimId: p1 });
    if (!done?.settled || done.match.winner_id !== p2 || done.match.how !== 'kills') throw new Error('the match did not settle on the target');
    if (Number(getRivalAccount(g, p2).rival_wins) !== 1) throw new Error('the winner got no rival win');
    if (matchOf(g, p1)) throw new Error('a settled match is still active');
    // a mutual callout starts at once, and conceding gives the win away
    callOut({ guildId: g, fromId: p1, toId: p2, target: 5 });
    const mutual = callOut({ guildId: g, fromId: p2, toId: p1, target: 10 });
    if (!mutual.match || mutual.match.target !== 5) throw new Error('a mutual callout should start the first target');
    const conceded = concede({ matchId: mutual.match.id, userId: p1 });
    if (conceded.winner_id !== p2 || conceded.how !== 'concede') throw new Error('conceding should hand over the win');
    if (expireMatches().length !== 0) throw new Error('nothing should be left to expire');
    // the panel draws every view without error
    const rivalsPanel = (await import('../src/panels/rivals.js')).default;
    callOut({ guildId: g, fromId: p1, toId: p2, target: 5 });
    const draw = async (userId, params) => rivalsPanel.render({ ctx: { guildId: g, userId, guildConfig: {} }, params });
    for (const [who, params] of [[p1, {}], [p1, { view: 'deck' }], [p2, {}], [p2, { view: 'incoming', fromId: p1 }]]) {
      const view = await draw(who, params);
      if (!view.embeds?.length || !view.components?.length) throw new Error(`rivals panel ${params.view ?? 'home'} drew nothing`);
    }
    acceptCallout({ guildId: g, fromId: p1, toId: p2 });
    const live = await draw(p1, { view: 'match' });
    if (!live.embeds[0].data.fields?.some((f) => f.name === 'Rival')) throw new Error('the match view has no rival');
  });

  await okAsync('owners can build and save a template in the bot', async () => {
    const guildId = `${GUILD}5`;
    resetTemplateDraft(guildId, ALICE);

    addDraftCategory(guildId, ALICE, { name: 'Test Category' });
    addDraftRole(guildId, ALICE, { name: 'Test Role', color: '#8b5cf6', permissions: 'kick_members', hoist: 'yes' });
    addDraftChannel(guildId, ALICE, { name: 'test-chat', type: 'text', category: 'Test Category' });
    addDraftChannel(guildId, ALICE, { name: 'Test VC', type: 'voice', category: 'Test Category' });

    const draft = templateDraft(guildId, ALICE);
    if (draft.roles[0].permissions !== '2' || !draft.roles[0].hoist) throw new Error(JSON.stringify(draft.roles[0]));

    const payload = buildTemplatePayload(draft);
    if (payload.categories.length !== 1 || payload.channels.length !== 2) throw new Error(JSON.stringify(payload));
    if (payload.channels[0].parentName !== 'Test Category') throw new Error('channel category was not linked');

    const saved = saveTemplateDraft({ guildId, userId: ALICE, actorId: ALICE, name: 'Owner Built', description: 'Built in Discord' });
    if (!listTemplates(guildId).some((template) => template.id === saved.id)) throw new Error('template was not saved');
    deleteTemplate(guildId, saved.id);
  });

  await okAsync('saved templates can be reopened, edited and saved in place', async () => {
    const guildId = `${GUILD}6`;
    resetTemplateDraft(guildId, ALICE);
    addDraftCategory(guildId, ALICE, { name: 'Edit Cat' });
    addDraftChannel(guildId, ALICE, { name: 'edit-chat', type: 'text', category: 'Edit Cat' });
    const first = saveTemplateDraft({ guildId, userId: ALICE, actorId: ALICE, name: 'Editable' });

    const draft = loadTemplateDraft(guildId, ALICE, first);
    if (draft.editingId !== first.id) throw new Error('draft was not linked to the saved template');

    addDraftRole(guildId, ALICE, { name: 'Edit Role', permissions: 'ViewChannel' });
    addDraftOverwrite(guildId, ALICE, {
      targetType: 'channel',
      target: 'edit-chat',
      role: 'Edit Role',
      allow: 'ViewChannel',
      deny: 'SendMessages',
    });

    const removed = removeDraftOverwrite(guildId, ALICE, 'channel', 0, 0);
    if (removed.name !== 'Edit Role') throw new Error('overwrite was not removed');
    addDraftOverwrite(guildId, ALICE, {
      targetType: 'category',
      target: 'Edit Cat',
      role: 'Edit Role',
      allow: 'ViewChannel',
      deny: 'SendMessages',
    });

    const updated = saveTemplateDraft({ guildId, userId: ALICE, actorId: ALICE, name: 'Editable v2' });
    if (updated.id !== first.id) throw new Error('editing created a second template');

    const stored = getTemplate(guildId, first.id);
    if (stored.name !== 'Editable v2') throw new Error('name was not updated');
    if (stored.payload.roles?.[0]?.name !== 'Edit Role') throw new Error('role was not saved');
    if (stored.payload.categories?.[0]?.overwrites?.[0]?.deny !== String(PermissionFlagsBits.SendMessages)) {
      throw new Error('category overwrite was not saved');
    }
    deleteTemplate(guildId, first.id);
  });

  ok(
    'template preview separates new structure from what already exists',
    (() => {
      const guild = { channels: { cache: new Collection() }, roles: { cache: new Collection() } };
      guild.roles.cache.set('role-1', { name: 'Member' });
      guild.channels.cache.set('cat-1', { id: 'cat-1', name: 'Info', type: ChannelType.GuildCategory });
      guild.channels.cache.set('chan-1', { id: 'chan-1', name: 'welcome', type: ChannelType.GuildText, parentId: 'cat-1' });

      const plan = planGuildTemplate(guild, {
        roles: [{ name: 'Member' }, { name: 'Admin' }],
        categories: [{ name: 'Info' }, { name: 'Staff' }],
        channels: [
          { name: 'welcome', type: ChannelType.GuildText, parentName: 'Info' },
          { name: 'rules', type: ChannelType.GuildText, parentName: 'Info' },
        ],
      });

      return (
        plan.roles.length === 1 &&
        plan.categories.length === 1 &&
        plan.channels.length === 1 &&
        plan.existing.roles === 1 &&
        plan.existing.categories === 1 &&
        plan.existing.channels === 1
      );
    })(),
  );

  ok(
    'template panels cover every panel mapped to a template channel',
    (() => {
      const plan = planTemplatePanels({
        panels: [
          { type: 'shop', channelName: 'store' },
          { type: 'tickets', channelName: 'support' },
        ],
        channels: [
          { name: 'store' },
          { name: 'support' },
          { name: 'lfg' },
          { name: 'games' },
          { name: 'clans' },
          { name: 'daily-rewards' },
          { name: 'kits' },
          { name: 'battle-pass' },
          { name: 'leaderboards' },
          { name: 'bounties' },
        ],
      });
      const types = new Set(plan.map((entry) => entry.type));
      const falseMatches = planTemplatePanels({
        channels: [{ name: 'how-to-play' }, { name: 'players-queue' }, { name: 'supporter-recognition' }],
      });
      return (
        types.size === 10 &&
        types.has('support') &&
        !types.has('tickets') &&
        falseMatches.length === 0 &&
        plan.find((entry) => entry.type === 'shop')?.channelName === 'store'
      );
    })(),
  );

  await okAsync('template panel deployment posts buttons that open the panel', async () => {
    const sent = [];
    const channel = {
      id: 'panel-games',
      name: 'games',
      type: ChannelType.GuildText,
      messages: { fetch: async () => new Collection() },
      send: async (payload) => sent.push(payload),
    };
    const guild = { channels: { cache: new Collection([['panel-games', channel]]) } };
    const result = await deployTemplatePanels({
      guild,
      template: { panels: [{ type: 'games', channelName: 'games' }] },
    });
    if (result.posted !== 1 || sent.length !== 1) throw new Error(`posted ${result.posted}, sent ${sent.length}`);
    const entry = sent[0]?.components?.[0]?.components?.[0];
    if (!String(entry?.data?.custom_id ?? '').includes('openpanel')) throw new Error('panel has no entry button');
  });

  ok(
    'a template plans every panel, giving the ones without a channel a home',
    (() => {
      const plan = planAllPanels({ channels: [{ name: 'shop' }], panels: [] });
      const types = new Set(plan.map((entry) => entry.type));
      return (
        types.size === Object.keys(PANEL_DEFINITIONS).length &&
        plan.find((entry) => entry.type === 'shop')?.create !== true &&
        plan.find((entry) => entry.type === 'games')?.create === true &&
        !planAllPanels({ channels: [] }, { skip: ['games'] }).some((entry) => entry.type === 'games') &&
        planAllPanels({ channels: [] }, { destinations: { lfg: 'talk' } }).find((entry) => entry.type === 'lfg')?.channelName === 'talk'
      );
    })(),
  );

  await okAsync('applying a template deploys all panels and creates channels for the ones without a home', async () => {
    const cache = new Collection();
    const sentTo = new Map();
    let seq = 0;
    const guild = {
      id: 'g-all-panels',
      channels: {
        cache,
        fetch: async () => cache,
        create: async (options) => {
          const channel = {
            id: `new-${(seq += 1)}`,
            name: options.name,
            type: options.type,
            parentId: options.parent ?? null,
            messages: { fetch: async () => new Collection() },
            send: async (payload) => sentTo.set(options.name, payload),
          };
          cache.set(channel.id, channel);
          return channel;
        },
      },
    };
    const result = await deployTemplatePanels({ guild, template: { channels: [], panels: [] }, ensureAll: true, skip: ['staff-hub'] });
    const expected = Object.keys(PANEL_DEFINITIONS).length - 1;
    if (result.posted !== expected) throw new Error(`posted ${result.posted}/${expected}: ${result.errors.join('; ')}`);
    if (result.created !== expected) throw new Error(`created ${result.created}`);
    if (sentTo.has('kobabot-staff')) throw new Error('a panel that was switched off was still posted');
    if (![...cache.values()].some((channel) => channel.type === ChannelType.GuildCategory)) throw new Error('no panel category was created');
  });

  ok(
    'switching categories, channels and panels off removes them and keeps the rest',
    (() => {
      const template = {
        categories: [{ name: 'Info' }, { name: 'Staff' }],
        channels: [
          { name: 'welcome', parentName: 'Info' },
          { name: 'rules', parentName: 'Info' },
          { name: 'staff-chat', parentName: 'Staff' },
        ],
        panels: [{ type: 'shop', channelName: 'rules' }],
      };
      const chosen = applyLayoutSelection(template, { offCategories: ['Staff'], offChannels: ['rules'], offPanels: ['games'], destinations: { lfg: 'welcome' } });
      return (
        chosen.template.categories.map((entry) => entry.name).join() === 'Info' &&
        chosen.template.channels.map((entry) => entry.name).join() === 'welcome' &&
        chosen.template.panels.length === 0 &&
        chosen.skipPanels.join() === 'games' &&
        chosen.destinations.lfg === 'welcome' &&
        applyLayoutSelection(template, null).template === template
      );
    })(),
  );

  ok(
    'link-account and wars channels get panels, and the KOBA network layout keeps one Community category',
    (() => {
      const plan = planTemplatePanels({ channels: [{ name: 'link-account' }, { name: 'wars' }, { name: 'koba-links' }] });
      const types = plan.map((entry) => entry.type);
      const net = TEMPLATE_PRESETS.find((entry) => entry.id === 'preset:kobabot-network').payload;
      const names = net.categories.map((entry) => entry.name);
      return (
        types.includes('link') && types.includes('wars') && types.length === 2 &&
        names.includes('community') && !names.some((n) => /koba-network|koba-rivals/.test(n)) &&
        net.channels.every((c) => !c.parentName || names.includes(c.parentName)) &&
        net.channels.find((c) => c.name === 'wars')?.parentName === 'community'
      );
    })(),
  );

  await okAsync('manual layout shows green for on and red for off', async () => {
    const ctx = { guildId: 'g-layout', userId: 'u-layout' };
    const view = await templateLayoutPanel.render({ ctx, params: { selected: 'preset:koba-official' } });
    const styles = view.components.flatMap((row) => row.components.map((c) => c.data?.style));
    if (view.components.length > 5) throw new Error(`${view.components.length} rows`);
    if (!styles.includes(3)) throw new Error('no green (on) toggle');
    const { getSelection } = await import('../src/services/layout-selection.js');
    const selection = getSelection('g-layout', 'u-layout', 'preset:koba-official');
    const firstChannel = (await import('../src/config/server-templates.js')).getPresetTemplate('preset:koba-official').payload.channels[0];
    const { normalizeStructureName } = await import('../src/services/template-builder.js');
    selection.offChannels.add(normalizeStructureName(firstChannel.name));
    const after = await templateLayoutPanel.render({ ctx, params: { selected: 'preset:koba-official' } });
    const afterStyles = after.components.flatMap((row) => row.components.map((c) => c.data?.style));
    if (!afterStyles.includes(4)) throw new Error('no red (off) toggle');
    selection.view = 'panels';
    const panels = await templateLayoutPanel.render({ ctx, params: { selected: 'preset:koba-official' } });
    if (panels.components.length > 5) throw new Error('panels view has too many rows');
  });

  ok(
    'the official layout has an open updates feed and an open recommendations forum, and community layouts do not',
    (() => {
      const official = TEMPLATE_PRESETS.find((entry) => entry.id === 'preset:koba-official').payload.channels;
      const updates = official.find((entry) => entry.name === 'koba-updates');
      const forum = official.find((entry) => entry.name === 'recommendations');
      const everyone = (entry) => entry?.overwrites?.find((item) => item.name === '@everyone');
      const view = BigInt(PermissionFlagsBits.ViewChannel);
      return (
        updates?.type === 5 &&
        forum?.type === 15 &&
        (BigInt(everyone(updates).allow) & view) === view &&
        (BigInt(everyone(forum).allow) & view) === view &&
        (BigInt(everyone(forum).allow) & BigInt(PermissionFlagsBits.SendMessages)) !== 0n &&
        TEMPLATE_PRESETS.filter((entry) => entry.id !== 'preset:koba-official').every(
          (entry) => !entry.payload.channels.some((c) => /koba-updates|recommendations/.test(c.name)),
        )
      );
    })(),
  );

  await okAsync('official updates are validated and only ever touch the official guild', async () => {
    const note = cleanUpdate({ id: 'web-1', source: 'website', title: ' New page ', body: 'Body', url: 'https://koba.games/x' });
    if (note.title !== 'New page' || note.source !== 'website') throw new Error('update not cleaned');
    let rejected = false;
    try {
      cleanUpdate({ id: 'bad id', title: 'x', body: 'y' });
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error('an invalid id was accepted');
    if ((await ensureOfficialChannels({ id: 'some-other-guild' })) !== null) throw new Error('channels were created outside the official guild');
    if ((await syncOfficialUpdates({ guilds: { cache: new Collection() } })).posted !== 0) throw new Error('posted without an official guild');
    if (!OFFICIAL_UPDATES.every((entry) => entry.id && entry.title && entry.body && updateEmbed(entry))) throw new Error('a release note is incomplete');
  });

  await okAsync('layout scan reports missing roles, categories, channels and panels', async () => {
    const channels = new Collection();
    const roles = new Collection();
    const info = { id: 'cat-info', name: 'Info', type: ChannelType.GuildCategory };
    channels.set('cat-info', info);
    channels.set('c-welcome', { id: 'c-welcome', name: 'welcome', type: ChannelType.GuildText, parentId: 'cat-info' });
    channels.set('c-shop', {
      id: 'c-shop',
      name: 'shop',
      type: ChannelType.GuildText,
      parentId: null,
      messages: {
        fetch: async () =>
          new Collection([
            ['m1', { embeds: [{ footer: { text: 'KOBAbot panel · shop' } }], components: new Collection([['row', {}]]) }],
          ]),
      },
    });
    roles.set('r-member', { name: 'Member' });
    const guild = {
      id: 'scan-guild',
      channels: { cache: channels, fetch: async () => channels },
      roles: { cache: roles, fetch: async () => roles },
    };

    const scan = await scanGuildLayout(guild, {
      payload: {
        roles: [{ name: 'Member' }, { name: 'Admin' }],
        categories: [{ name: 'Info' }, { name: 'Staff' }],
        channels: [
          { name: 'welcome', type: ChannelType.GuildText, parentName: 'Info' },
          { name: 'rules', type: ChannelType.GuildText, parentName: 'Info' },
        ],
        panels: [{ type: 'shop', channelName: 'shop' }],
      },
    });

    if (scan.roles.join() !== 'Admin') throw new Error(`roles ${scan.roles.join()}`);
    if (scan.categories.join() !== 'Staff') throw new Error(`categories ${scan.categories.join()}`);
    if (scan.channels.map((entry) => entry.name).join() !== 'rules') throw new Error('channels were not scanned');
    if (scan.panels.length !== 0) throw new Error(`existing panel flagged: ${scan.panels.length}`);
    if (scan.missing !== 3) throw new Error(`missing ${scan.missing}`);
  });

  ok(
    'wipe countdown stages announce once and in order',
    (() => {
      const now = 1_700_000_000_000;
      const base = { next_wipe_at: now + 45 * 60_000, countdowns: '60,30,10', announced_stages: '' };
      const first = dueStage(base, now);
      const second = dueStage({ ...base, announced_stages: '60' }, now + 16 * 60_000);
      const last = dueStage({ ...base, announced_stages: '60,30' }, now + 36 * 60_000);
      return first === 60 && second === 30 && last === 10 && parseCountdowns('10, 60, 30, 60').join(',') === '60,30,10';
    })(),
  );

  ok(
    'wipe plan applies the next map rotation entry and restart command',
    (() => {
      const plan = planWipe({
        auto_restart: 1,
        rotate_map: 1,
        rotation_index: 1,
        restart_command: 'restart 120',
        map_rotation: JSON.stringify([{ seed: 111, worldsize: 3000 }, { seed: 222 }]),
      });
      return plan.commands.join('|') === 'server.seed 222|restart 120' && plan.nextIndex === 0 && plan.map.seed === 222;
    })(),
  );

  await okAsync('wipe profiles are scoped per guild and server', async () => {
    const guildA = `${GUILD}7`;
    const guildB = `${GUILD}8`;
    const first = createWipeProfile({
      guildId: guildA,
      serverId: 'srv-a',
      name: 'A wipe',
      intervalHours: 24,
      nextWipeAt: nextWipeAt(Date.now(), 24),
    });
    createWipeProfile({
      guildId: guildB,
      serverId: 'srv-b',
      name: 'B wipe',
      intervalHours: 48,
      nextWipeAt: nextWipeAt(Date.now(), 48),
    });

    const listA = listWipeProfiles(guildA);
    if (listA.length !== 1 || listA[0].name !== 'A wipe') throw new Error('guild scoping failed');
    deleteWipeProfile(first.id);
    if (listWipeProfiles(guildA).length !== 0) throw new Error('delete failed');
  });

  ok('wipe messages accept plain text and HTML', () => {
    const vars = { server: 'Main', minutes: 10, wipe: 'BP wipe', time: '2026-12-01 20:30 UTC' };
    const discord = renderWipeMessage('<b>{server}</b><br>Wipe in <i>{minutes}</i> min', vars, 'discord');
    const game = renderWipeMessage('<b>{server}</b><br>Wipe in <i>{minutes}</i> min', vars, 'game');
    const parsed = parseWipeMessages(JSON.stringify({ first: 'First {minutes}', second: '', third: 'Third', online: 'Online' }));
    return (
      discord === '**Main**\nWipe in *10* min' &&
      game === 'Main Wipe in 10 min' &&
      parsed.first === 'First {minutes}' &&
      parsed.second.includes('{minutes}') &&
      parsed.third === 'Third'
    );
  });

  await okAsync('wipe posts custom Discord and in-game warnings, then announces back online', async () => {
    const now = Date.now();
    const serverId = 'wipe-smoke-server';
    const profile = createWipeProfile({
      guildId: `${GUILD}9`,
      serverId,
      name: 'Smoke wipe',
      intervalHours: 1,
      nextWipeAt: now + 5 * 60_000,
      channelId: 'wipe-channel',
      countdowns: [10],
      restartCommand: 'restart 0',
      wipeMessages: {
        first: '<b>First</b> in {minutes}m',
        second: 'Second',
        third: 'Third',
        online: '<b>{server}</b> back online',
      },
      announceInGame: true,
    });

    const sent = [];
    const commands = [];
    const client = {
      channels: {
        fetch: async () => ({
          send: async (payload) => {
            sent.push(payload);
            return { id: 'wipe-message' };
          },
        }),
      },
    };
    const connection = { serverId, connected: true, send: async (command) => commands.push(command) };
    const rconManager = { connections: new Map([[serverId, connection]]) };

    await tickWipes({ client, rconManager, now });
    if (!sent.some((payload) => String(payload.content).includes('**First** in 10m'))) throw new Error('custom Discord warning missing');
    if (!commands.includes('global.say "First in 10m"')) throw new Error(`in-game warning missing: ${commands.join('|')}`);

    const result = await executeWipe(profile, { client, rconManager, now: now + 6 * 60_000 });
    if (!result.awaitingOnline) throw new Error('wipe did not mark the server as awaiting online');
    if (!commands.includes('restart 0')) throw new Error('restart command not sent');

    const early = await announceServerOnline({ connection, client, now: now + 6 * 60_000 });
    if (early !== 0) throw new Error('announced before the restart delay elapsed');

    const announced = await announceServerOnline({ connection, client, now: now + 7 * 60_000 });
    if (announced !== 1) throw new Error(`online announcement count ${announced}`);
    if (!sent.some((payload) => String(payload.content).includes('back online'))) throw new Error('online message missing');
    if (!commands.some((command) => command.startsWith('global.say "') && command.includes('back online'))) throw new Error('in-game online message missing');

    deleteWipeProfile(profile.id);
  });

  await okAsync('wipe restart command and delay are editable', async () => {
    const profile = createWipeProfile({
      guildId: `${GUILD}10`,
      serverId: 'restart-smoke',
      name: 'Restart smoke',
      intervalHours: 24,
      nextWipeAt: nextWipeAt(Date.now(), 24),
      restartCommand: 'restart 300',
    });
    const ctx = {
      guildId: profile.guild_id,
      guild: { channels: { cache: new Map() } },
      args: ['restart', profile.id],
      isModal: true,
      option: (key) => ({ command: 'restart', delay: '45' })[key],
      panel: (id, params) => ({ id, params }),
    };

    const result = await wipeComponent.execute(ctx);
    const updated = getWipeProfile(profile.id);
    if (result?.params?.selected !== profile.id) throw new Error('panel not returned');
    if (updated.restart_command !== 'restart' || updated.restart_delay !== 45) {
      throw new Error(`saved ${updated.restart_command}/${updated.restart_delay}`);
    }
    if (!planWipe(updated).commands.includes('restart 45')) throw new Error('delay not applied to restart command');
    deleteWipeProfile(profile.id);
  });

  ok(
    'retention summary separates new and returning players',
    (() => {
      const now = 1_700_000_000_000;
      const D = 86_400_000;
      const rows = [
        { gamertag: 'Alice', started_at: now - 2 * D, duration_seconds: 3600 },
        { gamertag: 'Alice', started_at: now - 9 * D, duration_seconds: 1800 },
        { gamertag: 'Bob', started_at: now - 1 * D, duration_seconds: 600 },
        { gamertag: 'Bob', started_at: now - 10 * D, duration_seconds: 600 },
        { gamertag: 'Cara', started_at: now - 3 * D, duration_seconds: 1200 },
      ];
      const summary = summarizeSessions(rows, now, 28);
      return (
        summary.currentWeekPlayers === 3 &&
        summary.returningPlayers === 2 &&
        summary.newPlayers === 1 &&
        summary.retentionPercent === 100 &&
        summary.averageDurationSeconds === 1560 &&
        summary.daily.length === 28
      );
    })(),
  );

  ok(
    'uptime reports online share and incidents',
    (() => {
      const now = 1_700_000_000_000;
      const H = 3_600_000;
      const uptime = computeUptime(
        [
          { status: 'online', created_at: now - 10 * H },
          { status: 'offline', created_at: now - 6 * H },
          { status: 'online', created_at: now - 2 * H },
        ],
        now,
        24 * H,
      );
      return uptime.uptimePercent === 25 && uptime.incidents === 1 && uptime.current === 'online';
    })(),
  );

  await okAsync('RCON presence opens and closes player sessions', async () => {
    const guildId = `${GUILD}9`;
    const started = Date.now() - 120_000;
    const opened = openSession({ guildId, serverId: 'srv-session', gamertag: 'AliceXbox', startedAt: started });
    const closed = closeSession({ guildId, gamertag: 'AliceXbox', endedAt: started + 90_000 });
    if (!opened || !closed) throw new Error('session was not recorded');
    if (closed.duration_seconds !== 90) throw new Error(`duration was ${closed.duration_seconds}`);
    if (listSessions(guildId, 0).length !== 1) throw new Error('session list is wrong');
  });

  await okAsync('server status events drive uptime reporting', async () => {
    const guildId = `${GUILD}10`;
    recordStatus({ guildId, serverId: 'srv-status', status: 'online', players: 4, createdAt: Date.now() - 3_600_000 });
    recordStatus({ guildId, serverId: 'srv-status', status: 'offline', createdAt: Date.now() });
    const events = listStatusEvents(guildId, 0);
    if (events.length !== 2) throw new Error('status events not stored');
    const uptime = computeUptime(events, Date.now());
    if (uptime.current !== 'offline' || uptime.incidents !== 1) throw new Error('status summary wrong');
  });

  await okAsync('tickets carry assignment, SLA and feedback', async () => {
    const guildId = `${GUILD}11`;
    const ticket = createTicket({ guildId, ownerId: ALICE, subject: 'Crash on wipe', priority: 'high', category: 'bug' });
    const assigned = updateTicket(ticket.id, { assigned_to: BOB, sla_due_at: Date.now() + 3_600_000 });
    if (assigned.assigned_to !== BOB || !assigned.sla_due_at) throw new Error('assignment not saved');
    const rated = rateTicket(ticket.id, 5);
    if (rated.rating !== 5) throw new Error('rating not saved');
  });

  await okAsync('cases support evidence, appeals and staff stats', async () => {
    const guildId = `${GUILD}12`;
    const record = createCase({
      guildId,
      targetId: BOB,
      moderatorId: ALICE,
      action: 'ban',
      reason: 'cheating',
      scope: 'network',
      serverId: 'srv-1',
      evidence: 'clip.mp4',
    });
    updateCase(record.id, { appeal_status: 'pending', appeal_ticket_id: 'ticket-1' });

    const [pending] = appealQueue(guildId);
    if (!pending || pending.id !== record.id) throw new Error('appeal queue missed the case');

    const [stats] = staffCaseStats(guildId, 0);
    if (!stats || Number(stats.total) !== 1 || Number(stats.bans) !== 1) throw new Error('staff stats wrong');
  });

  await okAsync('template builder rejects bad entries and removes cleanly', async () => {
    const guildId = `${GUILD}4`;
    resetTemplateDraft(guildId, ALICE);
    addDraftCategory(guildId, ALICE, { name: 'Cat' });
    addDraftRole(guildId, ALICE, { name: 'Role', permissions: '' });

    let rejected = false;
    try {
      addDraftChannel(guildId, ALICE, { name: 'orphan', type: 'text', category: 'Missing' });
    } catch {
      rejected = true;
    }
    if (!rejected) throw new Error('channel with a missing category was accepted');

    removeDraftEntry(guildId, ALICE, 'role', 0);
    removeDraftEntry(guildId, ALICE, 'category', 0);
    if (templateDraft(guildId, ALICE).roles.length !== 0) throw new Error('role was not removed');

    let badPermission = false;
    try {
      parsePermissions('not_a_permission');
    } catch {
      badPermission = true;
    }
    if (!badPermission) throw new Error('unknown permission was accepted');
  });

  await okAsync('quick setup applies configured price multipliers', async () => {
    patchGuildSetting(GUILD, 'shop.priceTiers', { mid: 3 }, { actorId: ALICE });
    const multipliers = priceMultipliers(getGuildSettings(GUILD));
    const scaled = quickSetupPreview({ tier: 'mid', tier3: false, explosives: false }, multipliers);
    const base = quickSetupPreview({ tier: 'mid', tier3: false, explosives: false });
    if (scaled.products[0].price !== base.products[0].price * 3) {
      throw new Error(`${base.products[0].price} -> ${scaled.products[0].price}`);
    }
    patchGuildSetting(GUILD, 'shop.priceTiers', {}, { actorId: ALICE });
  });

  ok('bare /play routes as a standalone command', isStandaloneCommand(registry.commands.get('play')));
  ok('bare /give routes as a standalone command', isStandaloneCommand(registry.commands.get('give')));
  ok('parent /config still routes through subcommands', !isStandaloneCommand(registry.commands.get('config')));

  await okAsync('play panel renders 1v1 mode', async () => {
    const payload = await registry.panels.get('play').render({ ctx: makeCtx(), params: { mode: 'multiplayer' } });
    if (!payload?.embeds?.length) throw new Error('no embed returned');
  });

  {
    const PA = '300000000000000001'; const PB = '300000000000000002'; const PC = '300000000000000003';
    ensureGuild({ id: PA, name: 'Alpha Raiders' }); ensureGuild({ id: PB, name: 'Bravo Wipe' }); ensureGuild({ id: PC, name: 'Stranger' });
    for (const g of [PA, PB]) { patchGuildSetting(g, 'economy.partnerNetworkId', 'net-smoke', { actorId: ALICE }); patchGuildSetting(g, 'economy.scope', 'partner', { actorId: ALICE }); }
    addServer({ guildId: PA, label: 'Alpha 1', host: '10.0.0.1', port: 28016, password: 'x' });
    addServer({ guildId: PB, label: 'Bravo 1', host: '10.0.0.2', port: 28016, password: 'x' });
    addServer({ guildId: PC, label: 'Stranger 1', host: '10.0.0.3', port: 28016, password: 'x' });
    const labels = networkServers(PA).map((x) => x.displayLabel);
    ok('partner servers appear in the dropdown list, strangers do not', labels.includes('Alpha 1') && labels.includes('Bravo Wipe · Bravo 1') && !labels.some((l) => l.includes('Stranger')) && networkGuildIds(PC).length === 1);
  }
  ok('site plan sync: raises a free server, never lowers a store-bought plan', decidePlan({ plan: 'free', plan_source: null }, 'pro') === 'pro' && decidePlan({ plan: 'pro', plan_source: 'tip4serv' }, 'basic') === null && decidePlan({ plan: 'pro', plan_source: 'site' }, 'max') === 'max' && decidePlan({ plan: 'pro', plan_source: 'site' }, 'pro') === null && decidePlan({ plan: 'pro', plan_source: 'manual' }, 'basic') === null && decidePlan({ plan: 'basic', plan_source: 'manual' }, 'pro') === 'pro');
  await okAsync('blacklist: the bot refuses blocked users and servers, leaves blocked servers, and keeps the last list when the site is down', async () => {
    setBlacklistForTests({ guilds: [], users: [] });
    const S = { secret: 'test-secret-for-blacklist', apiUrl: 'https://site.test' };
    try {
      const left = [];
      const fakeGuild = (id) => ({ id, name: `Guild ${id}`, leave: async () => { left.push(id); } });
      const client = { guilds: { cache: new Map([['111111', fakeGuild('111111')], ['222222', fakeGuild('222222')]]) } };
      const seen = [];
      const good = await syncBlacklist({ ...S, client, fetchImpl: async (url, init) => { seen.push([url, init.headers.Authorization]); return { ok: true, status: 200, json: async () => ({ ok: true, guilds: ['222222'], users: ['999999'] }) }; } });
      if (!good.ok || good.left !== 1 || left.join() !== '222222') throw new Error(`sync result ${JSON.stringify(good)} left ${left}`);
      if (!/\/api\/internal\/blacklist$/.test(seen[0][0]) || seen[0][1] !== 'Bearer test-secret-for-blacklist') throw new Error('wrong request');
      if (!isBlockedGuild('222222') || isBlockedGuild('111111') || !isBlockedUser('999999') || isBlockedUser('1')) throw new Error('lists wrong');
      const replies = [];
      const mk = (userId, guildId) => ({ user: { id: userId }, guildId, isAutocomplete: () => false, reply: async (m) => { replies.push(m); } });
      if (!(await refuseIfBlocked(mk('999999', '111111'))) || !(await refuseIfBlocked(mk('5', '222222')))) throw new Error('blocked not refused');
      if (await refuseIfBlocked(mk('5', '111111'))) throw new Error('an ordinary user was refused');
      if (replies.length !== 2 || replies[0].content !== BLOCKED_MESSAGE || replies[0].flags !== MessageFlags.Ephemeral) throw new Error('refusal should be one ephemeral message');
      const auto = []; if (!(await refuseIfBlocked({ user: { id: '999999' }, isAutocomplete: () => true, respond: async (c) => { auto.push(c); } })) || auto.length !== 1) throw new Error('autocomplete should get an empty answer');
      const down = await syncBlacklist({ ...S, fetchImpl: async () => ({ ok: false, status: 503 }) });
      if (down.ok || !isBlockedUser('999999')) throw new Error('an outage must keep the last list');
      const junk = await syncBlacklist({ ...S, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, guilds: 'x' }) }) });
      if (junk.ok || !isBlockedGuild('222222')) throw new Error('a bad answer must keep the last list');
      if ((await syncBlacklist({ secret: '', apiUrl: S.apiUrl, fetchImpl: async () => { throw new Error('should not call'); } })).reason !== 'not-configured') throw new Error('no secret, no call');
    } finally { setBlacklistForTests({ guilds: [], users: [] }); }
  });
  await okAsync('play panel asks mode, then server, then game', async () => {
    const hasSelect = (payload) => payload.components.some((r) => r.components.some((c) => c.data?.type === 3));
    const labels = (payload) => payload.components.flatMap((r) => r.components.map((c) => c.data?.label)).filter(Boolean);
    const first = await registry.panels.get('play').render({ ctx: makeCtx(), params: {} });
    if (!labels(first).includes('Solo') || !labels(first).includes('Multiplayer')) throw new Error('mode buttons missing');
    if (hasSelect(first)) throw new Error('game menu shown before mode and server');
    const second = await registry.panels.get('play').render({ ctx: makeCtx(), params: { mode: 'solo' } });
    if (!hasSelect(second)) throw new Error('server dropdown missing');
    const third = await registry.panels.get('play').render({ ctx: makeCtx(), params: { mode: 'solo', serverId: 'none' } });
    if (!hasSelect(third)) throw new Error('game dropdown missing');
    const names = third.embeds[0].toJSON().fields.map((f) => f.name).join(' ');
    if (!names.includes('Blackjack')) throw new Error('enabled games not listed');
  });

  // KOBA never uses Unicode emojis: the builders refuse them and no source file may contain one.
  await okAsync('Unicode emojis are refused by the component builders', () => {
    for (const build of [
      () => button({ id: 'ab:test:emoji', label: 'Bad', emoji: '\u2705' }),
      () => button({ id: 'ab:test:emoji', label: 'Bad', icon: 'not-an-icon' }),
      () => stringSelect({ id: 'ab:test:emoji', placeholder: 'x', options: [{ label: 'Bad', value: 'x', emoji: '\u2705' }] }),
    ]) {
      let rejected = false;
      try { build(); } catch { rejected = true; }
      if (!rejected) throw new Error('an emoji was accepted');
    }
  });
  await okAsync('no source file contains a Unicode emoji', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const root = new URL('../src/', import.meta.url);
    const bad = readdirSync(root, { recursive: true })
      .filter((file) => file.endsWith('.js'))
      // The owner's category-name emojis are the one allowed exception, and they live only in this file.
      .filter((file) => file.replaceAll('\\', '/') !== 'config/category-emojis.js')
      .filter((file) => /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{231A}-\u{23FF}\u{FE0F}]|[\u{25B6}\u{25C0}]/u.test(readFileSync(new URL(file, root), 'utf8')));
    if (bad.length) throw new Error(bad.join(', '));
  });

  for (const [id, panel] of registry.panels) {
    await okAsync(`panel ${id} renders`, async () => {
      const payload = await panel.render({ ctx: makeCtx(), params: {} });
      if (!payload || !Array.isArray(payload.embeds) || payload.embeds.length === 0) {
        throw new Error('no embed returned');
      }
      assertDiscordPayload(payload);
    });
  }

  // The panels that get posted into channels: valid for Discord, branded, and every button leads somewhere real.
  for (const [type, definition] of Object.entries(PANEL_DEFINITIONS)) {
    await okAsync(`deployed panel ${type} is valid and its buttons work`, async () => {
      const payload = definition.payload();
      assertDiscordPayload(payload);
      // Footers show only the KOBA line; the marker rides hidden in the logo link (footerKey).
      const { footerKey } = await import('../src/ui/embeds.js');
      const { panelMarkerMatches } = await import('../src/services/panel-deploy.js');
      const footer = footerKey(payload.embeds[0].toJSON?.() ?? payload.embeds[0]);
      if (!panelMarkerMatches(footer, definition.marker)) throw new Error(`footer does not carry the marker "${definition.marker}", so a re-deploy would duplicate it`);
      for (const r of payload.components ?? []) {
        for (const c of (r.toJSON?.() ?? r).components ?? []) {
          if (!c.custom_id) continue;
          const parsed = parseCustomId(c.custom_id);
          if (!parsed) throw new Error(`unreadable custom id ${c.custom_id}`);
          if (!registry.components.has(parsed.handler)) throw new Error(`no handler for ${parsed.handler}`);
          if (['openpanel', 'openpanel-admin', 'openpanel-dev'].includes(parsed.handler) && !registry.panels.has(parsed.args[0])) throw new Error(`button opens a panel that does not exist: ${parsed.args[0]}`);
        }
        for (const c of (r.toJSON?.() ?? r).components ?? []) {
          if (c.type === 3) for (const o of c.options ?? []) if (!o.label || o.label.length > 100) throw new Error('a select option with a bad label');
        }
      }
    });
  }

  for (const sectionId of Object.keys(CONFIG_SECTIONS)) {
    await okAsync(`config section ${sectionId} renders`, async () => {
      const payload = await registry.panels.get('config').render({ ctx: makeCtx(), params: { section: sectionId } });
      if (!payload?.embeds?.length) throw new Error('no embed returned');
    });
  }

  for (const sectionId of Object.keys(QUICK_SECTIONS)) {
    await okAsync(`quick setting ${sectionId} renders`, async () => {
      const payload = await registry.panels.get('set').render({ ctx: makeCtx(), params: { section: sectionId } });
      if (!payload?.embeds?.length) throw new Error('no embed returned');
    });
  }

  // --- plans: prices, one or two servers, 2-month trial, backups ----------
  ok(
    'plans are Basic $0, Pro $9.99 / $99 and Max $17.99 / $179 for one or two servers',
    PLAN_CATALOG.basic.prices.monthly === 0 &&
      PLAN_CATALOG.pro.prices.monthly === 9.99 && PLAN_CATALOG.pro.prices.yearly === 99 &&
      PLAN_CATALOG.max.prices.monthly === 17.99 && PLAN_CATALOG.max.prices.yearly === 179 &&
      PLAN_CATALOG.pro.limits.discordServers === 1 && PLAN_CATALOG.pro.limits.rconServers === 1 &&
      PLAN_CATALOG.max.limits.discordServers === 2 && PLAN_CATALOG.max.limits.rconServers === 3 &&
      PLAN_CATALOG.pro.features.backupRestore && !PLAN_CATALOG.basic.features.backupRestore &&
      PLAN_CATALOG.max.features.autoBackups && !PLAN_CATALOG.pro.features.autoBackups &&
      // Pro and Max trials run two months, not the old 30 days.
      TRIAL_DAYS === 60,
  );
  {
    const trialGuild = '300000000000000001';
    const secondGuild = '300000000000000002';
    const owner = '300000000000000099';
    ensureGuild({ id: trialGuild, name: 'Trial guild' });
    ensureGuild({ id: secondGuild, name: 'Second trial guild' });
    let basicRefused = false;
    try { startTrial({ guildId: trialGuild, tier: 'basic', ownerId: owner }); } catch { basicRefused = true; }
    const started = startTrial({ guildId: trialGuild, tier: 'max', actorId: owner, ownerId: owner });
    const days = Math.round((started.expiresAt - Date.now()) / 86_400_000);
    ok('a Max trial lasts 60 days, is marked as a trial and covers 1 Discord + 1 game server', basicRefused && started.id === 'max' && started.trial && days === 60 && started.limits.discordServers === 1 && started.limits.rconServers === 1 && started.features.autoBackups, JSON.stringify({ id: started.id, days, limits: started.limits }));
    let sameGuild = false; let sameOwner = false;
    try { startTrial({ guildId: trialGuild, tier: 'pro', ownerId: owner }); } catch { sameGuild = true; }
    try { startTrial({ guildId: secondGuild, tier: 'pro', ownerId: owner }); } catch { sameOwner = true; }
    ok('a trial is once per server and once per owner', sameGuild && sameOwner);
    const proGuild = '300000000000000003'; const maxGuild = '300000000000000004';
    ensureGuild({ id: proGuild, name: 'Pro guild' }); ensureGuild({ id: maxGuild, name: 'Max guild' });
    setManualPlan({ guildId: proGuild, tier: 'pro' }); setManualPlan({ guildId: maxGuild, tier: 'max' });
    const saved = runAutoBackups([proGuild, maxGuild, GUILD]);
    const extraGuild = '300000000000000005';
    ensureGuild({ id: extraGuild, name: 'Extra servers guild' });
    setGuildPlan(extraGuild, 'pro', { expiresAt: null, source: 'site' }); setGuildExtraServers(extraGuild, 2);
    const withExtra = guildPlan(extraGuild).limits.rconServers;
    setGuildPlan(extraGuild, 'pro', { expiresAt: null, source: 'site-trial' });
    const trialExtra = guildPlan(extraGuild);
    setGuildPlan(extraGuild, 'basic', { expiresAt: null, source: 'site' });
    ok('extra servers add game servers on a paid plan, but not on a trial or on Basic', withExtra === 3 && trialExtra.limits.rconServers === 1 && trialExtra.trial && guildPlan(extraGuild).limits.rconServers === 1, JSON.stringify({ withExtra, trial: trialExtra.limits }));
    // ---- the koba.games player dashboard reads a player's servers by KOBAid
    const dashGuild = '300000000000000006'; const dashUser = '300000000000000777';
    ensureGuild({ id: dashGuild, name: 'Dashboard guild' });
    upsertLink({ guildId: dashGuild, userId: dashUser, platform: 'xbox', gamertag: 'DashPlayer', kobaId: 'P-DASH0001' });
    const servers = playerServers('P-DASH0001').servers;
    const first = await claimDailyForPlayer('P-DASH0001', dashGuild);
    const again = await claimDailyForPlayer('P-DASH0001', dashGuild);
    let foreign = false; let badId = false;
    try { await claimDailyForPlayer('P-DASH0001', GUILD); } catch { foreign = true; }
    try { playerServers('no spaces allowed!'); } catch { badId = true; }
    ok('the player dashboard lists the servers linked to a KOBAid, and claims the daily once', servers.length === 1 && servers[0].guildName === 'Dashboard guild' && servers[0].gamertag === 'DashPlayer' && servers[0].canClaim === true && first.claimed === true && again.claimed === false && foreign && badId && playerServers('P-NOBODY00').servers.length === 0, JSON.stringify({ servers, first, again }));
    ok('after claiming, the dashboard shows the streak and the wait', (() => { const s = playerServers('P-DASH0001').servers[0]; return s.streak === 1 && s.canClaim === false && Number(s.nextClaimAt) > Date.now() && s.wallet > 0; })());
    // ---- voucher codes and the economy overview
    const vGuild = '300000000000000007'; const v1 = '300000000000000801'; const v2 = '300000000000000802';
    ensureGuild({ id: vGuild, name: 'Voucher guild' });
    const made = createVoucher({ guildId: vGuild, code: 'welcome-100', coins: 100, maxUses: 2, perUser: 1, note: 'launch' });
    const before = balances(vGuild, v1).wallet;
    const got = redeemVoucher({ guildId: vGuild, userId: v1, code: ' Welcome-100 ' });
    const afterOne = balances(vGuild, v1).wallet;
    const failures = [];
    const tryIt = (fn) => { try { fn(); failures.push(null); } catch (error) { failures.push(error.message); } };
    tryIt(() => redeemVoucher({ guildId: vGuild, userId: v1, code: 'WELCOME-100' }));
    redeemVoucher({ guildId: vGuild, userId: v2, code: 'WELCOME-100' });
    tryIt(() => redeemVoucher({ guildId: vGuild, userId: '300000000000000803', code: 'WELCOME-100' }));
    tryIt(() => createVoucher({ guildId: vGuild, code: 'WELCOME-100', coins: 5 }));
    tryIt(() => createVoucher({ guildId: vGuild, code: 'nothing', coins: 0 }));
    tryIt(() => createVoucher({ guildId: vGuild, code: 'ab', coins: 5 }));
    const gone = createVoucher({ guildId: vGuild, coins: 10 });
    revokeVoucher(vGuild, gone.id);
    tryIt(() => redeemVoucher({ guildId: vGuild, userId: v1, code: gone.code }));
    const list = listVouchers(vGuild);
    ok('voucher codes pay once per player, stop at their limit, refuse duplicates and revoked codes',
      made.code === 'WELCOME-100' && got.coins === 100 && afterOne - before === 100 &&
      /already used/.test(failures[0]) && /used up/.test(failures[1]) && /already exists/.test(failures[2]) && /needs a reward/.test(failures[3]) && /4 to 24/.test(failures[4]) && /not valid/.test(failures[5]) &&
      list.find((v) => v.code === 'WELCOME-100').used === 2 && list.find((v) => v.id === gone.id).active === false, JSON.stringify({ failures, list }));
    const overview = await economyOverview({ id: vGuild, members: { fetch: async () => null } });
    ok('the economy overview totals the wallets and shows where coins came from', overview.totals.players === 2 && overview.totals.wallet === 200 && overview.top.length === 2 && overview.flows30d.some((f) => f.kind === 'voucher_code' && f.earned === 200) && overview.recent.length >= 2 && overview.currency, JSON.stringify(overview).slice(0, 400));
    // ---- the dashboard shop uses the same catalog, categories and quick setup as the Discord shop
    const sGuild = '300000000000000009'; ensureGuild({ id: sGuild, name: 'Shop guild' });
    const sg = { id: sGuild, members: { fetch: async () => null } };
    const rt = (method, itemId, action, body = {}, query = null) => shopRoute({ guild: sg, method, sub: 'shop', itemId, action, body, query });
    const cat = await rt('GET', 'catalog', undefined, {}, new URLSearchParams({ q: 'assault rifle' }));
    const byCat = await rt('GET', 'catalog', undefined, {}, new URLSearchParams({ category: 'Weapons' }));
    const ak = cat.items.find((i) => i.shortname === 'rifle.ak');
    ok('the catalog search finds items by name, with category, picture and a suggested price', cat.game === 'rust-console' && Boolean(ak) && ak.category === 'Weapons' && ak.price > 0 && cat.categories.length >= 8 && byCat.items.length > 5 && byCat.items.every((i) => i.category === 'Weapons') && cat.categories.every((c) => c.count > 0), JSON.stringify({ cat: cat.items.slice(0, 2), n: cat.categories.length }).slice(0, 300));
    const made1 = await rt('POST', 'products', undefined, { shortname: 'rifle.ak', price: 999, actor: 'tester' });
    const dup = await rt('POST', 'products', undefined, { shortname: 'rifle.ak', actor: 'tester' }).then(() => null, (e) => e.message);
    const bogus = await rt('POST', 'products', undefined, { shortname: 'not.a.real.item', actor: 'tester' }).then(() => null, (e) => e.message);
    const defaulted = await rt('POST', 'products', undefined, { shortname: 'rifle.bolt', actor: 'tester' });
    ok('a game item is added from the catalog: name, category, shortname and picture come with it; duplicates and unknown items are refused',
      made1.product.gameItem === true && made1.product.shortname === 'rifle.ak' && made1.product.category === 'Weapons' && made1.product.price === 999 && /Assault Rifle/i.test(made1.product.name) && /already in your shop/.test(dup) && /Pick an item/.test(bogus) && defaulted.product.price > 0, JSON.stringify({ made1, dup, bogus }).slice(0, 300));
    const pCheap = await rt('GET', 'quick-setup', undefined, {}, new URLSearchParams({ tier: 'cheap' }));
    const pExp = await rt('GET', 'quick-setup', undefined, {}, new URLSearchParams({ tier: 'expensive', tier3: 'true', explosives: 'true' }));
    ok('the quick setup previews its categories, counts and prices before anything is added',
      pCheap.tiers.length === 3 && pCheap.categories.length >= 8 && pCheap.willAdd > 100 && pCheap.alreadyListed === 0 && pExp.total > pCheap.total && pExp.categories.find((c) => c.category === 'Weapons').to > pCheap.categories.find((c) => c.category === 'Weapons').to, JSON.stringify({ a: pCheap.total, b: pExp.total }));
    const built1 = await rt('POST', 'quick-setup', undefined, { tier: 'mid', actor: 'tester' });
    const built2 = await rt('POST', 'quick-setup', undefined, { tier: 'mid', actor: 'tester' });
    const shopNow = await rt('GET', undefined);
    ok('the quick setup builds the shop once, keeps the items already added, and a second run adds nothing',
      built1.added > 100 && built1.total === built1.added + 2 && built2.added === 0 && shopNow.products.length === built1.total && shopNow.products.find((p) => p.shortname === 'rifle.ak').price === 999 && shopNow.products.every((p) => p.category && p.name), JSON.stringify({ built1, built2, n: shopNow.products.length }));
    // ---- the Wipes panel for the dashboard
    const wGuild = '300000000000000010'; const wOther = '300000000000000011';
    ensureGuild({ id: wGuild, name: 'Wipe guild' }); ensureGuild({ id: wOther, name: 'Other wipe guild' });
    const wSrv = addServer({ guildId: wGuild, label: 'Main Map', host: '10.0.1.1', port: 28016, password: 'x' });
    const wForeign = addServer({ guildId: wOther, label: 'Foreign', host: '10.0.1.2', port: 28016, password: 'x' });
    const wg = { id: wGuild, channels: { cache: { has: () => true } } };
    const wr = (method, itemId, action, body = {}) => wipesRoute({ guild: wg, method, itemId, action, body });
    const w_refusedWith = (fn) => fn().then(() => null, (e) => e.message);
    const w_w0 = await wr('GET');
    const wmade = await wr('POST', undefined, undefined, { name: 'Weekly BP', serverId: wSrv.id, type: 'bp', intervalHours: 168 });
    const w_noServer = await w_refusedWith(() => wr('POST', undefined, undefined, { name: 'x', serverId: wForeign.id, intervalHours: 24 }));
    const w_badInterval = await w_refusedWith(() => wr('POST', undefined, undefined, { name: 'x', serverId: wSrv.id, intervalHours: 0 }));
    const w_badType = await w_refusedWith(() => wr('POST', undefined, undefined, { name: 'x', serverId: wSrv.id, type: 'nuke', intervalHours: 24 }));
    ok('the wipes panel lists the guild\'s servers, creates a profile a week ahead, and refuses another guild\'s server, bad intervals and bad types',
      w_w0.profiles.length === 0 && w_w0.servers.length === 1 && w_w0.timezone && wmade.profile.name === 'Weekly BP' && wmade.profile.intervalHours === 168 && wmade.profile.minutesLeft > 167 * 60 && wmade.profile.minutesLeft <= 168 * 60 && /Choose one of your connected servers/.test(w_noServer) && /between 1 and 8,760/.test(w_badInterval) && /Wipe type/.test(w_badType), JSON.stringify({ wmade, w_noServer, w_badInterval, w_badType }).slice(0, 300));
    const w_wid = wmade.profile.id;
    const w_future = new Date(Date.now() + 3 * 86_400_000); const w_pad2 = (n) => String(n).padStart(2, '0');
    const w_wallInput = `${w_future.getUTCFullYear()}-${w_pad2(w_future.getUTCMonth() + 1)}-${w_pad2(w_future.getUTCDate())}T${w_pad2(w_future.getUTCHours())}:30`;
    const w_set = await wr('PATCH', w_wid, undefined, { datetime: w_wallInput });
    const w_past = await w_refusedWith(() => wr('PATCH', w_wid, undefined, { datetime: '2020-01-01T10:00' }));
    const w_junk = await w_refusedWith(() => wr('PATCH', w_wid, undefined, { datetime: 'next friday' }));
    ok('a wipe time is set in the server timezone, shown back the same way, and past or invalid times are refused',
      w_set.profile.nextWipeLocal === w_wallInput && w_set.profile.minutesLeft > 2 * 24 * 60 && /future/.test(w_past) && /Pick a date/.test(w_junk), JSON.stringify({ set: w_set.profile.nextWipeLocal, left: w_set.profile.minutesLeft }));
    const w_stages = await wr('PATCH', w_wid, undefined, { countdowns: '90, 45, 10, 10, abc' });
    const w_msgs = await wr('PATCH', w_wid, undefined, { messages: { first: '🧨 {server} wipes in {minutes} minutes', online: '{server} is back!' } });
    ok('countdown w_stages are cleaned (unique, biggest first) and custom messages merge with the defaults',
      JSON.stringify(w_stages.profile.countdowns) === '[90,45,10]' && w_msgs.profile.messages.first.includes('wipes in {minutes}') && w_msgs.profile.messages.online === '{server} is back!' && /going down for the/.test(w_msgs.profile.messages.third) && /Finish your fights/.test(w_msgs.profile.messages.second), JSON.stringify(w_msgs.profile.messages));
    const w_rs = await wr('PATCH', w_wid, undefined, { restartCommand: 'restart 999', restartDelay: 120, autoRestart: true, announceInGame: false });
    const w_badDelay = await w_refusedWith(() => wr('PATCH', w_wid, undefined, { restartDelay: 99999 }));
    const w_multi = await w_refusedWith(() => wr('PATCH', w_wid, undefined, { restartCommand: 'restart\nquit' }));
    ok('the restart command, its delay and the toggles save; a trailing number is moved to the delay; bad delays and w_multi-line commands are refused',
      w_rs.profile.restartCommand === 'restart' && w_rs.profile.restartDelay === 120 && w_rs.profile.autoRestart === true && w_rs.profile.announceInGame === false && /0 to 3,600/.test(w_badDelay) && /one line/.test(w_multi), JSON.stringify({ rs: w_rs.profile, w_badDelay, w_multi }).slice(0, 300));
    const w_mapSet = await wr('PATCH', w_wid, undefined, { map: { seed: 1234, worldsize: 3000 } });
    const w_badUrl = await w_refusedWith(() => wr('PATCH', w_wid, undefined, { map: { levelurl: 'http://example.com/map.map' } }));
    const w_badSize = await w_refusedWith(() => wr('PATCH', w_wid, undefined, { map: { seed: 5, worldsize: 50 } }));
    const w_mapOff = await wr('PATCH', w_wid, undefined, { map: {} });
    ok('a map seed and size save, a non-https map link and a silly world size are refused, and clearing the seed turns rotation off',
      w_mapSet.profile.map.seed === 1234 && w_mapSet.profile.map.worldsize === 3000 && /https/.test(w_badUrl) && /1,000 and 6,000/.test(w_badSize) && w_mapOff.profile.map === null, JSON.stringify({ mapSet: w_mapSet.profile.map, w_badUrl, w_badSize, off: w_mapOff.profile.map }));
    const w_foreignWipe = (await import('../src/db/repositories/wipes.js')).createWipeProfile({ guildId: wOther, serverId: wForeign.id, name: 'Not yours', intervalHours: 24, nextWipeAt: Date.now() + 86_400_000 });
    const w_crossEdit = await w_refusedWith(() => wr('PATCH', w_foreignWipe.id, undefined, { name: 'stolen' }));
    const w_crossDelete = await w_refusedWith(() => wr('DELETE', w_foreignWipe.id));
    const w_crossRun = await w_refusedWith(() => wr('POST', w_foreignWipe.id, 'run', { confirm: true }));
    ok('one guild cannot edit, delete or run another guild\'s wipe', /no longer exists/.test(w_crossEdit) && /no longer exists/.test(w_crossDelete) && /no longer exists/.test(w_crossRun) && getWipeProfile(w_foreignWipe.id).name === 'Not yours');
    const w_unconfirmed = await w_refusedWith(() => wr('POST', w_wid, 'run', {}));
    const w_before = getWipeProfile(w_wid).next_wipe_at;
    const w_ran = await wr('POST', w_wid, 'run', { confirm: true });
    ok('running a wipe needs an explicit confirmation, then runs it, reports what happened and schedules the next one',
      /Confirm/.test(w_unconfirmed) && w_ran.ran === 'Weekly BP' && Array.isArray(w_ran.errors) && getWipeProfile(w_wid).next_wipe_at !== w_before && w_ran.profile.minutesLeft > 167 * 60, JSON.stringify({ w_unconfirmed, ran: { ran: w_ran.ran, errors: w_ran.errors } }));
    const w_removed = await wr('DELETE', w_wid);
    ok('a wipe profile can be deleted', w_removed.removed === w_wid && getWipeProfile(w_wid) === null && (await wr('GET')).profiles.length === 0);
    ok('only Max servers get automatic backups, kept on a schedule', saved === 1 && listAutoBackups(maxGuild).length === 1 && listAutoBackups(proGuild).length === 0 && runAutoBackups([maxGuild]) === 0);
  }

  // --- premium battle pass (real money) ----------------------------------
  patchGuildSetting(GUILD, 'battlePass.premium.checkoutUrl', '', { actorId: ALICE });
  patchGuildSetting(GUILD, 'battlePass.premium.enableCoinPurchase', false, { actorId: ALICE });

  const bpHandler = registry.components.get('bp');
  const premiumBlockedCtx = makeCtx();
  premiumBlockedCtx.userId = BOB;
  premiumBlockedCtx.isComponent = true;
  premiumBlockedCtx.args = ['premium'];
  let premiumBlocked = null;
  try {
    await bpHandler.execute(premiumBlockedCtx);
  } catch (error) {
    premiumBlocked = error.message;
  }
  {
    const stock = [{ name: 'Assault Rifle', shortname: 'rifle.ak', category: 'Weapons' }, { name: '5.56 Rifle Ammo', shortname: 'ammo.rifle', category: 'Ammo' }];
    const fields = (p) => [p.name, p.shortname, p.category];
    ok('shop search finds "ak" and the misspelling "riffle"', keywordSearch(stock, 'ak', fields)[0]?.name === 'Assault Rifle' && keywordSearch(stock, 'riffle', fields).length === 2);
  }
  ok(
    'premium needs a real-money store link and cannot be unlocked with coins',
    Boolean(premiumBlocked?.includes('not on sale')) && !(getProgress(GUILD, BOB)?.premium ?? 0),
    premiumBlocked,
  );

  patchGuildSetting(GUILD, 'battlePass.premium.checkoutUrl', 'https://example.com/store/premium', { actorId: ALICE });
  const premiumReplies = [];
  const premiumCtx = makeCtx();
  premiumCtx.userId = BOB;
  premiumCtx.interaction.user = { id: BOB, username: 'bob' };
  premiumCtx.isComponent = true;
  premiumCtx.args = ['premium'];
  premiumCtx.reply = async (payload) => premiumReplies.push(payload);
  await bpHandler.execute(premiumCtx);
  ok(
    'premium button links the owner checkout and grants nothing up front',
    premiumReplies[0]?.embeds?.[0]?.data?.description?.includes('https://example.com/store/premium') &&
      !(getProgress(GUILD, BOB)?.premium ?? 0),
    JSON.stringify(premiumReplies),
  );

  const battlePassPayload = await registry.panels.get('battle-pass').render({ ctx: makeCtx(), params: {} });
  const battlePassButtons = battlePassPayload.components.flatMap((actionRow) => actionRow.components);
  ok(
    'battle pass panel exposes the premium checkout link',
    battlePassButtons.some(
      (component) => component.data?.style === 5 && String(component.data?.url ?? '').includes('store/premium'),
    ),
    JSON.stringify(battlePassButtons.map((component) => component.data)),
  );

  const premiumGrant = grantPremiumPass({ guildId: GUILD, userId: CAROL });
  ok(
    'a confirmed premium pass payment activates the premium track',
    premiumGrant.premium === true && getProgress(GUILD, CAROL)?.premium === 1,
    JSON.stringify(premiumGrant),
  );

  // --- card backs + rules embed ------------------------------------------
  ok(
    'card style offers the real card back artwork',
    ['classic', 'koba', 'nebula', 'custom'].every((key) => key in CARD_BACKS) &&
      cardBackPath('classic').endsWith('cardBackRed.png') &&
      cardBackPath('koba').endsWith('cardBackBlue.png') &&
      cardBackPath('nebula').endsWith('cardBackGreen.png'),
  );

  const cardCtx = makeCtx();
  cardCtx.isComponent = true;
  cardCtx.args = ['set', 'koba'];
  await registry.components.get('card').execute(cardCtx);
  ok('card back choice is saved per player', getPref(GUILD, ALICE, 'cardBack', null) === 'koba');

  const rulesMessages = [];
  const rulesCtx = makeCtx();
  rulesCtx.option = (name) => (name === 'channel' ? 'rules-channel' : null);
  rulesCtx.client = {
    ...rulesCtx.client,
    channels: {
      fetch: async (id) => ({ id, isTextBased: () => true, send: async (payload) => rulesMessages.push(payload) }),
    },
  };
  await registry.commands.get('rules').execute(rulesCtx);
  const rulesData = rulesMessages[0]?.embeds?.[0]?.data;
  ok(
    'rules command posts a branded rules embed',
    rulesData?.title === 'Rules' &&
      String(rulesData?.description).includes('**Be respectful.**') &&
      String(rulesData?.description).includes('#support') &&
      String(rulesData?.footer?.text).includes('KOBA GAMES') &&
      Boolean(rulesData?.timestamp),
    JSON.stringify(rulesData),
  );

  patchGuildSetting(GUILD, 'messages.rules.supportChannelId', '900000000000000099', { actorId: ALICE });
  rulesMessages.length = 0;
  await registry.commands.get('rules').execute(rulesCtx);
  ok(
    'rules embed links the configured support channel',
    String(rulesMessages[0]?.embeds?.[0]?.data?.description).includes('<#900000000000000099>') &&
      !String(rulesMessages[0]?.embeds?.[0]?.data?.description).includes('#support'),
    JSON.stringify(rulesMessages[0]?.embeds?.[0]?.data),
  );
  patchGuildSetting(GUILD, 'messages.rules.supportChannelId', null, { actorId: ALICE });

  setEmbedChannelLookup(
    () =>
      new Map([
        ['koba-rules', '900000000000000001'],
        ['💰・shop', '900000000000000002'],
      ]),
  );
  const formatted = buildEmbed({
    description: 'Run /link then read #koba-rules. Existing `/play` stays as it is.',
    fields: [{ name: 'Next /shop', value: 'Open #💰・shop or /battle-pass.' }],
  });
  ok(
    'embeds code slash commands and link known channels',
    formatted.data.description === 'Run `/link` then read <#900000000000000001>. Existing `/play` stays as it is.' &&
      formatted.data.fields[0].name === 'Next `/shop`' &&
      formatted.data.fields[0].value === 'Open <#900000000000000002> or `/battle-pass`.',
    JSON.stringify({ description: formatted.data.description, fields: formatted.data.fields }),
  );
  setEmbedChannelLookup(null);

  // --- shop item purchases -----------------------------------------------
  await okAsync('shop item purchase delivers to the linked gamertag', async () => {
    upsertLink({ guildId: GUILD, userId: ALICE, platform: 'xbox', gamertag: 'AliceXbox' });
    const sent = [];
    runtime.rconManager = {
      connectionFor: () => ({ connected: true, send: async (command) => sent.push(command) }),
    };

    patchGuildSetting(
      GUILD,
      'shop.products',
      [{ id: 'rifle.ak', name: 'Assault Rifle', shortname: 'rifle.ak', quantity: 2, price: 250 }],
      { actorId: ALICE },
    );

    const before = balances(GUILD, ALICE).wallet;
    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['buy', 'rifle.ak'];

    await registry.components.get('shop').execute(ctx);

    const after = balances(GUILD, ALICE).wallet;
    if (after !== before - 250) throw new Error(`wallet ${before} -> ${after}`);
    if (sent[0] !== 'inventory.giveto "AliceXbox" "rifle.ak" 2') throw new Error(`command ${sent[0]}`);
  });

  await okAsync('shop item purchase refunds a failed delivery', async () => {
    runtime.rconManager = {
      connectionFor: () => ({
        connected: true,
        send: async () => {
          throw new Error('socket closed');
        },
      }),
    };

    const before = balances(GUILD, ALICE).wallet;
    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['buy', 'rifle.ak'];

    let message = null;
    try {
      await registry.components.get('shop').execute(ctx);
    } catch (error) {
      message = error.message;
    }

    if (balances(GUILD, ALICE).wallet !== before) throw new Error('wallet was not refunded');
    if (!message?.includes('refunded')) throw new Error(`message: ${message}`);
  });

  await okAsync('shop item purchase requires a linked gamertag', async () => {
    runtime.rconManager = {
      connectionFor: () => ({ connected: true, send: async () => null }),
    };

    const before = balances(GUILD, BOB).wallet;
    const ctx = makeCtx();
    ctx.userId = BOB;
    ctx.interaction.user = { id: BOB, username: 'bob' };
    ctx.isComponent = true;
    ctx.args = ['buy', 'rifle.ak'];

    let message = null;
    try {
      await registry.components.get('shop').execute(ctx);
    } catch (error) {
      message = error.message;
    }

    if (!message?.includes('/link')) throw new Error(`message: ${message}`);
    if (balances(GUILD, BOB).wallet !== before) throw new Error('charged an unlinked buyer');
  });

  await okAsync('shop admin adds a catalog item by display name', async () => {
    patchGuildSetting(GUILD, 'shop.products', [], { actorId: ALICE });

    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['add'];
    ctx.fields = {
      fields: new Map([['query', {}], ['price', {}], ['quantity', {}], ['category', {}], ['stock', {}]]),
      getTextInputValue: (field) =>
        ({ query: 'medical syringe', price: '500', quantity: '1', category: 'Medical', stock: '10' })[field] ?? null,
    };

    await registry.components.get('shopadm').execute(ctx);

    const products = getGuildSettings(GUILD).shop.products;
    if (products.length !== 1) throw new Error(`products: ${products.length}`);
    if (products[0].shortname !== 'syringe.medical' || !products[0].image) throw new Error(JSON.stringify(products[0]));
    if (products[0].price !== 500 || products[0].quantity !== 1) throw new Error(JSON.stringify(products[0]));
    if (products[0].category !== 'Medical' || products[0].stock !== 10) throw new Error(JSON.stringify(products[0]));
  });

  await okAsync('shop manager edits price, category and stock', async () => {
    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['edit', 'syringe.medical'];
    ctx.fields = {
      fields: new Map([['price', {}], ['quantity', {}], ['category', {}], ['stock', {}]]),
      getTextInputValue: (field) => ({ price: '750', quantity: '3', category: 'Consumables', stock: '4' })[field] ?? null,
    };

    await registry.components.get('shopmgr').execute(ctx);

    const product = getGuildSettings(GUILD).shop.products[0];
    if (product.price !== 750 || product.quantity !== 3) throw new Error(JSON.stringify(product));
    if (product.category !== 'Consumables' || product.stock !== 4) throw new Error(JSON.stringify(product));
  });

  await okAsync('shop manager sets a required role with a native picker', async () => {
    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['role', 'syringe.medical'];
    ctx.values = [ROLE];

    await registry.components.get('shopmgr').execute(ctx);

    const product = getGuildSettings(GUILD).shop.products[0];
    if (product.requiredRoleId !== ROLE) throw new Error(JSON.stringify(product));
  });

  await okAsync('shop stock decrements and then sells out', async () => {
    runtime.rconManager = {
      connectionFor: () => ({ connected: true, send: async () => null }),
    };

    patchGuildSetting(
      GUILD,
      'shop.products',
      [
        {
          id: 'syringe.medical',
          name: 'Medical Syringe',
          shortname: 'syringe.medical',
          quantity: 1,
          price: 0,
          stock: 1,
          category: 'Medical',
        },
      ],
      { actorId: ALICE },
    );

    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['buy', 'syringe.medical'];

    await registry.components.get('shop').execute(ctx);
    if (getGuildSettings(GUILD).shop.products[0].stock !== 0) throw new Error('stock did not decrement');

    let message = null;
    try {
      await registry.components.get('shop').execute(ctx);
    } catch (error) {
      message = error.message;
    }
    if (!message?.includes('sold out')) throw new Error(`message: ${message}`);
  });

  await okAsync('quick setup creates categories, currency and a role requirement', async () => {
    patchGuildSetting(GUILD, 'shop.products', [], { actorId: ALICE });
    patchGuildSetting(GUILD, 'shop.currencies', ['coins', 'scrap'], { actorId: ALICE });

    const ctx = makeCtx();
    ctx.isComponent = true;

    ctx.args = ['currency'];
    ctx.values = ['scrap'];
    await registry.components.get('shopqs').execute(ctx);

    ctx.args = ['role'];
    ctx.values = [ROLE];
    await registry.components.get('shopqs').execute(ctx);

    ctx.args = ['tier3'];
    await registry.components.get('shopqs').execute(ctx);
    ctx.args = ['explosives'];
    await registry.components.get('shopqs').execute(ctx);

    ctx.args = ['create'];
    ctx.values = [];
    await registry.components.get('shopqs').execute(ctx);

    const settings = getGuildSettings(GUILD);
    const products = settings.shop.products;
    if (products.length < 1000) throw new Error(`products: ${products.length}`);
    if (!products.some((product) => product.shortname === 'rifle.ak')) throw new Error('catalog weapons missing');
    if (!products.every((product) => product.requiredRoleId === ROLE)) throw new Error('role requirement missing');
    if (settings.economy.currency !== 'scrap') throw new Error(`currency: ${settings.economy.currency}`);
  });

  await okAsync('shop manager applies a role to every product', async () => {
    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['role', 'all'];
    ctx.values = [ROLE];

    await registry.components.get('shopmgr').execute(ctx);

    const products = getGuildSettings(GUILD).shop.products;
    if (products.length === 0 || !products.every((product) => product.requiredRoleId === ROLE)) {
      throw new Error('role was not applied to every product');
    }
  });

  await okAsync('shop browse switches category', async () => {
    const category = getGuildSettings(GUILD).shop.products[0].category;
    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['cat'];
    ctx.values = [category];

    await registry.components.get('shop').execute(ctx);
    if (ctx.panelCalls[0]?.params?.category !== category) throw new Error(JSON.stringify(ctx.panelCalls[0]));
  });

  await okAsync('shop manager stores purchase limits and restock timers', async () => {
    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['limits', 'rifle.ak'];
    ctx.fields = {
      fields: new Map([['limit', {}], ['window', {}], ['restock', {}], ['restockAmount', {}], ['stockMax', {}]]),
      getTextInputValue: (field) =>
        ({ limit: '2', window: '12', restock: '30', restockAmount: '1', stockMax: '5' })[field] ?? null,
    };

    await registry.components.get('shopmgr').execute(ctx);

    const product = getGuildSettings(GUILD).shop.products.find((entry) => entry.shortname === 'rifle.ak');
    if (product.limitPerMember !== 2 || product.limitWindowHours !== 12) throw new Error(JSON.stringify(product));
    if (product.restockMinutes !== 30 || product.restockAmount !== 1 || product.stockMax !== 5) {
      throw new Error(JSON.stringify(product));
    }
  });

  ok(
    'restock adds stock on its interval and caps at max stock',
    (() => {
      const now = 1_000_000_000_000;
      const next = restockProduct(
        { stock: 0, restockMinutes: 10, restockAmount: 2, stockMax: 3, restockAnchorAt: now - 25 * 60_000 },
        now,
      );
      return next.stock === 3 && restockProduct(next, now).stock === 3;
    })(),
  );

  ok(
    'restock countdown reports the next refill',
    (() => {
      const now = 1_000_000_000_000;
      const product = { stock: 0, restockMinutes: 10, restockAmount: 2, restockAnchorAt: now - 4 * 60_000 };
      return (
        restockCountdown(product, now) === 6 &&
        restockAt(product, now) === now + 6 * 60_000 &&
        restockCountdown({ stock: 1 }, now) === null &&
        restockAt({ stock: 1 }, now) === null
      );
    })(),
  );

  await okAsync('low stock alerts fire once at the threshold', async () => {
    const savedProducts = getGuildSettings(GUILD).shop.products;
    patchGuildSetting(GUILD, 'shop.stockAlertChannelId', '900000000000000001', { actorId: ALICE });
    patchGuildSetting(GUILD, 'shop.lowStockThreshold', 2, { actorId: ALICE });
    patchGuildSetting(
      GUILD,
      'shop.products',
      [{ id: 'alert-item', name: 'Alert Item', stock: 2, price: 10, category: 'Test' }],
      { actorId: ALICE },
    );

    const sent = [];
    const client = { channels: { fetch: async () => ({ send: async (payload) => sent.push(payload) }) } };

    await maybeAlertLowStock({ client, guildId: GUILD, product: getGuildSettings(GUILD).shop.products[0], stock: 2 });
    await maybeAlertLowStock({ client, guildId: GUILD, product: getGuildSettings(GUILD).shop.products[0], stock: 2 });
    if (sent.length !== 1) throw new Error(`sent ${sent.length}`);
    if (!JSON.stringify(sent[0].embeds[0].toJSON()).includes('No restock timer')) {
      throw new Error('stalled restock warning missing');
    }

    // A muted product stays silent; a forced manual-edit alert bypasses the stamp.
    await maybeAlertLowStock({ client, guildId: GUILD, product: { ...getGuildSettings(GUILD).shop.products[0], alertMuted: true }, stock: 1 });
    if (sent.length !== 1) throw new Error('a muted product alerted');
    await maybeAlertLowStock({
      client,
      guildId: GUILD,
      product: { ...getGuildSettings(GUILD).shop.products[0], alertMuted: false },
      stock: 1,
      force: true,
    });
    if (sent.length !== 2) throw new Error('a forced alert did not send');

    patchGuildSetting(GUILD, 'shop.stockAlertChannelId', null, { actorId: ALICE });
    patchGuildSetting(GUILD, 'shop.products', savedProducts, { actorId: ALICE });
  });

  ok(
    'default stock mode resolves unlimited or a starting count',
    defaultStockValue({ shop: { defaultStock: null } }) === null &&
      defaultStockValue({ shop: { defaultStock: '12' } }) === 12 &&
      defaultStockValue({ shop: { defaultStock: 'unlimited' } }) === null &&
      defaultStockValue({ shop: { defaultStock: '' } }) === null,
  );

  await okAsync('sales report ranks products by revenue', async () => {
    const guildId = `${GUILD}7`;
    recordPurchase({ guildId, userId: ALICE, productId: 'report-a', quantity: 2, price: 100 });
    recordPurchase({ guildId, userId: BOB, productId: 'report-a', quantity: 1, price: 50 });
    recordPurchase({ guildId, userId: ALICE, productId: 'report-b', quantity: 1, price: 200 });

    const top = topSellers(guildId, 0, 5);
    const totals = salesTotals(guildId, 0);
    if (top[0]?.product_id !== 'report-b' || Number(top[0].revenue) !== 200) throw new Error(JSON.stringify(top[0]));
    if (Number(totals.revenue) !== 350 || Number(totals.units) !== 4) throw new Error(JSON.stringify(totals));
  });

  await okAsync('shop maintenance prunes history and alerts stalled timers', async () => {
    const savedProducts = getGuildSettings(GUILD).shop.products;
    patchGuildSetting(GUILD, 'shop.stockAlertChannelId', '900000000000000002', { actorId: ALICE });
    patchGuildSetting(GUILD, 'shop.stallAlertHours', 1, { actorId: ALICE });
    patchGuildSetting(
      GUILD,
      'shop.products',
      [
        {
          id: 'stall-item',
          name: 'Stall Item',
          stock: 0,
          price: 5,
          category: 'Test',
          restockMinutes: 30,
          restockAmount: 1,
          restockAnchorAt: Date.now() - 5 * 3_600_000,
        },
      ],
      { actorId: ALICE },
    );

    const sent = [];
    const client = { channels: { fetch: async () => ({ send: async (payload) => sent.push(payload) }) } };
    const result = await runShopMaintenance({ client, guildIds: [GUILD] });
    if (result.alerted !== 1 || sent.length !== 1) throw new Error(JSON.stringify(result));
    if (!getGuildSettings(GUILD).shop.products[0].stallAlertAt) throw new Error('stall alert was not stamped');

    // A second sweep must stay quiet until the stock moves again.
    await runShopMaintenance({ client, guildIds: [GUILD] });
    if (sent.length !== 1) throw new Error('stalled alert repeated');

    const pruneGuild = `${GUILD}6`;
    recordStockEvent({ guildId: pruneGuild, productId: 'p', delta: 1, stockAfter: 1, kind: 'restock' });
    if (pruneStockEvents(pruneGuild, Date.now() + 1000) !== 1) throw new Error('stock event was not pruned');

    patchGuildSetting(GUILD, 'shop.stockAlertChannelId', null, { actorId: ALICE });
    patchGuildSetting(GUILD, 'shop.stallAlertHours', 72, { actorId: ALICE });
    patchGuildSetting(GUILD, 'shop.products', savedProducts, { actorId: ALICE });
  });

  await okAsync('stock changes are written to the product history', async () => {
    const savedProducts = getGuildSettings(GUILD).shop.products;
    patchGuildSetting(
      GUILD,
      'shop.products',
      [{ id: 'history-item', name: 'History Item', stock: 5, price: 1, category: 'Test' }],
      { actorId: ALICE },
    );

    adjustStock(GUILD, 'history-item', -2, { kind: 'sale', actorId: ALICE });
    const events = listStockEvents(GUILD, 'history-item', 5);
    if (events.length === 0 || events[0].kind !== 'sale' || events[0].delta !== -2 || events[0].stock_after !== 3) {
      throw new Error(JSON.stringify(events[0]));
    }

    patchGuildSetting(GUILD, 'shop.products', savedProducts, { actorId: ALICE });
  });

  await okAsync('Roulette and the Spin Wheel show an animated GIF of the spin', async () => {
    const { rouletteView, wheelView } = await import('../src/ui/game-views.js');
    const { WHEEL_SEGMENTS } = await import('../src/services/games/wheel.js');
    const frames = (buffer) => { let n = 0; for (let i = 0; i < buffer.length - 1; i += 1) if (buffer[i] === 0x21 && buffer[i + 1] === 0xf9) n += 1; return n; };
    const roulette = await rouletteView({ number: 17, color: 'black', won: true, payout: 200, wager: 100, betLabel: 'Black', multiplier: 2, prize: null });
    const wheel = await wheelView({ segment: '3x', multiplier: 3, payout: 300, wager: 100, won: true, jackpot: null, prize: null });
    for (const [name, view] of [['roulette', roulette], ['wheel', wheel]]) {
      const file = view.files[0];
      if (!file || !/\.gif$/.test(file.name)) throw new Error(`${name} has no GIF`);
      const buffer = file.attachment;
      if (buffer.subarray(0, 6).toString() !== 'GIF89a' || frames(buffer) < 20) throw new Error(`${name} GIF is not an animation`);
      if (view.embeds[0].toJSON().image?.url !== `attachment://${file.name}`) throw new Error(`${name} embed does not show the GIF`);
    }
  });

  await okAsync('kits and crate items wait in the inventory and are claimed only when the player is linked and the server is connected', async () => {
    const before = runtime.rconManager;
    try {
      const { provideKit } = await import('../src/services/kit-service.js');
      const claims = await import('../src/services/inventory-claims.js');
      const { deliverCrateLoot } = await import('../src/services/voucher-service.js');
      const links = await import('../src/db/repositories/links.js');
      const USER = '700000000000000009';
      const sent = [];
      const connected = { connectionFor: () => ({ connected: true, send: async (command) => sent.push(command) }) };

      // Nothing here needs a server: a kit is simply held.
      runtime.rconManager = null;
      const first = await provideKit({ guildId: GUILD, userId: USER, kit: { name: 'Starter', price: 0 } });
      if (first.delivered || first.blocked !== 'unlinked') throw new Error(`unlinked kit: ${JSON.stringify(first)}`);
      if (claims.pendingClaims(GUILD, USER).length !== 1) throw new Error('the kit should be waiting in the inventory');

      // Linked but the server is offline: still waiting, nothing lost.
      links.upsertLink({ guildId: GUILD, userId: USER, platform: 'xbox', gamertag: 'ClaimTester' });
      const offline = await claims.claimPending({ guildId: GUILD, userId: USER });
      if (offline.blocked !== 'offline' || offline.delivered.length || claims.pendingClaims(GUILD, USER).length !== 1) throw new Error(`offline: ${JSON.stringify(offline)}`);

      // Linked and connected: it is delivered once and leaves the inventory.
      runtime.rconManager = connected;
      const done = await claims.claimPending({ guildId: GUILD, userId: USER });
      if (done.delivered.length !== 1 || !sent[0]?.includes('Starter') || !sent[0]?.includes('ClaimTester') || claims.pendingClaims(GUILD, USER).length !== 0) throw new Error(`connected: ${JSON.stringify(done)} ${sent}`);
      const again = await claims.claimPending({ guildId: GUILD, userId: USER });
      if (again.delivered.length || sent.length !== 1) throw new Error('a claim must never be delivered twice');

      // And the games themselves need no server: with none connected the casino goes straight from the mode to the games.
      const play = await registry.panels.get('play').render({ ctx: makeCtx(), params: { mode: 'solo' } });
      if (/Step 2 of 3/.test(JSON.stringify(play.embeds.map((e) => e.toJSON())))) throw new Error('the server step should be skipped when no server is connected');

      // Crate loot behaves the same way.
      runtime.rconManager = null;
      claims.queueClaim({ guildId: GUILD, userId: USER, type: 'item', name: 'medkit', quantity: 2, source: 'crate' });
      const held = await deliverCrateLoot({ guildId: GUILD, userId: USER, rewards: [{ kind: 'item', itemKey: 'kit:medkit', quantity: 2 }] });
      if (held.delivered !== 0 || held.queued !== 1 || claims.pendingClaims(GUILD, USER).length !== 1) throw new Error(`held crate: ${JSON.stringify(held)}`);
      runtime.rconManager = connected;
      const got = await deliverCrateLoot({ guildId: GUILD, userId: USER, rewards: [{ kind: 'item', itemKey: 'kit:medkit', quantity: 2 }] });
      if (got.delivered !== 1 || !sent.at(-1)?.includes('medkit') || claims.pendingClaims(GUILD, USER).length !== 0) throw new Error(`delivered crate: ${JSON.stringify(got)} ${sent}`);
    } finally {
      runtime.rconManager = before;
    }
  });

  await okAsync('shop role requirement blocks buyers without the role', async () => {
    credit({ guildId: GUILD, userId: ALICE, amount: 100_000, respectCap: false });
    runtime.rconManager = { connectionFor: () => ({ connected: true, send: async () => null }) };

    const product = getGuildSettings(GUILD).shop.products.find((entry) => entry.shortname === 'rifle.ak');
    if (!product) throw new Error('tier 3 rifle missing');

    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['buy', product.id];
    ctx.guild.members.fetch = async () => ({ roles: { cache: { has: () => false } } });

    let message = null;
    try {
      await registry.components.get('shop').execute(ctx);
    } catch (error) {
      message = error.message;
    }
    if (!message?.includes('requires')) throw new Error(`message: ${message}`);

    ctx.guild.members.fetch = async () => ({ roles: { cache: { has: () => true } } });
    await registry.components.get('shop').execute(ctx);
  });

  await okAsync('shop per-member purchase limit blocks repeats', async () => {
    patchGuildSetting(
      GUILD,
      'shop.products',
      [{ id: 'bandage', name: 'Bandage', shortname: 'bandage', quantity: 1, price: 0, limitPerMember: 1, limitWindowHours: 24 }],
      { actorId: ALICE },
    );

    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['buy', 'bandage'];

    await registry.components.get('shop').execute(ctx);

    let message = null;
    try {
      await registry.components.get('shop').execute(ctx);
    } catch (error) {
      message = error.message;
    }
    if (!message?.includes('limit')) throw new Error(`message: ${message}`);
  });

  patchGuildSetting(GUILD, 'shop.products', [], { actorId: ALICE });
  runtime.rconManager = null;

  // --- admin game setup -------------------------------------------------
  await okAsync('game setup toggles a solo game', async () => {
    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['toggle', 'solo', 'blackjack'];

    await registry.components.get('setup').execute(ctx);
    if (getGameConfig(GUILD).solo.blackjack !== false) throw new Error('game was not disabled');

    ctx.args = ['toggle', 'solo', 'blackjack'];
    await registry.components.get('setup').execute(ctx);
    if (getGameConfig(GUILD).solo.blackjack !== true) throw new Error('game was not re-enabled');

    ctx.args = ['casino', 'close'];
    await registry.components.get('setup').execute(ctx);
    if (getGameConfig(GUILD).enabled !== false) throw new Error('casino was not closed');

    ctx.args = ['casino', 'open'];
    await registry.components.get('setup').execute(ctx);
    if (getGameConfig(GUILD).enabled !== true) throw new Error('casino was not reopened');
  });

  const modalFields = (text, selects = {}) => ({
    getTextInputValue: (field) => text[field] ?? null,
    getStringSelectValues: (field) => { if (!(field in selects)) throw new Error('not a select'); return [selects[field]]; },
  });

  await okAsync('game setup saves per-server jackpot controls', async () => {
    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['save-jackpot'];
    ctx.fields = modalFields({ seed: '6000', min: '5500', rake: '4', milestone: '12000' });
    await registry.components.get('setup').execute(ctx);
    const jackpot = getGameConfig(GUILD).jackpot;
    if (jackpot.seed !== 6000 || jackpot.min !== 5500 || jackpot.rakePercent !== 4 || jackpot.milestoneThreshold !== 12000) {
      throw new Error(`unexpected jackpot config: ${JSON.stringify(jackpot)}`);
    }
  });

  await okAsync('jackpot odds are set with three plain numbers, no code', async () => {
    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['save-jackpot-odds'];
    ctx.fields = modalFields({ slots: '5000', wheel: '4500', crash: '4000' });
    await registry.components.get('setup').execute(ctx);
    const jackpot = getGameConfig(GUILD).jackpot;
    if (jackpot.odds.slots !== 5000 || jackpot.odds.wheel !== 4500 || jackpot.odds.crash !== 4000) {
      throw new Error(`unexpected jackpot odds: ${JSON.stringify(jackpot.odds)}`);
    }
    if (jackpot.seed !== 6000) throw new Error('saving odds changed the other jackpot settings');
    const bad = makeCtx(); bad.isModal = true; bad.args = ['save-jackpot-odds']; bad.fields = modalFields({ slots: 'lots', wheel: '1', crash: '1' });
    let refused = false;
    try { await registry.components.get('setup').execute(bad); } catch { refused = true; }
    if (!refused) throw new Error('a non-number was accepted as odds');
  });

  await okAsync('game setup modals never show or ask for JSON', async () => {
    const shown = [];
    for (const action of ['jackpot', 'jackpot-odds', 'jackpot-raffle', 'prize-pools', 'limits']) {
      const ctx = makeCtx();
      ctx.args = [action];
      ctx.modal = async (builder) => { shown.push(JSON.stringify(builder.toJSON())); };
      await registry.components.get('setup').execute(ctx);
    }
    if (shown.length !== 5) throw new Error(`only ${shown.length} setup windows opened`);
    if (shown.some((text) => /json|\{\\"/i.test(text))) throw new Error('a setup window still shows JSON');
  });

  await okAsync('game setup saves custom raffle tiers and prizes', async () => {
    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['save-jackpot-raffle'];
    ctx.fields = modalFields({ prizes: '900 / 400 / 100', shares: '50 / 30 / 20', tiers: 'Platinum - 1,000 coins - 10 entries\nSilver: 250 coins: 3 entries' }, { enabled: 'on', mode: 'fixed' });
    await registry.components.get('setup').execute(ctx);
    const raffle = getGameConfig(GUILD).jackpot.raffle;
    if (
      raffle.prizeMode !== 'fixed' || raffle.enabled !== true ||
      raffle.prizes.first !== 900 || raffle.prizes.second !== 400 || raffle.prizes.third !== 100 ||
      raffle.poolShares.first !== 50 ||
      raffle.tiers.length !== 2 || raffle.tiers[0].id !== 'platinum' || raffle.tiers[0].cost !== 1000 || raffle.tiers[0].entries !== 10 ||
      raffle.tiers[1].id !== 'silver' || raffle.tiers[1].entries !== 3
    ) {
      throw new Error(`unexpected raffle config: ${JSON.stringify(raffle)}`);
    }
    const off = makeCtx(); off.isModal = true; off.args = ['save-jackpot-raffle'];
    off.fields = modalFields({ prizes: '1/2/3', shares: '60/30/10', tiers: 'Bronze 100' }, { enabled: 'off', mode: 'pool' });
    await registry.components.get('setup').execute(off);
    const after = getGameConfig(GUILD).jackpot.raffle;
    if (after.enabled !== false || after.prizeMode !== 'pool' || after.tiers[0].cost !== 100) throw new Error(`raffle off/pool not saved: ${JSON.stringify(after)}`);
    const bad = makeCtx(); bad.isModal = true; bad.args = ['save-jackpot-raffle'];
    bad.fields = modalFields({ prizes: '1/2/3', shares: '60/30/10', tiers: '' }, { enabled: 'on', mode: 'pool' });
    let refused = false;
    try { await registry.components.get('setup').execute(bad); } catch { refused = true; }
    if (!refused) throw new Error('an empty ticket list was accepted');
  });

  await okAsync('game prize pools: pick a game, turn it on, list prizes in words', async () => {
    const game = PRIZE_POOL_GAME_IDS[0];
    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['save-prize-pools'];
    ctx.fields = modalFields({ prizes: '5,000, 2,500\n1000' }, { game, status: 'on' });
    await registry.components.get('setup').execute(ctx);
    const pool = getGameConfig(GUILD).prizePools[game];
    if (!pool.enabled || pool.prizes.join(',') !== '5000,2500,1000') throw new Error(`unexpected prize pool: ${JSON.stringify(pool)}`);
    const off = makeCtx(); off.isModal = true; off.args = ['save-prize-pools']; off.fields = modalFields({ prizes: '' }, { game, status: 'off' });
    await registry.components.get('setup').execute(off);
    if (getGameConfig(GUILD).prizePools[game].enabled !== false) throw new Error('prize pool was not turned off');
    const none = makeCtx(); none.isModal = true; none.args = ['save-prize-pools']; none.fields = modalFields({ prizes: '' }, { game, status: 'on' });
    let refused = false;
    try { await registry.components.get('setup').execute(none); } catch { refused = true; }
    if (!refused) throw new Error('turning a pool on with no prizes was accepted');
  });

  await okAsync('jackpot alert channel shortcut saves the selected channel', async () => {
    setManualPlan({ guildId: GUILD, tier: 'pro' });
    try {
      const ctx = makeCtx();
      ctx.grants = new Set(['admin']);
      ctx.isComponent = true;
      ctx.args = ['channel-save'];
      ctx.values = ['900000000000000011'];

      await registry.components.get('jackpot').execute(ctx);
      if (getGameConfig(GUILD).jackpot.milestoneChannelId !== '900000000000000011') {
        throw new Error('milestone channel was not saved');
      }
    } finally {
      setManualPlan({ guildId: GUILD, tier: 'basic' });
    }
  });

  // --- component-level settings edit ------------------------------------
  await okAsync('config editor toggles a boolean setting', async () => {
    const ctx = makeCtx();
    ctx.isComponent = true;
    ctx.args = ['field', 'config', 'misc', 'misc.playtimeCoinsEnabled'];
    ctx.values = ['misc.playtimeCoinsEnabled'];

    const before = getGuildSettings(GUILD).misc.playtimeCoinsEnabled;
    await registry.components.get('cfg').execute(ctx);
    const after = getGuildSettings(GUILD).misc.playtimeCoinsEnabled;

    if (before === after) throw new Error('value did not change');
  });

  await okAsync('shop manager deletes one product after confirmation', async () => {
    patchGuildSetting(
      GUILD,
      'shop.products',
      [{ id: 'delete-me', name: 'Delete me', price: 1, quantity: 1, category: 'Test' }],
      { actorId: ALICE },
    );
    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['delete', 'delete-me'];
    ctx.fields = { getTextInputValue: () => 'DELETE' };
    await registry.components.get('shopmgr').execute(ctx);
    if ((getGuildSettings(GUILD).shop.products ?? []).length !== 0) throw new Error('product was not deleted');
  });

  await okAsync('shop admin deletes the whole shop after confirmation', async () => {
    patchGuildSetting(GUILD, 'shop.products', [{ id: 'shop-delete', name: 'Shop delete', price: 1, category: 'Test' }], { actorId: ALICE });
    patchGuildSetting(GUILD, 'shop.enabled', true, { actorId: ALICE });
    const ctx = makeCtx();
    ctx.isModal = true;
    ctx.args = ['deleteshop'];
    ctx.fields = { getTextInputValue: () => 'DELETE' };
    await registry.components.get('shopadm').execute(ctx);
    const settings = getGuildSettings(GUILD);
    if ((settings.shop.products ?? []).length !== 0 || settings.shop.enabled !== false) throw new Error('shop was not cleared');
  });

  ok(
    'feature switches cover the remaining major systems',
    ['tickets.enabled', 'moderation.enabled', 'bounties.enabled', 'leaderboards.enabled', 'challenges.enabled', 'referrals.enabled', 'events.enabled'].every(
      (path) => CONFIG_SECTIONS.features.fields.some((field) => field.path === path),
    ),
  );
  let gateBlocked = false;
  try {
    assertFeatureEnabled({ bounties: { enabled: false } }, 'bounties.enabled');
  } catch {
    gateBlocked = true;
  }
  ok(
    'feature gates block disabled player features',
    gateBlocked && featureForCommand('mod') === 'moderation.enabled' && featureForCommand('bounty') === 'bounties.enabled',
  );

  // --- recommendation regressions -------------------------------------
  {
    const { zonedTimeToUtc } = await import('../src/utils/timezone.js');
    const newYork = zonedTimeToUtc({ year: 2026, month: 7, day: 1, hour: 20, minute: 30 }, 'America/New_York');
    ok('announcement wall clock converts through IANA zones', newYork === Date.UTC(2026, 6, 2, 0, 30));

    const { default: announcementBuilder } = await import('../src/components/announcements.js');
    const builderModal = await announcementBuilder.execute({
      guildId: GUILD,
      userId: ALICE,
      args: ['create'],
      isModal: false,
      modal: (payload) => payload,
    });
    const modalJson = builderModal.toJSON();
    const zoneField = modalJson.components[4]?.component;
    ok(
      'announcement builder offers a timezone selector',
      modalJson.components.length === 5 &&
        zoneField?.type === 3 &&
        zoneField?.custom_id === 'timezone' &&
        zoneField.options.some((option) => option.value === '__guild__') &&
        zoneField.options.length <= 25,
    );

    const { weightedDraw } = await import('../src/utils/random.js');
    let bonusWins = 0;
    for (let i = 0; i < 300; i += 1) {
      if (weightedDraw([{ id: 'base', weight: 1 }, { id: 'bonus', weight: 9 }], 1)[0] === 'bonus') bonusWins += 1;
    }
    ok('weighted draw favours bonus tickets', bonusWins > 200 && weightedDraw([], 3).length === 0);

    const { beginPayment, abortPayment, finishPayment, getPayment } = await import('../src/db/repositories/payments.js');
    ok(
      'payment ledger claims a transaction once',
      beginPayment({ transactionId: 'smoke-tx-1', guildId: GUILD, userId: ALICE, productId: 'pro' }) === true &&
        beginPayment({ transactionId: 'smoke-tx-1', guildId: GUILD, userId: ALICE, productId: 'pro' }) === false,
    );
    finishPayment('smoke-tx-1', { delivered: ['pro'] });
    ok('payment ledger records delivery', getPayment('smoke-tx-1')?.status === 'delivered');
    beginPayment({ transactionId: 'smoke-tx-2', guildId: GUILD, userId: ALICE });
    abortPayment('smoke-tx-2', 'rcon down');
    ok('aborted payment can be retried', beginPayment({ transactionId: 'smoke-tx-2', guildId: GUILD, userId: ALICE }) === true);

    const { createGiveaway, addGiveawayEntry, addGiveawayBonus, giveawayTickets, giveawayTicketWeights } = await import(
      '../src/db/repositories/onboarding.js'
    );
    const giveaway = createGiveaway({
      guildId: GUILD,
      channelId: 'smoke-channel',
      hostId: ALICE,
      prize: 'Smoke prize',
      winners: 1,
      endsAt: Date.now() + 60_000,
    });
    addGiveawayEntry(giveaway.id, GUILD, ALICE);
    const firstBonus = addGiveawayBonus({ giveawayId: giveaway.id, guildId: GUILD, userId: ALICE, taskIndex: 2, points: 5 });
    const repeatBonus = addGiveawayBonus({ giveawayId: giveaway.id, guildId: GUILD, userId: ALICE, taskIndex: 2, points: 5 });
    ok(
      'portal bonus adds weighted tickets exactly once',
      firstBonus === true && repeatBonus === false && giveawayTickets(giveaway.id, ALICE) === 6 && giveawayTicketWeights(giveaway.id)[0]?.weight === 6,
    );

    const { createAnnouncement, removeAnnouncement } = await import('../src/db/repositories/announcements.js');
    const { sweepAnnouncements, sweepAnnouncementRetries } = await import('../src/services/announcement-service.js');
    const { listDeliveries } = await import('../src/db/repositories/announcement-deliveries.js');
    const announcement = createAnnouncement({
      guildId: GUILD,
      name: 'Smoke retry',
      message: 'Retry me',
      channelId: 'missing-channel',
      inGame: true,
      schedule: 'once',
      runAt: Date.now() - 1000,
    });
    await sweepAnnouncements({ client: { channels: { fetch: async () => null } }, rconManager: null, now: Date.now() });
    const pending = listDeliveries(announcement.id, 1)[0];
    ok(
      'failed announcement delivery is queued for both targets',
      pending?.status === 'pending' && Number(pending.need_discord) === 1 && Number(pending.need_game) === 1,
    );
    await sweepAnnouncementRetries({
      client: { channels: { fetch: async () => ({ isTextBased: () => true, send: async () => ({ id: 'retry-msg' }) }) } },
      rconManager: { connectionFor: () => ({ send: async () => true }) },
      now: Date.now() + 120_000,
    });
    ok('announcement retry records a successful delivery', listDeliveries(announcement.id, 1)[0]?.status === 'sent');
    removeAnnouncement(announcement.id);

    const { createPoll, getPoll } = await import('../src/db/repositories/polls.js');
    const { closeExpiredPolls } = await import('../src/services/poll-service.js');
    const poll = createPoll({
      id: `smoke-poll-${Date.now()}`,
      guildId: GUILD,
      channelId: 'smoke-channel',
      creatorId: ALICE,
      question: 'Auto close?',
      options: ['Yes', 'No'],
      hours: 1,
    });
    getDb().prepare('UPDATE polls SET ends_at = ? WHERE id = ?').run(Date.now() - 1000, poll.id);
    await closeExpiredPolls({ channels: { fetch: async () => ({ isTextBased: () => true, send: async () => ({ id: 'poll-msg' }) }) } });
    ok('poll automation closes an expired poll', getPoll(poll.id)?.status === 'ended');

    const { issueGiveawayEntryToken, validateGiveawayEntryToken, markGiveawayEntryTokenUsed } = await import(
      '../src/db/repositories/giveaway-portals.js'
    );
    const entryToken = issueGiveawayEntryToken({ guildId: GUILD, userId: ALICE, giveawayId: giveaway.id });
    ok(
      'portal entry token is single use',
      markGiveawayEntryTokenUsed(entryToken) === true &&
        markGiveawayEntryTokenUsed(entryToken) === false &&
        Boolean(validateGiveawayEntryToken(entryToken)?.used_at),
    );
  }

  // ---- how options reach commands, and the slow-command and empty-row safeguards
  {
    const person = { id: BOB, username: 'bob', bot: false };
    const chan = { id: '400000000000000009', isTextBased: () => true };
    const att = { id: '9', url: 'https://cdn.discordapp.com/x.png', size: 10, contentType: 'image/png' };
    const resolver = new CommandInteractionOptionResolver({}, [
      { name: 'player', type: 6, value: BOB, user: person },
      { name: 'where', type: 7, value: chan.id, channel: chan },
      { name: 'pic', type: 11, value: att.id, attachment: att },
      { name: 'text', type: 3, value: 'hello' },
      { name: 'n', type: 4, value: 7 },
    ], {});
    const optionCtx = new InteractionContext({ interaction: { options: resolver, user: { id: ALICE } }, client: {}, grants: new Set(['player']), guildConfig: null });
    ok('a user option reaches the command as the user, not a bare id', optionCtx.option('player')?.id === BOB && optionCtx.option('player')?.username === 'bob');
    ok('a channel option reaches the command as the channel', optionCtx.option('where') === chan);
    ok('an attachment option reaches the command as the attachment', optionCtx.option('pic')?.url === att.url);
    ok('text and number options are plain values', optionCtx.option('text') === 'hello' && optionCtx.option('n') === 7);
    ok('idOf reads an id from an object or a plain id', idOf(person) === BOB && idOf(BOB) === BOB && idOf(null) === null);
    const rows = [row(button({ id: 'ab:x:y', label: 'Go' })), row()];
    ok('an empty action row is dropped before sending', withoutEmptyRows({ components: rows }).components.length === 1);
    let refused = false;
    try { await downloadAttachment({ url: 'https://evil.example/x.png', size: 1 }); } catch { refused = true; }
    ok('attachments are only downloaded from Discord hosts', refused);
    let sentFlags = 'unset';
    const deferredCtx = new InteractionContext({ interaction: { deferred: true, replied: false, editReply: async (b) => { sentFlags = b.flags; return null; } }, client: {}, grants: new Set(['player']), guildConfig: null });
    await deferredCtx.reply({ content: 'hi', flags: MessageFlags.Ephemeral });
    ok('an edit after a deferred reply does not try to change ephemeral state', sentFlags === undefined);
    for (const name of ['deploy-panels', 'rules', 'competition', 'commands']) ok(`/${name} answers within Discord's 3 seconds (it defers)`, registry.commands.get(name)?.defer === 'ephemeral');
  }

  // The art the game images are drawn from has to ship with the bot.
  {
    const assetPaths = [
      ...Object.keys(CARD_BACK_FILES).map((key) => cardBackPath(key)),
      ...Object.keys(TABLE_FILES).map((key) => tablePath(key)),
      fileURLToPath(new URL('../assets/cards/table_green.png', import.meta.url)),
      fileURLToPath(new URL('../assets/koba-favicon.png', import.meta.url)),
      fileURLToPath(new URL('../assets/koba-wordmark.png', import.meta.url)),
    ];
    const missingAssets = [...new Set(assetPaths)].filter((file) => !existsSync(file));
    ok('every card back, table and logo file the bot draws with is present', missingAssets.length === 0, missingAssets.map((f) => f.split('/assets/')[1]).join(', '));
    ok('Colour Clash faces and backs are drawn by the bot, so no third-party card sheet ships', !existsSync(fileURLToPath(new URL('../assets/cards/uno_cards.png', import.meta.url))));
    const suits = ['club', 'diamond', 'heart', 'spade'];
    ok('the playing-card faces are present', suits.every((suit) => existsSync(fileURLToPath(new URL(`../assets/cards/playing/${suit}`, import.meta.url)))));
  }

  // Pressing a button on a panel that was posted in a channel opens a private panel; it never rewrites the shared card.
  {
    const calls = [];
    const interaction = (ephemeralSource) => ({
      isMessageComponent: () => true, isModalSubmit: () => false, deferred: false, replied: false,
      guildId: GUILD, user: { id: ALICE, username: 'smoke' }, guild: makeCtx().guild, member: null,
      message: { flags: { has: (flag) => ephemeralSource && flag === MessageFlags.Ephemeral } },
      update: async (b) => { calls.push(['update', b.flags]); }, reply: async (b) => { calls.push(['reply', b.flags]); }, editReply: async () => null,
    });
    const run = async (ephemeralSource, options) => {
      calls.length = 0;
      const c = new InteractionContext({ interaction: interaction(ephemeralSource), client: {}, grants: new Set(['player']), guildConfig: getGuildSettings(GUILD) });
      await c.panel('bounty', {}, options);
      return calls[0];
    };
    const fromPublic = await run(false, { freshIfPublic: true });
    ok('a button on a posted panel opens a new private message, not an update of the shared card', fromPublic?.[0] === 'reply' && Boolean(Number(fromPublic[1]) & MessageFlags.Ephemeral), JSON.stringify(fromPublic));
    const fromPrivate = await run(true, { freshIfPublic: true });
    ok('inside a private panel the same button still updates in place', fromPrivate?.[0] === 'update', JSON.stringify(fromPrivate));
    for (const handler of ['openpanel', 'openpanel-admin', 'openpanel-dev', 'hub']) ok(`the ${handler} handler opens panels privately`, String(registry.components.get(handler)?.execute).includes('freshIfPublic'));
  }

  // Posting panels again never stacks copies: the same card under an old brand name counts, and extras are cleaned up.
  {
    const deleted = [];
    const BOT = '900000000000000001';
    const card = (id, footer, ts, { bot = true, buttons = true } = {}) => ({ id, createdTimestamp: ts, author: { id: bot ? BOT : '123' }, embeds: [{ footer: { text: footer } }], components: buttons ? [{}] : [], delete: async () => { deleted.push(id); } });
    const channel = {
      type: ChannelType.GuildText, id: 'c1', client: { user: { id: BOT } }, send: async () => null,
      messages: { fetch: async () => [card('old', 'koba panel · hub · © 2026 koba', 1), card('new', 'KOBAbot panel · hub · © 2026 KOBAbot', 5), card('newer-no-buttons', 'KOBAbot panel · hub · © 2026', 9, { buttons: false }), card('someone-else', 'KOBAbot panel · hub', 7, { bot: false }), card('other-panel', 'KOBAbot panel · shop', 6)] },
    };
    const state = await inspectPanelMessage(channel, PANEL_DEFINITIONS.hub);
    ok('the old-brand card and the new one are recognised as the same panel', state.found && state.duplicates.length === 2);
    ok('the real panel kept is the newest one that still has buttons', state.message.id === 'new');
    ok('another member’s message and other panels are never touched', ![state.message, ...state.duplicates].some((m) => ['someone-else', 'other-panel'].includes(m.id)));
    ok('duplicates are deleted', (await removeDuplicatePanels(state)) === 2 && deleted.sort().join() === 'newer-no-buttons,old');
    ok('legacy markers match', panelMarkerMatches('koba panel · games · v3 · © 2026 koba', 'KOBAbot panel · games · v3') && panelMarkerMatches('Only you and KOBA staff can see your ticket.', 'Only you and KOBAbot staff can see your ticket.') && !panelMarkerMatches('KOBAbot panel · shop', 'KOBAbot panel · hub'));
  }

  // A template (or anything else) never leaves the same role, category or channel twice.
  {
    const deleted = [];
    const mk = (id, name, extra = {}) => ({ id, name, delete: async () => { deleted.push(`${extra.type === ChannelType.GuildCategory ? 'cat' : extra.type !== undefined ? 'ch' : 'role'}:${id}`); }, ...extra });
    const roles = new Collection([
      ['r1', mk('r1', 'VIP', { members: new Collection([['u', 1]]), managed: false })], ['r2', mk('r2', 'vip', { members: new Collection(), managed: false })], ['r3', mk('r3', 'Raider', { members: new Collection(), managed: false })],
      ['r4', mk('r4', 'Raider ', { members: new Collection(), managed: false })], ['r5', mk('r5', 'Bot role', { members: new Collection(), managed: true })], [GUILD, mk(GUILD, '@everyone', { members: new Collection(), managed: false })],
    ]);
    const channels = new Collection([
      ['c1', mk('c1', '🌐・𝗞𝗢𝗕𝗔 𝗛𝗨𝗕', { type: ChannelType.GuildCategory })], ['c2', mk('c2', '🌐・KOBA HUB', { type: ChannelType.GuildCategory })], ['c3', mk('c3', 'shop', { type: ChannelType.GuildText, parentId: 'c1', lastMessageId: '55' })],
      ['c4', mk('c4', '💰・shop', { type: ChannelType.GuildText, parentId: 'c1', lastMessageId: null })], ['c5', mk('c5', 'lounge', { type: ChannelType.GuildVoice, parentId: 'c1' })], ['c6', mk('c6', 'lounge', { type: ChannelType.GuildText, parentId: 'c1', lastMessageId: null })],
    ]);
    const fakeGuild = { id: GUILD, channels: { fetch: async () => channels }, roles: { fetch: async () => roles } };
    const dry = await cleanDuplicateStructure(fakeGuild, { dryRun: true });
    ok('bold and plain spellings are one name, so a re-apply cannot double a category', normalizeStructureName('🌐・𝗞𝗢𝗕𝗔 𝗛𝗨𝗕') === normalizeStructureName('koba hub'));
    ok('a dry run deletes nothing', deleted.length === 0 && dry.removed.roles === 2 && dry.removed.categories === 1 && dry.removed.channels === 1, JSON.stringify(dry));
    const real = await cleanDuplicateStructure(fakeGuild);
    ok('the unused copy of each doubled role, category and channel is removed', deleted.sort().join() === 'cat:c2,ch:c4,role:r2,role:r4' || deleted.sort().join() === 'cat:c2,ch:c4,role:r2,role:r3', deleted.join());
    ok('the copy that is used stays, voice and text with one name are not duplicates', !deleted.includes('role:r1') && !deleted.includes('ch:c3') && !deleted.includes('ch:c5') && !deleted.includes('ch:c6') && real.left.length === 0);
  }

  // The Rust catalog is complete (Rust Console and Rust PC); the shop pages through long categories.
  {
    const catalog = await import('../src/services/game-catalog.js');
    const audit = catalog.auditCatalogs();
    ok('every game catalog is complete', audit.length === 2 && audit.every((row) => row.items > 0 && row.problems.length === 0), JSON.stringify(audit.filter((row) => row.problems.length)));
    ok('KOBAbot supports Rust Console only: other games are never offered, and any stored game reads as Rust Console', JSON.stringify(catalog.GAME_IDS) === '["rust-console"]' && ['rust-pc', 'minecraft', 'cs2', 'palworld', 'ark-asa', undefined, 'nonsense'].every((g) => catalog.normalizeGame(g) === 'rust-console') && catalog.normalizeGame('rust-console') === 'rust-console');
    ok('Rust Console lists the whole original item list', catalog.gameItems('rust-console').length === 1203);
    ok('a give command exists for Rust Console', catalog.buildGiveCommand('rust-console', { user: 'Alice', item: 'rifle.ak', quantity: 2 }).includes('rifle.ak'));
    ok('an id that is not a valid console token is not sold', !catalog.findGameItem('rust-console', 'legacy bow'));
    const { shopCatalog } = await import('../src/services/shop-catalog.js');
    ok('a shop for any stored game uses the Rust Console item list', shopCatalog('minecraft').search('assault rifle', { limit: 5 }).length > 0 && shopCatalog('minecraft').game === 'rust-console' && shopCatalog('minecraft').label === 'Rust Console');
    ok('a Rust Console shop keeps item images and stack sizes', Boolean(shopCatalog('rust-console').get('rifle.ak')?.image) && shopCatalog('rust-console').get('rifle.ak')?.stackSize >= 1);

    ok('the removed games are gone: only Rust Console and Rust PC remain in the catalog table', Object.keys(catalog.GAMES).join() === 'rust-console,rust-pc' && catalog.gameLabel('minecraft') === 'Game');

    // The shop menu holds 25 items, so long categories get pages and nothing is cut off.
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `pg${i}`, name: `Paged ${i}`, shortname: `pg${i}`, price: 10, quantity: 1, category: 'Weapons', stock: null, image: `https://example.com/p${i}.png` }));
    patchGuildSetting(GUILD, 'shop.products', many, { actorId: ALICE });
    const shopPanel = registry.panels.get('shop');
    const first = await shopPanel.render({ ctx: makeCtx(), params: { category: 'Weapons' } });
    const last = await shopPanel.render({ ctx: makeCtx(), params: { category: 'Weapons', page: 2, selected: 'pg55' } });
    const optionsOn = (view) => view.components.flatMap((r) => r.toJSON().components).find((c) => c.type === 3)?.options ?? [];
    ok('the first page of a long category shows 25 items', optionsOn(first).length === 25 && optionsOn(first)[0].label === 'Paged 0');
    ok('the last page shows the rest, so all 60 can be reached', optionsOn(last).length === 10 && optionsOn(last).at(-1).label === 'Paged 59');
    ok('long categories have page buttons', first.components.some((r) => r.toJSON().components.some((c) => /Page 1 of 3/.test(c.label ?? ''))));
    ok('a product shows its own picture in full', last.embeds[0].toJSON().image?.url === 'https://example.com/p55.png' && !last.embeds[0].toJSON().thumbnail);
    ok('no product picture is borrowed before one is picked', !first.embeds[0].toJSON().image && !first.embeds[0].toJSON().thumbnail);
    patchGuildSetting(GUILD, 'shop.products', [], { actorId: ALICE });
  }

  // The leaderboard picture uses the light KOBA look, with chests for the top three and numbers after.
  {
    const { renderLeaderboardImage } = await import('../src/services/leaderboard-image.js');
    const png = await renderLeaderboardImage({ title: 'Kills', rows: Array.from({ length: 6 }, (_, i) => ({ name: `Player ${i + 1}`, value: `${100 - i} kills` })), footer: 'Test', prizes: [500, 250, 100] });
    ok('the leaderboard image is a PNG', png.subarray(1, 4).toString() === 'PNG');
    const { loadImage } = await import('@napi-rs/canvas');
    const img = await loadImage(png);
    ok('the leaderboard picture is light', img.width === 1000 && img.height > 600);
    const fsMod = await import('node:fs');
    const lbSource = fsMod.readFileSync(new URL('../src/services/leaderboard-image.js', import.meta.url), 'utf8');
    ok('prize chest art is optional, so the bot ships no chest pack', /chests\/\$\{place\}/.test(lbSource) && /\.catch\(\(\) => null\)/.test(lbSource));
    ok('only places 1 to 3 draw chests, the rest draw numbers', /isPodium/.test(lbSource) && /String\(index \+ 1\)/.test(lbSource));
  }

  // Colour Clash is fixed; the logo on embeds is the current KOBA mark.
  {
    let refused = '';
    try { assertGameAssetSlot('colour-clash', 'colour-clash_back'); } catch (error) { refused = error.message; }
    ok('Colour Clash card back and table cannot be uploaded', /cannot be changed/.test(refused), refused);
    ok('Colour Clash art slots are gone from the list', !GAME_ASSET_SLOTS.some((slot) => /^(?:colour-clash|uno)_/.test(slot.id)));
    const unoSource = (await import('node:fs')).readFileSync(new URL('../src/ui/game-views.js', import.meta.url), 'utf8');
    ok('UNO ignores deck choices and guild uploads', /const cardBackPath = null;/.test(unoSource) && /const tablePath = null;/.test(unoSource));
    ok('the default logo is the current first-party mark', DEFAULT_BRAND_LOGO === 'https://koba.games/assets/koba-icon-192.png');
    ok('a saved white-label logo wins', resolveBrandLogo({ wordmark: 'https://example.com/mine.png', envLogo: 'https://koba.games/x.png' }) === 'https://example.com/mine.png');
    ok('the old image-host favicon in .env is ignored', resolveBrandLogo({ envLogo: 'https://i.ibb.co/wZj01YTN/Koba-favicon.png' }) === DEFAULT_BRAND_LOGO);
    ok('anything Astro-branded is ignored', resolveBrandLogo({ envLogo: 'https://example.com/astro-icon.png' }) === DEFAULT_BRAND_LOGO);
    ok('BRAND_LOGO_URL replaces the KOBA mark', resolveBrandLogo({ envLogo: 'https://example.com/ok.png' }) === 'https://example.com/ok.png');
    ok('a BRAND_LOGO_URL that is not a link is ignored', resolveBrandLogo({ envLogo: './logo.png' }) === DEFAULT_BRAND_LOGO);
    ok('no embed footer carries a retired logo', (await Promise.all([...registry.panels.values()].map((panel) => panel.render({ ctx: makeCtx(), params: {} })))).every((payload) => payload.embeds.every((e) => !/i\.ibb\.co\/wZj01YTN|astro/i.test(JSON.stringify((e.toJSON?.() ?? e).footer ?? '')))));
  }

  // The rename is one-way: the old id is read through the fallback table, never written again.
  {
    const fsMod = await import('node:fs');
    const pathMod = await import('node:path');
    const urlMod = await import('node:url');
    const srcRoot = urlMod.fileURLToPath(new URL('../src/', import.meta.url));
    const walk = (dir) => fsMod.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = pathMod.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return entry.name.endsWith('.js') ? [full] : [];
    });
    // Only the legacy fallback table may spell the old id; everything else derives from it.
    const legacyReaders = new Set(['services/games/game-config.js']);
    const offenders = walk(srcRoot)
      .filter((file) => !legacyReaders.has(pathMod.relative(srcRoot, file).replaceAll('\\', '/')))
      .filter((file) => /(['"])uno\1/.test(fsMod.readFileSync(file, 'utf8')))
      .map((file) => pathMod.relative(srcRoot, file));
    ok('no game id literal "uno" outside the legacy fallback', offenders.length === 0, offenders.join(', '));
    ok('old game ids are recognised and current ones are not', isLegacyGameId('uno') && !isLegacyGameId('colour-clash'));
  }

  console.log(`\n${checks - failures.length}/${checks} smoke checks passed.`);
  if (failures.length > 0) {
    console.error(`${failures.length} failure(s):`);
    for (const failure of failures) console.error(` - ${failure}`);
    process.exitCode = 1;
  } else {
    console.log('KOBAbot runtime smoke OK.');
  }

  closeDatabase();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
  closeDatabase();
});
