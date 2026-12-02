// KOBA – single Node process: static dashboard, JSON API and a small
// server simulator so the dashboard feels alive without a live game server.
//
// Replace `simulateTick` with a real Nitrado/GPortal RCON client to go live.

import {
  createSeed,
  RUST_ITEMS,
  ENTITY_CATALOG,
  VEHICLE_CATALOG,
  NODE_TYPES,
  BOX_TYPES,
  SIGN_MATERIALS,
  BUILD_KINDS,
  type Account,
  type BillingChange,
  type BlacklistEntry,
  type ConsoleLink,
  type ConsolePlatform,
  type DB,
  type EmailDeadLetter,
  type PublicPageContent,
  type PublicPageRecord,
} from "./seed.ts";
import { KIT_CATALOG, KIT_CATEGORIES } from "./catalog.ts";
import { pageMarkup } from "./public/js/public-page-view.js";
import { esc } from "./public/js/ui.js";
import { normalizeEmailAddress, routeEmail, verifyResendSignature } from "./email-routing.mjs";
import { adminConfigFromEnv, createAdmin, isAdminHost } from "./admin.ts";
import { KitRconError, createKitRcon, isKitCommand } from "./kit-rcon.ts";
import { STORE_CATEGORIES, publicSkin } from "./skins.ts";
import { badgeView, catalogView, cleanPins, earnedBadges, rarities } from "./badges.ts";
import { cleanUsername, findByUsername, publicPlayer } from "./usernames.ts";
import { createSessionStore } from "./session-store.ts";
import { playfabLogin, playfabReady, playfabSetStats, syncPlayfab } from "./playfab.ts";
import { achievementsView, applySync, emptyAchievements, kobaScore, unlinkPlatform, type Achievements } from "./achievements.ts";
import { steamLoginUrl, steamReady, steamSync, steamVerify } from "./steam.ts";
import { xblAuthorizeUrl, xblFromCode, xblFromRefresh, xblIdentity, xblPicture, xblReady, xblSync } from "./xboxlive.ts";
import { discordPicture, fetchPicture, pictureOptions, type PictureSource } from "./pictures.ts";
import { addToWaitlist, allowWaitlistRequest, cleanWaitlistEmail, type WaitlistEntry } from "./waitlist.ts";
import { allowGifSearch, cleanSentGif, klipyCustomerId, klipyGifs, klipyReady, klipyShared } from "./klipy.ts";
import { answerInvite, answerRequest, answerTeamRequest, blockedList, blockPlayer, closeGroup, createGroup, follow, followingView, groupsForget, groupTables, groupView, invitePlayer, joinWithCode, leaderboard, leaveGroup, manageMember, myGroups, newCode, requestToJoin, searchGroups, removeTeam, setRanks, teamJoinClan, teamLeaveClan, transferLeader, updateGroup } from "./clans.ts";
import { open as openSecret, seal } from "./secret-box.ts";
import { checkIn, streakView, type Streak } from "./streaks.ts";
import { equip, rewardCheckIn, rewardsOf, rewardsView, spin, useBoost } from "./rewards.ts";
import { buddyReply, isTester, testAction } from "./testing.ts";
import { squadJoin, squadList, squadPost, squadRemove } from "./squads.ts";
import { accountExport, blocksDeletion, closeAccount, dueForPurge, isActive, lifecycleView, reopenAccount } from "./account-lifecycle.ts";
import { normalizeListing, normalizeRivalsProfile, rivalsDeck, rivalsForget, rivalsMatches, rivalsMe, rivalsMessages, rivalsReport, rivalsSend, rivalsServers, rivalsSwipe, rivalsUnmatch } from "./rivals.ts";
import { createServer } from "node:http";
import { createHash, createHmac, randomBytes, randomInt, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
// Load the project .env for direct/Plesk launches. Existing process env wins,
// so systemd EnvironmentFile and test overrides keep working unchanged.
try {
  process.loadEnvFile(join(ROOT, ".env"));
} catch (err: any) {
  if (err?.code !== "ENOENT") console.warn("Could not load .env:", err?.message ?? err);
}
const PUBLIC = join(ROOT, "public");
/** KOBA Rivals, the player app at the site root: the static build of rivals/ (next build → rivals/out). */
const RIVALS_OUT = join(ROOT, "rivals", "out");
const DB_DIR = join(ROOT, "data");
const DB_FILE = join(DB_DIR, "db.json");
const UPLOAD_DIR = join(DB_DIR, "uploads");
/** Skin store pictures, one per skin ID (12345.webp). Kept with the data, out of git, and copied to the server separately. */
const SKIN_IMAGE_DIR = join(DB_DIR, "skin-images");
const PORT = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 8787;
const HOST = (process.env.HOST || "127.0.0.1").trim() || "127.0.0.1";

mkdirSync(DB_DIR, { recursive: true });
mkdirSync(UPLOAD_DIR, { recursive: true });

function loadDB(): DB {
  const fresh = createSeed();
  try {
    if (existsSync(DB_FILE)) {
      // Merge over fresh defaults so an older db.json never misses a top-level key.
      const saved = JSON.parse(readFileSync(DB_FILE, "utf8")) as Partial<DB>;
      const merged = { ...fresh, ...saved } as DB;
      // Inbound email persistence landed after the first databases were written;
      // keep older files compatible without losing any saved ledger entries.
      merged.emailForwards = saved.emailForwards && typeof saved.emailForwards === "object" && !Array.isArray(saved.emailForwards) ? saved.emailForwards : {};
      merged.emailSenderHits = saved.emailSenderHits && typeof saved.emailSenderHits === "object" && !Array.isArray(saved.emailSenderHits) ? saved.emailSenderHits : {};
      merged.emailDeadLetters = Array.isArray(saved.emailDeadLetters)
        ? saved.emailDeadLetters.map((entry: any) => ({ ...entry, alias: String(entry?.alias ?? ""), target: String(entry?.target ?? "") }))
        : [];
      merged.emailLastWebhookAt = Number(saved.emailLastWebhookAt) || 0;
      // Bulk quote leads arrived after the first databases were written.
      merged.quotes = Array.isArray(saved.quotes) ? saved.quotes : [];
      // The billing change log arrived later still; older files simply have none.
      merged.billingChanges = Array.isArray(saved.billingChanges) ? saved.billingChanges : [];
      // The staff dashboard's audit log and notes arrived later still.
      merged.adminAudit = Array.isArray((saved as any).adminAudit) ? (saved as any).adminAudit : [];
      merged.staffNotes = Array.isArray((saved as any).staffNotes) ? (saved as any).staffNotes : [];
      merged.skins = Array.isArray((saved as any).skins) ? (saved as any).skins : [];
      // The bot blacklist arrived with the internal route. Older files have no
      // list, and a malformed entry must never block (or unblock) anyone.
      const uniqueBlacklist = (list: unknown): BlacklistEntry[] => {
        const seen = new Set<string>();
        return (Array.isArray(list) ? list : []).flatMap((entry: any) => {
          const id = String(entry?.id ?? "").trim();
          if (!/^\d{15,25}$/.test(id) || seen.has(id)) return [];
          seen.add(id);
          const source = entry?.source === "stripe" ? "stripe" : entry?.source === "staff" ? "staff" : undefined;
          const ref = String(entry?.ref ?? "").slice(0, 400);
          return [{
            id,
            reason: String(entry?.reason ?? "").slice(0, 200),
            at: Number(entry?.at) || 0,
            by: String(entry?.by ?? "").slice(0, 80),
            ...(source ? { source } : {}),
            ...(ref ? { ref } : {}),
            ...(Number(entry?.expiresAt) > 0 ? { expiresAt: Number(entry.expiresAt) } : {}),
          }];
        });
      };
      merged.blacklist = {
        guilds: uniqueBlacklist((saved as any).blacklist?.guilds),
        users: uniqueBlacklist((saved as any).blacklist?.users),
      };
      // Older databases predate the VIP kit flag. Keep the seeded VIP kit
      // restricted after an upgrade instead of quietly making it public.
      const vipKit = merged.kits.find((kit) => kit.id === "kit4");
      if (vipKit && (vipKit as any).vipOnly === undefined) (vipKit as any).vipOnly = true;
      // Entity Tools landed after the first databases were written; merge the
      // tool shape so older installs get the panels without losing their data.
      const savedEntities = (saved as any).entities ?? {};
      merged.entities = {
        ...fresh.entities,
        ...savedEntities,
        spawned: Array.isArray(savedEntities.spawned) ? savedEntities.spawned : fresh.entities.spawned,
        respawnGroups: Array.isArray(savedEntities.respawnGroups) ? savedEntities.respawnGroups : fresh.entities.respawnGroups,
        locations: Array.isArray(savedEntities.locations) ? savedEntities.locations : fresh.entities.locations,
        builds: Array.isArray(savedEntities.builds) ? savedEntities.builds : fresh.entities.builds,
        fleet: { ...fresh.entities.fleet, ...(savedEntities.fleet ?? {}) },
        catalog: savedEntities.catalog ?? null,
      };
      // Rows written before ownership tracking have no entity id or status; a
      // missing status must not hide them from the live counts.
      merged.entities.spawned = merged.entities.spawned.map((row: any, index: number) => ({
        ...row,
        entityId: row.entityId || `eid-${index}-${row.id ?? "x"}`,
        ownerId: row.ownerId || (merged.players.find((player: any) => player.gamertag === row.player)?.id ?? ""),
        by: row.by || "Admin",
        status: row.status === "removed" ? "removed" : "live",
      }));
      return merged;
    }
  } catch (err) {
    // Seeding over an unreadable file would erase every account, so stop instead.
    console.error("Could not read data/db.json. Restore it from backups/ (or move it away to start fresh):", err);
    process.exit(1);
  }
  save(fresh);
  return fresh;
}

function save(data: DB = db) {
  // Write beside the file and swap it in, so a crash mid-write cannot truncate the database.
  const temp = `${DB_FILE}.tmp`;
  writeFileSync(temp, JSON.stringify(data, null, 2));
  renameSync(temp, DB_FILE);
}

let db: DB = loadDB();
const startedAt = Date.now();

// Older data/db.json files predate Server Management, so fill in any missing
// operational fields without resetting the owner's existing settings.
function normalizeOperations() {
  const defaults = {
    time: 12,
    weather: "Clear",
    skipNight: false,
    autoSkipNight: false,
    modifiers: {
      pvp: "disabled",
      pvpBuildings: "disabled",
      cargoLimit: 3,
      bradleyRespawn: 30,
      codeLock: 900,
      turretRadius: 40,
      turretLimit: 12,
      demolishHammer: false,
      gatherScale: 1,
      smeltScale: 1,
      yieldScale: 1,
      toolScale: 1,
      otherScale: 1,
      farmTick: 1,
      ceilingLight: 1,
      sprinklerRadius: 1,
      decayScale: 1,
      maxSleepingBags: 5,
      sleepBagReuse: true,
    },
    bannedItems: [],
    broadcasts: [],
    schedules: [],
    commandGroups: [],
  };
  (db.server as any).time ??= defaults.time;
  (db.server as any).weather ??= defaults.weather;
  (db.server as any).skipNight ??= defaults.skipNight;
  (db.server as any).autoSkipNight ??= defaults.autoSkipNight;
  if (Number((db.server as any).maxPlayers) === 60) (db.server as any).maxPlayers = 100;
  (db.server as any).previewOnline ??= Math.min(Number((db.server as any).maxPlayers) || 100, 84);
  (db.server as any).modifiers = { ...defaults.modifiers, ...((db.server as any).modifiers ?? {}) };
  (db.server as any).bannedItems = Array.isArray((db.server as any).bannedItems) ? (db.server as any).bannedItems : defaults.bannedItems;
  (db.server as any).broadcasts = Array.isArray((db.server as any).broadcasts) ? (db.server as any).broadcasts : defaults.broadcasts;
  (db.server as any).schedules = Array.isArray((db.server as any).schedules) ? (db.server as any).schedules : defaults.schedules;
  (db.server as any).commandGroups = Array.isArray((db.server as any).commandGroups) ? (db.server as any).commandGroups : defaults.commandGroups;
  (db as any).tickets = Array.isArray((db as any).tickets) ? (db as any).tickets : [];
  for (const player of db.players) {
    (player as any).lastDaily ??= 0;
    (player as any).kitClaims = (player as any).kitClaims ?? {};
  }
}

normalizeOperations();

// ── uploaded avatars/banners ───────────────────────────────────────────────
const UPLOAD_NAME = /^[a-f0-9]{40}\.(png|jpg|webp|gif)$/;
const SKIN_IMAGE_NAME = /^\d{1,20}\.webp$/;
const UPLOAD_GRACE_MINUTES = Number(process.env.UPLOAD_GRACE_MINUTES ?? 15);
const UPLOAD_GRACE_MS = (Number.isFinite(UPLOAD_GRACE_MINUTES) ? Math.max(0, UPLOAD_GRACE_MINUTES) : 15) * 60_000;

function referencedUploads() {
  const names = new Set<string>();
  const add = (value: unknown) => {
    const match = /^\/uploads\/([a-f0-9]{40}\.(?:png|jpg|webp|gif))$/.exec(String(value ?? ""));
    if (match) names.add(match[1]);
  };
  for (const entry of Object.values(db.profileImages ?? {})) {
    for (const value of Object.values(entry ?? {})) add(value);
  }
  for (const page of db.publicPages ?? []) {
    for (const content of [page.draft, page.published]) {
      if (!content) continue;
      add(content.avatar);
      add(content.banner);
    }
  }
  // Clan and team pictures.
  for (const group of (db as any).groups ?? []) add(group.avatar);
  return names;
}

/** Deletes uploaded files no profile points at. `graceMs` protects in-flight uploads. */
function pruneUploads(graceMs = UPLOAD_GRACE_MS) {
  const keep = referencedUploads();
  let removed = 0;
  for (const name of readdirSync(UPLOAD_DIR)) {
    if (!UPLOAD_NAME.test(name) || keep.has(name)) continue;
    try {
      if (Date.now() - statSync(join(UPLOAD_DIR, name)).mtimeMs >= graceMs) {
        unlinkSync(join(UPLOAD_DIR, name));
        removed += 1;
      }
    } catch {
      /* already removed by another sweep */
    }
  }
  return removed;
}

const startupPruned = pruneUploads(0);
if (startupPruned) console.log(`Pruned ${startupPruned} unreferenced upload${startupPruned === 1 ? "" : "s"}.`);

// Same alphabet KOBAbot uses: no 0/1/I/L/O; ids start with P or B. Declared before
// the startup upgrade below, which already generates ids.
const KOBA_ID_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

// Accounts created before KOBAids were generated get one once; it is never editable after this.
const missingKobaIds = db.accounts.filter((account) => !account.kobaId);
if (missingKobaIds.length) {
  for (const account of missingKobaIds) account.kobaId = generateKobaId(account.role);
  save();
}

const SNOWFLAKE = /^\d{15,25}$/;
const CONSOLE_ORDER: ConsolePlatform[] = ["xbox", "playstation"];
function normalizeAccountConsoles(account: Account) {
  account.consoles ??= {};
  if (account.console) account.consoles[account.console.platform] ??= account.console;
  const primary = CONSOLE_ORDER.map((platform) => account.consoles?.[platform]).find(Boolean);
  if (primary) account.console = primary;
  return account;
}
for (const account of db.accounts) {
  normalizeAccountConsoles(account);
  account.guildIds = [...new Set((account.guildIds ?? []).filter((id) => SNOWFLAKE.test(String(id))))].slice(-20);
  account.unlinkedGuildIds = [...new Set((account.unlinkedGuildIds ?? []).filter((id) => SNOWFLAKE.test(String(id))))].slice(-50);
}
const checkoutOption = (tier: BillingTier, interval: BillingInterval) =>
  stripeReady ? Boolean(stripePrice(tier, interval)) : interval === "month" && Boolean(legacyCheckoutUrl);
function consoleLinks(account: Account): ConsoleLink[] {
  normalizeAccountConsoles(account);
  return CONSOLE_ORDER.map((platform) => account.consoles?.[platform]).filter((link): link is ConsoleLink => Boolean(link));
}
function primaryConsole(account: Account): ConsoleLink | undefined {
  return consoleLinks(account)[0];
}
function setConsoleLink(account: Account, link: ConsoleLink) {
  normalizeAccountConsoles(account);
  account.consoles![link.platform] = link;
  account.console = primaryConsole(account);
}

// ── sessions, roles and the KOBAbot bridge ─────────────────────────────────
type Role = "owner" | "player";
const billingTier = (value: unknown): BillingTier | null => (value === "max" ? "max" : value === "pro" ? "pro" : null);
type Session = {
  role: Role;
  name: string;
  accountId?: string;
  email?: string;
  discordId?: string;
  xboxId?: string;
  kobaId?: string;
  console?: Account["console"];
  consoles?: Account["consoles"];
  requestedPlan?: "pro" | "max";
  region?: PlayRegion;
  interests?: string[];
  roleChosen?: boolean;
  playerId?: string;
  guildId?: string;
  timezone?: string;
  clockFormat?: "12h" | "24h";
  createdAt: number;
  /** Last use, for the phone apps' 180-day sign-in (session-store.ts). */
  seenAt?: number;
  /** Signed in from a KOBA phone app. */
  app?: boolean;
};

/** Sign-ins, saved to data/sessions.json so a restart or deploy doesn't sign everyone out (session-store.ts). */
const sessions = createSessionStore<Session>(join(ROOT, "data", "sessions.json"), (saved) => {
  const account = db.accounts.find((a) => a.id === saved.accountId);
  return account ? sessionFor(account) : null;
});
const OWNER_EMAILS = (process.env.OWNER_EMAILS || "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);
const BRIDGE_URL = (process.env.KOBABOT_BRIDGE_URL || "http://127.0.0.1:8791").replace(/\/+$/, "");
const BRIDGE_SECRET = process.env.BRIDGE_SECRET || "";
const DEFAULT_GUILD_ID = process.env.KOBABOT_GUILD_ID || "";

// Stripe Checkout is created server-side so the secret never reaches the browser.
// Price IDs are recurring; the legacy static URL remains as a monthly fallback.
type BillingTier = "pro" | "max";
type BillingInterval = "month" | "quarter" | "half" | "year";
const BILLING_INTERVALS: BillingInterval[] = ["month", "quarter", "half", "year"];
const billingInterval = (value: unknown): BillingInterval => (BILLING_INTERVALS.includes(value as BillingInterval) ? (value as BillingInterval) : "month");
/** Plain words for each interval, for errors and logs. */
const INTERVAL_WORDS: Record<BillingInterval, string> = { month: "monthly", quarter: "every 3 months", half: "every 6 months", year: "yearly" };
const STRIPE_SECRET_KEY = String(process.env.STRIPE_SECRET_KEY || "").trim();
const STRIPE_WEBHOOK_SECRET = String(process.env.STRIPE_WEBHOOK_SECRET || "").trim();
const STRIPE_API_BASE = (process.env.STRIPE_API_BASE || "https://api.stripe.com/v1").replace(/\/+$/, "");
const STRIPE_PRICES: Record<BillingTier, Record<BillingInterval, string>> = {
  pro: {
    month: String(process.env.STRIPE_PRICE_PRO || "").trim(),
    quarter: String(process.env.STRIPE_PRICE_PRO_3MO || "").trim(),
    half: String(process.env.STRIPE_PRICE_PRO_6MO || "").trim(),
    year: String(process.env.STRIPE_PRICE_PRO_ANNUAL || process.env.STRIPE_PRICE_PRO_YEARLY || "").trim(),
  },
  max: {
    month: String(process.env.STRIPE_PRICE_MAX || "").trim(),
    quarter: String(process.env.STRIPE_PRICE_MAX_3MO || "").trim(),
    half: String(process.env.STRIPE_PRICE_MAX_6MO || "").trim(),
    year: String(process.env.STRIPE_PRICE_MAX_ANNUAL || process.env.STRIPE_PRICE_MAX_YEARLY || "").trim(),
  },
};
// Founder lifetime: one payment (Stripe one-time prices), a fixed number of slots in all, never renewed.
const STRIPE_LIFETIME_PRICES: Record<BillingTier, string> = {
  pro: String(process.env.STRIPE_PRICE_PRO_LIFETIME || "").trim(),
  max: String(process.env.STRIPE_PRICE_MAX_LIFETIME || "").trim(),
};
const FOUNDER_SLOTS = Math.max(0, Math.trunc(Number(process.env.FOUNDER_LIFETIME_SLOTS ?? 10)) || 0);
// A checkout holds a slot while it is open (Stripe's shortest session is 30 minutes), so the last slot cannot sell twice.
// Holds are saved with the database and keyed by Stripe session, so a restart or an old session cannot free a slot early.
const FOUNDER_HOLD_MS = 31 * 60_000;
const ASYNC_PAYMENT_HOLD_MS = 7 * 86_400_000;
function founderHolds() {
  if (!Array.isArray(db.founderHolds)) db.founderHolds = [];
  const now = Date.now();
  db.founderHolds = db.founderHolds.filter((hold) => hold.until > now);
  return db.founderHolds;
}
function foundersSold() {
  return db.accounts.filter((entry) => entry.planLifetime).length;
}
function founderSlotsLeft(exceptAccountId = "") {
  const held = new Set(founderHolds().filter((hold) => hold.accountId !== exceptAccountId).map((hold) => hold.accountId));
  return Math.max(0, FOUNDER_SLOTS - foundersSold() - held.size);
}
const stripePrice = (tier: BillingTier, interval: BillingInterval) => STRIPE_PRICES[tier][interval];

// Extra Discord or game servers are sold as one more recurring item on the
// account's existing plan subscription, so a single subscription always
// describes one account's tier and its extra servers. The item quantity is the
// number of extra servers (one extra game server per seat).
type SeatInterval = "month" | "year";
const STRIPE_SEAT_PRICES: Record<SeatInterval, string> = {
  month: String(process.env.STRIPE_PRICE_SEAT || "").trim(),
  year: String(process.env.STRIPE_PRICE_SEAT_ANNUAL || process.env.STRIPE_PRICE_SEAT_YEARLY || "").trim(),
};
const seatPrice = (interval: SeatInterval) => STRIPE_SEAT_PRICES[interval];
const seatPriceIds = () => Object.values(STRIPE_SEAT_PRICES).filter(Boolean);
// A hard ceiling keeps a mistyped quantity from creating a large charge.
const MAX_EXTRA_SERVERS = 10;

type SeatChange = { seatItem: any | null; usedSeats: number; target: number; updateItems: any[] };
type SeatChangeError = { error: string; code?: string };
type SeatRequest = { op: "add" | "remove"; interval: SeatInterval; price: string; quantity: number };
type SeatRequestError = { status: number; code?: string; error: string };
const isSeatChange = (value: SeatChange | SeatChangeError): value is SeatChange => "updateItems" in value;

/**
 * Pure: the item list a seat change would send and the resulting seat count, so
 * the preview and the mutation can never disagree about what is being bought.
 */
function buildSeatChange(items: any[], op: "add" | "remove", quantity: number, price: string): SeatChange | SeatChangeError {
  const seatIds = seatPriceIds();
  const seatItem = items.find((item) => seatIds.includes(String(item?.price?.id || ""))) ?? null;
  const usedSeats = seatItem ? Math.max(0, Math.trunc(Number(seatItem.quantity) || 0)) : 0;
  if (op === "remove" && usedSeats === 0) {
    return { error: "This plan has no extra game servers to remove.", code: "no_extra_servers" };
  }
  if (op === "remove" && quantity > usedSeats) {
    return { error: `This plan has ${usedSeats} extra server${usedSeats === 1 ? "" : "s"}, so ${quantity} cannot be removed.` };
  }
  const target = op === "remove" ? usedSeats - quantity : usedSeats + quantity;
  if (target > MAX_EXTRA_SERVERS) {
    return { error: `You can have at most ${MAX_EXTRA_SERVERS} extra servers. You already have ${usedSeats}.` };
  }
  // Stripe replaces the item list, so every existing item goes back with its
  // current quantity; an item without an id is left out rather than risk Stripe
  // changing a price by accident.
  const updateItems = items
    .filter((item) => item?.id)
    .map((item) => ({ id: String(item.id), quantity: Math.max(1, Math.trunc(Number(item.quantity) || 1)) }));
  if (seatItem) {
    const index = updateItems.findIndex((item) => item.id === String(seatItem.id));
    // A zero target means the add-on is gone: omitting the item deletes it.
    if (index >= 0 && target === 0) updateItems.splice(index, 1);
    else if (index >= 0) updateItems[index].quantity = target;
  } else if (op === "add") {
    updateItems.push({ price, quantity });
  }
  // An empty list would ask Stripe to strip the plan itself.
  if (!updateItems.length) return { error: "Stripe returned a subscription without item ids." };
  return { seatItem, usedSeats, target, updateItems };
}

/**
 * A preview's date, reused by the change, only while the quote is still fresh.
 * A stale date is refused rather than quietly replaced by "now": the customer
 * confirmed an amount, and repricing behind their back breaks that promise.
 */
const QUOTE_MAX_AGE_SECONDS = 600;
function prorationDateFrom(value: unknown): { ok: true; date: number } | { ok: false } {
  const now = Math.floor(Date.now() / 1000);
  if (value === undefined || value === null || value === "") return { ok: true, date: now };
  const seconds = Math.trunc(Number(value) || 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return { ok: true, date: now };
  return seconds <= now + 5 && now - seconds <= QUOTE_MAX_AGE_SECONDS ? { ok: true, date: seconds } : { ok: false };
}

/** Which billing interval a subscription actually uses, for the log's wording and the add-on rules. */
function intervalForSubscription(subscription: any): BillingInterval {
  const items: any[] = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
  for (const item of items) {
    const priceId = String(item?.price?.id || "");
    for (const prices of Object.values(STRIPE_PRICES)) {
      const match = BILLING_INTERVALS.find((interval) => prices[interval] && prices[interval] === priceId);
      if (match) return match;
    }
  }
  for (const item of items) {
    const recurring = String(item?.price?.recurring?.interval || "");
    const count = Math.trunc(Number(item?.price?.recurring?.interval_count) || 1);
    if (recurring === "year") return "year";
    if (recurring === "month") return count === 6 ? "half" : count === 3 ? "quarter" : "month";
    const priceId = String(item?.price?.id || "");
    if (priceId && seatPrice("year") === priceId) return "year";
  }
  return "month";
}

/** The invoice line the change will be billed on, so the log can match Stripe. */
async function reconciledLine(subscriptionId: string, prorationDate: number) {
  try {
    // The date is what identifies this change's proration line among any others
    // already sitting on the same upcoming invoice.
    const params = new URLSearchParams({ subscription: subscriptionId, subscription_proration_date: String(prorationDate) });
    const invoice = await stripeRequest<any>(`invoices/upcoming?${params.toString()}`, { method: "GET" });
    const lines: any[] = Array.isArray(invoice?.lines?.data) ? invoice.lines.data : [];
    const mine = lines.filter((line) => Number(line?.period?.start) === prorationDate);
    const invoiceId = invoice?.id ? String(invoice.id) : null;
    if (!mine.length) return { invoiceId, settledAmount: null, settledCurrency: null };
    return {
      invoiceId,
      settledAmount: mine.reduce((total, line) => total + (Number(line?.amount) || 0), 0),
      settledCurrency: String(mine[0]?.currency || invoice?.currency || "usd"),
    };
  } catch (err) {
    console.error("Stripe invoice reconciliation failed:", err instanceof Error ? err.message : err);
    return { invoiceId: null, settledAmount: null, settledCurrency: null };
  }
}

const BILLING_CHANGE_LIMIT = 2000;
/** Appends one accepted change to the audit log, keeping the newest entries. */
function logBillingChange(entry: Omit<BillingChange, "id" | "at">) {
  // Stripe retries webhooks; the same session must not appear twice.
  if (entry.sourceId && db.billingChanges.some((row) => row.sourceId === entry.sourceId)) return;
  db.billingChanges.unshift({
    ...entry,
    id: `bill_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
  });
  if (db.billingChanges.length > BILLING_CHANGE_LIMIT) db.billingChanges.length = BILLING_CHANGE_LIMIT;
  save();
}

/** Shared by the preview and the change, so the two can never validate differently. */
function seatRequestFrom(body: any): SeatRequest | SeatRequestError {
  const op: "add" | "remove" = body?.op === "remove" ? "remove" : "add";
  const interval: SeatInterval = body?.interval === "year" ? "year" : "month";
  const price = seatPrice(interval);
  // Removing keeps the price already on the item, so only an add needs one.
  if (op === "add" && !price) {
    return {
      status: 501,
      code: "interval_unavailable",
      error: "Extra servers are billed monthly on this site. Contact business@koba.games for a yearly seat.",
    };
  }
  const quantity = Math.trunc(Number(body?.quantity ?? 1) || 0);
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > MAX_EXTRA_SERVERS) {
    return { status: 400, error: `Choose between 1 and ${MAX_EXTRA_SERVERS} servers.` };
  }
  return { op, interval, price, quantity };
}
const isSeatRequest = (value: SeatRequest | SeatRequestError): value is SeatRequest => "quantity" in value;

function formatMoneyMinor(amount: number, currency: string) {
  const units = Math.abs(Number(amount) || 0) / 100;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: String(currency || "usd").toUpperCase() }).format(units);
  } catch {
    return `$${units.toFixed(2)}`;
  }
}

/** The difference the change makes to the upcoming invoice, in minor units. */
async function seatChangeAmount(subscriptionId: string, updateItems: any[], prorationDate: number) {
  const params = new URLSearchParams({ subscription: subscriptionId, subscription_proration_date: String(prorationDate) });
  updateItems.forEach((item, index) => {
    // A new item has no id yet, so the preview prices it by its price id.
    if (item.id) params.set(`subscription_items[${index}][id]`, String(item.id));
    else if (item.price) params.set(`subscription_items[${index}][price]`, String(item.price));
    params.set(`subscription_items[${index}][quantity]`, String(item.quantity));
  });
  const [baseline, projected] = await Promise.all([
    stripeRequest<any>(`invoices/upcoming?${new URLSearchParams({ subscription: subscriptionId }).toString()}`, { method: "GET" }),
    stripeRequest<any>(`invoices/upcoming?${params.toString()}`, { method: "GET" }),
  ]);
  return {
    amountDue: (Number(projected?.amount_due) || 0) - (Number(baseline?.amount_due) || 0),
    currency: String(projected?.currency || baseline?.currency || "usd"),
  };
}
const stripeConfigured = Boolean(STRIPE_SECRET_KEY);
// Taking a card payment without a verified webhook would leave the account
// unentitled, so checkout stays off until the signing secret is present too.
const stripeReady = stripeConfigured && Boolean(STRIPE_WEBHOOK_SECRET) && Object.values(STRIPE_PRICES).some((prices) => prices.month || prices.year);
const legacyCheckoutUrl = String(process.env.KOBA_PLAN_CHECKOUT_URL || "").trim();
const checkoutReady = stripeReady || Boolean(legacyCheckoutUrl);

// Resend owns inbound mail for koba.games. The webhook below forwards aliases
// into the three inboxes; the public pages never expose the internal biz@ inbox.
const RESEND_API_KEY = String(process.env.RESEND_API_KEY || "").trim();
const RESEND_WEBHOOK_SECRET = String(process.env.RESEND_WEBHOOK_SECRET || "").trim();
const RESEND_WEBHOOK_ID = String(process.env.RESEND_WEBHOOK_ID || "").trim();
const RESEND_API_BASE = (process.env.RESEND_API_BASE || "https://api.resend.com").replace(/\/+$/, "");
const EMAIL_FORWARD_ATTACHMENT_LIMIT = 10_000_000;

// Checkout sessions are expensive and can create duplicate subscriptions. Keep a
// short per-account window plus an in-flight guard; this is intentionally in memory
// because the dashboard runs as a single process and sessions are already in memory.
const BILLING_ATTEMPT_WINDOW_MS = 10 * 60_000;
const BILLING_MAX_ATTEMPTS = 5;
// Price checks write nothing, so they get their own, larger budget: enough for a
// customer to look at monthly and yearly before deciding.
const ADDON_PREVIEW_MAX_ATTEMPTS = 20;
const billingAttempts = new Map<string, number[]>();
const billingLocks = new Set<string>();
/** Checks the window without spending a slot. */
function allowBillingAttempt(key: string, max: number = BILLING_MAX_ATTEMPTS) {
  const now = Date.now();
  const recent = (billingAttempts.get(key) ?? []).filter((time) => now - time < BILLING_ATTEMPT_WINDOW_MS);
  if (recent.length >= max) {
    billingAttempts.set(key, recent);
    return false;
  }
  return true;
}

/**
 * Spends one slot, called only once Stripe accepted a change. A rejected request
 * (over-quantity, interval mismatch, declined card) costs nothing, so a customer
 * fixing an error cannot lock themselves out of billing for ten minutes.
 */
function recordBillingAttempt(key: string) {
  const now = Date.now();
  const recent = (billingAttempts.get(key) ?? []).filter((time) => now - time < BILLING_ATTEMPT_WINDOW_MS);
  recent.push(now);
  billingAttempts.set(key, recent);
}
// The public bulk-quote form is unauthenticated, so it gets its own small
// per-address window; three an hour is far above any real network owner.
const QUOTE_WINDOW_MS = 60 * 60_000;
const QUOTE_MAX_REQUESTS = 3;
const quoteRequests = new Map<string, number[]>();
const waitlistRequests = new Map<string, number[]>();
const gifSearches = new Map<string, number[]>();
/** 4-digit clan/team codes are guessable, so each player gets a few tries every 10 minutes. */
const codeTries = new Map<string, number[]>();

/**
 * The dashboard runs behind a proxy (Plesk nginx, or the Cloudflare tunnel here), so every request arrives from loopback
 * and a socket-address bucket would throttle all visitors as one client. Only a loopback peer may name the client.
 * Each proxy appends the address it saw to the END of X-Forwarded-For; anything earlier was written by the visitor and
 * can be faked, so only the last entry counts. Only a well-formed address is trusted, so a forged header cannot fill
 * the rate-limit maps with arbitrary keys.
 */
function clientAddress(req: any): string {
  const socket = String(req.socket?.remoteAddress ?? "").replace(/^::ffff:/, "");
  const loopback = socket === "127.0.0.1" || socket === "::1";
  if (loopback) {
    const forwarded = String(req.headers?.["x-forwarded-for"] ?? "").split(",").map((entry) => entry.trim()).filter(Boolean).pop() ?? "";
    const candidate = (forwarded || String(req.headers?.["x-real-ip"] ?? "").trim()).replace(/^::ffff:/, "");
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(candidate) || /^[0-9a-f:]{2,45}$/i.test(candidate)) return candidate;
  }
  return socket || "?";
}

function allowQuoteRequest(address: string) {
  const now = Date.now();
  const recent = (quoteRequests.get(address) ?? []).filter((time) => now - time < QUOTE_WINDOW_MS);
  if (recent.length >= QUOTE_MAX_REQUESTS) {
    quoteRequests.set(address, recent);
    return false;
  }
  recent.push(now);
  quoteRequests.set(address, recent);
  // The endpoint is public, so one map entry per visitor would grow forever.
  if (quoteRequests.size > 5_000) {
    for (const [key, times] of quoteRequests) {
      if (!times.some((time) => now - time < QUOTE_WINDOW_MS)) quoteRequests.delete(key);
    }
  }
  return true;
}

/** 3- and 6-month plans: extra-server seats cannot share their subscription. */
const bundleInterval = (account: Account) => account.planInterval === "quarter" || account.planInterval === "half";

const activeSubscription = (account: Account) =>
  Boolean(account.stripeSubscriptionId) && ["active", "trialing", "past_due"].includes(String(account.planStatus ?? ""));

/** A chargeback revokes the plan until the dispute is won or the account pays again. */
const planRevoked = (account: Account | null | undefined) => Boolean(account?.chargebackDisputes?.length);

const BOT_API_SECRET = process.env.BOT_API_SECRET || "";
// A block list larger than this is almost certainly a mistake; it also bounds
// the payload KOBAbot parses every three minutes.
const BLACKLIST_MAX = 1000;
const PLAY_REGION_IDS = ["na", "eu", "oce", "asia-sa"] as const;
type PlayRegion = (typeof PLAY_REGION_IDS)[number];

class BridgeError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

function botAuthorized(req: any) {
  if (!BOT_API_SECRET) return false;
  const given = Buffer.from(String(req.headers.authorization ?? ""));
  const expected = Buffer.from(`Bearer ${BOT_API_SECRET}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function botProfile(account: Account) {
  return {
    ok: true,
    kobaId: account.kobaId,
    displayName: account.name,
    username: account.email?.split("@")[0] ?? account.name,
    discordIds: account.discordId ? [account.discordId] : [],
    // A console link is verified by KOBAbot's in-game/DM flow, so it is safe to
    // offer as a one-click identity to the bot. XUID is optional because manual
    // console links do not expose one.
    xbox: consoleLinks(account).filter((link) => link.platform === "xbox").map((link) => ({ gamertag: link.gamertag, xuid: null })),
    playstation: consoleLinks(account).filter((link) => link.platform === "playstation").map((link) => ({ gamertag: link.gamertag })),
    consoles: consoleLinks(account),
    requestedPlan: account.requestedPlan ?? null,
    region: account.region ?? null,
  };
}

function parseCookies(header = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const value = part.slice(index + 1).trim();
    try {
      out[part.slice(0, index).trim()] = decodeURIComponent(value);
    } catch {
      out[part.slice(0, index).trim()] = value;
    }
  }
  return out;
}

/**
 * The session key: the koba_session cookie in browsers, or "Authorization: Bearer <key>" from the KOBA phone apps,
 * which keep the key in the phone's secure storage instead of a cookie.
 */
function sessionToken(req: any): string | undefined {
  const bearer = /^Bearer\s+([A-Za-z0-9_-]{16,200})$/.exec(String(req.headers.authorization ?? ""));
  return bearer?.[1] ?? parseCookies(req.headers.cookie || "").koba_session;
}

/** The phone apps ask for the session key in the reply ("X-KOBA-Client: app"); browsers never get it. */
const wantsAppToken = (req: any) => String(req.headers["x-koba-client"] ?? "").toLowerCase() === "app";

function sessionOf(req: any): Session | null {
  return sessions.get(sessionToken(req));
}

type BridgeOptions = { method?: string; body?: unknown; timeout?: number };

/** Calls KOBAbot's local bridge (kobabot/src/services/bridge-server.js). The secret never reaches the browser. */
async function callBridge(pathname: string, { method = "GET", body, timeout = 6000 }: BridgeOptions = {}) {
  if (!BRIDGE_SECRET) {
    throw new BridgeError("Set BRIDGE_SECRET in the dashboard environment (same value as the bot's) to control KOBAbot from here.", 503);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(`${BRIDGE_URL}${pathname}`, {
      method,
      headers: { authorization: `Bearer ${BRIDGE_SECRET}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({ ok: false, error: "The bot bridge returned a non-JSON response." }))) as Record<string, any>;
    if (!res.ok || data?.ok === false) throw new BridgeError(String(data?.error ?? `Bot bridge responded ${res.status}.`), res.status === 401 ? 401 : 400);
    return data;
  } catch (err: any) {
    if (err instanceof BridgeError) throw err;
    const message = err?.name === "AbortError" ? "KOBAbot bridge timed out." : `KOBAbot bridge unreachable at ${BRIDGE_URL}. Start the bot with BRIDGE_SECRET set.`;
    throw new BridgeError(message, 502);
  } finally {
    clearTimeout(timer);
  }
}

// The bridge secret lets this site act on every server the bot is in, so each
// account must prove it manages the one it names. KOBAbot answers from Discord.
const GUILD_ACCESS_TTL_MS = 60_000;
const guildAccess = new Map<string, { ok: boolean; at: number }>();
async function assertGuildAccess(session: Session | null, guildId: string) {
  const account = accountForSession(session);
  if (!account || account.role !== "owner") throw new BridgeError("Owner access only.", 403);
  if (!/^\d{15,25}$/.test(guildId)) throw new BridgeError("Connect a Discord server first.", 400);
  if (!account.discordId) throw new BridgeError("Link Discord first so KOBAbot can verify that you manage this server.", 403);
  const key = `${account.discordId}:${guildId}`;
  const cached = guildAccess.get(key);
  let ok = Boolean(cached && cached.ok && Date.now() - cached.at < GUILD_ACCESS_TTL_MS);
  if (!ok) {
    try {
      const result = await callBridge(`/v1/guilds/${guildId}/access/${account.discordId}`, { timeout: 4000 });
      ok = result.canManage === true;
      if (guildAccess.size > 1000) guildAccess.clear();
      if (ok) guildAccess.set(key, { ok, at: Date.now() });
      else guildAccess.delete(key);
    } catch (err) {
      // Fail closed: while the bot cannot confirm Manage Server, nothing that needs it goes through,
      // even for an owner verified earlier. An older answer must not stand in for a fresh one.
      guildAccess.delete(key);
      throw err;
    }
  }
  if (!ok) throw new BridgeError("You need the Manage Server permission on that Discord server.", 403);
}

let catalogCache: { commands: number; panels: number; components: number; version: string } | null = null;

/** Counts the real bot's handlers so the dashboard can report what it is wired to. */
function botCatalog() {
  if (catalogCache) return catalogCache;
  const count = (dir: string) => {
    try {
      return readdirSync(dir, { recursive: true }).filter((entry) => String(entry).endsWith(".js")).length;
    } catch {
      return 0;
    }
  };
  let version = "";
  try {
    version = JSON.parse(readFileSync(join(ROOT, "kobabot", "package.json"), "utf8")).version ?? "";
  } catch {
    version = "";
  }
  catalogCache = {
    commands: count(join(ROOT, "kobabot", "src", "commands")),
    panels: count(join(ROOT, "kobabot", "src", "panels")),
    components: count(join(ROOT, "kobabot", "src", "components")),
    version,
  };
  return catalogCache;
}

/** Starts a sign-in and returns its key. `req` tells a phone app (180-day sign-in) from a browser (7 days). */
// ── Achievements and the KOBA Score (achievements.ts, steam.ts, xboxlive.ts) ──
const SECRET_KEY_FILE = join(DB_DIR, "secret.key");
/** One-time tickets that let the phone app open a "connect Steam/Xbox" page in the browser for its account. */
const linkTickets = new Map<string, { accountId: string; at: number }>();
/** Steam and Xbox connect flows in progress, by state. */
const linkStates = new Map<string, { accountId: string; platform: "steam" | "xbox"; at: number; backTo?: string }>();
const achievementsBusy = new Set<string>();

function achievementsOf(account: Account): Achievements {
  return ((account as any).achievements ??= emptyAchievements());
}

/** Tiers of the KOBA badges the account has earned (part of the KOBA Score). */
const badgeTiersOf = (account: Account) => badgesFor(account).badges.map((badge: any) => Number(badge.tier) || 0);

/** Works out the KOBA Score, keeps it on the account, and writes it to PlayFab as the "score" statistic. */
async function publishScore(account: Account) {
  // Read PlayFab first (links the player, refreshes other stats), then put the new score on top.
  if (playfabReady()) await syncPlayfab(account as any).catch(() => false);
  const total = kobaScore((account as any).achievements, badgeTiersOf(account));
  (account as any).kobaStats = { ...((account as any).kobaStats ?? {}), score: total.score, achievements: total.unlocked };
  if (!playfabReady()) return;
  const entity = (account as any).playfabEntityId;
  if (entity) await playfabSetStats(entity, { score: total.score, achievements: total.unlocked }).catch((err) => console.error(`PlayFab score write failed for ${account.id}:`, err instanceof Error ? err.message : err));
}

/** Pulls new achievements for every platform the account has linked, then updates the KOBA Score. */
async function syncAchievements(account: Account, opts: { full?: boolean } = {}) {
  if (achievementsBusy.has(account.id)) return;
  achievementsBusy.add(account.id);
  const store = achievementsOf(account);
  const now = Date.now();
  try {
    const steam = store.links.steam;
    if (steam && steamReady()) {
      try {
        const result = await steamSync(steam.id, { onlyRecent: !opts.full && Boolean(steam.syncedAt) });
        if (result.name) steam.name = result.name;
        if (result.picture) steam.picture = result.picture;
        if (result.problem) steam.problem = result.problem;
        else applySync(store, "steam", result.games, result.unlocks, now);
      } catch (err) {
        steam.problem = "Steam isn't answering right now. KOBA will try again soon.";
        console.error(`Steam sync failed for ${account.id}:`, err instanceof Error ? err.message : err);
      }
    }
    const xbox = store.links.xbox;
    const sealed = (account as any).xblRefresh as string | undefined;
    if (xbox && sealed && xblReady()) {
      try {
        const refresh = openSecret(sealed, SECRET_KEY_FILE);
        if (!refresh) throw new Error("Connect Xbox again to keep your achievements up to date.");
        const tokens = await xblFromRefresh(refresh);
        if (tokens.refreshToken) (account as any).xblRefresh = seal(tokens.refreshToken, SECRET_KEY_FILE);
        const identity = await xblIdentity(tokens.accessToken);
        if (identity.gamertag) xbox.name = identity.gamertag;
        xbox.picture = (await xblPicture(identity).catch(() => undefined)) ?? xbox.picture;
        const result = await xblSync(identity);
        applySync(store, "xbox", result.games, result.unlocks, now);
        // A profile with nothing on it is almost always the wrong Microsoft account.
        if (!result.games.length) xbox.problem = `${identity.gamertag ?? "This Xbox profile"} has no achievements yet. If that isn't your gamertag, disconnect Xbox and connect again with the Microsoft account you use on your Xbox.`;
      } catch (err) {
        xbox.problem = err instanceof Error && /Connect Xbox again|child|profile/.test(err.message) ? err.message : "Xbox isn't answering right now. KOBA will try again soon.";
        console.error(`Xbox sync failed for ${account.id}:`, err instanceof Error ? err.message : err);
      }
    }
    await publishScore(account);
    save();
  } finally {
    achievementsBusy.delete(account.id);
  }
}

/** A connect page for the browser: "Steam connected", or what went wrong. */
const linkPage = (res: any, ok: boolean, platform: string, message: string, backTo?: string) =>
  appSignedInPage(res, ok, message, ok ? `${platform} connected` : `${platform} didn't connect`, backTo);

/** Links the account to PlayFab and refreshes its scores in the background; saves if anything changed. */
const playfabBusy = new Set<string>();
function refreshPlayfab(account: Account) {
  if (!playfabReady() || playfabBusy.has(account.id)) return;
  playfabBusy.add(account.id);
  syncPlayfab(account as any)
    .then((changed) => changed && save())
    .finally(() => playfabBusy.delete(account.id));
}

function startSession(session: Session, req?: any) {
  return sessions.start(session, { app: req ? wantsAppToken(req) : false });
}

// ── accounts ──────────────────────────────────────────────────────────────
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

function verifyPassword(password: string, stored: string) {
  const [scheme, salt, hash] = stored.split(":");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  const actual = scryptSync(password, salt, 64);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function nextRole(email?: string, accountType?: string): Role {
  if (email && OWNER_EMAILS.includes(email.toLowerCase())) return "owner";
  return accountType === "business" ? "owner" : "player";
}

/** KOBAid: P (player) or B (business) plus eight unambiguous characters. */
function generateKobaId(role: Role = "player") {
  for (;;) {
    const bytes = randomBytes(8);
    let id = role === "owner" ? "B" : "P";
    for (const byte of bytes) id += KOBA_ID_ALPHABET[byte % KOBA_ID_ALPHABET.length];
    if (!db.accounts.some((account) => account.kobaId === id)) return id;
  }
}

function validTimezone(value: unknown) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value.trim() }).format();
    return value.trim();
  } catch {
    return null;
  }
}

const clockFormat = (value: unknown): "12h" | "24h" => (value === "12h" ? "12h" : "24h");

// Simple in-memory login throttle: 8 failures per 15 minutes per address + email.
const LOGIN_WINDOW_MS = 15 * 60_000;
const LOGIN_MAX_FAILURES = 8;
const loginFailures = new Map<string, { count: number; first: number }>();
const loginKey = (req: any, email: string) => `${req.socket?.remoteAddress ?? "?"}|${email}`;

function loginThrottle(req: any, email: string): string | null {
  const entry = loginFailures.get(loginKey(req, email));
  if (!entry) return null;
  if (Date.now() - entry.first > LOGIN_WINDOW_MS) {
    loginFailures.delete(loginKey(req, email));
    return null;
  }
  if (entry.count < LOGIN_MAX_FAILURES) return null;
  return `Too many sign-in attempts. Try again in ${Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (Date.now() - entry.first)) / 60_000))} minutes.`;
}

function noteLoginFailure(req: any, email: string) {
  const key = loginKey(req, email);
  const entry = loginFailures.get(key);
  if (!entry || Date.now() - entry.first > LOGIN_WINDOW_MS) loginFailures.set(key, { count: 1, first: Date.now() });
  else entry.count += 1;
}

function clearLoginFailures(req: any, email: string) {
  loginFailures.delete(loginKey(req, email));
}

function sessionFor(account: Account): Session {
  const kobaId = account.kobaId ?? generateKobaId(account.role);
  if (!account.kobaId) account.kobaId = kobaId;
  // Only a verified console link may claim a game-player row. A new player
  // account must never inherit the first demo player's stats, orders or kills.
  const linkedTags = consoleLinks(account).map((link) => link.gamertag.toLowerCase());
  const demo = linkedTags.length ? db.players.find((p) => linkedTags.includes(p.gamertag.toLowerCase())) : undefined;
  return {
    role: account.role,
    name: account.name,
    accountId: account.id,
    email: account.email,
    discordId: account.discordId,
    xboxId: account.xboxId,
    kobaId,
    console: primaryConsole(account),
    consoles: account.consoles,
    requestedPlan: account.requestedPlan,
    region: account.region,
    interests: account.interests ?? [],
    roleChosen: account.roleChosen !== false,
    playerId: demo?.id,
    guildId: DEFAULT_GUILD_ID || undefined,
    timezone: account.timezone,
    clockFormat: account.clockFormat ?? "24h",
    createdAt: Date.now(),
  };
}

function accountForSession(session: Session | null) {
  return session?.accountId ? db.accounts.find((a) => a.id === session.accountId) : undefined;
}

// ── badges (badges.ts) ─────────────────────────────────────────────────────
// Staff are the superadmins named for the staff site; grant-only badges live in db.badgeGrants.
const BADGE_STAFF_IDS = new Set(String(process.env.ADMIN_SUPERADMIN_IDS ?? "").split(/[\s,]+/).filter(Boolean));
let badgeRarity: { at: number; map: Map<string, number> } = { at: 0, map: new Map() };
function badgeOptions() {
  const grants = Array.isArray((db as any).badgeGrants) ? (db as any).badgeGrants : [];
  if (Date.now() - badgeRarity.at > 60_000) badgeRarity = { at: Date.now(), map: rarities(db.accounts as any, { staffDiscordIds: BADGE_STAFF_IDS, grants }) };
  return { staffDiscordIds: BADGE_STAFF_IDS, grants, rarity: badgeRarity.map };
}
function badgesFor(account: Account | undefined) {
  return account ? badgeView(account as any, badgeOptions()) : { pins: [], maxPins: 6, badges: [] };
}

// ── OAuth providers (Discord, Xbox via Microsoft identity) ────────────────
const OAUTH = {
  discord: {
    clientId: process.env.DISCORD_CLIENT_ID || "",
    clientSecret: process.env.DISCORD_CLIENT_SECRET || "",
    authorize: process.env.DISCORD_OAUTH_AUTHORIZE_URL || "https://discord.com/oauth2/authorize",
    token: process.env.DISCORD_OAUTH_TOKEN_URL || "https://discord.com/api/oauth2/token",
    scope: "identify email",
    async profile(accessToken: string) {
      const res = await fetch(process.env.DISCORD_OAUTH_PROFILE_URL || "https://discord.com/api/users/@me", { headers: { authorization: `Bearer ${accessToken}` } });
      if (!res.ok) throw new Error("Discord did not return your profile.");
      const user = (await res.json()) as any;
      return { id: String(user.id ?? ""), name: user.global_name || user.username || "Discord user", email: user.verified ? user.email : undefined, picture: discordPicture(String(user.id ?? ""), user.avatar) };
    },
  },
  xbox: {
    clientId: process.env.XBOX_CLIENT_ID || "",
    clientSecret: process.env.XBOX_CLIENT_SECRET || "",
    authorize: process.env.XBOX_OAUTH_AUTHORIZE_URL || "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: process.env.XBOX_OAUTH_TOKEN_URL || "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scope: "openid profile email",
    async profile(accessToken: string) {
      const res = await fetch(process.env.XBOX_OAUTH_PROFILE_URL || "https://graph.microsoft.com/oidc/userinfo", { headers: { authorization: `Bearer ${accessToken}` } });
      if (!res.ok) throw new Error("Microsoft did not return your profile.");
      const user = (await res.json()) as any;
      return { id: String(user.sub ?? ""), name: user.name || user.preferred_username || "Xbox player", email: user.email || user.preferred_username };
    },
  },
} as const;

type Provider = keyof typeof OAUTH;

/** Keeps the Discord profile picture address so the player can pick it as their KOBA picture. */
function rememberPicture(account: object, provider: Provider, profile: { picture?: string }) {
  if (provider !== "discord") return;
  const a = account as { pictures?: Partial<Record<PictureSource, string>> };
  a.pictures = { ...(a.pictures ?? {}), discord: profile.picture };
  if (!profile.picture) delete a.pictures.discord;
  save();
}
type OAuthMode = "login" | "link";
/** `from: "rivals"` sends the browser back to KOBA Rivals (Settings or log in) instead of the Business dashboard. */
const oauthStates = new Map<string, { provider: Provider; at: number; mode: OAuthMode; accountId?: string; accountType?: string; requestedPlan?: "pro" | "max"; from?: "rivals" | "app"; appReturn?: string; appChallenge?: string }>();

/**
 * Discord and Xbox sign-in for the KOBA phone apps. The app opens the normal sign-in in a secure browser with a
 * challenge (the SHA-256 of a secret it keeps). When sign-in finishes, koba.games shows "You're signed in"; the
 * player closes it and the app collects the sign-in by sending the secret (POST /api/auth/app/claim). Only the
 * app that started the sign-in knows the secret, so nobody else can collect it. This needs no return link into
 * the app, which doesn't work everywhere (Expo Go, some Android browsers).
 */
const APP_RETURN = /^(kobarivals|kobaplay):\/\/auth$|^exp:\/\/[A-Za-z0-9.:-]+\/--\/auth$/;
/** Finished app sign-ins waiting to be collected, by challenge. Each is collected once, within 5 minutes. */
const appClaims = new Map<string, { at: number; accountId?: string; error?: string }>();
const APP_CLAIM_MS = 5 * 60_000;

function appSignedInPage(res: any, ok: boolean, message: string, heading?: string, backTo?: string) {
  const title = heading ?? (ok ? "You're signed in" : "Sign-in didn't work");
  const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // A button straight back into the app (only the app's own addresses are ever used).
  const back = backTo && APP_RETURN.test(backTo) ? `<a class="back" href="${esc(backTo)}">Back to KOBA Rivals</a>` : "";
  res.writeHead(ok ? 200 : 400, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · KOBA</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:14px;padding:28px;background:#08080a;color:#fff;font:16px/1.5 system-ui,sans-serif;text-align:center}
img{width:64px;height:64px;margin:0 auto}h1{margin:6px 0 0;font-size:26px}p{margin:0;color:#a1a1aa}
.back{display:block;margin-top:14px;padding:16px 24px;border-radius:999px;background:#f80801;color:#fff;font-weight:700;text-decoration:none}</style></head>
<body><img src="/assets/koba-mark.png" alt="KOBA"><h1>${esc(title)}</h1><p>${esc(message)}</p>${back}</body></html>`);
}
const providerReady = (provider: Provider) => Boolean(OAUTH[provider].clientId && OAUTH[provider].clientSecret);

/** The callback URL this deployment sends. It must be registered verbatim at the provider. */
const oauthRedirect = (provider: Provider, req: any) => `${requestOrigin(req)}/api/auth/oauth/${provider}/callback`;

const OAUTH_STATE_COOKIE = "koba_oauth_state";
function oauthStateCookie(req: any, value: string, maxAge = 600) {
  const secure = requestOrigin(req).startsWith("https://") ? "; Secure" : "";
  return `${OAUTH_STATE_COOKIE}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function linkOAuthAccount(account: Account, provider: Provider, profile: { id: string }): Account {
  const field = provider === "discord" ? "discordId" : "xboxId";
  if (!profile.id) throw new Error("The provider did not return an account id.");
  const heldBy = db.accounts.find((entry) => entry.id !== account.id && entry[field] === profile.id);
  if (heldBy) throw new Error(`That ${provider === "discord" ? "Discord" : "Xbox"} account is already linked to another KOBA profile.`);
  if (account[field] && account[field] !== profile.id) {
    throw new Error(`This KOBA profile already has a different ${provider === "discord" ? "Discord" : "Xbox"} account linked.`);
  }
  account[field] = profile.id;
  save();
  return account;
}

function upsertOAuthAccount(provider: Provider, profile: { id: string; name: string; email?: string }, accountType?: string, requestedPlan?: "pro" | "max"): Account {
  const field = provider === "discord" ? "discordId" : "xboxId";
  if (!profile.id) throw new Error("The provider did not return an account id.");
  const email = profile.email ? String(profile.email).toLowerCase() : undefined;
  let account = db.accounts.find((a) => a[field] === profile.id);
  if (account) {
    account[field] = profile.id;
    if (email && !account.email) account.email = email;
    if (requestedPlan && !account.requestedPlan) account.requestedPlan = requestedPlan;
    save();
    return account;
  }
  // Never attach a provider to an existing profile just because an email
  // matches: the local account has not proven ownership of that address.
  // Signed-in users link from the Link console instead.
  const byEmail = email ? db.accounts.find((a) => a.email?.toLowerCase() === email) : undefined;
  if (byEmail) throw new Error("An account with that email already exists. Sign in with email, then link this provider from Link console.");
  account = {
    id: `a-${randomUUID().slice(0, 8)}`,
    name: String(profile.name || "KOBA player").slice(0, 60),
    email,
    [field]: profile.id,
    kobaId: generateKobaId(nextRole(email, accountType)),
    role: nextRole(email, accountType),
    roleChosen: Boolean(accountType) || Boolean(email && OWNER_EMAILS.includes(email)),
    requestedPlan,
    clockFormat: "24h",
    createdAt: Date.now(),
  } as Account;
  db.accounts.push(account);
  save();
  return account;
}

function sessionCookie(req: any, token: string, maxAge = 604800) {
  const secure = requestOrigin(req).startsWith("https://") ? "; Secure" : "";
  return `koba_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function requestOrigin(req: any) {
  if (process.env.APP_ORIGIN) return String(process.env.APP_ORIGIN).replace(/\/+$/, "");
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
  return `${proto}://${req.headers.host || `localhost:${PORT}`}`;
}

const profileKey = (session: Session) =>
  session.accountId ? `account:${session.accountId}` : session.role === "player" && session.kobaId ? `player:${session.kobaId}` : "owner";
const profileFor = (session: Session) => db.profileImages?.[profileKey(session)] ?? {};

/** Writes an uploaded data URL to data/uploads and returns its public path. */
function saveImageDataUrl(dataUrl: unknown) {
  const match = /^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? ""));
  if (!match) throw new Error("Upload a PNG, JPEG, WebP or GIF image.");
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length) throw new Error("That image is empty.");
  if (bytes.length > 2_000_000) throw new Error("That image is larger than 2 MB after resizing.");
  const ext = match[1] === "jpeg" ? "jpg" : match[1];
  const name = `${createHash("sha1").update(bytes).digest("hex")}.${ext}`;
  writeFileSync(join(UPLOAD_DIR, name), bytes);
  return `/uploads/${name}`;
}

// ── public server pages ────────────────────────────────────────────────────
const PUBLIC_PAGE_SLUG = /^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$/;
const PUBLIC_PAGE_SOCIALS = [
  { key: "x", label: "X" },
  { key: "kick", label: "Kick" },
  { key: "twitch", label: "Twitch" },
  { key: "tiktok", label: "TikTok" },
  { key: "youtube", label: "YouTube" },
  { key: "instagram", label: "Instagram" },
  { key: "snapchat", label: "Snapchat" },
  { key: "facebook", label: "Facebook" },
  { key: "discord", label: "Discord" },
  { key: "website", label: "Website" },
] as const;
const PUBLIC_PAGE_SOCIAL_KEYS = new Set<string>(PUBLIC_PAGE_SOCIALS.map((social) => social.key));
const PUBLIC_PAGE_SOCIAL_BASE: Record<string, string> = {
  x: "https://x.com/",
  kick: "https://kick.com/",
  twitch: "https://twitch.tv/",
  tiktok: "https://tiktok.com/@",
  youtube: "https://youtube.com/@",
  instagram: "https://instagram.com/",
  snapchat: "https://snapchat.com/add/",
  facebook: "https://facebook.com/",
  discord: "https://discord.gg/",
  website: "",
};
const INACTIVE_ALLOWED = new Set(["/api/auth/session", "/api/auth/reactivate", "/api/auth/logout", "/api/auth/export", "/api/health"]);
const REMOVED_PAGES = new Set(["/kit-builder", "/skins", "/parser-generator", "/rce-rgb-text", "/rce-random-seed-generator", "/rce-terrain-editor", "/colour-picker", "/kit-management", "/server-reference", "/store", "/marketplace", "/tools"]);
const RESERVED_PAGE_SLUGS = new Set([
  "api",
  "app",
  "assets",
  "coc",
  "privacy",
  "terms",
  "colour-picker",
  "css",
  "favicon",
  "img",
  "js",
  "kit-builder",
  "kit-management",
  "landing",
  "parser-generator",
  "public",
  "rce-random-seed-generator",
  "rce-rgb-text",
  "rce-terrain-editor",
  "server-reference",
  "s",
  "skins",
  "uploads",
]);

class PublicPageError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function normalizePageSlug(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32)
    .replace(/-+$/g, "");
}

function pageSlugTaken(slug: string, ownerId: string) {
  return (db.publicPages ?? []).some((record) => {
    if (record.ownerId === ownerId) return false;
    return [record.draft.slug, record.published?.slug].some((value) => String(value ?? "").toLowerCase() === slug);
  });
}

function availablePageSlug(value: unknown, ownerId: string) {
  let base = normalizePageSlug(value);
  if (base.length < 2) base = `server-${ownerId.slice(-4)}`;
  if (!PUBLIC_PAGE_SLUG.test(base)) base = `server-${ownerId.slice(-4)}`;
  if (!RESERVED_PAGE_SLUGS.has(base) && !pageSlugTaken(base, ownerId)) return base;
  for (let i = 2; i < 100; i += 1) {
    const candidate = `${base.slice(0, 29)}-${i}`;
    if (!RESERVED_PAGE_SLUGS.has(candidate) && !pageSlugTaken(candidate, ownerId)) return candidate;
  }
  return `server-${ownerId.slice(-6)}`;
}

function defaultPublicPage(account: Account, session: Session): PublicPageContent {
  const profile = profileFor(session);
  return {
    slug: availablePageSlug(account.name || "server", account.id),
    name: String(account.name || "My server").slice(0, 60),
    about: "",
    avatar: profile.avatar ?? "",
    banner: profile.banner ?? "",
    socials: {},
    show: { shop: false, marketplace: false, clans: true },
  };
}

function ownerPublicPage(accountId: string) {
  return (db.publicPages ?? []).find((page) => page.ownerId === accountId);
}

function normalizePublicImage(value: unknown, field: string, fallback?: string) {
  if (value === undefined) return fallback ?? "";
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^\/uploads\/[a-f0-9]{40}\.(?:png|jpg|webp|gif)$/.test(raw)) return raw;
  if (raw.startsWith("data:image/")) {
    try {
      return saveImageDataUrl(raw);
    } catch (err) {
      throw new PublicPageError(err instanceof Error ? err.message : `Could not save the ${field}.`);
    }
  }
  throw new PublicPageError(`The ${field} must be an uploaded image.`);
}

/** Map links on a Rivals card may only point at these map sites (and their subdomains). */
const MAP_LINK_HOSTS = ["rcemaps.com", "just-wiped.net"];

function normalizeMapUrl(value: unknown): string {
  let raw = String(value ?? "").trim();
  if (!raw) return "";
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PublicPageError("Enter a valid map link.");
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || !MAP_LINK_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
    throw new PublicPageError("Map links must be an https link to rcemaps.com (console) or just-wiped.net (PC).");
  }
  if (url.href.length > 300) throw new PublicPageError("Map links must be 300 characters or less.");
  return url.href;
}

function publicPageContent(body: Record<string, any>, accountId: string, existing?: PublicPageRecord | null): PublicPageContent {
  const slug = normalizePageSlug(body.slug);
  if (slug.length < 2 || !PUBLIC_PAGE_SLUG.test(slug)) {
    throw new PublicPageError("Page addresses need 2–32 lowercase letters, numbers or hyphens.");
  }
  if (RESERVED_PAGE_SLUGS.has(slug)) throw new PublicPageError("That page address is reserved. Choose another one.");
  if (pageSlugTaken(slug, accountId)) throw new PublicPageError("That page address is already taken. Choose another one.", 409);

  const name = String(body.name ?? "").trim().slice(0, 60);
  if (!name) throw new PublicPageError("Give your page a name.");
  const about = String(body.about ?? "").trim().slice(0, 600);

  const socials: Record<string, string> = {};
  for (const social of PUBLIC_PAGE_SOCIALS) {
    let raw = String(body.socials?.[social.key] ?? "").trim();
    if (!raw) continue;
    if (/^@[A-Za-z0-9_.-]{1,60}$/.test(raw)) {
      const base = PUBLIC_PAGE_SOCIAL_BASE[social.key];
      if (!base) throw new PublicPageError(`Enter a valid ${social.label} URL.`);
      raw = `${base}${raw.slice(1)}`;
    }
    if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new PublicPageError(`Enter a valid ${social.label} URL.`);
    }
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) throw new PublicPageError(`Enter a valid ${social.label} URL.`);
    if (url.href.length > 300) throw new PublicPageError(`${social.label} links must be 300 characters or less.`);
    socials[social.key] = url.href;
  }

  const show = {
    shop: Boolean(body.show?.shop),
    marketplace: Boolean(body.show?.marketplace),
    clans: Boolean(body.show?.clans),
  };
  const draft = existing?.draft;
  return {
    slug,
    name,
    about,
    avatar: normalizePublicImage(body.avatar, "avatar", draft?.avatar),
    banner: normalizePublicImage(body.banner, "banner", draft?.banner),
    mapImage: normalizePublicImage(body.mapImage, "map image", draft?.mapImage),
    mapUrl: normalizeMapUrl(body.mapUrl),
    rivals: (() => {
      const listing = normalizeListing(body.rivals);
      if (listing && "error" in listing) throw new PublicPageError(listing.error);
      return listing;
    })(),
    socials,
    show,
  };
}

function publicPageResponse(record: PublicPageRecord, origin: string) {
  const published = Boolean(record.published);
  return {
    ok: true,
    page: record.draft,
    published,
    publishedAt: record.publishedAt,
    publishedPage: record.published,
    publicUrl: record.published ? `${origin}/${encodeURIComponent(record.published.slug)}` : "",
    draftUrl: `${origin}/${encodeURIComponent(record.draft.slug)}`,
  };
}

function publicPagePreview(account: Account, session: Session, origin: string) {
  const page = defaultPublicPage(account, session);
  return {
    ok: true,
    page,
    published: false,
    publishedAt: null,
    publishedPage: null,
    publicUrl: "",
    draftUrl: `${origin}/${encodeURIComponent(page.slug)}`,
  };
}

function publicPagePayload(record: PublicPageRecord) {
  const page = record.published;
  if (!page) throw new PublicPageError("That public page is not published.", 404);
  const marketplaceItems = page.show.marketplace
    ? db.store.items
        .filter((item) => item.active)
        .sort((a, b) => Number(b.featured) - Number(a.featured) || b.purchases - a.purchases)
        .slice(0, 6)
        .map((item) => ({ id: item.id, name: item.name, type: item.type, coins: item.coins, real: item.real, featured: item.featured }))
    : [];
  const clans = new Map<string, { name: string; members: number; online: number; kills: number }>();
  for (const player of db.players) {
    const name = String(player.team ?? "Solo");
    const clan = clans.get(name) ?? { name, members: 0, online: 0, kills: 0 };
    clan.members += 1;
    if (player.online && !player.banned) clan.online += 1;
    clan.kills += Number(player.kills) || 0;
    clans.set(name, clan);
  }
  return {
    ok: true,
    page,
    server: {
      name: db.server.name,
      platform: db.server.platform,
      map: db.server.map,
      maxPlayers: db.server.maxPlayers,
      status: db.server.status,
    },
    live: {
      online: db.players.filter((player) => player.online && !player.banned).length,
      tracked: db.players.length,
    },
    marketplace: { open: db.store.open, items: marketplaceItems },
    founder: (() => {
      const owner = db.accounts.find((entry) => entry.id === record.ownerId);
      return Boolean(owner?.founder && !planRevoked(owner));
    })(),
    clans: page.show.clans ? [...clans.values()].sort((a, b) => b.members - a.members || b.kills - a.kills).slice(0, 6) : [],
  };
}

// ── helpers ────────────────────────────────────────────────────────────────
const LINES = [
  ["info", "Player connected: {p} ({platform})"],
  ["info", "Player disconnected: {p}"],
  ["warn", "{p} triggered the anti-team-farming guard"],
  ["info", "ORP zone refreshed for {team}"],
  ["warn", "Low upkeep on {team}'s base – 14h remaining"],
  ["info", "Vending machine restocked at {monument}"],
  ["info", "{p} redeemed the {kit} kit"],
  ["info", "Battle Pass tier claimed by {p}"],
  ["warn", "Intruder detected in {p}'s tool cupboard zone"],
  ["info", "Server saved ({n} tracked players)"],
  ["error", "RCON latency spike: 412ms (retrying)"],
  ["info", "Event scheduler: next round in 4 minutes"],
];
const MONUMENTS = ["Dome", "Launch Site", "Outpost", "Bandit Camp", "Airfield", "Train Yard", "Water Treatment"];

function rid(prefix: string) {
  return prefix + Math.random().toString(36).slice(2, 8);
}

// Entity Tools commands collected while an action runs; the wrapper dispatches
// them to KOBABot's bridge after the action succeeds.
let pendingEntityCommands: string[] = [];
// Delete requests wait for a confirmed bridge delivery. A failed delete must not
// mark a still-live entity as removed, or the dashboard loses track of it.
type SpawnRow = DB["entities"]["spawned"][number];
type PendingRemoval = { row: SpawnRow; command: string };
let pendingSpawnRemovals: PendingRemoval[] = [];
// Reserved synchronously before the awaited delivery, so a second click, tab or
// overlapping cleanup cannot queue the same entity.delete twice.
const spawnRemovalsInFlight = new Set<string>();

function entityCommand(command: string) {
  log("cmd", command);
  pendingEntityCommands.push(command);
}

function log(level: string, text: string, quiet = false) {
  db.console.push({ id: rid("c"), ts: Date.now(), level, text });
  if (db.console.length > 220) db.console.splice(0, db.console.length - 220);
  if (!quiet) console.log(`[rcon] ${text}`);
}

function audit(actor: string, action: string, detail: string) {
  db.audit.unshift({ ts: Date.now(), actor, action, detail });
  if (db.audit.length > 80) db.audit.length = 80;
}

function onlinePlayers() {
  return db.players.filter((p) => p.online && !p.banned);
}

function findPlayer(id: string) {
  return db.players.find((p) => p.id === id);
}

function fmtCoins(n: number) {
  return n.toLocaleString("en-US");
}

function award(playerId: string, coins: number, xp = 0) {
  const p = findPlayer(playerId);
  if (!p) return;
  p.coins = Math.max(0, p.coins + coins);
  p.xp = Math.max(0, p.xp + xp);
}

function publicState(session?: Session | null) {
  // Never hand account records (password hashes) to the browser, and only
  // expose a player their own row, orders, kills and bounties.
  // Leads, billing logs, the blacklist and relayed mail have their own gated routes.
  const {
    accounts: _accounts,
    publicPages: _publicPages,
    tickets: _tickets,
    quotes: _quotes,
    blacklist: _blacklist,
    billingChanges: _billingChanges,
    emailForwards: _emailForwards,
    emailSenderHits: _emailSenderHits,
    emailDeadLetters: _emailDeadLetters,
    emailLastWebhookAt: _emailLastWebhookAt,
    ...data
  } = db;
  const base: any = {
    ...data,
    tickets: db.tickets,
    leaderboard: db.players.map((player) => ({
      id: player.id,
      gamertag: player.gamertag,
      platform: player.platform,
      team: player.team,
      auth: player.auth,
      online: player.online,
      kills: player.kills,
      deaths: player.deaths,
      scientistKills: player.scientistKills,
      playtime: player.playtime,
      coins: player.coins,
      bank: player.bank,
      xp: player.xp,
      vip: player.vip,
      lastSeen: player.lastSeen,
    })),
    entityCatalog: activeCatalog().entities,
    vehicleCatalog: activeCatalog().vehicles,
    derived: {
      entityAccess: entityAccess(session),
      entityCap: ENTITY_PLAYER_CAP,
      catalogSource: activeCatalog().source,
      catalogSyncedAt: activeCatalog().syncedAt,
      online: db.players.filter((p) => p.online).length,
      tracked: db.players.length,
      banned: db.players.filter((p) => p.banned).length,
      coinsInPlay: db.players.reduce((s, p) => s + p.coins + p.bank, 0),
      banked: db.players.reduce((s, p) => s + p.bank, 0),
      botOnline: db.bot.lastSeen > 0 && Date.now() - db.bot.lastSeen < 70_000,
      uptimeMin: Math.round((Date.now() - startedAt) / 60000) + 12 * 24 * 60,
      discordClientId: OAUTH.discord.clientId,
      bridgeReady: Boolean(BRIDGE_SECRET) && Boolean(session?.guildId),
    },
  };
  if (!session || session.role === "owner") return base;
  const access = entityAccess(session);
  const me = session.playerId ? db.players.find((p) => p.id === session.playerId) : undefined;
  const key = profileKey(session);
  // Player dashboards never see the build/console data unless the linked console
  // account holds in-game admin (auth 2+) and therefore moderator access.
  const { entities: _entityTools, entityCatalog: _entityCatalog, vehicleCatalog: _vehicleCatalog, ...playerSafe } = base;
  return {
    ...playerSafe,
    ...(access === "moderator" ? { entities: base.entities, entityCatalog: base.entityCatalog, vehicleCatalog: base.vehicleCatalog } : {}),
    players: me ? [me] : [],
    orders: me ? base.orders.filter((o: any) => o.player === me.gamertag) : [],
    profileImages: base.profileImages?.[key] ? { [key]: base.profileImages[key] } : {},
    kills: me ? base.kills.filter((k: any) => k.killer === me.gamertag || k.victim === me.gamertag) : [],
    bounties: base.bounties,
    tickets: me ? db.tickets.filter((ticket) => ticket.playerId === me.id) : [],
    audit: [],
    console: [],
  };
}

// ── simulator ──────────────────────────────────────────────────────────────
function simulateTick() {
  if (db.server.status !== "online") return;
  const online = onlinePlayers();
  for (const p of online) {
    p.playtime += 1; // minutes
    p.coins += Math.max(1, Math.round((db.economy.passivePerHour / 60) * db.economy.boost * (p.vip ? db.economy.vipMultiplier : 1)));
    p.xp += Math.round(db.economy.xpPerHour / 60);
    p.lastSeen = Date.now();
  }

  // A kill every ~20 seconds on average.
  if (online.length >= 2 && Math.random() < 0.25) {
    const killer = online[Math.floor(Math.random() * online.length)];
    let victim = online[Math.floor(Math.random() * online.length)];
    if (victim.id === killer.id) victim = online[(online.indexOf(killer) + 1) % online.length];
    const weapon = ["Assault Rifle", "Custom SMG", "Bolt Action Rifle", "LR-300", "Python", "Pump Shotgun", "M39 Rifle"][Math.floor(Math.random() * 7)];
    const headshot = Math.random() < 0.4;
    const distance = Math.round(Math.random() * 240);

    killer.kills += 1;
    victim.deaths += 1;
    const reward = Math.round(db.economy.killReward * (killer.vip ? db.economy.vipMultiplier : 1));
    killer.coins += reward;
    killer.xp += db.economy.xpPerKill;
    victim.coins = Math.max(0, victim.coins - Math.round(db.economy.deathPenalty));

    db.kills.unshift({ id: rid("k"), ts: Date.now(), killer: killer.gamertag, victim: victim.gamertag, weapon, distance, headshot });
    if (db.kills.length > 60) db.kills.length = 60;

    const bounty = db.bounties.find((b) => b.target === victim.gamertag);
    if (bounty) {
      killer.coins += bounty.amount;
      db.bounties = db.bounties.filter((b) => b.id !== bounty.id);
      log("info", `Bounty claimed: ${killer.gamertag} killed ${victim.gamertag} for ${bounty.amount.toLocaleString()} coins`);
    }
  }

  if (Math.random() < 0.18) {
    const [level, template] = LINES[Math.floor(Math.random() * LINES.length)];
    const p = online.length ? online[Math.floor(Math.random() * online.length)] : null;
    log(
      level,
      template
        .replace("{p}", p?.gamertag ?? "Player")
        .replace("{platform}", p?.platform ?? "PS5")
        .replace("{team}", p?.team ?? "Solo")
        .replace("{monument}", MONUMENTS[Math.floor(Math.random() * MONUMENTS.length)])
        .replace("{kit}", db.kits[Math.floor(Math.random() * db.kits.length)]?.name ?? "Starter")
        .replace("{n}", String(db.players.length)),
      true,
    );
  }

  db.activity[db.activity.length - 1] = Math.max(1, online.length + Math.round(Math.random() * 3 - 1));
  db.server.tick = 57 + Math.round(Math.random() * 6);

  const now = Date.now();
  for (const task of (db.server as any).schedules ?? []) {
    if (!task.enabled) continue;
    const everyMs = Math.max(5, Number(task.every) || 60) * 60_000;
    if (task.lastRun && now - task.lastRun < everyMs) continue;
    task.lastRun = now;
    log("cmd", task.command);
    log("info", `[scheduled] ${task.name}`);
  }

  for (const ev of db.events) {
    if (ev.state !== "live") continue;
    if (Math.random() < 0.08) {
      ev.round += 1;
      if (ev.round > ev.rounds) {
        ev.state = "idle";
        ev.players = 0;
        log("info", `${ev.name} finished · ${ev.prize.toLocaleString()} coins paid out`);
      } else {
        log("info", `${ev.name} · round ${ev.round}/${ev.rounds} started (${ev.players} players)`);
      }
    }
  }

  // Entity Tools auto-respawn: groups and saved builds run on their own interval.
  // Sends go through the same bridge as manual actions when the bot has a guild,
  // and the new timers are saved immediately so a restart does not repeat them.
  const tickNow = Date.now();
  const scheduled: string[] = [];
  for (const group of db.entities.respawnGroups) {
    if (!group.enabled || tickNow - group.lastRespawn < group.intervalMin * 60_000) continue;
    const owner = db.players.find((player) => player.gamertag === group.player);
    if (owner && liveSpawnCount(owner.id) >= ENTITY_PLAYER_CAP) {
      log("warn", `${group.name} skipped: ${group.player} already has ${ENTITY_PLAYER_CAP} live entities`, true);
      continue;
    }
    group.lastRespawn = tickNow;
    group.spawns += 1;
    recordSpawn(group.entity, owner ?? { id: "", gamertag: group.player }, group.location, "respawn", "Respawn group");
    log("cmd", `spawnentity "${group.entity}" "${group.player}"`, true);
    log("info", `Respawn group ${group.name}: ${group.entity} restored`);
    scheduled.push(`spawnentity "${group.entity}" "${group.player}"`);
  }
  for (const build of db.entities.builds) {
    if (!build.autoRespawn || tickNow - build.lastBuilt < build.intervalMin * 60_000) continue;
    build.lastBuilt = tickNow;
    build.count += 1;
    log("cmd", buildCommand(build), true);
    log("info", `${BUILD_LABELS[build.kind]} auto-respawned for ${build.player}`);
    scheduled.push(buildCommand(build));
  }
  if (scheduled.length) {
    save();
    void deliverGuildCommands(DEFAULT_GUILD_ID || undefined, scheduled, "auto-respawn");
  }
}

// ── actions ────────────────────────────────────────────────────────────────
type Action = Record<string, any> & { type: string };

const MODIFIER_NUMBERS: Record<string, [number, number]> = {
  cargoLimit: [0, 20],
  bradleyRespawn: [0, 240],
  codeLock: [0, 3600],
  turretRadius: [0, 120],
  turretLimit: [0, 60],
  gatherScale: [0.1, 10],
  smeltScale: [0.1, 10],
  yieldScale: [0.1, 10],
  toolScale: [0.1, 10],
  otherScale: [0.1, 10],
  farmTick: [0.1, 10],
  ceilingLight: [0.1, 10],
  sprinklerRadius: [0.1, 10],
  decayScale: [0, 10],
  maxSleepingBags: [0, 50],
};
const MODIFIER_BOOLEANS = new Set(["demolishHammer", "sleepBagReuse", "skipNight", "autoSkipNight"]);
const MODIFIER_ENUMS: Record<string, string[]> = {
  pvp: ["disabled", "pve", "pvp"],
  pvpBuildings: ["disabled", "noBaseDmg", "fullBaseDmg"],
  weather: ["Clear", "Fog", "Rain", "Storm"],
};

// Entity ownership: a player may keep this many live site-spawned entities
// before the next spawn is refused, so one person cannot fill the map.
const ENTITY_PLAYER_CAP = 12;
const REMOVED_SPAWN_TEXT = "entity.delete";
// A delete the bridge did not accept stays pending. The scheduler retries it
// once a minute until it succeeds, up to this many automatic attempts; the
// owner can always retry again from the spawn list.
const DELETE_RETRY_INTERVAL_MS = 60_000;
const DELETE_RETRY_AUTO_LIMIT = 5;
// Each run handles a small batch so a manual Retry cannot hold the request open
// through twenty six-second bridge calls. Override with KOBA_DELETE_RETRY_BATCH.
const DELETE_RETRY_BATCH_LIMIT = clampInt(process.env.KOBA_DELETE_RETRY_BATCH, 1, 20, 5);
// A healthy probe after a failure triggers a retry at most this often.
const DELETE_RETRY_RECOVERY_COOLDOWN_MS = 30_000;
let bridgeHealthy = false;
let lastDeleteRetryAt = 0;

/** The catalog the plugin supplied through the bridge, or the bundled lists. */
function activeCatalog() {
  const live = db.entities.catalog;
  if (live && Array.isArray(live.entities) && live.entities.length) {
    return {
      source: "live" as const,
      syncedAt: live.syncedAt ?? 0,
      entities: live.entities.slice(0, 500),
      vehicles: Array.isArray(live.vehicles) && live.vehicles.length ? live.vehicles.slice(0, 200) : [...VEHICLE_CATALOG],
    };
  }
  return { source: "bundled" as const, syncedAt: 0, entities: ENTITY_CATALOG, vehicles: [...VEHICLE_CATALOG] };
}

function entityNames(): Set<string> {
  return new Set(activeCatalog().entities.map((entry) => entry.name));
}

function vehicleNames(): Set<string> {
  return new Set(activeCatalog().vehicles);
}

function liveSpawnCount(playerId: string): number {
  return db.entities.spawned.filter((row) => row.status !== "removed" && (row.ownerId === playerId || (!row.ownerId && row.player === findPlayer(playerId)?.gamertag))).length;
}

/** Records a spawn and returns the tracked entity id sent to the plugin. */
function recordSpawn(entity: string, target: { id: string; gamertag: string }, location: string, source: string, by: string): { id: string; entityId: string } {
  const record = {
    id: rid("en"),
    entityId: `eid-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    entity,
    player: target.gamertag,
    ownerId: target.id,
    by,
    location,
    at: Date.now(),
    source,
    status: "live" as const,
  };
  db.entities.spawned.unshift(record);
  db.entities.spawned = db.entities.spawned.slice(0, 60);
  return record;
}
const BUILD_LABELS: Record<string, string> = {
  bridge: "Bridge",
  house: "House",
  apache: "Apache sculpture",
  nodeSign: "Node sign",
  colosseum: "Colosseum",
};

function clampInt(value: unknown, min: number, max: number, fallback: number) {
  const n = Math.trunc(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

type EntityAccess = "owner" | "moderator" | "none";

// Linked players whose console account holds in-game admin may spawn, build and
// warp for themselves. Deleting, scheduling and presets stay owner-only.
const MODERATOR_ENTITY_ACTIONS = new Set([
  "entitySpawn",
  "entityBuildCreate",
  "entityBuildRespawn",
  "entityRespawnNow",
  "entityLocationWarp",
  "entityLocationSave",
]);

/** Owners manage everything; linked players with in-game admin may spawn and build. */
function entityAccess(session?: Session | null): EntityAccess {
  if (!session) return "none";
  if (session.role === "owner") return "owner";
  const me = session.playerId ? findPlayer(session.playerId) : null;
  return me && Number(me.auth) >= 2 ? "moderator" : "none";
}

function requireEntity(value: unknown) {
  const name = String(value ?? "");
  if (!entityNames().has(name)) throw new Error("Unknown entity type");
  return name;
}

function optionIn(value: unknown, allowed: readonly string[], fallback: string) {
  const text = String(value ?? "");
  return allowed.includes(text) ? text : fallback;
}

function buildCommand(build: DB["entities"]["builds"][number]) {
  const nodes = build.nodes.length ? build.nodes.join("+") : "Stone";
  switch (build.kind) {
    case "nodeSign":
      return `nodesign "${build.player}" "${build.line1}" "${build.line2}" "${build.material}"`;
    case "bridge":
      return `build.bridge "${build.player}" "${build.entityType}" ${nodes}`;
    case "house":
      return `build.house "${build.player}" "${build.entityType}" ${nodes}`;
    case "apache":
      return `build.apache "${build.player}" ${nodes}${build.camouflage ? " camouflage" : ""}`;
    default:
      return `build.colosseum "${build.player}"`;
  }
}

const QUICK_ACTIONS: Record<string, { label: string; command: string; detail: string }> = {
  call_heli: { label: "Call Patrol Helicopter", command: "callheli", detail: "Patrol helicopter dispatched" },
  call_chinook: { label: "Call in Chinook", command: "callCH47", detail: "Chinook inbound" },
  call_airdrop: { label: "Call in Airdrop", command: "supply.drop", detail: "Airdrop called" },
  call_cargoship: { label: "Call in Cargoship", command: "cargoship", detail: "Cargoship spawned" },
  delete_crates: { label: "Delete Code Locked Crates", command: "delcode", detail: "Code-locked crates removed" },
  reset_monuments: { label: "Reset Monuments & Scientists", command: "resetmonuments", detail: "Monuments and scientists reset" },
  puzzle_reset: { label: "Puzzle Reset", command: "puzzlereset", detail: "Monument puzzles reset" },
  kill_scientists: { label: "Kill All Scientists", command: "killall scientist", detail: "Scientists cleared" },
  kill_animals: { label: "Kill All Animals", command: "killall animal", detail: "Animals cleared" },
  delete_cars: { label: "Delete All Cars", command: "killall car", detail: "Cars removed" },
  delete_motorbikes: { label: "Delete All Motorbikes", command: "killall motorbike", detail: "Motorbikes removed" },
  delete_pedalcars: { label: "Delete All Pedal Cars", command: "killall pedalbike", detail: "Pedal cars removed" },
  kill_junkpiles: { label: "Kill All Junkpiles", command: "killall junkpile", detail: "Junkpiles cleared" },
  purge_entities: { label: "Purge Placed Entities", command: "server.purge", detail: "All placed entities purged" },
};

function performAction(a: Action, session?: Session | null): { ok: boolean; message: string; state?: any } {
  const p = a.playerId ? findPlayer(a.playerId) : undefined;
  const need = () => {
    if (!p) throw new Error("Player not found");
    return p;
  };
  // Id-only actions (respawn a saved group or build) bypass the playerId rewrite,
  // so a moderator could otherwise trigger another player's records.
  const requireOwnRecord = (ownerGamertag: string) => {
    if (!session || session.role === "owner") return;
    const me = session.playerId ? findPlayer(session.playerId) : null;
    if (!me || me.gamertag.toLowerCase() !== String(ownerGamertag).toLowerCase()) {
      throw new Error("Moderators can only respawn their own saved groups and builds.");
    }
  };

  try {
    switch (a.type) {
      case "kick": {
        const t = need();
        t.online = false;
        log("cmd", `kick "${t.gamertag}"`);
        audit("Admin", "Player kicked", t.gamertag);
        return { ok: true, message: `${t.gamertag} was kicked from the server.` };
      }
      case "ban": {
        const t = need();
        t.banned = true;
        t.online = false;
        log("cmd", `ban "${t.gamertag}" "${a.reason ?? "no reason given"}"`);
        audit("Admin", "Player banned", `${t.gamertag} · ${a.reason ?? "no reason given"}`);
        return { ok: true, message: `${t.gamertag} was banned.` };
      }
      case "unban": {
        const t = need();
        t.banned = false;
        log("cmd", `unban "${t.gamertag}"`);
        audit("Admin", "Player unbanned", t.gamertag);
        return { ok: true, message: `${t.gamertag} was unbanned.` };
      }
      case "mute": {
        const t = need();
        t.muted = !t.muted;
        log("cmd", `mute "${t.gamertag}" ${t.muted ? 1 : 0}`);
        audit("Admin", t.muted ? "Player muted" : "Player unmuted", t.gamertag);
        return { ok: true, message: `${t.gamertag} is now ${t.muted ? "muted" : "unmuted"}.` };
      }
      case "auth": {
        const t = need();
        t.auth = Math.max(0, Math.min(2, Number(a.level) || 0));
        log("cmd", `ownerid "${t.gamertag}" ${t.auth}`);
        audit("Admin", "Auth level changed", `${t.gamertag} → ${["player", "moderator", "owner"][t.auth]}`);
        return { ok: true, message: `${t.gamertag} set to auth level ${t.auth}.` };
      }
      case "giveCoins": {
        const t = need();
        const amount = Math.trunc(Number(a.amount) || 0);
        award(t.id, amount);
        log("info", `${amount >= 0 ? "Awarded" : "Removed"} ${Math.abs(amount).toLocaleString()} coins ${amount >= 0 ? "to" : "from"} ${t.gamertag}`);
        audit("Admin", "Coins adjusted", `${t.gamertag} ${amount >= 0 ? "+" : ""}${amount.toLocaleString()}`);
        return { ok: true, message: `${amount >= 0 ? "+" : ""}${amount.toLocaleString()} coins applied to ${t.gamertag}.` };
      }
      case "giveXp": {
        const t = need();
        const amount = Math.trunc(Number(a.amount) || 0);
        award(t.id, 0, amount);
        log("info", `${Math.abs(amount).toLocaleString()} XP ${amount >= 0 ? "awarded to" : "removed from"} ${t.gamertag}`);
        return { ok: true, message: `${amount >= 0 ? "+" : ""}${amount.toLocaleString()} XP applied to ${t.gamertag}.` };
      }
      case "giveKit": {
        const t = need();
        const kit = db.kits.find((k) => k.id === a.kitId);
        if (!kit) throw new Error("Kit not found");
        kit.grants += 1;
        for (const item of kit.items) log("cmd", `inventory.giveto "${t.gamertag}" "${item.name}" ${item.qty}`, true);
        log("info", `Kit "${kit.name}" granted to ${t.gamertag}`);
        audit("Admin", "Kit granted", `${kit.name} → ${t.gamertag}`);
        return { ok: true, message: `${kit.name} granted to ${t.gamertag} (${kit.items.length} item stacks).` };
      }
      case "imprison": {
        const t = need();
        const minutes = Math.max(1, Math.trunc(Number(a.minutes) || 30));
        t.prisonUntil = Date.now() + minutes * 60_000;
        t.online = false;
        log("cmd", `teleport "${t.gamertag}" prison`);
        audit("Admin", "Player imprisoned", `${t.gamertag} · ${minutes} min`);
        return { ok: true, message: `${t.gamertag} sent to prison for ${minutes} minutes.` };
      }
      case "release": {
        const t = need();
        t.prisonUntil = 0;
        log("cmd", `teleport "${t.gamertag}" release`);
        audit("Admin", "Player released", t.gamertag);
        return { ok: true, message: `${t.gamertag} released from prison.` };
      }
      case "awardAll": {
        const amount = Math.trunc(Number(a.amount) || 0);
        for (const t of db.players) award(t.id, a.kind === "xp" ? 0 : amount, a.kind === "xp" ? amount : 0);
        log("info", `Server-wide ${a.kind === "xp" ? "XP" : "coin"} award: ${amount.toLocaleString()} each`);
        audit("Admin", "Server-wide award", `${amount.toLocaleString()} ${a.kind ?? "coins"} to ${db.players.length} players`);
        return { ok: true, message: `${amount.toLocaleString()} ${a.kind ?? "coins"} awarded to every tracked player.` };
      }
      case "setEarnRate": {
        const key = String(a.key);
        if (!(key in db.economy)) throw new Error("Unknown earn rate");
        (db.economy as any)[key] = Math.max(0, Number(a.value) || 0);
        audit("Admin", "Economy tuned", `${key} → ${a.value}`);
        return { ok: true, message: `Economy updated: ${key} = ${a.value}.` };
      }
      case "economySave": {
        const patch = a.patch ?? {};
        for (const [key, value] of Object.entries(patch)) {
          if (key in db.economy) (db.economy as any)[key] = Math.max(0, Number(value) || 0);
        }
        audit("Admin", "Economy saved", Object.entries(patch).map(([k, v]) => `${k}=${v}`).join(", "));
        return { ok: true, message: "Economy rates saved." };
      }
      case "createKit": {
        const name = String(a.name ?? "").trim();
        if (!name) throw new Error("Kit needs a name");
        const kit = {
          id: rid("kit"),
          name,
          cooldownHours: Math.max(1, Math.trunc(Number(a.cooldownHours) || 24)),
          icon: String(a.icon ?? "📦"),
          grants: 0,
          items: (a.items ?? []).filter((i: any) => i?.name && i.qty > 0).map((i: any) => ({ name: String(i.name), qty: Math.trunc(i.qty) })),
        };
        db.kits.push(kit);
        audit("Admin", "Kit created", `${kit.name} · ${kit.items.length} items`);
        return { ok: true, message: `Kit "${kit.name}" created.` };
      }
      case "deleteKit": {
        const kit = db.kits.find((k) => k.id === a.kitId);
        if (!kit) throw new Error("Kit not found");
        db.kits = db.kits.filter((k) => k.id !== a.kitId);
        audit("Admin", "Kit deleted", kit.name);
        return { ok: true, message: `Kit "${kit.name}" deleted.` };
      }
      case "storeToggle": {
        db.store.open = !db.store.open;
        audit("Admin", db.store.open ? "Store opened" : "Store closed", db.store.notice);
        return { ok: true, message: `Store is now ${db.store.open ? "open" : "closed"}.` };
      }
      case "storeItemToggle": {
        const item = db.store.items.find((i) => i.id === a.itemId);
        if (!item) throw new Error("Store item not found");
        item.active = !item.active;
        return { ok: true, message: `${item.name} ${item.active ? "enabled" : "disabled"}.` };
      }
      case "storeItemFeature": {
        const item = db.store.items.find((i) => i.id === a.itemId);
        if (!item) throw new Error("Store item not found");
        item.featured = !item.featured;
        return { ok: true, message: `${item.name} ${item.featured ? "featured" : "unfeatured"}.` };
      }
      case "createStoreItem": {
        const name = String(a.name ?? "").trim();
        if (!name) throw new Error("Item needs a name");
        db.store.items.push({
          id: rid("s"),
          name,
          type: String(a.itemType ?? "Kit"),
          coins: Math.max(0, Math.trunc(Number(a.coins) || 0)),
          real: Math.max(0, Number(a.real) || 0),
          limit: Math.max(1, Math.trunc(Number(a.limit) || 1)),
          featured: false,
          active: true,
          purchases: 0,
        });
        audit("Admin", "Store item added", name);
        return { ok: true, message: `${name} added to the store.` };
      }
      case "deleteStoreItem": {
        const item = db.store.items.find((i) => i.id === a.itemId);
        if (!item) throw new Error("Store item not found");
        db.store.items = db.store.items.filter((i) => i.id !== a.itemId);
        return { ok: true, message: `${item.name} removed from the store.` };
      }
      case "checkout": {
        if (!db.store.open) throw new Error("The store is closed right now");
        const buyer = findPlayer(String(a.playerId));
        if (!buyer) throw new Error("Choose a player to buy for");
        const lines = (a.items ?? [])
          .map((line: any) => {
            const item = db.store.items.find((i) => i.id === line.itemId);
            const qty = Math.max(1, Math.trunc(Number(line.qty) || 1));
            return item ? { item, qty } : null;
          })
          .filter(Boolean) as { item: (typeof db.store.items)[number]; qty: number }[];
        if (!lines.length) throw new Error("Your cart is empty");
        const unavailable = lines.filter((l) => !l.item.active);
        if (unavailable.length) throw new Error(`${unavailable.map((l) => l.item.name).join(", ")} is not available right now`);
        // A coin checkout cannot pay for a real-money-only product. Reject the
        // cart instead of silently adding a zero-coin line to the order.
        const realOnly = lines.filter((l) => !(Number(l.item.coins) > 0));
        if (realOnly.length) throw new Error(`${realOnly.map((l) => l.item.name).join(", ")} can only be bought with real money — Stripe is not connected`);
        const coinLines = lines.filter((l) => l.item.coins > 0);
        const total = coinLines.reduce((n, l) => n + l.item.coins * l.qty, 0);
        if (total <= 0) throw new Error("Those items are real-money only — Stripe is not connected in this build");
        if (buyer.coins < total) throw new Error(`${buyer.gamertag} needs ${(total - buyer.coins).toLocaleString()} more coins`);
        buyer.coins -= total;
        for (const l of coinLines) l.item.purchases += l.qty;
        const order = {
          id: `KG-${10422 + db.orders.length}`,
          player: buyer.gamertag,
          playerId: buyer.id,
          items: lines.map((l) => ({ name: l.item.name, qty: l.qty, price: l.item.coins })),
          total,
          status: "queued",
          at: Date.now(),
        };
        db.orders.unshift(order);
        log("info", `Order ${order.id} placed by ${buyer.gamertag} · ${total.toLocaleString()} coins`);
        audit("Store", "Order placed", `${order.id} · ${buyer.gamertag}`);
        return { ok: true, message: `Order ${order.id} placed for ${buyer.gamertag}.` };
      }
      case "deliverOrder": {
        const order = db.orders.find((o) => o.id === a.orderId);
        if (!order) throw new Error("Order not found");
        if (order.status === "delivered") return { ok: true, message: `${order.id} was already delivered.` };
        if (order.status === "refunded") throw new Error(`${order.id} was refunded and cannot be delivered.`);
        order.status = "delivered";
        const target = db.players.find((p) => p.id === order.playerId);
        order.items.forEach((item) => log("cmd", `inventory.giveto "${order.player}" "${item.name}" ${item.qty}`, true));
        if (target) target.online = true;
        log("info", `Order ${order.id} delivered to ${order.player}`);
        audit("Store", "Order delivered", `${order.id} · ${order.player}`);
        return { ok: true, message: `${order.id} delivered to ${order.player}.` };
      }
      case "refundOrder": {
        const order = db.orders.find((o) => o.id === a.orderId);
        if (!order) throw new Error("Order not found");
        if (order.status === "refunded") return { ok: true, message: `${order.id} was already refunded.` };
        const target = db.players.find((p) => p.id === order.playerId);
        if (target) target.coins += order.total;
        order.status = "refunded";
        audit("Store", "Order refunded", `${order.id} · ${order.player}`);
        return { ok: true, message: `${order.id} refunded — ${fmtCoins(order.total)} coins returned.` };
      }
      case "eventCreate": {
        const name = String(a.name ?? "").trim();
        if (!name) throw new Error("Event needs a name");
        db.events.push({
          id: rid("e"),
          name,
          mode: String(a.mode ?? "CTZ"),
          state: "scheduled",
          players: 0,
          maxPlayers: Math.max(2, Math.trunc(Number(a.maxPlayers) || 20)),
          round: 0,
          rounds: Math.max(1, Math.trunc(Number(a.rounds) || 3)),
          prize: Math.max(0, Math.trunc(Number(a.prize) || 2500)),
          startsAt: Date.now() + Math.max(1, Number(a.inMinutes) || 60) * 60_000,
          durationMin: 45,
        });
        audit("Admin", "Event scheduled", name);
        return { ok: true, message: `${name} scheduled.` };
      }
      case "eventStart": {
        const ev = db.events.find((e) => e.id === a.eventId);
        if (!ev) throw new Error("Event not found");
        ev.state = "live";
        ev.round = 1;
        ev.players = Math.min(ev.maxPlayers, 6 + Math.floor(Math.random() * 10));
        ev.startsAt = Date.now();
        log("info", `${ev.name} is live · ${ev.players}/${ev.maxPlayers} joined · ${ev.prize.toLocaleString()} coin prize`);
        audit("Admin", "Event started", ev.name);
        return { ok: true, message: `${ev.name} started with ${ev.players} players.` };
      }
      case "eventStop": {
        const ev = db.events.find((e) => e.id === a.eventId);
        if (!ev) throw new Error("Event not found");
        ev.state = "idle";
        ev.players = 0;
        log("info", `${ev.name} stopped by admin`);
        audit("Admin", "Event stopped", ev.name);
        return { ok: true, message: `${ev.name} stopped.` };
      }
      case "eventDelete": {
        const ev = db.events.find((e) => e.id === a.eventId);
        if (!ev) throw new Error("Event not found");
        db.events = db.events.filter((e) => e.id !== a.eventId);
        return { ok: true, message: `${ev.name} deleted.` };
      }
      case "toggle": {
        const key = String(a.key);
        if (!(key in db.features)) throw new Error("Unknown feature");
        (db.features as any)[key] = Boolean(a.value);
        audit("Admin", "Feature toggled", `${key} → ${a.value ? "on" : "off"}`);
        return { ok: true, message: `${key} is now ${a.value ? "enabled" : "disabled"}.` };
      }
      case "orpZone": {
        db.orp.zoneSize = Math.max(1, Math.min(20, Math.trunc(Number(a.size) || 6)));
        return { ok: true, message: `ORP zone size set to ${db.orp.zoneSize}.` };
      }
      case "srpCell": {
        const day = Math.trunc(Number(a.day));
        const hour = Math.trunc(Number(a.hour));
        if (day < 0 || day > 6 || hour < 0 || hour > 23) throw new Error("Invalid SRP slot");
        db.srp.timetable[day][hour] = !db.srp.timetable[day][hour];
        return { ok: true, message: `SRP schedule updated (${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][day]} ${hour}:00).` };
      }
      case "srpClear": {
        db.srp.timetable = db.srp.timetable.map(() => Array(24).fill(false));
        return { ok: true, message: "SRP timetable cleared." };
      }
      case "teleportConfig": {
        const system = String(a.system);
        const cfg = (db.teleports as any)[system];
        if (!cfg) throw new Error("Unknown teleport system");
        if ("cooldown" in cfg) cfg.cooldown = Math.max(30, Math.trunc(Number(a.cooldown) || cfg.cooldown));
        if (a.enabled != null && "enabled" in cfg) cfg.enabled = Boolean(a.enabled);
        audit("Admin", "Teleport tuned", `${system} · cooldown ${cfg.cooldown}s`);
        return { ok: true, message: `${system} cooldown set to ${Math.round(cfg.cooldown / 60)} min.` };
      }
      case "portalToggle": {
        const portal = db.teleports.portals.find((x) => x.id === a.portalId);
        if (!portal) throw new Error("Portal not found");
        portal.active = !portal.active;
        return { ok: true, message: `${portal.name} ${portal.active ? "online" : "offline"}.` };
      }
      case "resetCooldown": {
        const before = db.teleports.cooldowns.length;
        db.teleports.cooldowns = db.teleports.cooldowns.filter((c) => c.playerId !== a.playerId || (a.system && c.system !== a.system));
        return { ok: true, message: `${before - db.teleports.cooldowns.length} cooldown(s) cleared.` };
      }
      case "entitySpawn": {
        const entity = requireEntity(a.entity);
        const target = need();
        if (a.confirm !== true) throw new Error("Confirm the exact command before sending it.");
        if (liveSpawnCount(target.id) >= ENTITY_PLAYER_CAP) throw new Error(`${target.gamertag} already has ${ENTITY_PLAYER_CAP} live spawned entities. Delete one first.`);
        const location = String(a.location ?? "").trim() || target.position;
        recordSpawn(entity, target, location, "manual", session?.name ?? "Admin");
        if (a.remember) {
          db.entities.locations.unshift({
            id: rid("el"),
            name: String(a.name ?? "").trim() || `${entity} @ ${location}`,
            entity,
            player: target.gamertag,
            grid: location,
            x: 0,
            y: 0,
            z: 0,
            at: Date.now(),
          });
          db.entities.locations = db.entities.locations.slice(0, 40);
        }
        entityCommand(`spawnentity "${entity}" "${target.gamertag}"`);
        log("info", `Spawned ${entity} at ${location} for ${target.gamertag}`);
        audit("Admin", "Entity spawned", `${entity} → ${target.gamertag} · ${location}`);
        return { ok: true, message: `${entity} spawned at ${location}.` };
      }
      case "entityRespawnCreate": {
        const name = String(a.name ?? "").trim();
        if (!name) throw new Error("Respawn group needs a name");
        const entity = requireEntity(a.entity);
        const target = need();
                if (liveSpawnCount(target.id) >= ENTITY_PLAYER_CAP) throw new Error(`${target.gamertag} already has ${ENTITY_PLAYER_CAP} live spawned entities. Delete one first.`);
        db.entities.respawnGroups.unshift({
          id: rid("rg"),
          name: name.slice(0, 48),
          entity,
          player: target.gamertag,
          location: String(a.location ?? "").trim() || target.position,
          intervalMin: clampInt(a.intervalMin, 5, 1440, 60),
          enabled: true,
          lastRespawn: Date.now(),
          spawns: 1,
        });
        db.entities.respawnGroups = db.entities.respawnGroups.slice(0, 30);
        recordSpawn(entity, target, String(a.location ?? "").trim() || target.position, "respawn", "Respawn group");
        entityCommand(`spawnentity "${entity}" "${target.gamertag}"`);
        audit("Admin", "Respawn group created", `${name} · ${entity}`);
        return { ok: true, message: `Respawn group "${name}" created.` };
      }
      case "entityRespawnToggle": {
        const group = db.entities.respawnGroups.find((row) => row.id === a.groupId);
        if (!group) throw new Error("Respawn group not found");
        group.enabled = !group.enabled;
        audit("Admin", group.enabled ? "Respawn group enabled" : "Respawn group paused", group.name);
        return { ok: true, message: `${group.name} ${group.enabled ? "enabled" : "paused"}.` };
      }
      case "entityRespawnNow": {
        const group = db.entities.respawnGroups.find((row) => row.id === a.groupId);
        if (!group) throw new Error("Respawn group not found");
        requireOwnRecord(group.player);
        const groupOwner = db.players.find((player) => player.gamertag === group.player);
        if (groupOwner && liveSpawnCount(groupOwner.id) >= ENTITY_PLAYER_CAP) throw new Error(`${group.player} already has ${ENTITY_PLAYER_CAP} live spawned entities. Delete one first.`);
        group.lastRespawn = Date.now();
        group.spawns += 1;
        recordSpawn(group.entity, groupOwner ?? { id: "", gamertag: group.player }, group.location, "respawn", "Respawn group");
        entityCommand(`spawnentity "${group.entity}" "${group.player}"`);
        audit("Admin", "Respawn group run", `${group.name} · spawn ${group.spawns}`);
        return { ok: true, message: `${group.name} respawned now.` };
      }
      case "entityRespawnDelete": {
        const group = db.entities.respawnGroups.find((row) => row.id === a.groupId);
        if (!group) throw new Error("Respawn group not found");
        db.entities.respawnGroups = db.entities.respawnGroups.filter((row) => row.id !== a.groupId);
        audit("Admin", "Respawn group deleted", group.name);
        return { ok: true, message: `${group.name} deleted.` };
      }
      case "entityLocationSave": {
        const target = need();
        const grid = String(a.location ?? "").trim() || target.position;
        const name = String(a.name ?? "").trim() || `${target.gamertag} · ${grid}`;
        const entity = String(a.entity ?? "").trim();
        db.entities.locations.unshift({
          id: rid("el"),
          name: name.slice(0, 48),
          entity: entity && entityNames().has(entity) ? entity : "—",
          player: target.gamertag,
          grid,
          x: clampInt(a.x, -4000, 4000, 0),
          y: clampInt(a.y, 0, 500, 0),
          z: clampInt(a.z, -4000, 4000, 0),
          at: Date.now(),
        });
        db.entities.locations = db.entities.locations.slice(0, 40);
        audit("Admin", "Entity location saved", `${name} · ${grid}`);
        return { ok: true, message: `Saved location "${name}".` };
      }
      case "entityLocationWarp": {
        const target = need();
        const location = db.entities.locations.find((row) => row.id === a.locationId);
        if (!location) throw new Error("Saved location not found");
        if (a.confirm !== true) throw new Error("Confirm the teleport command before sending it.");
        target.position = location.grid;
        entityCommand(`teleport "${target.gamertag}" "${location.name}"`);
        audit("Admin", "Entity location used", `${location.name} → ${target.gamertag}`);
        return { ok: true, message: `${target.gamertag} moved to ${location.name}.` };
      }
      case "entityLocationDelete": {
        const location = db.entities.locations.find((row) => row.id === a.locationId);
        if (!location) throw new Error("Saved location not found");
        db.entities.locations = db.entities.locations.filter((row) => row.id !== a.locationId);
        audit("Admin", "Entity location deleted", location.name);
        return { ok: true, message: `${location.name} deleted.` };
      }
      case "entityBuildCreate": {
        const kind = optionIn(a.kind, BUILD_KINDS, "");
        if (!kind) throw new Error("Unknown builder");
        if (a.confirm !== true) throw new Error("Confirm the exact build command before sending it.");
        const target = need();
        const nodes = (Array.isArray(a.nodes) ? a.nodes : []).map(String).filter((node) => (NODE_TYPES as readonly string[]).includes(node));
        const build: DB["entities"]["builds"][number] = {
          id: rid("bd"),
          kind,
          player: target.gamertag,
          grid: target.position,
          x: clampInt(a.x, -4000, 4000, 0),
          y: clampInt(a.y, 0, 500, 0),
          z: clampInt(a.z, -4000, 4000, 0),
          entityType: optionIn(a.entityType, BOX_TYPES, "Ore Nodes"),
          nodes,
          autoRespawn: Boolean(a.autoRespawn),
          intervalMin: clampInt(a.intervalMin, 5, 1440, 60),
          lastBuilt: Date.now(),
          count: 1,
        };
        if (kind === "nodeSign") {
          const line1 = String(a.line1 ?? "").trim();
          if (!line1) throw new Error("Sign needs a first line of text");
          build.line1 = line1.slice(0, 60);
          build.line2 = String(a.line2 ?? "").trim().slice(0, 60);
          build.material = optionIn(a.material, SIGN_MATERIALS, "Stone");
        } else {
          // Colosseum is a fixed structure; only the node-built pieces need a material.
          if (kind !== "colosseum" && !nodes.length) throw new Error("Pick at least one node type");
          build.camouflage = Boolean(a.camouflage);
        }
        db.entities.builds.unshift(build);
        db.entities.builds = db.entities.builds.slice(0, 40);
        entityCommand(buildCommand(build));
        log("info", `${BUILD_LABELS[kind]} built for ${target.gamertag} at ${target.position}`);
        audit("Admin", `${BUILD_LABELS[kind]} built`, `${target.gamertag} · ${nodes.length ? nodes.join(", ") : build.material}`);
        return { ok: true, message: `${BUILD_LABELS[kind]} built for ${target.gamertag}.` };
      }
      case "entityBuildSave": {
        const build = db.entities.builds.find((row) => row.id === a.buildId);
        if (!build) throw new Error("Build not found");
        if (a.autoRespawn != null) build.autoRespawn = Boolean(a.autoRespawn);
        if (a.intervalMin != null) build.intervalMin = clampInt(a.intervalMin, 5, 1440, build.intervalMin);
        audit("Admin", "Build auto-respawn saved", `${BUILD_LABELS[build.kind]} · ${build.autoRespawn ? `every ${build.intervalMin} min` : "off"}`);
        return { ok: true, message: `${BUILD_LABELS[build.kind]} settings saved.` };
      }
      case "entityBuildRespawn": {
        const build = db.entities.builds.find((row) => row.id === a.buildId);
        if (!build) throw new Error("Build not found");
        requireOwnRecord(build.player);
        build.lastBuilt = Date.now();
        build.count += 1;
        entityCommand(buildCommand(build));
        audit("Admin", "Build respawned", `${BUILD_LABELS[build.kind]} · ${build.player}`);
        return { ok: true, message: `${BUILD_LABELS[build.kind]} respawned.` };
      }
      case "entitySpawnedDelete": {
        const row = db.entities.spawned.find((item) => item.id === a.spawnId);
        if (!row) throw new Error("Spawned entity not found");
        if (row.status === "removed") throw new Error("That entity is already removed");
        if (spawnRemovalsInFlight.has(row.id)) throw new Error("That entity delete is already in progress");
        const command = `${REMOVED_SPAWN_TEXT} "${row.entityId}"`;
        spawnRemovalsInFlight.add(row.id);
        pendingSpawnRemovals.push({ row, command });
        entityCommand(command);
        return { ok: true, message: `Removing ${row.entity} from ${row.player}…` };
      }
      case "entityCleanup": {
        const owner = a.playerId ? findPlayer(String(a.playerId)) : null;
        const rows = db.entities.spawned.filter(
          (row) => row.status !== "removed" && !spawnRemovalsInFlight.has(row.id) && (!owner || row.ownerId === owner.id),
        );
        if (!rows.length) return { ok: true, message: "No live spawned entities to clean up." };
        const capped = rows.slice(0, 20);
        for (const row of capped) {
          const command = `${REMOVED_SPAWN_TEXT} "${row.entityId}"`;
          spawnRemovalsInFlight.add(row.id);
          pendingSpawnRemovals.push({ row, command });
          entityCommand(command);
        }
        return { ok: true, message: `Removing ${capped.length} spawned entit${capped.length === 1 ? "y" : "ies"}…` };
      }
      case "entityBuildDelete": {
        const build = db.entities.builds.find((row) => row.id === a.buildId);
        if (!build) throw new Error("Build not found");
        db.entities.builds = db.entities.builds.filter((row) => row.id !== a.buildId);
        audit("Admin", "Build deleted", `${BUILD_LABELS[build.kind]} · ${build.player}`);
        return { ok: true, message: `${BUILD_LABELS[build.kind]} record deleted.` };
      }
      case "fleetConfig": {
        const vehicle = String(a.vehicle ?? "");
        if (!vehicleNames().has(vehicle)) throw new Error("Unknown vehicle");
        db.entities.fleet = {
          vehicle,
          minBattlepass: clampInt(a.minBattlepass, 0, 100, 0),
          vipBypass: Boolean(a.vipBypass),
          cooldownMin: clampInt(a.cooldownMin, 1, 1440, 15),
          prompt: String(a.prompt ?? "").trim().slice(0, 300),
        };
        audit("Admin", "Dial-a-Ride vehicle saved", `${vehicle} · battlepass ${db.entities.fleet.minBattlepass}`);
        return { ok: true, message: `Dial-a-Ride now offers the ${vehicle}.` };
      }
      case "bounty": {
        const t = need();
        const amount = Math.max(100, Math.trunc(Number(a.amount) || 1000));
        const existing = db.bounties.find((b) => b.target === t.gamertag);
        if (existing) existing.amount += amount;
        else db.bounties.unshift({ id: rid("b"), target: t.gamertag, amount, placedBy: String(a.placedBy ?? "Admin"), ts: Date.now() });
        log("info", `Bounty placed on ${t.gamertag}: ${amount.toLocaleString()} coins`);
        return { ok: true, message: `${amount.toLocaleString()} coin bounty placed on ${t.gamertag}.` };
      }
      case "clearBounty": {
        const b = db.bounties.find((x) => x.id === a.bountyId);
        if (!b) throw new Error("Bounty not found");
        db.bounties = db.bounties.filter((x) => x.id !== a.bountyId);
        audit("Admin", "Bounty cleared", b.target);
        return { ok: true, message: `Bounty on ${b.target} cleared.` };
      }
      case "console": {
        const out = runConsole(String(a.command ?? ""));
        return { ok: true, message: out };
      }
      case "killfeedTest": {
        const online = onlinePlayers();
        const killer = online[Math.floor(Math.random() * Math.max(1, online.length))] ?? db.players[0];
        const victim = db.players[(db.players.indexOf(killer) + 1) % db.players.length];
        db.kills.unshift({
          id: rid("k"),
          ts: Date.now(),
          killer: killer.gamertag,
          victim: victim.gamertag,
          weapon: "Assault Rifle",
          distance: 12 + Math.floor(Math.random() * 80),
          headshot: true,
        });
        return { ok: true, message: "Test kill pushed to the feed." };
      }
      case "discordConfig": {
        const patch = a.patch ?? {};
        db.discord = {
          ...db.discord,
          ...(typeof patch.roleGated === "boolean" ? { roleGated: patch.roleGated } : {}),
          channels: { ...db.discord.channels, ...(patch.channels ?? {}) },
          toggles: { ...db.discord.toggles, ...(patch.toggles ?? {}) },
        };
        audit("Admin", "Discord config saved", Object.keys(patch.channels ?? patch.toggles ?? {}).join(", ") || "settings");
        return { ok: true, message: "Discord configuration saved." };
      }
      case "serverControl": {
        const action = String(a.action ?? "save");
        if (!["save", "restart", "start", "stop"].includes(action)) throw new Error("Unknown server control");
        if (action === "stop") {
          db.server.status = "offline";
          for (const player of db.players) player.online = false;
          log("warn", "Server stopped from the dashboard");
        } else {
          db.server.status = "online";
          if (action === "restart" || action === "start") db.server.uptimeStart = Date.now();
          log("cmd", action === "save" ? "server.save" : action === "restart" ? "restart 300" : "server.start");
          log("info", action === "save" ? "Server saved" : action === "restart" ? "Restart scheduled in 300 seconds" : "Server is online");
        }
        audit("Admin", `Server ${action}`, `Requested from Server Management`);
        return { ok: true, message: action === "save" ? "Server saved." : action === "stop" ? "Server stopped." : action === "restart" ? "Restart scheduled in 5 minutes." : "Server started." };
      }
      case "serverModifier": {
        const key = String(a.key ?? "");
        const modifiers = db.server.modifiers as Record<string, any>;
        if (MODIFIER_ENUMS[key]) {
          const value = String(a.value ?? "");
          if (!MODIFIER_ENUMS[key].includes(value)) throw new Error(`Invalid value for ${key}`);
          modifiers[key] = value;
          if (key === "weather") db.server.weather = value;
        } else if (MODIFIER_BOOLEANS.has(key)) {
          modifiers[key] = Boolean(a.value);
        } else if (MODIFIER_NUMBERS[key]) {
          const [min, max] = MODIFIER_NUMBERS[key];
          const value = Number(a.value);
          if (!Number.isFinite(value)) throw new Error(`Enter a number for ${key}`);
          modifiers[key] = Math.max(min, Math.min(max, Math.round(value * 100) / 100));
        } else {
          throw new Error(`Unknown server modifier: ${key}`);
        }
        if (key === "skipNight" || key === "autoSkipNight") (db.server as any)[key] = Boolean(a.value);
        log("cmd", `${key} ${modifiers[key]}`);
        audit("Admin", "Server modifier changed", `${key} → ${modifiers[key]}`);
        return { ok: true, message: `${key} updated to ${modifiers[key]}.` };
      }
      case "serverTime": {
        const time = Math.max(0, Math.min(23, Math.round(Number(a.time) || 0)));
        (db.server as any).time = time;
        log("cmd", `time ${time}`);
        log("info", `World time set to ${String(time).padStart(2, "0")}:00`);
        audit("Admin", "World time changed", `${String(time).padStart(2, "0")}:00`);
        return { ok: true, message: `World time set to ${String(time).padStart(2, "0")}:00.` };
      }
      case "serverQuickAction": {
        const action = QUICK_ACTIONS[String(a.action ?? "")];
        if (!action) throw new Error("Unknown quick action");
        log("cmd", action.command);
        log("info", action.detail);
        audit("Admin", "Server quick action", action.label);
        return { ok: true, message: `${action.detail}.` };
      }
      case "itemBan": {
        const item = String(a.item ?? "").trim().slice(0, 80);
        if (!item) throw new Error("Enter an item shortname or name");
        const banned: string[] = (db.server as any).bannedItems ?? [];
        const exists = banned.some((entry) => entry.toLowerCase() === item.toLowerCase());
        const shouldBan = a.banned === undefined ? !exists : Boolean(a.banned);
        if (shouldBan && !exists) banned.push(item);
        if (!shouldBan) (db.server as any).bannedItems = banned.filter((entry) => entry.toLowerCase() !== item.toLowerCase());
        log("cmd", shouldBan ? `banitem ${item}` : `unbanitem ${item}`);
        audit("Admin", shouldBan ? "Item banned" : "Item unbanned", item);
        return { ok: true, message: shouldBan ? `${item} banned.` : `${item} unbanned.` };
      }
      case "broadcast": {
        const message = String(a.message ?? "").trim().slice(0, 240);
        if (!message) throw new Error("Write a broadcast message first");
        const audience = ["game", "discord", "both"].includes(String(a.audience)) ? String(a.audience) : "game";
        const actor = session?.role === "owner" ? "Admin" : session?.name ?? "Admin";
        (db.server as any).broadcasts.unshift({ id: rid("bc"), ts: Date.now(), message, audience, actor });
        if (audience === "game" || audience === "both") log("cmd", `say "${message}"`);
        if (audience === "discord" || audience === "both") log("info", `[discord] ${message}`);
        audit("Admin", "Broadcast sent", `${audience} · ${message.slice(0, 80)}`);
        return { ok: true, message: `Broadcast sent to ${audience === "both" ? "game and Discord" : audience}.` };
      }
      case "schedule": {
        const schedules = (db.server as any).schedules as any[];
        const op = String(a.op ?? "add");
        if (op === "add") {
          const name = String(a.name ?? "").trim().slice(0, 50);
          const command = String(a.command ?? "").trim().slice(0, 200);
          if (!name || !command) throw new Error("Schedule needs a name and a command");
          const every = Math.max(5, Math.min(10080, Math.round(Number(a.every) || 60)));
          schedules.unshift({ id: rid("sc"), name, command, every, enabled: true, lastRun: Date.now() });
          audit("Admin", "Schedule created", `${name} · every ${every}m`);
          return { ok: true, message: `${name} scheduled every ${every} minutes.` };
        }
        const task = schedules.find((entry) => entry.id === String(a.scheduleId));
        if (!task) throw new Error("Schedule not found");
        if (op === "remove") {
          (db.server as any).schedules = schedules.filter((entry) => entry.id !== task.id);
          return { ok: true, message: `${task.name} removed.` };
        }
        if (op === "toggle") {
          task.enabled = !task.enabled;
          return { ok: true, message: `${task.name} ${task.enabled ? "enabled" : "paused"}.` };
        }
        if (op === "run") {
          task.lastRun = Date.now();
          log("cmd", task.command);
          log("info", `Scheduled task ran: ${task.name}`);
          audit("Admin", "Schedule ran", task.name);
          return { ok: true, message: `${task.name} ran.` };
        }
        throw new Error("Unknown schedule action");
      }
      case "commandGroup": {
        const groups = (db.server as any).commandGroups as any[];
        const op = String(a.op ?? "add");
        if (op === "add") {
          const name = String(a.name ?? "").trim().slice(0, 50);
          const commands = (Array.isArray(a.commands) ? a.commands : String(a.commands ?? "").split("\n"))
            .map((command: any) => String(command).trim())
            .filter(Boolean)
            .slice(0, 20);
          if (!name || !commands.length) throw new Error("Command group needs a name and at least one command");
          groups.unshift({ id: rid("cg"), name, commands, enabled: true });
          audit("Admin", "Command group created", `${name} · ${commands.length} commands`);
          return { ok: true, message: `${name} created with ${commands.length} commands.` };
        }
        const group = groups.find((entry) => entry.id === String(a.groupId));
        if (!group) throw new Error("Command group not found");
        if (op === "remove") {
          (db.server as any).commandGroups = groups.filter((entry) => entry.id !== group.id);
          return { ok: true, message: `${group.name} removed.` };
        }
        if (op === "run") {
          for (const command of group.commands) log("cmd", command);
          audit("Admin", "Command group ran", `${group.name} · ${group.commands.length} commands`);
          return { ok: true, message: `${group.name} ran (${group.commands.length} commands).` };
        }
        throw new Error("Unknown command group action");
      }
      case "playerTransfer": {
        const payer = session?.playerId ? findPlayer(session.playerId) : null;
        if (!payer) throw new Error("Sign in with a linked player to transfer coins");
        const target = findPlayer(String(a.targetId ?? ""));
        if (!target) throw new Error("Choose a player to send coins to");
        if (target.id === payer.id) throw new Error("You cannot send coins to yourself");
        const amount = Math.max(1, Math.trunc(Number(a.amount) || 0));
        if (amount > payer.coins) throw new Error("Not enough coins in your wallet");
        payer.coins -= amount;
        target.coins += amount;
        log("info", `${payer.gamertag} transferred ${amount.toLocaleString()} coins to ${target.gamertag}`);
        audit(payer.gamertag, "Coins transferred", `${amount.toLocaleString()} → ${target.gamertag}`);
        return { ok: true, message: `Sent ${amount.toLocaleString()} coins to ${target.gamertag}.` };
      }
      case "playerBank": {
        const player = session?.playerId ? findPlayer(session.playerId) : null;
        if (!player) throw new Error("Sign in with a linked player to use the bank");
        const amount = Math.max(1, Math.trunc(Number(a.amount) || 0));
        const operation = String(a.op ?? "deposit");
        if (operation === "deposit") {
          if (amount > player.coins) throw new Error("Not enough coins in your wallet");
          player.coins -= amount;
          player.bank += amount;
        } else if (operation === "withdraw") {
          if (amount > player.bank) throw new Error("Not enough coins in your bank");
          player.bank -= amount;
          player.coins += amount;
        } else {
          throw new Error("Unknown bank operation");
        }
        audit(player.gamertag, operation === "deposit" ? "Bank deposit" : "Bank withdrawal", `${amount.toLocaleString()} coins`);
        return { ok: true, message: `${operation === "deposit" ? "Deposited" : "Withdrew" } ${amount.toLocaleString()} coins.` };
      }
      case "playerBounty": {
        const placer = session?.playerId ? findPlayer(session.playerId) : null;
        if (!placer) throw new Error("Sign in with a linked player to place a bounty");
        const target = findPlayer(String(a.targetId ?? a.playerId ?? ""));
        if (!target) throw new Error("Choose a player to place a bounty on");
        if (target.id === placer.id) throw new Error("You cannot place a bounty on yourself");
        const amount = Math.max(100, Math.trunc(Number(a.amount) || 0));
        if (amount > placer.coins) throw new Error("Not enough coins in your wallet");
        placer.coins -= amount;
        const existing = db.bounties.find((b) => b.target === target.gamertag);
        if (existing) existing.amount += amount;
        else db.bounties.unshift({ id: rid("b"), target: target.gamertag, amount, placedBy: placer.gamertag, ts: Date.now() });
        log("info", `${placer.gamertag} placed a ${amount.toLocaleString()} coin bounty on ${target.gamertag}`);
        audit(placer.gamertag, "Bounty placed", `${target.gamertag} · ${amount.toLocaleString()} coins`);
        return { ok: true, message: `${amount.toLocaleString()} coin bounty placed on ${target.gamertag}.` };
      }
      case "claimDaily": {
        const player = session?.playerId ? findPlayer(session.playerId) : null;
        if (!player) throw new Error("Sign in with a linked player to claim the daily reward");
        if (player.banned) throw new Error("Banned players cannot claim rewards");
        const last = Number((player as any).lastDaily || 0);
        if (Date.now() - last < 24 * 60 * 60 * 1000) {
          const hours = Math.ceil((24 * 60 * 60 * 1000 - (Date.now() - last)) / 3_600_000);
          throw new Error(`Daily reward already claimed — next claim in ${hours}h`);
        }
        const reward = 500 + Math.min(7, Number(player.streak) || 0) * 100;
        player.coins += reward;
        player.xp += 250;
        (player as any).lastDaily = Date.now();
        player.streak = Math.min(30, (Number(player.streak) || 0) + 1);
        log("info", `${player.gamertag} claimed the daily reward (${reward.toLocaleString()} coins)`);
        return { ok: true, message: `Daily reward claimed: ${reward.toLocaleString()} coins + 250 XP.` };
      }
      case "claimKit": {
        const player = session?.playerId ? findPlayer(session.playerId) : null;
        if (!player) throw new Error("Sign in with a linked player to claim a kit");
        if (player.banned) throw new Error("Banned players cannot claim kits");
        const kit = db.kits.find((entry) => entry.id === String(a.kitId));
        if (!kit) throw new Error("Kit not found");
        if (!Array.isArray(kit.items) || kit.items.length === 0) throw new Error(`${kit.name} has no items to deliver`);
        if ((kit as any).vipOnly && !player.vip) throw new Error(`${kit.name} is for VIP players only`);
        const rawClaims = (player as any).kitClaims;
        const claims = rawClaims && typeof rawClaims === "object" && !Array.isArray(rawClaims) ? rawClaims : {};
        (player as any).kitClaims = claims;
        const last = Number(claims[kit.id] || 0);
        const cooldownHours = Math.max(1, Math.trunc(Number(kit.cooldownHours) || 24));
        const cooldown = cooldownHours * 60 * 60 * 1000;
        if (Number.isFinite(last) && last > 0 && Date.now() - last < cooldown) {
          const hours = Math.ceil((cooldown - (Date.now() - last)) / 3_600_000);
          throw new Error(`${kit.name} is on cooldown for ${hours}h`);
        }
        claims[kit.id] = Date.now();
        kit.grants = (Number(kit.grants) || 0) + 1;
        for (const item of kit.items) log("cmd", `inventory.giveto "${player.gamertag}" "${item.name}" ${item.qty}`, true);
        log("info", `${player.gamertag} claimed kit "${kit.name}"`);
        audit(player.gamertag, "Kit claimed", kit.name);
        return { ok: true, message: `${kit.name} delivered — next claim in ${cooldownHours}h.` };
      }
      case "ticketCreate": {
        const player = session?.playerId ? findPlayer(session.playerId) : null;
        if (!player) throw new Error("Sign in with a linked player to open a support ticket");
        const subject = String(a.subject ?? "").trim().slice(0, 100);
        const body = String(a.body ?? "").trim().slice(0, 1200);
        if (subject.length < 4 || body.length < 4) throw new Error("Add a subject and a message");
        const ticket = {
          id: rid("t"),
          playerId: player.id,
          gamertag: player.gamertag,
          subject,
          category: String(a.category ?? "Other").slice(0, 40),
          status: "open",
          createdAt: Date.now(),
          updatedAt: Date.now(),
          messages: [{ ts: Date.now(), author: player.gamertag, body }],
        };
        (db as any).tickets.unshift(ticket);
        audit(player.gamertag, "Ticket opened", subject);
        return { ok: true, message: `Ticket opened: ${subject}.` };
      }
      case "ticketReply": {
        const ticket = (db as any).tickets.find((entry: any) => entry.id === String(a.ticketId));
        if (!ticket) throw new Error("Ticket not found");
        const player = session?.playerId ? findPlayer(session.playerId) : null;
        const isOwner = session?.role === "owner";
        if (!isOwner && (!player || ticket.playerId !== player.id)) throw new Error("You can only reply to your own ticket");
        const body = String(a.body ?? "").trim().slice(0, 1200);
        if (!body) throw new Error("Write a reply first");
        ticket.messages.push({ ts: Date.now(), author: isOwner ? "Admin" : player!.gamertag, body });
        ticket.updatedAt = Date.now();
        ticket.status = "open";
        audit(isOwner ? "Admin" : player!.gamertag, "Ticket reply", ticket.subject);
        return { ok: true, message: "Reply added to the ticket." };
      }
      case "ticketClose": {
        const ticket = (db as any).tickets.find((entry: any) => entry.id === String(a.ticketId));
        if (!ticket) throw new Error("Ticket not found");
        const player = session?.playerId ? findPlayer(session.playerId) : null;
        if (session?.role !== "owner" && (!player || ticket.playerId !== player.id)) throw new Error("You can only close your own ticket");
        ticket.status = "closed";
        ticket.updatedAt = Date.now();
        audit(session?.role === "owner" ? "Admin" : player!.gamertag, "Ticket closed", ticket.subject);
        return { ok: true, message: "Ticket closed." };
      }
      case "settings": {
        db.server.name = String(a.name ?? db.server.name).slice(0, 80);
        db.server.host = String(a.host ?? db.server.host).slice(0, 120);
        db.server.rconPort = Math.max(1, Math.trunc(Number(a.rconPort) || db.server.rconPort));
        db.server.platform = String(a.platform ?? db.server.platform);
        audit("Admin", "Server settings saved", db.server.host);
        return { ok: true, message: "Server connection settings saved." };
      }
      case "wipe": {
        const scope = String(a.scope ?? "stats");
        if (scope === "stats" || scope === "all") {
          for (const t of db.players) Object.assign(t, { kills: 0, deaths: 0, scientistKills: 0, playtime: 0 });
          db.kills = [];
        }
        if (scope === "economy" || scope === "all") for (const t of db.players) Object.assign(t, { coins: 0, xp: 0, bank: 0 });
        if (scope === "battlepass" || scope === "all") for (const l of db.battlepass.levels) Object.assign(l, { claimedFree: 0, claimedVip: 0 });
        if (scope === "all") db.bounties = [];
        db.server.wipedAt = Date.now();
        db.server.wipeAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
        log("cmd", `wipe ${scope}`);
        audit("Admin", "Server wiped", `${scope} reset`);
        return { ok: true, message: `Wipe complete (${scope}).` };
      }
      case "resetDemo": {
        // Accounts, plans and pages are real data, not part of the demo.
        const { accounts, publicPages, profileImages, quotes, blacklist, billingChanges, emailForwards, emailSenderHits, emailDeadLetters, emailLastWebhookAt } = db;
        // The launch email list is real sign-ups, not demo data: it survives a demo reset.
        const waitlist = (db as any).waitlist;
        db = { ...createSeed(), accounts, publicPages, profileImages, quotes, blacklist, billingChanges, emailForwards, emailSenderHits, emailDeadLetters, emailLastWebhookAt, ...(waitlist ? { waitlist } : {}) } as any;
        normalizeOperations();
        return { ok: true, message: "Demo data reset." };
      }
      default:
        return { ok: false, message: `Unknown action: ${a.type}` };
    }
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Action failed" };
  } finally {
    save();
  }
}

/** Sends a batch to a guild's bridge; the scheduler has no session, only the server guild. */
async function deliverGuildCommands(guildId: string | undefined, commands: string[], label: string): Promise<{ sent: boolean; count: number; error?: string }> {
  if (!commands.length) return { sent: true, count: 0 };
  if (!BRIDGE_SECRET) {
    log("info", `${label}: ${commands.length} command(s) kept in the local RCON log (BRIDGE_SECRET is not configured)`, true);
    return { sent: false, count: 0, error: "BRIDGE_SECRET is not configured" };
  }
  if (!guildId) {
    log("info", `${label}: ${commands.length} command(s) kept in the local RCON log (no Discord server connected)`, true);
    return { sent: false, count: 0, error: "no Discord server connected" };
  }
  try {
    for (const command of commands) {
      await callBridge(`/v1/guilds/${guildId}/console`, { method: "POST", body: { command }, timeout: 6000 });
    }
    log("info", `${label}: ${commands.length} command(s) sent to KOBABot`, true);
    return { sent: true, count: commands.length };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    log("warn", `${label}: bridge delivery failed (${error}); commands kept in the local RCON log`, true);
    return { sent: false, count: 0, error };
  }
}

type EntityCommandResult = { command: string; sent: boolean; error?: string };
type EntityDelivery = {
  sent: boolean;
  count: number;
  total: number;
  mode: "bridge" | "local";
  error?: string;
  results: EntityCommandResult[];
};

let deleteRetryRunning = false;

/** Runs a pending-delete retry in the background, e.g. after a healthy probe. */
function retryPendingDeletesInBackground(reason: string) {
  if (!BRIDGE_SECRET || deleteRetryRunning) return;
  retryPendingDeletes({ automatic: true })
    .then((summary) => {
      if (summary.attempted) log("info", `Delete retry (${reason}): ${summary.delivered}/${summary.attempted} delivered`, true);
    })
    .catch(() => {});
}

/**
 * Resends entity.delete for rows whose earlier delivery failed. Automatic
 * runs stop after DELETE_RETRY_AUTO_LIMIT attempts; manual runs keep going.
 * Each run handles at most DELETE_RETRY_BATCH_LIMIT rows.
 */
async function retryPendingDeletes(
  options: { spawnId?: string; guildId?: string; automatic?: boolean } = {},
): Promise<{ attempted: number; delivered: number; failed: number; pending: number; error?: string }> {
  if (deleteRetryRunning) return { attempted: 0, delivered: 0, failed: 0, pending: pendingDeleteCount(), error: "a delete retry is already running" };
  const rows = db.entities.spawned
    .filter(
      (row) =>
        row.status !== "removed" &&
        Boolean(row.deletePending) &&
        (!options.spawnId || row.id === options.spawnId) &&
        !spawnRemovalsInFlight.has(row.id) &&
        (!options.automatic || (row.deleteAutoAttempts ?? 0) < DELETE_RETRY_AUTO_LIMIT),
    )
    .slice(0, DELETE_RETRY_BATCH_LIMIT);
  if (!rows.length) return { attempted: 0, delivered: 0, failed: 0, pending: pendingDeleteCount() };
  deleteRetryRunning = true;
  lastDeleteRetryAt = Date.now();
  let delivered = 0;
  let error: string | undefined;
  let bridgeFailed = false;
  try {
    for (const row of rows) {
      if (bridgeFailed) break;
      // A manual delete may have resolved or reserved this row since selection.
      if (row.status === "removed" || !row.deletePending || spawnRemovalsInFlight.has(row.id)) continue;
      const guildId = row.deleteGuildId || options.guildId;
      if (!guildId) {
        error = "no Discord server recorded for that delete";
        row.deleteError = error;
        if (options.automatic) row.deleteAutoAttempts = (row.deleteAutoAttempts ?? 0) + 1;
        else row.deleteManualAttempts = (row.deleteManualAttempts ?? 0) + 1;
        row.deletePendingAt = Date.now();
        continue;
      }
      spawnRemovalsInFlight.add(row.id);
      try {
        const dispatch = await deliverEntityCommands(guildId, [`${REMOVED_SPAWN_TEXT} "${row.entityId}"`]);
        if (dispatch.sent) {
          row.status = "removed";
          delivered += 1;
          delete row.deletePending;
          delete row.deleteAttempts;
          delete row.deleteAutoAttempts;
          delete row.deleteManualAttempts;
          delete row.deleteError;
          delete row.deleteGuildId;
          delete row.deletePendingAt;
        } else {
          // One failed bridge call fails the rest after their timeouts too, so
          // leave the remaining rows for the next retry instead of hammering it.
          error = dispatch.error ?? "delivery failed";
          row.deleteError = error;
          if (options.automatic) row.deleteAutoAttempts = (row.deleteAutoAttempts ?? 0) + 1;
          else row.deleteManualAttempts = (row.deleteManualAttempts ?? 0) + 1;
          row.deletePendingAt = Date.now();
          bridgeFailed = true;
        }
      } finally {
        spawnRemovalsInFlight.delete(row.id);
      }
    }
    const failed = rows.filter((row) => row.status !== "removed" && row.deletePending).length;
    const attempted = delivered + failed;
    if (delivered) audit("Admin", "Pending deletes delivered", `${delivered} of ${attempted}`);
    if (failed) log("warn", `Delete retry: ${failed} of ${attempted} still pending${error ? ` (${error})` : ""}`, true);
    return { attempted, delivered, failed, pending: pendingDeleteCount(), error };
  } finally {
    deleteRetryRunning = false;
    save();
  }
}

/** Every row still waiting for a successful entity.delete. */
function pendingDeleteCount(): number {
  return db.entities.spawned.filter((row) => row.status !== "removed" && Boolean(row.deletePending)).length;
}

/** Sends entity commands to KOBABot's bridge; without it they stay in the local RCON log. */
async function deliverEntityCommands(
  guildId: string | null | undefined,
  commands: string[],
): Promise<EntityDelivery> {
  // Local simulator: no bridge or no connected server, so the RCON log is the
  // destination. A configured bridge that fails is a delivery error instead.
  if (!BRIDGE_SECRET) {
    return {
      sent: false,
      count: commands.length,
      total: commands.length,
      mode: "local",
      error: "BRIDGE_SECRET is not configured",
      results: commands.map((command) => ({ command, sent: true })),
    };
  }
  if (!guildId) {
    return {
      sent: false,
      count: commands.length,
      total: commands.length,
      mode: "local",
      error: "no Discord server connected to this account",
      results: commands.map((command) => ({ command, sent: true })),
    };
  }
  const results: EntityCommandResult[] = [];
  for (const command of commands) {
    try {
      await callBridge(`/v1/guilds/${guildId}/console`, { method: "POST", body: { command }, timeout: 6000 });
      results.push({ command, sent: true });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      results.push({ command, sent: false, error });
      // A bridge that just went down fails every remaining call after its
      // timeout, so stop here and report the tail as undelivered.
      for (const rest of commands.slice(results.length)) results.push({ command: rest, sent: false });
      const count = results.filter((entry) => entry.sent).length;
      return { sent: false, count, total: commands.length, mode: "bridge", error, results };
    }
  }
  return { sent: true, count: commands.length, total: commands.length, mode: "bridge", results };
}

async function handleAction(a: Action, session?: Session | null): Promise<{ ok: boolean; message: string; state?: any; bridge?: any }> {
  // Entity actions reach a live game server, so prove access before changing anything.
  if (session?.role === "owner" && BRIDGE_SECRET && session.guildId && a.type.startsWith("entity")) {
    try {
      await assertGuildAccess(session, session.guildId);
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : "Could not verify that server." };
    }
  }
  // Retry needs the direct per-row delivery below, not performAction's queue.
  if (a.type === "entityDeleteRetry") {
    const summary = await retryPendingDeletes({ spawnId: a.spawnId ? String(a.spawnId) : undefined, guildId: session?.guildId });
    if (summary.error === "a delete retry is already running") {
      return { ok: false, message: "A delete retry is already running; try again in a moment." };
    }
    if (!summary.attempted && !summary.pending) return { ok: true, message: "No pending deletes to retry." };
    if (!summary.failed) {
      return {
        ok: true,
        message: `${summary.delivered} pending delete${summary.delivered === 1 ? "" : "s"} delivered${summary.pending ? `; ${summary.pending} more waiting for the next batch` : ""}.`,
      };
    }
    if (!summary.attempted) {
      return { ok: true, message: `No pending deletes were ready to retry; ${summary.pending} still pending.` };
    }
    return {
      ok: false,
      message: `${summary.delivered} of ${summary.attempted} pending deletes delivered; ${summary.pending} still pending${summary.error ? ` (${summary.error})` : ""}.`,
    };
  }
  pendingEntityCommands = [];
  pendingSpawnRemovals = [];
  const result = performAction(a, session);
  const removals = pendingSpawnRemovals;
  try {
    if (!result.ok || !pendingEntityCommands.length) return result;
    const commands = [...pendingEntityCommands];
    pendingEntityCommands = [];
    const dispatch = await deliverEntityCommands(session?.guildId, commands);
    (result as any).bridge = dispatch;
    if (!dispatch.sent) log("info", `Entity commands kept in the local RCON log: ${dispatch.error}`, true);
    if (!removals.length) return result;

    // Local simulator has no bridge to confirm, so every queued delete counts.
    // With a bridge, only the commands it accepted may hide their rows.
    const delivered = new Set(dispatch.results.filter((entry) => entry.sent).map((entry) => entry.command));
    const done = dispatch.mode === "local" ? removals : removals.filter(({ command }) => delivered.has(command));
    const pending = removals.filter(({ command }) => !delivered.has(command));
    if (done.length) {
      for (const { row } of done) {
        row.status = "removed";
        delete row.deletePending;
        delete row.deleteAttempts;
        delete row.deleteAutoAttempts;
        delete row.deleteManualAttempts;
        delete row.deleteError;
        delete row.deleteGuildId;
        delete row.deletePendingAt;
      }
      save();
      const single = done.length === 1 && a.type === "entitySpawnedDelete";
      result.message = single
        ? `${done[0].row.entity} removed from ${done[0].row.player}.`
        : `${done.length} spawned entit${done.length === 1 ? "y" : "ies"} removed${pending.length ? ` (${pending.length} still live)` : ""}.`;
      audit(
        "Admin",
        single ? "Entity removed" : "Spawned entities cleaned",
        single
          ? `${done[0].row.entity} · ${done[0].row.player}`
          : `${done.length}${pending.length ? ` of ${removals.length}` : ""}${a.playerId ? ` for ${findPlayer(String(a.playerId))?.gamertag ?? "one player"}` : ""}`,
      );
    }
    if (pending.length) {
      const pendingAt = Date.now();
      for (const { row } of pending) {
        row.deletePending = true;
        row.deleteManualAttempts = (row.deleteManualAttempts ?? 0) + 1;
        row.deleteError = dispatch.error ?? "delivery failed";
        row.deleteGuildId = session?.guildId ?? row.deleteGuildId;
        row.deletePendingAt = pendingAt;
      }
      save();
      result.ok = false;
      result.message = done.length
        ? `${done.length} of ${removals.length} deletes delivered; ${pending.length} still tracked as live (${dispatch.error}). Retrying automatically; use Retry to resend now.`
        : `Delete not delivered (${dispatch.error}). ${pending.length === 1 ? "That entity is" : `All ${pending.length} entities are`} still tracked as live; retrying automatically — use Retry to resend now.`;
    }
    return result;
  } finally {
    for (const { row } of removals) spawnRemovalsInFlight.delete(row.id);
    pendingEntityCommands = [];
    pendingSpawnRemovals = [];
  }
}

// ── entity presets ─────────────────────────────────────────────────────────

/** Stable identity for a build; timestamps, counters and ids are deliberately ignored. */
function buildFingerprint(build: any) {
  // A node sign ignores entity type and nodes, so they must not split duplicates.
  const sign = build.kind === "nodeSign";
  return JSON.stringify([
    build.kind,
    String(build.player ?? "").toLowerCase(),
    build.grid,
    build.x,
    build.y,
    build.z,
    sign ? "" : build.entityType,
    sign ? [] : [...(Array.isArray(build.nodes) ? build.nodes : [])].map(String).sort(),
    build.line1 ?? "",
    build.line2 ?? "",
    build.material ?? "",
    Boolean(build.camouflage),
  ]);
}

/** Groups, locations, builds and the Dial-a-Ride setup, portable between servers. */
function entityPresetPayload() {
  const strip = ({ id: _id, ...rest }: any) => rest;
  const seen = new Set<string>();
  // Older imports could create duplicates; never hand them back out in a preset.
  const builds = db.entities.builds.filter((build) => {
    const fingerprint = buildFingerprint(build);
    if (seen.has(fingerprint)) return false;
    seen.add(fingerprint);
    return true;
  });
  return {
    version: 1,
    exportedAt: Date.now(),
    respawnGroups: db.entities.respawnGroups.map(strip),
    locations: db.entities.locations.map(strip),
    builds: builds.map(strip),
    fleet: db.entities.fleet,
  };
}

/** Merges a preset by name, skipping unknown catalogs and duplicate names. */
function importEntityPreset(payload: any) {
  const names = entityNames();
  const imported = { respawnGroups: 0, locations: 0, builds: 0, fleet: false };
  const seenBuilds = new Set(db.entities.builds.map(buildFingerprint));

  for (const raw of Array.isArray(payload?.respawnGroups) ? payload.respawnGroups.slice(0, 30) : []) {
    const name = String(raw?.name ?? "").trim().slice(0, 48);
    const entity = String(raw?.entity ?? "");
    const player = String(raw?.player ?? "").trim().slice(0, 40);
    if (!name || !player || !names.has(entity)) continue;
    if (db.entities.respawnGroups.some((row) => row.name.toLowerCase() === name.toLowerCase())) continue;
    db.entities.respawnGroups.push({
      id: rid("rg"),
      name,
      entity,
      player,
      location: String(raw?.location ?? "").trim().slice(0, 60) || "—",
      intervalMin: clampInt(raw?.intervalMin, 5, 1440, 60),
      enabled: raw?.enabled !== false,
      lastRespawn: Date.now(),
      spawns: 0,
    });
    imported.respawnGroups += 1;
  }

  for (const raw of Array.isArray(payload?.locations) ? payload.locations.slice(0, 40) : []) {
    const name = String(raw?.name ?? "").trim().slice(0, 48);
    const player = String(raw?.player ?? "").trim().slice(0, 40);
    if (!name || !player) continue;
    if (db.entities.locations.some((row) => row.name.toLowerCase() === name.toLowerCase())) continue;
    const entity = String(raw?.entity ?? "").trim();
    db.entities.locations.push({
      id: rid("el"),
      name,
      entity: entity && names.has(entity) ? entity : "—",
      player,
      grid: String(raw?.grid ?? "").trim().slice(0, 60) || "—",
      x: clampInt(raw?.x, -4000, 4000, 0),
      y: clampInt(raw?.y, 0, 500, 0),
      z: clampInt(raw?.z, -4000, 4000, 0),
      at: Date.now(),
    });
    imported.locations += 1;
  }

  for (const raw of Array.isArray(payload?.builds) ? payload.builds.slice(0, 40) : []) {
    const kind = optionIn(raw?.kind, BUILD_KINDS, "");
    const player = String(raw?.player ?? "").trim().slice(0, 40);
    if (!kind || !player) continue;
    const line1 = kind === "nodeSign" ? String(raw?.line1 ?? "").trim().slice(0, 60) : undefined;
    if (kind === "nodeSign" && !line1) continue;
    const nodes = kind === "nodeSign"
      ? []
      : (Array.isArray(raw?.nodes) ? raw.nodes : [])
          .map(String)
          .filter((node) => (NODE_TYPES as readonly string[]).includes(node));
    const build = {
      id: rid("bd"),
      kind,
      player,
      grid: String(raw?.grid ?? "").trim().slice(0, 60) || "—",
      x: clampInt(raw?.x, -4000, 4000, 0),
      y: clampInt(raw?.y, 0, 500, 0),
      z: clampInt(raw?.z, -4000, 4000, 0),
      entityType: kind === "nodeSign" ? "" : optionIn(raw?.entityType, BOX_TYPES, "Ore Nodes"),
      nodes,
      ...(line1 ? { line1, line2: String(raw?.line2 ?? "").trim().slice(0, 60), material: optionIn(raw?.material, SIGN_MATERIALS, "Stone") } : {}),
      camouflage: Boolean(raw?.camouflage),
      // Imported builds stay dormant until the owner enables auto-respawn.
      autoRespawn: false,
      intervalMin: clampInt(raw?.intervalMin, 5, 1440, 60),
      lastBuilt: Date.now(),
      count: 0,
    };
    const fingerprint = buildFingerprint(build);
    if (seenBuilds.has(fingerprint)) continue;
    seenBuilds.add(fingerprint);
    db.entities.builds.push(build);
    imported.builds += 1;
  }

  if (payload?.fleet && typeof payload.fleet === "object") {
    const fleet = payload.fleet;
    const vehicle = String(fleet.vehicle ?? "");
    if (vehicleNames().has(vehicle)) {
      db.entities.fleet = {
        vehicle,
        minBattlepass: clampInt(fleet.minBattlepass, 0, 100, 0),
        vipBypass: Boolean(fleet.vipBypass),
        cooldownMin: clampInt(fleet.cooldownMin, 1, 1440, 15),
        prompt: String(fleet.prompt ?? db.entities.fleet.prompt).trim().slice(0, 300),
      };
      imported.fleet = true;
    }
  }

  db.entities.respawnGroups = db.entities.respawnGroups.slice(0, 30);
  db.entities.locations = db.entities.locations.slice(0, 40);
  db.entities.builds = db.entities.builds.slice(0, 40);
  return imported;
}

function runConsole(command: string) {
  const raw = command.trim();
  if (!raw) return "Empty command";
  const [cmd, ...parts] = raw.split(/\s+/);
  const rest = raw.slice(cmd.length).trim();
  const unquote = (s: string) => s.replace(/^"|"$/g, "");

  switch (cmd.toLowerCase()) {
    case "say": {
      log("cmd", `say "${rest}"`);
      log("info", `[chat] ${rest}`);
      return "Message broadcast to the server.";
    }
    case "playerlist":
    case "players": {
      const online = onlinePlayers();
      log("cmd", "playerlist");
      log("info", `${online.length} players: ${online.map((p) => p.gamertag).join(", ") || "none"}`);
      return `${online.length} players online.`;
    }
    case "server.save": {
      log("cmd", "server.save");
      log("info", `Save complete (${db.players.length} tracked players)`);
      save();
      return "Server saved.";
    }
    case "server.info": {
      log("cmd", "server.info");
      log("info", `${db.server.name} · ${db.server.map} · ${onlinePlayers().length}/${db.server.maxPlayers} · tick ${db.server.tick}`);
      return "Server info printed to the console.";
    }
    case "kick": {
      const t = db.players.find((p) => p.gamertag.toLowerCase() === unquote(rest).toLowerCase());
      if (!t) return "Player not found.";
      t.online = false;
      log("cmd", `kick "${t.gamertag}"`);
      audit("Console", "Player kicked", t.gamertag);
      return `${t.gamertag} kicked.`;
    }
    case "ban": {
      const name = unquote(rest.split(" ")[0] ?? "");
      const t = db.players.find((p) => p.gamertag.toLowerCase() === name.toLowerCase());
      if (!t) return "Player not found.";
      t.banned = true;
      t.online = false;
      log("cmd", `ban "${t.gamertag}"`);
      return `${t.gamertag} banned.`;
    }
    case "give": {
      const [name, item, qty] = rest.split(/\s+/);
      const t = db.players.find((p) => p.gamertag.toLowerCase() === unquote(name ?? "").toLowerCase());
      if (!t || !item) return "Usage: give <gamertag> <item> [qty]";
      const amount = Math.max(1, Math.trunc(Number(qty) || 1));
      log("cmd", `inventory.giveto "${t.gamertag}" "${item}" ${amount}`);
      return `Gave ${amount}x ${item} to ${t.gamertag}.`;
    }
    case "time": {
      if (parts[0] && /^\d{1,2}$/.test(parts[0])) {
        const time = Math.max(0, Math.min(23, Number(parts[0])));
        (db.server as any).time = time;
        log("cmd", `time ${time}`);
        return `World time set to ${String(time).padStart(2, "0")}:00.`;
      }
      log("info", `Server time ${new Date().toLocaleTimeString("en-GB")} · day ${Math.max(1, Math.round((Date.now() - db.server.wipedAt) / 86400000))}`);
      return "Time printed.";
    }
    case "weather": {
      const weather = rest || "Clear";
      (db.server as any).weather = weather;
      (db.server.modifiers as any).weather = weather;
      log("cmd", `weather ${weather}`);
      return `Weather set to ${weather}.`;
    }
    case "restart": {
      db.server.status = "online";
      db.server.uptimeStart = Date.now();
      log("cmd", `restart ${rest || "300"}`);
      audit("Console", "Server restart", rest || "300 second countdown");
      return "Restart scheduled.";
    }
    case "stop": {
      db.server.status = "offline";
      for (const player of db.players) player.online = false;
      log("warn", "Server stopped from console");
      return "Server stopped.";
    }
    case "start": {
      db.server.status = "online";
      db.server.uptimeStart = Date.now();
      log("info", "Server started from console");
      return "Server started.";
    }
    case "server.purge": {
      log("cmd", "server.purge");
      log("warn", "Placed entities purged from the server");
      audit("Console", "Server purge", "All placed entities");
      return "Server purge queued.";
    }
    case "banitem": {
      const item = rest.split(/\s+/)[0];
      if (!item) return "Usage: banitem <shortname>";
      const banned: string[] = (db.server as any).bannedItems ?? [];
      if (!banned.some((entry) => entry.toLowerCase() === item.toLowerCase())) banned.push(item);
      log("cmd", `banitem ${item}`);
      return `${item} banned.`;
    }
    case "unbanitem": {
      const item = rest.split(/\s+/)[0];
      if (!item) return "Usage: unbanitem <shortname>";
      (db.server as any).bannedItems = ((db.server as any).bannedItems ?? []).filter((entry: string) => entry.toLowerCase() !== item.toLowerCase());
      log("cmd", `unbanitem ${item}`);
      return `${item} unbanned.`;
    }
    case "help": {
      return "Commands: say, playerlist, server.save, server.info, kick, ban, give, time, weather, restart, stop, start, server.purge, banitem, unbanitem, help";
    }
    default: {
      log("warn", `Unknown command: ${cmd}`);
      return `Unknown command "${cmd}". Try help.`;
    }
  }
}

// ── HTTP ───────────────────────────────────────────────────────────────────
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".mp4": "video/mp4",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function json(res: any, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(body));
}

function readBody(req: any): Promise<any> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 8_000_000) return req.destroy();
      chunks.push(chunk);
    });
    req.on("end", () => {
      // Every route reads fields from an object, so null, arrays and bare values count as empty.
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        resolve(parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {});
      } catch {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
    req.on("close", () => resolve({}));
  });
}

/** Raw body for Stripe signatures: the exact bytes must be hashed, not re-serialised JSON. */
function readRawBody(req: any, limit = 1_000_000): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        req.destroy();
        reject(new Error("Body too large."));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function stripeSignatureValid(raw: Buffer, header: unknown, secret: string) {
  const pairs = String(header || "")
    .split(",")
    .map((part) => part.trim().split("="))
    .filter((pair) => pair.length === 2);
  const timestamp = pairs.find(([key]) => key === "t")?.[1] ?? "";
  const signatures = pairs.filter(([key]) => key === "v1").map(([, value]) => value);
  if (!/^\d+$/.test(timestamp) || !signatures.length) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return false;
  const expected = createHmac("sha256", secret).update(Buffer.concat([Buffer.from(`${timestamp}.`), raw])).digest("hex");
  return signatures.some((signature) => {
    const given = Buffer.from(signature);
    const wanted = Buffer.from(expected);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  });
}

function appendStripeParam(params: URLSearchParams, key: string, value: unknown) {
  if (value === undefined || value === null) return;
  if (Array.isArray(value)) {
    value.forEach((entry, index) => appendStripeParam(params, `${key}[${index}]`, entry));
    return;
  }
  if (typeof value === "object") {
    for (const [childKey, childValue] of Object.entries(value as Record<string, unknown>)) {
      appendStripeParam(params, `${key}[${childKey}]`, childValue);
    }
    return;
  }
  params.append(key, String(value));
}

async function stripeRequest<T = any>(pathname: string, { method = "POST", body, idempotencyKey }: { method?: string; body?: Record<string, unknown>; idempotencyKey?: string } = {}): Promise<T> {
  if (!STRIPE_SECRET_KEY) throw new Error("Stripe is not configured.");
  const params = body ? new URLSearchParams() : null;
  if (params && body) for (const [key, value] of Object.entries(body)) appendStripeParam(params, key, value);
  const headers: Record<string, string> = { authorization: `Bearer ${STRIPE_SECRET_KEY}`, accept: "application/json" };
  if (params) headers["content-type"] = "application/x-www-form-urlencoded";
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
  const res = await fetch(`${STRIPE_API_BASE}/${pathname.replace(/^\/+/, "")}`, {
    method,
    headers,
    body: params,
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(data?.error?.message || `Stripe responded ${res.status}.`);
  return data as T;
}

async function ensureStripeCustomer(account: Account) {
  if (account.stripeCustomerId) return account.stripeCustomerId;
  const customer = await stripeRequest<any>("customers", {
    body: {
      email: account.email || undefined,
      name: account.name,
      metadata: { accountId: account.id, kobaId: account.kobaId || "" },
    },
    idempotencyKey: `koba-customer-${account.id}`,
  });
  if (!customer?.id) throw new Error("Stripe did not return a customer.");
  account.stripeCustomerId = String(customer.id);
  save();
  return account.stripeCustomerId;
}

function stripeTierForPrice(priceId: unknown): BillingTier | null {
  const id = String(priceId || "");
  if (!id) return null;
  for (const [tier, prices] of Object.entries(STRIPE_PRICES) as [BillingTier, Record<BillingInterval, string>][]) {
    if (Object.values(prices).includes(id)) return tier;
  }
  return null;
}

/** The tier is whichever item carries a plan price: Stripe's item order is not ours to rely on. */
function stripeTierForItems(items: unknown): BillingTier | null {
  if (!Array.isArray(items)) return null;
  for (const item of items) {
    const tier = stripeTierForPrice(item?.price?.id);
    if (tier) return tier;
  }
  return null;
}

/** Mirrors Stripe's subscription state onto the account; KOBAbot polls it through the guild-plan endpoint. */
function applyStripeSubscription(account: Account, subscription: any, fallbackTier: BillingTier | null = null) {
  const status = String(subscription?.status || "").toLowerCase();
  const items: any[] = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
  const tier = stripeTierForItems(items) ?? billingTier(subscription?.metadata?.tier) ?? fallbackTier ?? account.plan ?? "pro";
  // A seat item can outlive the plan period, so the latest item wins over item 0.
  const periodEnd =
    Number(subscription?.current_period_end) ||
    items.reduce((latest: number, item: any) => Math.max(latest, Number(item?.current_period_end) || 0), 0);
  // An incomplete subscription is not paid yet, and paused/unpaid/canceled
  // subscriptions are not entitled either. past_due keeps access during Stripe's
  // dunning window, matching the existing account status model.
  const entitled = ["active", "trialing", "past_due"].includes(status);
  if (subscription?.id) account.stripeSubscriptionId = String(subscription.id);
  if (subscription?.customer) account.stripeCustomerId = String(subscription.customer);
  account.planStatus = status as Account["planStatus"];
  account.planExpiresAt = entitled && periodEnd ? periodEnd * 1000 : null;
  account.plan = entitled ? tier : "basic";
  account.planTrial = status === "trialing";
  // Extra servers are read from the subscription itself, so a seat removed or
  // refunded in Stripe (or the billing portal) disappears here on the next event.
  const seatIds = seatPriceIds();
  const itemSeats = seatIds.length
    ? (Array.isArray(subscription?.items?.data) ? subscription.items.data : []).reduce((total: number, item: any) => {
        if (!seatIds.includes(String(item?.price?.id || ""))) return total;
        const quantity = Math.trunc(Number(item?.quantity) || 0);
        return total + (quantity > 0 ? quantity : 0);
      }, 0)
    : 0;
  account.extraServers = entitled ? Math.min(MAX_EXTRA_SERVERS, itemSeats) : 0;
  account.planInterval = intervalForSubscription(subscription);
  keepLifetimeFloor(account);
  save();
}

const TIER_RANK: Record<string, number> = { basic: 0, pro: 1, max: 2 };
/** A lifetime plan is a floor: a subscription can lift the account above it, never drop it below. */
function keepLifetimeFloor(account: Account) {
  const lifetime = account.planLifetime;
  if (!lifetime) return;
  if ((TIER_RANK[account.plan ?? "basic"] ?? 0) <= TIER_RANK[lifetime]) {
    // A subscription that has ended is forgotten here, so the lifetime's "active" status is never mistaken for it.
    if (!activeSubscription(account)) account.stripeSubscriptionId = undefined;
    account.plan = lifetime;
    account.planStatus = "active";
    account.planExpiresAt = null;
    account.planTrial = false;
  }
}

/** Grants a paid founder lifetime checkout. Safe to run twice for the same payment. */
function grantLifetime(account: Account, tier: BillingTier, paymentIntent: string) {
  if (!account.planLifetime && db.accounts.filter((entry) => entry.planLifetime && entry.id !== account.id).length >= FOUNDER_SLOTS) {
    // Paid after the last slot sold. The customer keeps what they paid for; staff decide whether to refund.
    account.founderOverLimit = true;
    console.error(`Founder lifetime paid over the ${FOUNDER_SLOTS}-slot limit by account ${account.id}; review it in the staff dashboard.`);
  }
  account.planLifetime = TIER_RANK[tier] >= TIER_RANK[account.planLifetime ?? "basic"] ? tier : account.planLifetime;
  if (paymentIntent) account.lifetimePaymentIntent = paymentIntent;
  account.founder = true;
  account.founderAt = account.founderAt ?? Date.now();
  db.founderHolds = founderHolds().filter((hold) => hold.accountId !== account.id);
  keepLifetimeFloor(account);
  save();
}

/** A refunded lifetime payment takes the plan and the founder perks back. */
function revokeLifetime(account: Account) {
  account.planLifetime = null;
  account.founder = false;
  if (!activeSubscription(account)) {
    account.plan = "basic";
    account.planExpiresAt = null;
    account.planStatus = "canceled";
  }
  save();
}

// ── chargebacks ───────────────────────────────────────────────────────────
// A disputed payment is a strong signal the account is not legitimate, and the
// bot is that account's own moderation surface. The block is reversible: a won
// dispute (or reinstated funds) removes only the entries that dispute added,
// never a block staff placed by hand.
const DISPUTE_BLOCK_BY = "Stripe dispute";

const blacklistFor = (kind: "guild" | "user") => (kind === "guild" ? db.blacklist.guilds : db.blacklist.users);
/** A temporary block stops applying once it expires; the entry stays until the hourly clean-up. */
const blockActive = (entry: BlacklistEntry) => !entry.expiresAt || entry.expiresAt > Date.now();
function pruneExpiredBlocks() {
  let removed = 0;
  for (const list of [db.blacklist.guilds, db.blacklist.users]) {
    for (let index = list.length - 1; index >= 0; index -= 1) {
      if (blockActive(list[index])) continue;
      list.splice(index, 1);
      removed += 1;
    }
  }
  if (removed) save();
  return removed;
}

function blockDisputeTargets(account: Account, dispute: any) {
  const disputeId = String(dispute?.id ?? "").trim();
  if (!disputeId) return 0;
  const reason = `Chargeback ${disputeId}${dispute?.reason ? ` · ${String(dispute.reason).slice(0, 80)}` : ""}`.slice(0, 200);
  const targets: { kind: "guild" | "user"; id: string }[] = [];
  if (account.discordId) targets.push({ kind: "user", id: String(account.discordId) });
  for (const guildId of account.guildIds ?? []) targets.push({ kind: "guild", id: String(guildId) });
  let added = 0;
  for (const target of targets) {
    if (!SNOWFLAKE.test(target.id)) continue;
    const list = blacklistFor(target.kind);
    const existing = list.find((entry) => entry.id === target.id);
    if (existing) {
      // A staff block stays a staff block. A second dispute is remembered so
      // winning one chargeback cannot lift the other.
      if (existing.source === "stripe" && existing.ref && !existing.ref.split(",").includes(disputeId)) {
        existing.ref = `${existing.ref},${disputeId}`.slice(0, 400);
      }
      continue;
    }
    list.unshift({ id: target.id, reason, at: Date.now(), by: DISPUTE_BLOCK_BY, source: "stripe", ref: disputeId });
    added += 1;
  }
  return added;
}

/** A chargeback is money leaving the account, so it belongs in the billing log too. */
function logDispute(account: Account, dispute: any, event: any, status: "blocked" | "released") {
  const amount = Number(dispute?.amount);
  logBillingChange({
    accountId: account.id,
    email: account.email,
    op: "dispute",
    quantity: 1,
    interval: "month",
    target: 0,
    proratedAt: Math.floor(Number(event?.created) || Date.now() / 1000),
    amountDue: Number.isFinite(amount) ? amount : null,
    currency: String(dispute?.currency || "usd"),
    status,
    // One line per dispute per outcome, however often Stripe retries.
    sourceId: `dispute:${String(dispute?.id ?? "")}:${status}`,
    invoiceId: null,
    settledAmount: null,
    settledCurrency: null,
  });
}

/** The plan is revoked for as long as any dispute on the account is unresolved. */
function revokePlanForChargeback(account: Account, dispute: any) {
  const disputeId = String(dispute?.id ?? "").trim();
  if (!disputeId) return;
  const ids = new Set(account.chargebackDisputes ?? []);
  ids.add(disputeId);
  account.chargebackDisputes = [...ids].slice(-20);
}

function restorePlanAfterChargeback(account: Account, dispute: any) {
  const disputeId = String(dispute?.id ?? "").trim();
  if (!disputeId || !account.chargebackDisputes?.length) return;
  account.chargebackDisputes = account.chargebackDisputes.filter((value) => value !== disputeId);
}

function releaseDisputeBlock(dispute: any) {
  const disputeId = String(dispute?.id ?? "").trim();
  if (!disputeId) return 0;
  let removed = 0;
  for (const list of [db.blacklist.guilds, db.blacklist.users]) {
    for (let index = list.length - 1; index >= 0; index -= 1) {
      const entry = list[index];
      if (entry.source !== "stripe" || !entry.ref) continue;
      const refs = entry.ref.split(",").map((value) => value.trim()).filter(Boolean);
      if (!refs.includes(disputeId)) continue;
      const remaining = refs.filter((value) => value !== disputeId);
      if (remaining.length) {
        entry.ref = remaining.join(",");
        continue;
      }
      list.splice(index, 1);
      removed += 1;
    }
  }
  return removed;
}

/** Disputes name a charge, not a customer, so the charge is read when the account is needed. */
async function accountForDispute(dispute: any) {
  const customer = String(dispute?.customer ?? "");
  if (customer) {
    const direct = db.accounts.find((entry) => entry.stripeCustomerId === customer);
    if (direct) return direct;
  }
  const chargeId = String(dispute?.charge ?? "");
  if (!chargeId) return null;
  // A failed lookup is thrown on purpose: the webhook then answers 5xx and
  // Stripe retries, instead of the chargeback being silently ignored.
  const charge = await stripeRequest<any>(`charges/${encodeURIComponent(chargeId)}`, { method: "GET" });
  const chargeCustomer = String(charge?.customer ?? "");
  return db.accounts.find((entry) => entry.stripeCustomerId && entry.stripeCustomerId === chargeCustomer) ?? null;
}

async function handleStripeEvent(event: any) {
  const object = event?.data?.object;
  if (!object) return;
  if (String(event?.type || "").startsWith("charge.dispute.")) {
    const dispute = object;
    const disputeId = String(dispute?.id ?? "").trim();
    if (!disputeId) return;
    const type = String(event.type);
    // Won and prevented mean the money is ours. A warning inquiry and a refund
    // close without a chargeback, so they must lift a block too rather than
    // leave a paying customer blocked on a `closed` event.
    const resolvedInOurFavor = ["won", "prevented", "warning_closed", "charge_refunded"].includes(String(dispute?.status ?? ""));
    // `updated` can carry the final status too when Stripe sends no `closed`.
    const fundsReturned =
      type === "charge.dispute.funds_reinstated" ||
      (["charge.dispute.closed", "charge.dispute.updated"].includes(type) && resolvedInOurFavor);
    if (fundsReturned) {
      const released = await accountForDispute(dispute).catch(() => null);
      if (released) restorePlanAfterChargeback(released, dispute);
      // A won dispute on the lifetime payment gives the lifetime back.
      if (released?.lifetimeDisputed && String(dispute?.payment_intent || "") === released.lifetimePaymentIntent) {
        grantLifetime(released, released.lifetimeDisputed, released.lifetimePaymentIntent);
        released.lifetimeDisputed = undefined;
      }
      if (!releaseDisputeBlock(dispute)) {
        if (released) save();
        return;
      }
      // The release itself must not fail because Stripe is briefly unreachable.
      if (released) logDispute(released, dispute, event, "released");
      save();
      return;
    }
    // A bank inquiry (`warning_*`) is not a chargeback: no money has moved, so
    // it must not block the payer, revoke the plan or write a chargeback line.
    // A `warning_closed` never reaches here: it is resolved above.
    if (String(dispute?.status ?? "").startsWith("warning_")) return;
    // A closed-but-lost dispute still blocks: this also covers a `created`
    // webhook that never arrived.
    if (!["charge.dispute.created", "charge.dispute.updated", "charge.dispute.funds_withdrawn", "charge.dispute.closed"].includes(type)) return;
    const account = await accountForDispute(dispute);
    if (!account) {
      console.error(`No account matched dispute ${disputeId}; nothing was blocked.`);
      return;
    }
    blockDisputeTargets(account, dispute);
    revokePlanForChargeback(account, dispute);
    // A chargeback on the lifetime payment takes the lifetime away for good unless the dispute is won,
    // so paying again for something else (which lifts other chargeback holds) cannot bring it back.
    if (account.planLifetime && String(dispute?.payment_intent || "") === account.lifetimePaymentIntent) {
      account.lifetimeDisputed = account.planLifetime;
      revokeLifetime(account);
    }
    logDispute(account, dispute, event, "blocked");
    save();
    return;
  }
  if ((event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") && object.metadata?.lifetime === "1") {
    // Only this session's own hold is released; a newer checkout by the same owner keeps its slot.
    db.founderHolds = founderHolds().filter((hold) => hold.key !== String(object.id || ""));
    save();
    return;
  }
  if (event.type === "charge.refunded") {
    // Only a full refund of a founder lifetime payment takes the plan back; partial refunds are goodwill.
    const intent = String(object.payment_intent || "");
    const account = intent ? db.accounts.find((entry) => entry.lifetimePaymentIntent === intent) : undefined;
    if (account && object.refunded === true) {
      revokeLifetime(account);
      logBillingChange({
        accountId: account.id,
        email: account.email,
        op: "cancel",
        quantity: 1,
        interval: "lifetime",
        target: 0,
        proratedAt: Math.floor(Date.now() / 1000),
        amountDue: -Math.abs(Number(object.amount_refunded) || 0),
        currency: String(object.currency || "usd"),
        status: "refunded",
        sourceId: object.id ? `refund:${object.id}` : undefined,
        invoiceId: null,
        settledAmount: null,
        settledCurrency: null,
      });
    }
    return;
  }
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    const account =
      db.accounts.find((entry) => entry.id === String(object.client_reference_id || object.metadata?.accountId || "")) ??
      db.accounts.find((entry) => entry.stripeCustomerId && entry.stripeCustomerId === String(object.customer || ""));
    if (!account) return;
    const tier = billingTier(object.metadata?.tier);
    // A completed session is a plan purchase (or an upgrade). Log the amount Stripe
    // actually charged, not the price list, so refunds and coupons stay visible.
    if (object.payment_status !== "unpaid") {
      const total = Number(object.amount_total);
      logBillingChange({
        accountId: account.id,
        email: account.email,
        op: "plan",
        quantity: 1,
        interval: object.metadata?.lifetime === "1" ? "lifetime" : billingInterval(object.metadata?.interval),
        target: Math.max(0, Number(account.extraServers) || 0),
        proratedAt: Math.floor(Number(object.created) || Date.now() / 1000),
        amountDue: Number.isFinite(total) ? total : null,
        currency: String(object.currency || "usd"),
        status: String(object.payment_status || object.status || "paid"),
        plan: tier ?? undefined,
        sourceId: object.id ? `checkout:${object.id}` : undefined,
        invoiceId: object.invoice ? String(object.invoice) : null,
        settledAmount: Number.isFinite(total) ? total : null,
        settledCurrency: String(object.currency || "usd"),
      });
    }
    if (object.customer) account.stripeCustomerId = String(object.customer);
    // Paying again is the recovery path: a fresh paid checkout lifts the
    // chargeback hold without waiting for the dispute to close.
    if (String(object.payment_status || "") === "paid" && planRevoked(account)) {
      account.chargebackDisputes = [];
      save();
    }
    if (object.metadata?.lifetime === "1") {
      // A one-time founder payment. Async methods complete later, so only a paid session grants it.
      if (tier && String(object.payment_status || "") === "paid") grantLifetime(account, tier, String(object.payment_intent || ""));
      else {
        // A bank payment settles later: keep the slot until it succeeds or fails.
        for (const hold of founderHolds()) if (hold.key === String(object.id || "")) hold.until = Date.now() + ASYNC_PAYMENT_HOLD_MS;
        save();
      }
      return;
    }
    if (object.subscription) account.stripeSubscriptionId = String(object.subscription);
    if (object.subscription) {
      try {
        const subscription = await stripeRequest<any>(`subscriptions/${encodeURIComponent(String(object.subscription))}`, { method: "GET" });
        applyStripeSubscription(account, subscription, tier);
        return;
      } catch {
        // The checkout is already paid. Keep the plan and let subscription.updated reconcile it later.
      }
    }
    if (tier) {
      account.plan = tier;
      account.planStatus = "active";
      account.planTrial = false;
      save();
    }
    return;
  }
  if (["customer.subscription.created", "customer.subscription.updated", "customer.subscription.deleted", "customer.subscription.paused", "customer.subscription.resumed"].includes(event.type)) {
    const subscription = object;
    const account =
      db.accounts.find((entry) => entry.stripeSubscriptionId && entry.stripeSubscriptionId === String(subscription.id || "")) ??
      db.accounts.find((entry) => entry.id === String(subscription.metadata?.accountId || "")) ??
      db.accounts.find((entry) => entry.stripeCustomerId && entry.stripeCustomerId === String(subscription.customer || ""));
    if (!account) return;
    // A late event for an old subscription must not cancel the current one.
    const other = account.stripeSubscriptionId && account.stripeSubscriptionId !== String(subscription.id || "");
    if (other && activeSubscription(account) && !["active", "trialing", "past_due"].includes(String(subscription.status || "").toLowerCase())) return;
    const beforeStatus = String(account.planStatus || "");
    applyStripeSubscription(account, subscription);
    const afterStatus = String(account.planStatus || "");
    const entitled = ["active", "trialing", "past_due"].includes(afterStatus);
    const endsAt = Number(subscription?.cancel_at) || Number(subscription?.current_period_end) || 0;
    // Cancelling in Stripe leaves the subscription alive until the period ends,
    // so record the date now instead of waiting weeks for `deleted`.
    if (subscription?.cancel_at_period_end && entitled && endsAt) {
      logBillingChange({
        accountId: account.id,
        email: account.email,
        op: "cancel",
        quantity: 1,
        interval: intervalForSubscription(subscription),
        target: 0,
        proratedAt: Math.floor(endsAt),
        amountDue: null,
        currency: "usd",
        status: "scheduled",
        plan: billingTier(subscription?.metadata?.tier) ?? (account.plan === "max" ? "max" : "pro"),
        sourceId: `sub-end-scheduled:${String(subscription.id || "")}:${endsAt}`,
        invoiceId: null,
        settledAmount: null,
        settledCurrency: null,
        endsAt: Math.floor(endsAt),
      });
    }
    // An undone cancellation must not leave a "plan ends" line that never happens,
    // but a normal renewal has nothing to undo — only answer a real schedule.
    const subId = String(subscription?.id || "");
    const scheduled = db.billingChanges.find(
      (row) => String(row.sourceId || "").startsWith(`sub-end-scheduled:${subId}:`) && row.status === "scheduled",
    );
    const alreadyResumed = Boolean(
      scheduled && db.billingChanges.some((row) => row.status === "resumed" && row.at > scheduled.at && String(row.sourceId || "").startsWith(`sub-end-resumed:${subId}:`)),
    );
    if (!subscription?.cancel_at_period_end && entitled && scheduled && !alreadyResumed) {
      logBillingChange({
        accountId: account.id,
        email: account.email,
        op: "cancel",
        quantity: 1,
        interval: intervalForSubscription(subscription),
        target: 0,
        proratedAt: Math.floor(Date.now() / 1000),
        amountDue: null,
        currency: "usd",
        status: "resumed",
        plan: billingTier(subscription?.metadata?.tier) ?? (account.plan === "max" ? "max" : "pro"),
        sourceId: `sub-end-resumed:${subId}:${scheduled.endsAt ?? endsAt ?? ""}`,
        invoiceId: null,
        settledAmount: null,
        settledCurrency: null,
      });
    }
    // Losing access is worth a line, including a checkout that expired or lapsed
    // unpaid and never granted anything — that is what support gets asked about.
    // Stripe resends `updated` constantly, so only a change of terminal state writes.
    if (["canceled", "unpaid", "incomplete_expired"].includes(afterStatus) && beforeStatus !== afterStatus) {
      const tier = billingTier(subscription?.metadata?.tier) ?? (account.plan === "max" ? "max" : "pro");
      logBillingChange({
        accountId: account.id,
        email: account.email,
        op: "cancel",
        quantity: 1,
        interval: intervalForSubscription(subscription),
        target: 0,
        proratedAt: Math.floor(Number(event.created) || Date.now() / 1000),
        amountDue: null,
        currency: "usd",
        status: String(account.planStatus || "canceled"),
        plan: tier,
        // One line per subscription per cancellation event, however often Stripe retries.
        sourceId: `sub-end:${String(subscription.id || "")}:${afterStatus}`,
        invoiceId: null,
        settledAmount: null,
        settledCurrency: null,
      });
    }
  }
}

function serveFile(res: any, filePath: string, cache = "no-cache", head = false, status = 200, rangeHeader?: string) {
  try {
    const data = readFileSync(filePath);
    const ext = extname(filePath);
    const total = data.length;
    // App shell files must never pin an older UI after an update.
    const cacheControl = [".html", ".js", ".css"].includes(ext) ? "no-store" : cache;
    const headers: Record<string, string | number> = {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
    };
    let start = 0;
    let end = total - 1;
    let responseStatus = status;
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader ?? "");
    if (match) {
      const from = match[1] === "" ? null : Number(match[1]);
      const to = match[2] === "" ? null : Number(match[2]);
      if (from === null) {
        const suffix = Math.min(to ?? 0, total);
        start = Math.max(0, total - suffix);
      } else {
        start = from;
        end = to === null ? total - 1 : Math.min(to, total - 1);
      }
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || end < start) {
        res.writeHead(416, { "Content-Range": `bytes */${total}`, "Accept-Ranges": "bytes" });
        return res.end();
      }
      responseStatus = 206;
      headers["Content-Range"] = `bytes ${start}-${end}/${total}`;
    }
    headers["Content-Length"] = String(end - start + 1);
    res.writeHead(responseStatus, headers);
    res.end(head ? undefined : data.subarray(start, end + 1));
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }
}

const HTML_ALIASES: Record<string, string> = {
  "/landing.html": "/business",
  "/business.html": "/business",
  "/index.html": "/business/app",
  "/kit-builder.html": "/",
  "/coc.html": "/coc",
  "/terms.html": "/terms",
  "/privacy.html": "/privacy",
  "/skins.html": "/",
  "/parser-generator.html": "/",
  "/rce-rgb-text.html": "/",
  "/rce-random-seed-generator.html": "/",
  "/rce-terrain-editor.html": "/",
  "/colour-picker.html": "/",
  "/kit-management.html": "/",
  "/server-reference.html": "/",
};

/** Serve the public-page shell with metadata and server-rendered content. */
function servePublicPage(req: any, res: any, record?: PublicPageRecord | null) {
  if (!record?.published) {
    return serveFile(res, join(PUBLIC, "server.html"), "no-store", req.method === "HEAD", 404);
  }

  const page = record.published;
  const origin = requestOrigin(req);
  const canonical = `${origin}/${encodeURIComponent(page.slug)}`;
  const title = `${page.name} · KOBA`;
  const description = (page.about || `Live players, marketplace, clans and shop for ${page.name} on Rust Console.`)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  const image = page.banner || page.avatar || "";
  const imageUrl = image ? `${origin}${image}` : "";
  const tags = [
    `<link rel="canonical" href="${esc(canonical)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="KOBA" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${esc(canonical)}" />`,
    imageUrl ? `<meta property="og:image" content="${esc(imageUrl)}" />` : "",
    imageUrl ? `<meta property="og:image:alt" content="${esc(page.name)}" />` : "",
    `<meta name="twitter:card" content="${imageUrl ? "summary_large_image" : "summary"}" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    imageUrl ? `<meta name="twitter:image" content="${esc(imageUrl)}" />` : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  const html = readFileSync(join(PUBLIC, "server.html"), "utf8")
    .replace("<title>Server page · KOBA</title>", () => `<title>${esc(title)}</title>`)
    .replace(
      '<meta name="description" content="A Rust Console server page powered by KOBA." />',
      () => `<meta name="description" content="${esc(description)}" />\n    ${tags}`,
    )
    .replace(/<!-- PUBLIC_PAGE_CONTENT_START -->[\s\S]*?<!-- PUBLIC_PAGE_CONTENT_END -->/, () => pageMarkup(publicPagePayload(record)));

  res.writeHead(200, {
    "Content-Type": MIME[".html"],
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(req.method === "HEAD" ? undefined : html);
}

// ── Resend inbound alias forwarding ───────────────────────────────────────
function emailEnvNumber(name: string, fallback: number) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

const EMAIL_FORWARD_DEDUPE_MS = 24 * 60 * 60_000;
const EMAIL_FORWARD_MAX_ENTRIES = 2_000;
const EMAIL_FORWARD_MAX_ALIASES = 10;
const EMAIL_DEAD_LETTER_LIMIT = 100;
const EMAIL_SENDER_WINDOW_MS = 10 * 60_000;
const EMAIL_SENDER_LIMIT = Math.min(100, Math.max(1, emailEnvNumber("KOBA_EMAIL_SENDER_LIMIT", 20)));
const EMAIL_ALERT_COOLDOWN_MS = Math.max(0, emailEnvNumber("KOBA_EMAIL_ALERT_COOLDOWN_SECONDS", 900)) * 1000;
const EMAIL_SENDER_MAX_ENTRIES = 2_000;
const emailAlertCooldowns = new Map<string, number>();

function recentlyForwarded(key: string) {
  const at = Number(db.emailForwards?.[key] ?? 0);
  return at > 0 && Date.now() - at < EMAIL_FORWARD_DEDUPE_MS;
}

function rememberForwarded(key: string) {
  const now = Date.now();
  if (!db.emailForwards) db.emailForwards = {};
  db.emailForwards[key] = now;
  const cutoff = now - EMAIL_FORWARD_DEDUPE_MS;
  for (const [entry, at] of Object.entries(db.emailForwards)) {
    if (Number(at) < cutoff) delete db.emailForwards[entry];
  }
  const entries = Object.entries(db.emailForwards);
  if (entries.length > EMAIL_FORWARD_MAX_ENTRIES) {
    entries.sort((a, b) => Number(a[1]) - Number(b[1]));
    for (const [entry] of entries.slice(0, entries.length - EMAIL_FORWARD_MAX_ENTRIES)) delete db.emailForwards[entry];
  }
  save();
}

function senderWithinLimit(sender: string) {
  const now = Date.now();
  if (!db.emailSenderHits) db.emailSenderHits = {};
  const recent = (db.emailSenderHits[sender] ?? []).filter((at) => Number.isFinite(at) && now - at < EMAIL_SENDER_WINDOW_MS);
  if (recent.length >= EMAIL_SENDER_LIMIT) {
    db.emailSenderHits[sender] = recent;
    save();
    return false;
  }
  recent.push(now);
  db.emailSenderHits[sender] = recent;
  const entries = Object.entries(db.emailSenderHits);
  if (entries.length > EMAIL_SENDER_MAX_ENTRIES) {
    entries.sort((a, b) => Number(b[1].at(-1) ?? 0) - Number(a[1].at(-1) ?? 0));
    for (const [key] of entries.slice(EMAIL_SENDER_MAX_ENTRIES)) delete db.emailSenderHits[key];
  }
  save();
  return true;
}

function emailDeadLetterList() {
  return [...(db.emailDeadLetters ?? [])].slice(-50).reverse();
}

function csvCell(value: unknown) {
  let text = String(value ?? "");
  // Keep spreadsheet apps from treating untrusted fields as formulas.
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function csvDate(value: unknown) {
  const date = new Date(Number(value));
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

let webhookLogCache: { at: number; data: any } | null = null;

async function resendWebhookLog() {
  if (webhookLogCache && Date.now() - webhookLogCache.at < 60_000) return webhookLogCache.data;
  let webhookId = RESEND_WEBHOOK_ID;
  if (!webhookId) {
    const list = await resendRequest("/webhooks?limit=100");
    const rows = Array.isArray(list?.data) ? list.data : [];
    webhookId = String(rows.find((row: any) => String(row?.endpoint ?? "").endsWith("/api/email/inbound"))?.id ?? "");
  }
  if (!webhookId) throw new Error("Resend webhook not found.");
  const log = await resendRequest(`/webhooks/${encodeURIComponent(webhookId)}/events?limit=20`);
  const events = (Array.isArray(log?.data) ? log.data : []).map((event: any) => ({
    id: String(event?.id ?? ""),
    type: String(event?.type ?? ""),
    status: String(event?.status ?? "unknown"),
    createdAt: String(event?.created_at ?? ""),
  }));
  const data = { events, failed: events.filter((event: any) => event.status === "failed").length, webhookId };
  webhookLogCache = { at: Date.now(), data };
  return data;
}

function aliasesFor(data: any) {
  const recipients = [data?.to, data?.cc, data?.bcc].flatMap((value: any) =>
    Array.isArray(value) ? value : value ? [value] : [],
  );
  const aliases = new Set<string>();
  for (const recipient of recipients) {
    const address = normalizeEmailAddress(recipient);
    const target = routeEmail(address);
    if (target && target !== address) aliases.add(address);
  }
  return [...aliases].sort();
}

function recordEmailDeadLetter(data: any, reason: string, alias = "", target = "") {
  const recipients = Array.isArray(data?.to) ? data.to : data?.to ? [data.to] : [];
  const entry: EmailDeadLetter = {
    id: randomUUID(),
    emailId: String(data?.email_id ?? ""),
    from: normalizeEmailAddress(data?.from),
    to: recipients.map(normalizeEmailAddress).filter(Boolean),
    alias,
    target,
    subject: String(data?.subject ?? "").slice(0, 200),
    reason: String(reason || "unknown error").slice(0, 300),
    at: Date.now(),
  };
  if (!db.emailDeadLetters) db.emailDeadLetters = [];
  const existing = entry.emailId ? db.emailDeadLetters.find((item) => item.emailId === entry.emailId) : undefined;
  if (existing) {
    existing.reason = entry.reason;
    existing.at = entry.at;
    if (entry.alias) existing.alias = entry.alias;
    if (entry.target) existing.target = entry.target;
  } else {
    db.emailDeadLetters.push(entry);
    if (db.emailDeadLetters.length > EMAIL_DEAD_LETTER_LIMIT) {
      db.emailDeadLetters.splice(0, db.emailDeadLetters.length - EMAIL_DEAD_LETTER_LIMIT);
    }
  }
  save();
  void alertEmailDeadLetter(existing ?? entry);
}

async function alertEmailDeadLetter(entry: EmailDeadLetter) {
  const webhook = String(process.env.KOBA_ALERT_WEBHOOK || "").trim();
  if (!webhook) return;
  const key = entry.alias || entry.target || entry.emailId || "unknown";
  const now = Date.now();
  if (now - (emailAlertCooldowns.get(key) ?? 0) < EMAIL_ALERT_COOLDOWN_MS) return;
  emailAlertCooldowns.set(key, now);
  const text = `KOBA email forwarding failed (${entry.reason}) for ${entry.alias || entry.target || "an alias"}. ${db.emailDeadLetters?.length ?? 0} dead letter(s) waiting.`;
  if (emailAlertCooldowns.size > 2_000) {
    for (const [key, at] of emailAlertCooldowns) {
      if (now - at > EMAIL_ALERT_COOLDOWN_MS * 2) emailAlertCooldowns.delete(key);
    }
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(webhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: text, text }),
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) return;
    } catch (err) {
      if (attempt === 2) console.error("Email failure alert could not be delivered:", err instanceof Error ? err.message : err);
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 100 * (attempt + 1)));
  }
  console.error("Email failure alert exhausted its retries.");
}

// ── Step-up challenge ─────────────────────────────────────────────────────
// A paid change asks for a code sent to the account's own address, so a
// hijacked session alone cannot add billable servers. The code is stored as a
// hash, works once and expires in ten minutes.
const STEPUP_TTL_MS = 10 * 60_000;
const STEPUP_MAX_TRIES = 3;
const STEPUP_RESEND_MS = 60_000;
const STEPUP_FROM = "KOBA Billing <billing@koba.games>";
// One pending code per account: a hash, an expiry, wrong tries and when it went out.
const stepUpCodes = new Map<string, { hash: string; expiresAt: number; tries: number; sentAt: number }>();

const stepUpEnabled = () => Boolean(RESEND_API_KEY);

function stepUpHash(accountId: string, code: string) {
  return createHash("sha256").update(`${accountId}:${code}:${BOT_API_SECRET || "koba-step-up"}`).digest("hex");
}

function maskEmail(address: string) {
  const [name, domain] = String(address || "").split("@");
  if (!name || !domain) return "your email";
  return `${name.slice(0, 1)}***@${domain}`;
}

async function sendStepUpCode(account: Account) {
  const now = Date.now();
  for (const [id, record] of stepUpCodes) {
    if (record.expiresAt <= now) stepUpCodes.delete(id);
  }
  const previous = stepUpCodes.get(account.id);
  // While a fresh code is in the inbox, sending another only confuses things.
  if (previous && now - previous.sentAt < STEPUP_RESEND_MS) {
    return { ok: false as const, status: 429, code: "stepup_cooldown", error: "A code was just sent — check your inbox." };
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await resendRequest("/emails", {
    method: "POST",
    body: {
      from: STEPUP_FROM,
      to: [account.email],
      subject: `KOBA confirmation code ${code}`,
      text: `Confirm your KOBA billing change with this code: ${code}\n\nIt expires in 10 minutes and works once. If you did not ask for a billing change, ignore this email — nothing changes without the code.`,
    },
  });
  stepUpCodes.set(account.id, {
    hash: stepUpHash(account.id, code),
    expiresAt: now + STEPUP_TTL_MS,
    tries: 0,
    sentAt: now,
  });
  return { ok: true as const };
}

function consumeStepUpCode(accountId: string, raw: string) {
  const record = stepUpCodes.get(accountId);
  if (!record || record.expiresAt <= Date.now()) {
    return { ok: false as const, code: "stepup_expired", error: "That code expired. Request a new one." };
  }
  // Out of tries: drop the code so a new one can be sent straight away.
  if (record.tries >= STEPUP_MAX_TRIES) {
    stepUpCodes.delete(accountId);
    return { ok: false as const, code: "stepup_expired", error: "Too many wrong codes. Request a new one." };
  }
  const given = Buffer.from(stepUpHash(accountId, String(raw || "").trim()), "hex");
  const expected = Buffer.from(record.hash, "hex");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    record.tries += 1;
    return { ok: false as const, code: "stepup_invalid", error: "That code is not right — check the email and try again." };
  }
  stepUpCodes.delete(accountId);
  return { ok: true as const };
}

async function resendRequest(pathname: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<any> {
  const response = await fetch(`${RESEND_API_BASE}${pathname}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${RESEND_API_KEY}`,
      accept: "application/json",
      ...(init.body === undefined ? {} : { "content-type": "application/json" }),
      ...(init.headers ?? {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  let payload: any = {};
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = { raw: text };
    }
  }
  if (!response.ok) {
    const error: any = new Error(`Resend ${init.method ?? "GET"} ${pathname} failed (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

/** Fetch a received message and re-send it to the routed inbox with the original sender as Reply-To. */
async function forwardInboundEmail(event: any, options: { skipSenderLimit?: boolean } = {}): Promise<{ forwarded: number; ignored: number; rateLimited?: number; rejected?: number }> {
  const data = event?.data;
  if (!data) return { forwarded: 0, ignored: 1 };
      const emailId = String(data.email_id ?? "");
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(emailId)) return { forwarded: 0, ignored: 1 };

  // Never forward our own mail back into the inboxes; that would create a loop.
  const sender = normalizeEmailAddress(data.from);
  if (!sender || sender.endsWith("@koba.games")) return { forwarded: 0, ignored: 1 };

  const recipients = [data.to, data.cc, data.bcc].flatMap((value: any) =>
    Array.isArray(value) ? value : value ? [value] : [],
  );
  const routes = new Map<string, string>();
  for (const recipient of recipients) {
    const alias = normalizeEmailAddress(recipient);
    const target = routeEmail(alias);
    if (target && target !== alias) routes.set(alias, target);
  }
  if (!routes.size) return { forwarded: 0, ignored: 1 };
  // A single message may name many aliases. Cap the fan-out so one webhook cannot
  // turn into an unbounded number of sends, and count the attempt against the sender.
  if (routes.size > EMAIL_FORWARD_MAX_ALIASES) {
    if (!options.skipSenderLimit && !senderWithinLimit(sender)) return { forwarded: 0, ignored: 0, rateLimited: 1 };
    recordEmailDeadLetter(data, `Too many recipient aliases (${routes.size})`, [...routes.keys()].slice(0, EMAIL_FORWARD_MAX_ALIASES).join(", "));
    return { forwarded: 0, ignored: 0, rejected: 1 };
  }
  // Check dedupe before the sender limit: a Resend retry of an already-forwarded
  // message must stay an ignore, not consume quota or create a false dead letter.
  const aliases = [...routes.keys()].sort();
  const pending = aliases.filter((alias) => !recentlyForwarded(`${emailId}:${alias}`));
  const ignored = aliases.length - pending.length;
  if (!pending.length) return { forwarded: 0, ignored };
  if (!options.skipSenderLimit && !senderWithinLimit(sender)) {
    recordEmailDeadLetter(data, "Sender rate limit exceeded", pending.join(", "));
    return { forwarded: 0, ignored, rateLimited: 1 };
  }

  const receivedResponse = await resendRequest(`/emails/receiving/${encodeURIComponent(emailId)}`);
  const email = receivedResponse?.data ?? receivedResponse;
  const subject = String(email?.subject ?? data.subject ?? "(no subject)").trim() || "(no subject)";
  const html = typeof email?.html === "string" && email.html.length <= 2_000_000 ? email.html : "";
  const text = typeof email?.text === "string" ? email.text : "";
  const messageId = String(email?.message_id ?? data.message_id ?? "").trim();

  let attachmentRows: any[] = [];
  try {
    const attachmentResponse = await resendRequest(`/emails/receiving/${encodeURIComponent(emailId)}/attachments`);
    attachmentRows = Array.isArray(attachmentResponse?.data)
      ? attachmentResponse.data
      : Array.isArray(attachmentResponse?.attachments)
        ? attachmentResponse.attachments
        : [];
  } catch (err: any) {
    if (err?.status !== 404) throw err;
  }

  const attachments: { filename: string; content: string; content_type?: string; content_id?: string }[] = [];
  let attachmentBytes = 0;
  let omitted = Math.max(0, attachmentRows.length - 20);
  for (const row of attachmentRows.slice(0, 20)) {
    const filename = String(row?.filename ?? "attachment");
    const downloadUrl = String(row?.download_url ?? "");
    if (!downloadUrl) {
      omitted += 1;
      continue;
    }
    const response = await fetch(downloadUrl);
    if (!response.ok) {
      omitted += 1;
      continue;
    }
    const declared = Number(response.headers.get("content-length") ?? 0);
    if (declared && attachmentBytes + declared > EMAIL_FORWARD_ATTACHMENT_LIMIT) {
      omitted += 1;
      continue;
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (attachmentBytes + buffer.length > EMAIL_FORWARD_ATTACHMENT_LIMIT) {
      omitted += 1;
      continue;
    }
    attachmentBytes += buffer.length;
    const attachment: { filename: string; content: string; content_type?: string; content_id?: string } = {
      filename,
      content: buffer.toString("base64"),
    };
    if (row?.content_type) attachment.content_type = String(row.content_type);
    if (row?.content_id) attachment.content_id = String(row.content_id);
    attachments.push(attachment);
  }

  const note = omitted
    ? `\n\n[${omitted} attachment${omitted === 1 ? "" : "s"} omitted: the message exceeded the forwarding size limit.]`
    : "";
  const fallbackText = text || html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() || "(No message body.)";
  const baseSubject = subject.replace(/^fwd:\s*/i, "");

  let forwarded = 0;
  const failures: { alias: string; target: string; reason: string }[] = [];
  for (const alias of pending) {
    const target = routes.get(alias) as string;
    const key = `${emailId}:${alias}`;
    const payload: Record<string, unknown> = {
      from: `KOBA <${target}>`,
      to: [target],
      subject: `Fwd: [${alias.split("@")[0]}] ${baseSubject}`,
      reply_to: sender,
      text: `Received at ${alias}; routed to ${target}.\n\n${fallbackText}${note}`,
      headers: { "X-KOBA-Alias": alias, ...(messageId ? { "In-Reply-To": messageId, "References": messageId } : {}) },
    };
    if (html) payload.html = html;
    if (attachments.length) payload.attachments = attachments;
    try {
      const idempotencyKey = `${emailId}:${alias}`;
      await resendRequest("/emails", {
        method: "POST",
        body: payload,
        headers: { "Idempotency-Key": idempotencyKey.length <= 256 ? idempotencyKey : `sha256:${createHash("sha256").update(idempotencyKey).digest("hex")}` },
      });
    } catch (err) {
      // Keep going: one bad alias must not strand the rest of the fan-out.
      failures.push({ alias, target, reason: err instanceof Error ? err.message : "Resend send failed." });
      continue;
    }
    if (db.emailDeadLetters?.length) {
      db.emailDeadLetters = db.emailDeadLetters.filter((entry) => entry.emailId !== emailId);
    }
    rememberForwarded(key);
    forwarded += 1;
  }
  if (failures.length) {
    // Queue every alias that failed so a retry covers the whole fan-out.
    const reason = failures.length === 1
      ? failures[0].reason
      : `${failures.length} aliases failed: ${failures.map((failure) => `${failure.alias}: ${failure.reason}`).join("; ")}`;
    recordEmailDeadLetter(
      data,
      reason,
      failures.map((failure) => failure.alias).join(", "),
      [...new Set(failures.map((failure) => failure.target))].join(", "),
    );
    throw new Error(reason);
  }
  return { forwarded, ignored };
}

async function handleRequest(req: any, res: any) {
  // The host is irrelevant to routing, and a malformed one must not reach the URL parser.
  let url: URL;
  try {
    url = new URL(String(req.url ?? "/").replace(/^\/+/, "/"), "http://localhost");
  } catch {
    return json(res, 400, { ok: false, error: "Bad request." });
  }
  const path = url.pathname;

  // admin.koba.games is the staff dashboard: its own sign-in and routes, and no customer route answers there.
  if (isAdminHost(req)) return admin.handle(req, res, url);
  if (path.startsWith("/api/admin/")) return json(res, 404, { ok: false, error: "Not found." });

  // A deactivated or deleted account can only see its status, reactivate, download its data or sign out.
  if (path.startsWith("/api/") && !INACTIVE_ALLOWED.has(path)) {
    const gate = sessionOf(req);
    const gateAccount = gate ? accountForSession(gate) : undefined;
    if (gateAccount && !isActive(gateAccount as any)) {
      return json(res, 423, { ok: false, code: "inactive", error: "Reactivate your account to keep using KOBA.", ...lifecycleView(gateAccount as any) });
    }
  }

  // Reject cross-site browser writes. Requests without an Origin header (the
  // bot heartbeat, curl, server-to-server) are unaffected.
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method ?? "") && path.startsWith("/api/") && req.headers.origin) {
    try {
      const requestUrl = new URL(requestOrigin(req));
      const originUrl = new URL(String(req.headers.origin));
      // Compare the full origin (scheme, host and port), not just the host: an
      // http origin must not be accepted for an https dashboard.
      if (originUrl.origin !== requestUrl.origin) return json(res, 403, { ok: false, error: "Cross-origin request blocked." });
    } catch {
      return json(res, 403, { ok: false, error: "Cross-origin request blocked." });
    }
  }

  if (HTML_ALIASES[path]) {
    res.writeHead(301, { Location: HTML_ALIASES[path] });
    return res.end();
  }
  if (path === "/server.html") {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }

  if (path === "/api/email/inbound" && req.method === "POST") {
    if (!RESEND_API_KEY || !RESEND_WEBHOOK_SECRET) {
      return json(res, 503, { ok: false, error: "Resend inbound email is not configured on the dashboard." });
    }
    let raw: Buffer;
    try {
      raw = await readRawBody(req, 512_000);
    } catch (err: any) {
      return json(res, err?.message === "Body too large." ? 413 : 400, { ok: false, error: "Could not read the Resend webhook body." });
    }
    if (!verifyResendSignature(raw, req.headers, RESEND_WEBHOOK_SECRET)) {
      return json(res, 400, { ok: false, error: "Invalid Resend signature." });
    }
    let event: any;
    try {
      event = JSON.parse(raw.toString("utf8"));
    } catch {
      return json(res, 400, { ok: false, error: "Invalid Resend event JSON." });
    }
    db.emailLastWebhookAt = Date.now();
    save();
    if (event?.type !== "email.received") return json(res, 200, { ok: true, ignored: true });
    try {
      const result = await forwardInboundEmail(event);
      return json(res, 200, { ok: true, ...result });
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Inbound email could not be forwarded.";
      const emailId = String(event?.data?.email_id ?? "");
      const alreadyRecorded = emailId && db.emailDeadLetters?.some((entry) => entry.emailId === emailId && entry.alias);
      if (!alreadyRecorded) recordEmailDeadLetter(event?.data, reason, aliasesFor(event?.data).join(", "));
      console.error("Resend inbound forward failed:", reason);
      return json(res, 502, { ok: false, error: "Inbound email could not be forwarded." });
    }
  }

  if (path === "/api/stripe/webhook" && req.method === "POST") {
    if (!STRIPE_WEBHOOK_SECRET) return json(res, 503, { ok: false, error: "STRIPE_WEBHOOK_SECRET is not configured on the dashboard." });
    let raw: Buffer;
    try {
      raw = await readRawBody(req);
    } catch (err: any) {
      return json(res, err?.message === "Body too large." ? 413 : 400, { ok: false, error: "Could not read the Stripe webhook body." });
    }
    if (!stripeSignatureValid(raw, req.headers["stripe-signature"], STRIPE_WEBHOOK_SECRET)) {
      return json(res, 400, { ok: false, error: "Invalid Stripe signature." });
    }
    let event: any;
    try {
      event = JSON.parse(raw.toString("utf8"));
    } catch {
      return json(res, 400, { ok: false, error: "Invalid Stripe event JSON." });
    }
    try {
      await handleStripeEvent(event);
      return json(res, 200, { ok: true, received: true });
    } catch (err) {
      console.error("Stripe webhook failed:", err instanceof Error ? err.message : err);
      return json(res, 500, { ok: false, error: "Stripe event could not be applied." });
    }
  }

  if (path === "/api/health") {
    return json(res, 200, { ok: true, uptime: Date.now() - startedAt, players: db.players.length });
  }

  if (path === "/api/items" && req.method === "GET") {
    return json(res, 200, { items: RUST_ITEMS });
  }

  // Kit Builder server connections. Without an account: a temporary WebRCON connection held for the open page
  // (kit-rcon.ts). With a Business account: the game servers of every Discord server the owner manages, through KOBAbot.
  if (path.startsWith("/api/kit-rcon/") && req.method === "POST") {
    const body = await readBody(req);
    const ip = clientAddress(req);
    try {
      if (path === "/api/kit-rcon/connect") return json(res, 200, { ok: true, ...(await kitRcon.connect(body, ip)) });
      if (path === "/api/kit-rcon/command") return json(res, 200, { ok: true, ...(await kitRcon.command(body.token, body.command, ip)) });
      if (path === "/api/kit-rcon/disconnect") return json(res, 200, { ok: true, closed: kitRcon.disconnect(body.token, ip) });
    } catch (err: any) {
      if (err instanceof KitRconError) return json(res, err.status, { ok: false, error: err.message });
      console.error("Kit Builder connection failed:", err instanceof Error ? err.message : err);
      return json(res, 502, { ok: false, error: "The server connection failed." });
    }
    return json(res, 404, { ok: false, error: "Not found." });
  }

  if (path === "/api/kit-builder/targets" && req.method === "GET") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || account.role !== "owner") return json(res, 200, { ok: true, business: false, guilds: [] });
    const guildIds = [...new Set([...(account.guildIds ?? []), session.guildId].filter((id): id is string => Boolean(id) && SNOWFLAKE.test(String(id))))];
    const guilds = [];
    for (const guildId of guildIds.slice(0, 10)) {
      try {
        await assertGuildAccess(session, guildId);
        const [info, kits] = await Promise.all([callBridge(`/v1/guilds/${guildId}`, { timeout: 4000 }).catch(() => null), callBridge(`/v1/guilds/${guildId}/kits`, { timeout: 4000 })]);
        guilds.push({ guildId, name: info?.name ?? "Discord server", servers: kits.servers ?? [], currencies: kits.currencies ?? [] });
      } catch (err: any) {
        guilds.push({ guildId, name: "Discord server", servers: [], currencies: [], error: err?.message ?? "KOBAbot could not be reached." });
      }
    }
    return json(res, 200, { ok: true, business: true, guilds });
  }

  if (path === "/api/kit-builder/command" && req.method === "POST") {
    const session = sessionOf(req);
    if (!session || accountForSession(session)?.role !== "owner") return json(res, 403, { ok: false, error: "Sign in with a Business account to use your servers." });
    const body = await readBody(req);
    const guildId = String(body.guildId ?? "");
    const command = String(body.command ?? "").trim();
    if (!isKitCommand(command)) return json(res, 400, { ok: false, error: "Only Rust Console kit commands can be sent from the Kit Builder." });
    try {
      await assertGuildAccess(session, guildId);
      const result = await callBridge(`/v1/guilds/${guildId}/kits/command`, { method: "POST", body: { command, serverId: String(body.serverId ?? "") }, timeout: 30_000 });
      return json(res, 200, { ok: true, ...result });
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "KOBAbot could not run that." });
    }
  }

  // The skin store and the Kit Builder's skin picker read the same list. Hidden entries stay on the staff dashboard.
  if (path === "/api/skins" && req.method === "GET") {
    const skins = (db.skins ?? []).filter((entry) => !entry.hidden).map((entry) => publicSkin(entry, CATALOG_BY_SHORTNAME));
    res.setHeader("Cache-Control", "public, max-age=60");
    return json(res, 200, { ok: true, skins, categories: STORE_CATEGORIES });
  }

  // Public: how many founder lifetime slots remain, for the pricing page.
  if (path === "/api/founder-slots" && req.method === "GET") {
    const open = Boolean(stripeReady && (STRIPE_LIFETIME_PRICES.pro || STRIPE_LIFETIME_PRICES.max));
    return json(res, 200, { ok: true, open, slots: FOUNDER_SLOTS, left: founderSlotsLeft() });
  }

  if (path === "/api/kit-catalog" && req.method === "GET") {
    return json(res, 200, { ok: true, items: KIT_CATALOG, categories: KIT_CATEGORIES });
  }

  const publicPageApi = /^\/api\/public-pages\/([a-z0-9-]{2,32})\/?$/.exec(path);
  if (publicPageApi && req.method === "GET") {
    const slug = publicPageApi[1].toLowerCase();
    const record = (db.publicPages ?? []).find((page) => page.published?.slug === slug && isActive(db.accounts.find((a) => a.id === page.ownerId) as any));
    if (!record) return json(res, 404, { ok: false, error: "That public page is not published." });
    return json(res, 200, publicPagePayload(record));
  }

  // The badge catalog is public (an "all badges" page, Rivals); your own badges and pins need a session.
  if (path === "/api/badges/catalog" && req.method === "GET") return json(res, 200, { ok: true, badges: catalogView() });
  if (path === "/api/badges" && (req.method === "GET" || req.method === "POST")) {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in to see your badges." });
    if (req.method === "POST") {
      const body = await readBody(req);
      const result = cleanPins(body?.pins, earnedBadges(account as any, badgeOptions()));
      if (!result.ok) return json(res, 400, { ok: false, error: result.error });
      (account as any).badgePins = result.pins;
      save();
    }
    return json(res, 200, { ok: true, ...badgesFor(account) });
  }

  if (path === "/api/auth/session" && req.method === "GET") {
    const current = sessionOf(req);
    return json(res, 200, {
      ok: true,
      // `revoked` lets the dashboard explain a chargeback hold even before the
      // bridge answers, e.g. on an account that has not linked Discord yet.
      session: current
        ? (() => {
            const account = accountForSession(current);
            return { ...current, revoked: planRevoked(account), founder: Boolean(account?.founder && !planRevoked(account)), profile: profileFor(current), badges: badgesFor(account), hasPassword: Boolean(account?.passwordHash), lifecycle: account ? lifecycleView(account as any) : { status: "active" } };
          })()
        : null,
      providers: { discord: providerReady("discord"), xbox: providerReady("xbox") },
      // Shown on the sign-in screen when a provider is not configured, so the
      // exact callback URL can be copied into the Discord or Entra app.
      redirects: { discord: oauthRedirect("discord", req), xbox: oauthRedirect("xbox", req) },
    });
  }

  // KOBAbot's /link flow calls these with BOT_API_SECRET: it needs the KOBAid
  // attached to a site profile and the Discord ids that own it.
  const botDiscordProfile = /^\/api\/profile\/bot\/discord\/(\d{15,25})$/.exec(path);
  if (botDiscordProfile && req.method === "GET") {
    if (!BOT_API_SECRET) return json(res, 503, { ok: false, error: "BOT_API_SECRET is not set on the dashboard." });
    if (!botAuthorized(req)) return json(res, 401, { ok: false, error: "Unauthorized." });
    const account = db.accounts.find((a) => a.discordId === botDiscordProfile[1]);
    if (!account) return json(res, 404, { ok: false, error: "No KOBA profile for that Discord account." });
    return json(res, 200, botProfile(account));
  }

  const botKobaId = /^\/api\/profile\/koba-id\/([A-Za-z0-9]{5,10})\/verify$/.exec(path);
  if (botKobaId && req.method === "GET") {
    if (!BOT_API_SECRET) return json(res, 503, { ok: false, error: "BOT_API_SECRET is not set on the dashboard." });
    if (!botAuthorized(req)) return json(res, 401, { ok: false, error: "Unauthorized." });
    const id = botKobaId[1].toUpperCase();
    if (id.startsWith("B")) return json(res, 422, { ok: false, error: "That is a business KOBAid." });
    const account = db.accounts.find((a) => String(a.kobaId ?? "").toUpperCase() === id);
    if (!account) return json(res, 404, { ok: false, error: "KOBAid not found." });
    return json(res, 200, botProfile(account));
  }

  if (path === "/api/auth/register" && req.method === "POST") {
    const body = await readBody(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!EMAIL.test(email)) return json(res, 400, { ok: false, error: "Enter a valid email address." });
    if (password.length < 8) return json(res, 400, { ok: false, error: "Use a password with at least 8 characters." });
    if (db.accounts.some((a) => a.email?.toLowerCase() === email)) return json(res, 409, { ok: false, error: "An account with that email already exists. Sign in instead." });
    const accountType = body.accountType === "business" ? "business" : "player";
    const requestedPlan = body.plan === "pro" || body.plan === "max" ? body.plan : undefined;
    const role = nextRole(email, requestedPlan ? "business" : accountType);
    const account: Account = {
      id: `a-${randomUUID().slice(0, 8)}`,
      name: email.split("@")[0].slice(0, 40),
      email,
      passwordHash: hashPassword(password),
      kobaId: generateKobaId(role),
      role,
      roleChosen: body.accountType === "business" || body.accountType === "player" || Boolean(requestedPlan),
      requestedPlan,
      timezone: validTimezone(body.timezone) ?? "UTC",
      clockFormat: clockFormat(body.clockFormat),
      createdAt: Date.now(),
    };
    db.accounts.push(account);
    save();
    const session = sessionFor(account);
    const token = startSession(session, req);
    res.setHeader("Set-Cookie", sessionCookie(req, token));
    return json(res, 200, { ok: true, session: { ...session, profile: profileFor(session) }, ...(wantsAppToken(req) ? { token } : {}) });
  }

  if (path === "/api/auth/login" && req.method === "POST") {
    const body = await readBody(req);
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const throttle = loginThrottle(req, email);
    if (throttle) return json(res, 429, { ok: false, error: throttle });
    const account = db.accounts.find((a) => a.email?.toLowerCase() === email);
    if (!account?.passwordHash || !verifyPassword(password, account.passwordHash)) {
      noteLoginFailure(req, email);
      return json(res, 401, { ok: false, error: "Email or password is incorrect." });
    }
    clearLoginFailures(req, email);
    const timezone = validTimezone(body.timezone);
    if (timezone && !account.timezone) account.timezone = timezone;
    if (body.clockFormat && !account.clockFormat) account.clockFormat = clockFormat(body.clockFormat);
    if (timezone || body.clockFormat) save();
    const session = sessionFor(account);
    const token = startSession(session, req);
    res.setHeader("Set-Cookie", sessionCookie(req, token));
    return json(res, 200, { ok: true, session: { ...session, profile: profileFor(session) }, ...(wantsAppToken(req) ? { token } : {}) });
  }

  const oauthStart = /^\/api\/auth\/oauth\/(discord|xbox)\/start$/.exec(path);
  if (oauthStart && req.method === "GET") {
    const provider = oauthStart[1] as Provider;
    const linkMode = url.searchParams.get("link") === "1";
    const requestedPlan = url.searchParams.get("plan") === "pro" || url.searchParams.get("plan") === "max" ? (url.searchParams.get("plan") as "pro" | "max") : undefined;
    // Only an explicit choice on the sign-up screen counts; otherwise a new account picks in setup.
    const roleParam = url.searchParams.get("role");
    const accountType = roleParam === "business" || requestedPlan ? "business" : roleParam === "player" ? "player" : undefined;
    const fromRivals = url.searchParams.get("from") === "rivals";
    const fromApp = url.searchParams.get("from") === "app";
    const appReturn = url.searchParams.get("return") ?? "";
    const appChallenge = url.searchParams.get("challenge") ?? "";
    if (fromApp && (linkMode || !APP_RETURN.test(appReturn) || !/^[A-Za-z0-9_-]{43}$/.test(appChallenge))) {
      return json(res, 400, { ok: false, error: "This sign-in link isn't valid. Update the app and try again." });
    }
    if (fromApp && !providerReady(provider)) {
      const message = `${provider === "discord" ? "Discord" : "Xbox"} sign-in isn't available right now.`;
      appClaims.set(appChallenge, { at: Date.now(), error: message });
      return appSignedInPage(res, false, `${message} Close this page to go back to KOBA Rivals.`, undefined, appReturn);
    }
    const active = linkMode ? sessionOf(req) : null;
    const account = active ? accountForSession(active) : undefined;
    if (linkMode && !account) {
      res.writeHead(302, { Location: fromRivals ? "/?login=1" : "/business/app/?auth_error=Sign%20in%20before%20linking%20an%20account.#/link" });
      return res.end();
    }
    if (!providerReady(provider)) {
      const names = provider === "discord" ? "DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET" : "XBOX_CLIENT_ID and XBOX_CLIENT_SECRET";
      const error = `${provider === "discord" ? "Discord" : "Xbox"} sign-in is not configured. Set ${names}, add ${oauthRedirect(provider, req)} as a redirect URI, then restart the dashboard.`;
      if (linkMode) {
        res.writeHead(302, { Location: fromRivals ? `/?link_error=${encodeURIComponent(`${provider === "discord" ? "Discord" : "Xbox"} isn't available right now.`)}#settings` : `/business/app/?link_error=${encodeURIComponent(error)}#/link` });
        return res.end();
      }
      return json(res, 503, { ok: false, error });
    }
    for (const [key, entry] of oauthStates) if (Date.now() - entry.at > 10 * 60_000) oauthStates.delete(key);
    const state = randomUUID();
    oauthStates.set(state, { provider, at: Date.now(), mode: linkMode ? "link" : "login", accountId: account?.id, accountType: fromApp ? "player" : accountType, requestedPlan, ...(fromRivals ? { from: "rivals" as const } : {}), ...(fromApp ? { from: "app" as const, appReturn, appChallenge } : {}) });
    const redirect = oauthRedirect(provider, req);
    const target = new URL(OAUTH[provider].authorize);
    target.searchParams.set("client_id", OAUTH[provider].clientId);
    target.searchParams.set("redirect_uri", redirect);
    target.searchParams.set("response_type", "code");
    target.searchParams.set("scope", OAUTH[provider].scope);
    target.searchParams.set("state", state);
    if (provider === "xbox") target.searchParams.set("response_mode", "query");
    res.writeHead(302, { "Set-Cookie": oauthStateCookie(req, state), Location: target.toString() });
    return res.end();
  }

  const oauthCallback = /^\/api\/auth\/oauth\/(discord|xbox)\/callback$/.exec(path);
  if (oauthCallback && req.method === "GET") {
    const provider = oauthCallback[1] as Provider;
    const state = url.searchParams.get("state") ?? "";
    // "Connect Xbox achievements" comes back through the same Microsoft return address.
    if (provider === "xbox" && state.startsWith("xbl.")) {
      const pending = linkStates.get(state.slice(4));
      linkStates.delete(state.slice(4));
      const account = pending ? db.accounts.find((a) => a.id === pending.accountId) : undefined;
      const code = url.searchParams.get("code");
      if (!account || !code) return linkPage(res, false, "Xbox", url.searchParams.get("error") ? "Xbox access wasn't allowed." : "This link expired. Go back to KOBA Rivals and try again.");
      try {
        const tokens = await xblFromCode(code, oauthRedirect("xbox", req));
        const identity = await xblIdentity(tokens.accessToken);
        const taken = db.accounts.find((a) => a.id !== account.id && (a as any).achievements?.links?.xbox?.id === identity.xuid);
        if (taken) return linkPage(res, false, "Xbox", "That Xbox profile is already connected to another KOBA account.");
        const store = achievementsOf(account);
        store.links.xbox = { id: identity.xuid, name: identity.gamertag, picture: await xblPicture(identity).catch(() => undefined), linkedAt: Date.now(), games: {} };
        if (tokens.refreshToken) (account as any).xblRefresh = seal(tokens.refreshToken, SECRET_KEY_FILE);
        save();
        syncAchievements(account, { full: true }).catch(() => undefined);
        // Say which gamertag and Microsoft account connected, so a wrong account is obvious right away.
        const who = identity.gamertag ? `Connected gamertag ${identity.gamertag}${tokens.email ? ` (Microsoft account ${tokens.email})` : ""}. ` : "";
        const wrong = identity.gamertag ? `Not your gamertag? Disconnect Xbox, connect again, and sign in with the email your Xbox uses (on your Xbox: Settings > Account). ` : "";
        return linkPage(res, true, "Xbox", `${who}${wrong}KOBA is loading your achievements. Tap the button, or close this page, to go back to KOBA Rivals.`, pending?.backTo);
      } catch (err) {
        return linkPage(res, false, "Xbox", err instanceof Error ? err.message : "Xbox didn't connect. Please try again.", pending?.backTo);
      }
    }
    const pending = oauthStates.get(state);
    const fail = (message: string) => {
      if (pending?.from === "app" && pending.appChallenge) {
        appClaims.set(pending.appChallenge, { at: Date.now(), error: message });
        res.setHeader("Set-Cookie", oauthStateCookie(req, "", 0));
        return appSignedInPage(res, false, `${message} Close this page to go back to KOBA Rivals.`, undefined, pending.appReturn);
      }
      const linkMode = Boolean(pending?.mode === "link" || sessionOf(req));
      const rivals = pending?.from === "rivals";
      const location = linkMode
        ? rivals ? `/?link_error=${encodeURIComponent(message)}#settings` : `/business/app/?link_error=${encodeURIComponent(message)}#/link`
        : rivals ? `/?auth_error=${encodeURIComponent(message)}` : `/business/app/?auth_error=${encodeURIComponent(message)}`;
      res.writeHead(302, { "Set-Cookie": oauthStateCookie(req, "", 0), Location: location });
      return res.end();
    };
    if (!pending || pending.provider !== provider || Date.now() - pending.at > 10 * 60_000) {
      oauthStates.delete(state);
      return fail("That sign-in link expired. Try again.");
    }
    // A random state is not enough on its own: bind it to this browser so a
    // different browser cannot complete a login or account link we started.
    // Do not consume the pending state until this check passes; otherwise a
    // cookie-less probe could invalidate the real browser's callback.
    if (parseCookies(req.headers.cookie || "")[OAUTH_STATE_COOKIE] !== state) return fail("That sign-in link expired. Try again.");
    oauthStates.delete(state);
    const code = url.searchParams.get("code");
    if (!code) return fail("Sign-in was cancelled.");
    try {
      const redirect = oauthRedirect(provider, req);
      const tokenRes = await fetch(OAUTH[provider].token, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({
          client_id: OAUTH[provider].clientId,
          client_secret: OAUTH[provider].clientSecret,
          grant_type: "authorization_code",
          code,
          redirect_uri: redirect,
        }),
      });
      const tokens = (await tokenRes.json()) as any;
      if (!tokens.access_token) throw new Error(tokens.error_description || "The provider did not return an access token.");
      const profile = await OAUTH[provider].profile(String(tokens.access_token));
      if (pending.mode === "link") {
        const active = sessionOf(req);
        const account = active?.accountId ? db.accounts.find((a) => a.id === active.accountId) : undefined;
        if (!active || !account || account.id !== pending.accountId) throw new Error("Your KOBA session changed. Sign in again and retry the link.");
        linkOAuthAccount(account, provider, profile);
        rememberPicture(account, provider, profile);
        Object.assign(active, sessionFor(account));
        res.writeHead(302, { "Set-Cookie": oauthStateCookie(req, "", 0), Location: pending.from === "rivals" ? `/?linked=${provider}#settings` : `/business/app/?linked=${provider}#/link` });
        return res.end();
      }
      const account = upsertOAuthAccount(provider, profile, pending.accountType, pending.requestedPlan);
      rememberPicture(account, provider, profile);
      if (pending.from === "app" && pending.appReturn && pending.appChallenge) {
        for (const [key, entry] of appClaims) if (Date.now() - entry.at > APP_CLAIM_MS) appClaims.delete(key);
        appClaims.set(pending.appChallenge, { at: Date.now(), accountId: account.id });
        res.setHeader("Set-Cookie", oauthStateCookie(req, "", 0));
        return appSignedInPage(res, true, "Tap the button, or close this page, to go back to KOBA Rivals.", undefined, pending.appReturn);
      }
      const token = startSession(sessionFor(account));
      // Back to where sign-in started: KOBA Rivals, or the Business dashboard (which asks a new account what it is,
      // and offers a player account the switch to Business).
      res.writeHead(302, { "Set-Cookie": [oauthStateCookie(req, "", 0), sessionCookie(req, token)], Location: pending.from === "rivals" ? "/" : "/business/app/" });
      return res.end();
    } catch (err) {
      return fail(err instanceof Error ? err.message : "Sign-in failed.");
    }
  }

  // ── Daily streaks (streaks.ts): the app checks in once a day; milestones unlock badges that add to the KOBA Score ──
  if (path === "/api/streak" && req.method === "GET") {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    return json(res, 200, { ok: true, ...streakView((account as any).streak, Date.now(), url.searchParams.get("tz"), rewardsOf(account).shields) });
  }

  if (path === "/api/streak/checkin" && req.method === "POST") {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    const now = Date.now();
    // Days are counted on the player's phone: the app sends its time zone.
    const tz = (await readBody(req).catch(() => ({})))?.tz;
    const rewards = rewardsOf(account);
    const result = checkIn((account as any).streak as Streak | undefined, now, tz, rewards.shields);
    let reward: ReturnType<typeof rewardCheckIn> | null = null;
    if (result.counted) {
      (account as any).streak = result.streak;
      rewards.shields -= result.usedShields;
      // Every counted check-in pays KOBA Points, a milestone bonus and on every 7th day a free spin (rewards.ts).
      reward = rewardCheckIn(account, result.streak.current, result.reached, now);
      if (result.reached) audit(account.email || account.name, "Streak milestone", `${result.reached}-day streak`);
      save();
      // The new badge changes the KOBA Score; PlayFab also keeps the streak itself.
      publishScore(account)
        .then(() => {
          const entity = (account as any).playfabEntityId;
          if (entity && playfabReady()) return playfabSetStats(entity, { streak: result.streak.current, longest_streak: result.streak.longest });
        })
        .then(() => save())
        .catch(() => undefined);
    }
    return json(res, 200, { ok: true, counted: result.counted, reached: result.reached, usedGrace: result.usedGrace, usedShields: result.usedShields, reward, rewards: rewardsView(account, now), ...streakView((account as any).streak, now, tz, rewards.shields) });
  }

  // ── Test tools (testing.ts): only for the usernames in KOBA_TESTERS; everyone else gets "not found". ──
  if (path === "/api/test" || path.startsWith("/api/test/")) {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (path === "/api/test" && req.method === "GET") return json(res, 200, { ok: true, tester: isTester(account as any) });
    if (!isTester(account as any) || req.method !== "POST") return json(res, 404, { ok: false, error: "Unknown API route." });
    const body = await readBody(req).catch(() => ({}));
    const result = testAction(db as any, account as any, path.slice("/api/test/".length), body ?? {}, Date.now(), () => randomUUID().slice(0, 12));
    if (!result.ok) return json(res, 400, result);
    audit(account.email || account.name, "Test tool", path.slice("/api/test/".length));
    save();
    return json(res, 200, { ...result, rewards: rewardsView(account, Date.now()) });
  }

  // ── Rewards (rewards.ts): KOBA Points, free spins, card looks, boosts and streak shields. All earned, none sold. ──
  if (path.startsWith("/api/rewards")) {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    const now = Date.now();
    if (path === "/api/rewards" && req.method === "GET") return json(res, 200, { ok: true, ...rewardsView(account, now) });
    if (req.method !== "POST") return json(res, 405, { ok: false, error: "Use POST." });
    const body = await readBody(req).catch(() => ({}));
    const result =
      path === "/api/rewards/spin" ? spin(account, now)
      : path === "/api/rewards/equip" ? equip(account, body?.kind, body?.id)
      : path === "/api/rewards/boost" ? useBoost(account, now)
      : null;
    if (!result) return json(res, 404, { ok: false, error: "Not found." });
    if (!result.ok) return json(res, 400, result);
    save();
    return json(res, 200, { ...result, rewards: rewardsView(account, now) });
  }

  // ── Achievements: connect Steam / Xbox, see your achievements and KOBA Score, refresh, disconnect ──
  if (path === "/api/link/ticket" && req.method === "POST") {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    for (const [key, entry] of linkTickets) if (Date.now() - entry.at > 10 * 60_000) linkTickets.delete(key);
    const ticket = randomUUID();
    linkTickets.set(ticket, { accountId: account.id, at: Date.now() });
    return json(res, 200, { ok: true, ticket, steam: `${requestOrigin(req)}/api/link/steam/start?ticket=${ticket}`, xbox: `${requestOrigin(req)}/api/link/xbox/start?ticket=${ticket}` });
  }

  const linkStart = /^\/api\/link\/(steam|xbox)\/start$/.exec(path);
  if (linkStart && req.method === "GET") {
    const platform = linkStart[1] as "steam" | "xbox";
    const label = platform === "steam" ? "Steam" : "Xbox";
    // From the app: a one-time ticket. From the website: the signed-in browser.
    const ticket = linkTickets.get(url.searchParams.get("ticket") ?? "");
    if (ticket) linkTickets.delete(url.searchParams.get("ticket")!);
    const accountId = ticket && Date.now() - ticket.at < 10 * 60_000 ? ticket.accountId : accountForSession(sessionOf(req))?.id;
    if (!accountId) return linkPage(res, false, label, "This link expired. Go back to KOBA Rivals and try again.");
    if (platform === "steam" && !steamReady()) return linkPage(res, false, label, "Steam achievements aren't available yet. Try again later.");
    if (platform === "xbox" && !xblReady()) return linkPage(res, false, label, "Xbox achievements aren't available yet. Try again later.");
    for (const [key, entry] of linkStates) if (Date.now() - entry.at > 15 * 60_000) linkStates.delete(key);
    const state = randomUUID();
    const backTo = url.searchParams.get("return") ?? "";
    linkStates.set(state, { accountId, platform, at: Date.now(), ...(APP_RETURN.test(backTo) ? { backTo } : {}) });
    const location = platform === "steam"
      ? steamLoginUrl(`${requestOrigin(req)}/api/link/steam/callback?state=${state}`, requestOrigin(req))
      : xblAuthorizeUrl(oauthRedirect("xbox", req), `xbl.${state}`);
    res.writeHead(302, { Location: location });
    return res.end();
  }

  if (path === "/api/link/steam/callback" && req.method === "GET") {
    const state = url.searchParams.get("state") ?? "";
    const pending = linkStates.get(state);
    linkStates.delete(state);
    if (!pending || pending.platform !== "steam") return linkPage(res, false, "Steam", "This link expired. Go back to KOBA Rivals and try again.");
    const account = db.accounts.find((a) => a.id === pending.accountId);
    const steamId = account ? await steamVerify(url.searchParams, `${requestOrigin(req)}/api/link/steam/callback`).catch(() => null) : null;
    if (!account || !steamId) return linkPage(res, false, "Steam", "Steam didn't confirm your account. Please try again.");
    const taken = db.accounts.find((a) => a.id !== account.id && (a as any).achievements?.links?.steam?.id === steamId);
    if (taken) return linkPage(res, false, "Steam", "That Steam account is already connected to another KOBA account.");
    const store = achievementsOf(account);
    store.links.steam = { id: steamId, linkedAt: Date.now(), games: {} };
    save();
    syncAchievements(account, { full: true }).catch(() => undefined);
    return linkPage(res, true, "Steam", "KOBA is loading your achievements. Tap the button, or close this page, to go back to KOBA Rivals.", pending.backTo);
  }

  if (path === "/api/achievements/me" && req.method === "GET") {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    return json(res, 200, { ok: true, ...achievementsView((account as any).achievements, badgeTiersOf(account), 40), available: { steam: steamReady(), xbox: xblReady() } });
  }

  if (path === "/api/achievements/refresh" && req.method === "POST") {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    syncAchievements(account, { full: true }).catch(() => undefined);
    return json(res, 200, { ok: true });
  }

  const unlink = /^\/api\/link\/(steam|xbox)\/remove$/.exec(path);
  if (unlink && req.method === "POST") {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    unlinkPlatform(achievementsOf(account), unlink[1] as "steam" | "xbox");
    if (unlink[1] === "xbox") delete (account as any).xblRefresh;
    await publishScore(account);
    save();
    return json(res, 200, { ok: true, ...achievementsView((account as any).achievements, badgeTiersOf(account), 40) });
  }

  // A PlayFab session for the signed-in player, for the phone apps' PlayFab features (multiplayer, leaderboards).
  // The KOBA server signs in with the secret key, so the apps never hold it.
  if (path === "/api/playfab/session" && req.method === "GET") {
    const account = accountForSession(sessionOf(req));
    if (!account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (!playfabReady()) return json(res, 503, { ok: false, error: "Game stats aren't available right now." });
    try {
      const login = await playfabLogin(account.id);
      if (account.playfabId !== login.PlayFabId || account.playfabEntityId !== login.EntityToken?.Entity?.Id) {
        account.playfabId = login.PlayFabId;
        account.playfabEntityId = login.EntityToken?.Entity?.Id;
        save();
      }
      return json(res, 200, { ok: true, titleId: process.env.PLAYFAB_TITLE_ID, playfabId: login.PlayFabId, sessionTicket: login.SessionTicket, entityToken: login.EntityToken });
    } catch {
      return json(res, 502, { ok: false, error: "Game stats aren't available right now." });
    }
  }

  // The phone app collects a finished Discord/Xbox sign-in with its secret: the claim is found by the secret's hash.
  if (path === "/api/auth/app/claim" && req.method === "POST") {
    const body = await readBody(req);
    const verifier = String(body?.verifier ?? "");
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const claim = verifier.length >= 43 ? appClaims.get(challenge) : undefined;
    if (!claim || Date.now() - claim.at > APP_CLAIM_MS) return json(res, 404, { ok: false, code: "pending", error: "Sign-in didn't finish. Please try again." });
    appClaims.delete(challenge);
    if (claim.error || !claim.accountId) return json(res, 400, { ok: false, error: claim.error ?? "Sign-in didn't finish. Please try again." });
    const account = db.accounts.find((a) => a.id === claim.accountId);
    if (!account) return json(res, 400, { ok: false, error: "That sign-in expired. Please try again." });
    const session = sessionFor(account);
    const token = sessions.start(session, { app: true });
    return json(res, 200, { ok: true, token, session: { ...session, profile: profileFor(session) } });
  }

  if (path === "/api/auth/logout" && req.method === "POST") {
    const token = sessionToken(req);
    sessions.end(token);
    res.setHeader("Set-Cookie", sessionCookie(req, "", 0));
    return json(res, 200, { ok: true });
  }

  // ── KOBA Rivals: the signed-in player's swipe-card profile (rivals.ts) ──
  if (path === "/api/rivals/me" && (req.method === "GET" || req.method === "POST")) {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (req.method === "POST") {
      const body = await readBody(req);
      const result = normalizeRivalsProfile(body ?? {}, account.rivals);
      if (!result.ok) return json(res, 400, { ok: false, error: result.error });
      account.rivals = result.profile;
      // The gamertag is also the account's display name, so the dashboard and Rivals agree.
      account.name = result.profile.gamertag;
      session.name = result.profile.gamertag;
      account.region = result.profile.region;
      session.region = result.profile.region;
      save();
    }
    refreshPlayfab(account);
    const me = rivalsMe(account, profileFor(session).avatar);
    return json(res, 200, { ...me, account: { ...me.account, username: account.username ?? "" } });
  }

  // Usernames: one per account, the address of the player's public page (koba.games/@username).
  if (path === "/api/auth/username" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    const body = await readBody(req);
    if (String(body?.username ?? "").trim() === "") {
      delete account.username;
      save();
      return json(res, 200, { ok: true, username: "" });
    }
    const result = cleanUsername(body?.username);
    if (!result.ok) return json(res, 400, result);
    const owner = findByUsername(db.accounts as any[], result.username);
    if (owner && owner.id !== account.id) return json(res, 409, { ok: false, error: "That username is taken. Try another." });
    account.username = result.username;
    save();
    return json(res, 200, { ok: true, username: result.username });
  }

  const publicPlayerPath = /^\/api\/players\/([^/]+)$/.exec(path);
  if (publicPlayerPath && req.method === "GET") {
    const owner = findByUsername(db.accounts as any[], decodeURIComponent(publicPlayerPath[1]));
    if (owner) refreshPlayfab(owner);
    const player = owner ? publicPlayer(owner, db.profileImages?.[`account:${owner.id}`]?.avatar, Date.now()) : null;
    if (!player) return json(res, 404, { ok: false, error: "No player has that username." });
    return json(res, 200, { ok: true, player });
  }

  // The server list is public: published Business listings marked "List on KOBA Rivals".
  if (path === "/api/rivals/servers" && req.method === "GET") {
    const liveOwners = new Set(db.accounts.filter((a) => isActive(a as any)).map((a) => a.id));
    return json(res, 200, { ok: true, servers: rivalsServers((db.publicPages ?? []).filter((page) => liveOwners.has(page.ownerId)), Date.now()) });
  }

  // Matchmaking, matches and chat. Everything here needs a player with a card.
  if (path.startsWith("/api/rivals/") && path !== "/api/rivals/me") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (!account.rivals) return json(res, 409, { ok: false, error: "Set up your card first." });
    const now = Date.now();
    if (now - (account.rivalsSeenAt ?? 0) > 60_000) {
      account.rivalsSeenAt = now;
      save();
    }
    const avatarOf = (id: string) => db.profileImages?.[`account:${id}`]?.avatar;
    const newId = () => randomUUID().slice(0, 12);
    const store = db as any;
    // Squads (squads.ts): looking-for-group posts. Joining opens a chat with the poster.
    if (path === "/api/rivals/squads" && req.method === "GET") {
      return json(res, 200, { ok: true, squads: squadList(store, account, avatarOf, now) });
    }
    if (path === "/api/rivals/squads" && req.method === "POST") {
      const result = squadPost(store, account, (await readBody(req)) ?? {}, now, newId);
      if (!result.ok) return json(res, 400, result);
      save();
      return json(res, 200, { ok: true, squads: squadList(store, account, avatarOf, now) });
    }
    const squadAction = /^\/api\/rivals\/squads\/([\w-]+)\/(join|remove)$/.exec(path);
    if (squadAction && req.method === "POST") {
      if (squadAction[2] === "remove") {
        squadRemove(store, account, squadAction[1]);
        save();
        return json(res, 200, { ok: true, squads: squadList(store, account, avatarOf, now) });
      }
      const result = squadJoin(store, account, squadAction[1], now, newId);
      if (!result.ok) return json(res, 404, result);
      save();
      return json(res, 200, result);
    }
    // GIFs for chat, from KLIPY: trending, or a search with ?q=. The KLIPY key stays on this server.
    if (path === "/api/rivals/gifs" && req.method === "GET") {
      if (!klipyReady()) return json(res, 503, { ok: false, error: "GIFs aren't set up yet." });
      if (!allowGifSearch(gifSearches, account.id)) return json(res, 429, { ok: false, error: "Slow down a little, then search again." });
      try {
        const result = await klipyGifs({ q: url.searchParams.get("q") || "", page: Number(url.searchParams.get("page") || 1), customerId: klipyCustomerId(account.id) });
        return json(res, 200, { ok: true, ...result });
      } catch (err) {
        return json(res, 502, { ok: false, error: err instanceof Error ? err.message : "GIFs aren't available right now." });
      }
    }
    // Clans and teams (clans.ts): create, join with a code, requests, invites, ranks, members.
    if (path === "/api/rivals/groups/mine" && req.method === "GET") return json(res, 200, { ok: true, ...myGroups(store, account, avatarOf, now) });
    if (path === "/api/rivals/groups/search" && req.method === "GET") {
      return json(res, 200, { ok: true, groups: searchGroups(store, account, url.searchParams.get("kind"), url.searchParams.get("q")) });
    }
    if (path === "/api/rivals/groups" && req.method === "POST") {
      const result = createGroup(store, account, await readBody(req), now, newId);
      if (!result.ok) return json(res, 400, result);
      save();
      return json(res, 200, { ok: true, group: groupView(store, result.group, account, avatarOf, now) });
    }
    if (path === "/api/rivals/groups/code" && req.method === "POST") {
      const recent = (codeTries.get(account.id) ?? []).filter((at) => now - at < 600_000);
      if (recent.length >= 6) return json(res, 429, { ok: false, error: "Too many tries. Wait a few minutes, then try the code again." });
      codeTries.set(account.id, [...recent, now]);
      const body = await readBody(req);
      const result = joinWithCode(store, account, body.kind === "clan" || body.kind === "team" ? body.kind : undefined, body.code, now);
      if (!result.ok) return json(res, 400, result);
      save();
      return json(res, 200, { ok: true, group: groupView(store, result.group, account, avatarOf, now) });
    }
    const groupRoute = /^\/api\/rivals\/groups\/([\w-]{6,40})(?:\/(update|code|request|leave|close|transfer|ranks|invite|invite-answer|request-answer|member|clan-join|clan-leave|team-answer|team-remove))?$/.exec(path);
    if (groupRoute) {
      const group = groupTables(store).groups.find((g) => g.id === groupRoute[1]);
      if (!group) return json(res, 404, { ok: false, error: "That clan or team is gone." });
      if (!groupRoute[2] && req.method === "GET") return json(res, 200, { ok: true, group: groupView(store, group, account, avatarOf, now) });
      if (req.method !== "POST" || !groupRoute[2]) return json(res, 405, { ok: false, error: "Use POST." });
      const body = await readBody(req);
      const action = groupRoute[2];
      if (action === "clan-join" && body.code) {
        // A team joining a clan by code: same limit as players trying codes.
        const recent = (codeTries.get(account.id) ?? []).filter((at) => now - at < 600_000);
        if (recent.length >= 6) return json(res, 429, { ok: false, error: "Too many tries. Wait a few minutes, then try the code again." });
        codeTries.set(account.id, [...recent, now]);
      }
      const result =
        action === "update" ? updateGroup(store, account, group, body, saveImageDataUrl)
        : action === "code" ? newCode(store, account, group)
        : action === "request" ? requestToJoin(store, account, group, now)
        : action === "leave" ? leaveGroup(store, account, group)
        : action === "close" ? closeGroup(store, account, group)
        : action === "transfer" ? transferLeader(group, account, String(body.accountId ?? ""))
        : action === "ranks" ? setRanks(group, account, body.ranks, newId)
        : action === "invite" ? invitePlayer(store, account, group, findByUsername(db.accounts as any, String(body.username ?? "")) as any, now)
        : action === "invite-answer" ? answerInvite(store, account, group, body.accept === true, now)
        : action === "request-answer" ? answerRequest(store, account, group, String(body.accountId ?? ""), body.accept === true, now)
        : action === "clan-join" ? teamJoinClan(store, account, group, body, now)
        : action === "clan-leave" ? teamLeaveClan(store, account, group)
        : action === "team-answer" ? answerTeamRequest(store, account, group, String(body.teamId ?? ""), body.accept === true)
        : action === "team-remove" ? removeTeam(store, account, group, String(body.teamId ?? ""))
        : manageMember(group, account, String(body.accountId ?? ""), ["promote", "demote", "rank", "remove"].includes(String(body.action)) ? body.action : "rank", body.rankId);
      if (!result.ok) return json(res, 400, result);
      if (action === "update" || action === "ranks" || action === "member") pruneUploads();
      save();
      const still = groupTables(store).groups.includes(group);
      return json(res, 200, { ...result, group: still ? groupView(store, group, account, avatarOf, now) : null });
    }
    // Following players, clans and teams; blocking players.
    if (path === "/api/rivals/follow" && req.method === "POST") {
      const body = await readBody(req);
      const result = follow(store, account, body.kind, body.id, body.on !== false, now);
      if (!result.ok) return json(res, 400, result);
      save();
      return json(res, 200, result);
    }
    if (path === "/api/rivals/following" && req.method === "GET") return json(res, 200, { ok: true, ...followingView(store, account, avatarOf, now) });
    if (path === "/api/rivals/block" && req.method === "POST") {
      const body = await readBody(req);
      const result = blockPlayer(store, account, String(body.id ?? ""), body.on !== false, now);
      if (!result.ok) return json(res, 400, result);
      save();
      return json(res, 200, result);
    }
    if (path === "/api/rivals/blocked" && req.method === "GET") return json(res, 200, { ok: true, players: blockedList(store, account, avatarOf, now) });
    if (path === "/api/rivals/leaderboards" && req.method === "GET") {
      return json(res, 200, { ok: true, ...leaderboard(store, account, url.searchParams.get("board") || "players", url.searchParams.get("region") || "global", avatarOf, now) });
    }
    if (path === "/api/rivals/deck" && req.method === "GET") {
      return json(res, 200, { ok: true, players: rivalsDeck(store, account, { family: url.searchParams.get("family") || "all" }, avatarOf, now) });
    }
    if (path === "/api/rivals/swipe" && req.method === "POST") {
      const body = await readBody(req);
      const result = rivalsSwipe(store, account, String(body.id ?? ""), Boolean(body.like), now, newId);
      if (!result.ok) return json(res, 404, result);
      save();
      return json(res, 200, result);
    }
    if (path === "/api/rivals/matches" && req.method === "GET") {
      // Testers always have KOBA Tester in their chats (testing.ts), online and ready to answer.
      if (isTester(account as any)) { testAction(store, account as any, "buddy", {}, now, newId); save(); }
      return json(res, 200, { ok: true, ...rivalsMatches(store, account, avatarOf, now) });
    }
    const chat = /^\/api\/rivals\/matches\/([a-z0-9-]{6,40})\/(messages|unmatch)$/.exec(path);
    if (chat && chat[2] === "messages" && req.method === "GET") {
      const result = rivalsMessages(store, account, chat[1], now);
      if (!result.ok) return json(res, 404, result);
      save();
      return json(res, 200, result);
    }
    if (chat && chat[2] === "messages" && req.method === "POST") {
      const body = await readBody(req);
      // A GIF must come from KLIPY's own image hosts; anything else is refused.
      const gif = body.gif === undefined || body.gif === null ? null : cleanSentGif(body.gif);
      if (body.gif && !gif) return json(res, 400, { ok: false, error: "That GIF can't be sent." });
      const result = rivalsSend(store, account, chat[1], body.text, now, newId, gif);
      if (!result.ok) return json(res, 400, result);
      // In a chat with KOBA Tester (testing.ts), it answers straight away.
      buddyReply(store, chat[1], { text: String(body.text ?? ""), gif }, now, newId);
      save();
      if (gif) klipyShared(gif.id, klipyCustomerId(account.id)).catch(() => undefined);
      return json(res, 200, result);
    }
    if (chat && chat[2] === "unmatch" && req.method === "POST") {
      const result = rivalsUnmatch(store, account, chat[1], now);
      if (!result.ok) return json(res, 404, result);
      save();
      return json(res, 200, result);
    }
    if (path === "/api/rivals/report" && req.method === "POST") {
      const body = await readBody(req);
      const result = rivalsReport(store, account, String(body.id ?? ""), body.reason, body.detail, now, newId);
      if (!result.ok) return json(res, 404, result);
      audit(account.email || account.name, "Rivals report", `${String(body.reason ?? "Other")} about ${String(body.id ?? "")}`);
      save();
      return json(res, 200, result);
    }
    return json(res, 404, { ok: false, error: "Not found." });
  }

  if (path === "/api/auth/password" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    const body = await readBody(req);
    const next = String(body.next ?? "");
    if (next.length < 8) return json(res, 400, { ok: false, error: "Use a new password with at least 8 characters." });
    if (account.passwordHash) {
      const key = account.email || account.id;
      const throttle = loginThrottle(req, key);
      if (throttle) return json(res, 429, { ok: false, error: throttle });
      if (!verifyPassword(String(body.current ?? ""), account.passwordHash)) {
        noteLoginFailure(req, key);
        return json(res, 401, { ok: false, error: "Your current password is incorrect." });
      }
      clearLoginFailures(req, key);
    }
    account.passwordHash = hashPassword(next);
    // Every other device signs out; this one stays signed in.
    const current = sessionToken(req);
    sessions.endForAccount(account.id, current);
    save();
    return json(res, 200, { ok: true });
  }

  // ── Account lifecycle (account-lifecycle.ts): deactivate, delete with a 30-day hold, reactivate, download ──
  if ((path === "/api/auth/delete" || path === "/api/auth/deactivate") && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    const deleting = path === "/api/auth/delete";
    const body = await readBody(req);
    const word = deleting ? "DELETE" : "DEACTIVATE";
    if (String(body.confirm ?? "").trim().toUpperCase() !== word) return json(res, 400, { ok: false, error: `Type ${word} to confirm.` });
    if (account.passwordHash && !verifyPassword(String(body.password ?? ""), account.passwordHash)) {
      return json(res, 401, { ok: false, error: "Your password is incorrect." });
    }
    if (deleting) {
      const blocked = blocksDeletion(account);
      if (blocked) return json(res, 409, { ok: false, error: blocked });
    }
    closeAccount(account as any, deleting ? "deleted" : "deactivated", Date.now());
    sessions.endForAccount(account.id);
    audit(account.email || account.name, deleting ? "Account deleted" : "Account deactivated", deleting ? "Scheduled for removal in 30 days; signing in before then restores it" : "Hidden until the owner signs in and reactivates");
    save();
    res.setHeader("Set-Cookie", sessionCookie(req, "", 0));
    return json(res, 200, { ok: true, ...lifecycleView(account as any) });
  }

  if (path === "/api/auth/reactivate" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (!isActive(account as any)) {
      reopenAccount(account as any);
      audit(account.email || account.name, "Account reactivated", "Restored by the owner after signing in");
      save();
    }
    return json(res, 200, { ok: true, status: "active" });
  }

  if (path === "/api/auth/export" && req.method === "GET") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    const body = JSON.stringify(accountExport(db as any, account as any, Date.now()), null, 2);
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="koba-account-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    });
    return res.end(body);
  }

  if (path === "/api/auth/preferences" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    const body = await readBody(req);
    const timezone = validTimezone(body.timezone);
    if (!timezone) return json(res, 400, { ok: false, error: "Choose a valid timezone." });
    account.timezone = timezone;
    account.clockFormat = clockFormat(body.clockFormat);
    session.timezone = timezone;
    session.clockFormat = account.clockFormat;
    save();
    return json(res, 200, { ok: true, timezone, clockFormat: account.clockFormat });
  }

  if (path === "/api/auth/business" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (account.role === "owner") return json(res, 200, { ok: true, session: { ...session, profile: profileFor(session) } });
    account.role = "owner";
    account.kobaId = generateKobaId("owner");
    save();
    Object.assign(session, sessionFor(account));
    session.role = "owner";
    session.guildId = DEFAULT_GUILD_ID || session.guildId;
    sessions.touch();
    return json(res, 200, { ok: true, session: { ...session, profile: profileFor(session) } });
  }

  if (path === "/api/auth/guild" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const body = await readBody(req);
    const guildId = String(body.guildId ?? "").trim();
    if (!SNOWFLAKE.test(guildId)) return json(res, 400, { ok: false, error: "A Discord server ID is 15–25 digits." });
    if (BRIDGE_SECRET) {
      try {
        await assertGuildAccess(session, guildId);
      } catch (err: any) {
        return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not verify that server." });
      }
    }
    session.guildId = guildId;
    sessions.touch();
    account.guildIds = [...new Set([...(account.guildIds ?? []), guildId])].slice(-20);
    // A manual connect is an explicit override of an earlier disconnect, so
    // KOBAbot's owner auto-link may manage this server again.
    account.unlinkedGuildIds = (account.unlinkedGuildIds ?? []).filter((id) => id !== guildId);
    save();
    return json(res, 200, { ok: true, guildId });
  }

  if (path === "/api/auth/guild" && req.method === "DELETE") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const body = await readBody(req);
    const guildId = String(body.guildId ?? session.guildId ?? "").trim();
    if (!SNOWFLAKE.test(guildId)) return json(res, 400, { ok: false, error: "A Discord server ID is 15–25 digits." });
    account.guildIds = (account.guildIds ?? []).filter((id) => id !== guildId);
    // Remember intentional removals so KOBAbot's owner auto-link cannot add the
    // stale server straight back on its next plan poll.
    account.unlinkedGuildIds = [...new Set([...(account.unlinkedGuildIds ?? []), guildId])].slice(-50);
    if (session.guildId === guildId) session.guildId = "";
    sessions.touch();
    save();
    return json(res, 200, { ok: true, guildId, guildIds: account.guildIds });
  }

  // Bulk-network quote requests from the public pricing page. The lead is stored
  // first so a failed notification cannot lose it, then emailed to business@.
  if (path === "/api/quote" && req.method === "POST") {
    const body = await readBody(req);
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const network = String(body.network ?? "").trim();
    const note = String(body.note ?? "").trim();
    const servers = Math.trunc(Number(body.servers) || 0);
    if (name.length < 2 || name.length > 80) return json(res, 400, { ok: false, error: "Tell us the name we should reply to." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) {
      return json(res, 400, { ok: false, error: "That email address does not look right." });
    }
    if (network.length > 120) return json(res, 400, { ok: false, error: "Keep the server or network name under 120 characters." });
    if (note.length > 1200) return json(res, 400, { ok: false, error: "Keep the note under 1200 characters." });
    if (!Number.isFinite(servers) || servers < 10 || servers > 500) {
      return json(res, 400, { ok: false, error: "Bulk rates start at 10 game servers. Use the dashboard add-on below that." });
    }
    if (!allowQuoteRequest(clientAddress(req))) {
      return json(res, 429, { ok: false, error: "Too many quote requests from this connection. Try again in an hour." });
    }
    // Honeypot: people never see this field, so a filled one is a bot. It is
    // checked after the limiter so a bot cannot skip its budget, and answered as
    // if it worked so the bot does not learn to retry.
    if (String(body.company ?? "").trim()) return json(res, 200, { ok: true, emailed: false });
    const lead = {
      id: `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      email,
      network,
      servers,
      note,
      at: Date.now(),
      emailed: false,
    };
    db.quotes.unshift(lead);
    // Only the newest leads are kept in the JSON database; the mailbox is the
    // long-term record.
    db.quotes = db.quotes.slice(0, 500);
    save();
    if (RESEND_API_KEY) {
      try {
        await resendRequest("/emails", {
          method: "POST",
          body: {
            from: "KOBA <business@koba.games>",
            to: ["business@koba.games"],
            reply_to: email,
            subject: `Bulk quote: ${servers} game servers · ${name}`,
            text: [
              `Servers needed: ${servers}`,
              `Name: ${name}`,
              `Email: ${email}`,
              `Server/network: ${network || "(not given)"}`,
              note ? `\n${note}` : "",
            ].join("\n"),
          },
        });
        lead.emailed = true;
        save();
      } catch (err) {
        // The lead is already stored; the founder can still read it in db.json.
        console.error("Bulk quote email failed:", err instanceof Error ? err.message : err);
      }
    }
    return json(res, 200, { ok: true, emailed: lead.emailed });
  }

  // Bulk quote leads for the staff dashboard card. The address allowlist keeps
  // customer accounts from reading other people's contact details.
  // Quote leads, the blacklist and undelivered email live on the staff dashboard (admin.ts) now.
  if (path === "/api/owner/quotes" || path === "/api/owner/blacklist" || path === "/api/email/webhook-deliveries" || path.startsWith("/api/email/dead-letters")) {
    return json(res, 410, { ok: false, error: "Staff tools moved to the staff dashboard at admin.koba.games.", moved: true });
  }

  if (path === "/api/plan" && req.method === "GET") {
    const session = sessionOf(req);
    if (!session || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const requested = String(url.searchParams.get("guild") ?? "").trim();
    const guildId = requested || session.guildId || "";
    if (!SNOWFLAKE.test(guildId)) return json(res, 400, { ok: false, error: "Connect a Discord server first." });
    try {
      await assertGuildAccess(session, guildId);
      const account = accountForSession(session);
      const actor = account?.discordId ? `?actor=${encodeURIComponent(account.discordId)}` : "";
      const result = await callBridge(`/v1/guilds/${guildId}/plan${actor}`);
      const checkoutOptions = Object.fromEntries(
        (["pro", "max"] as BillingTier[]).map((tier) => [tier, Object.fromEntries(BILLING_INTERVALS.map((interval) => [interval, checkoutOption(tier, interval)]))]),
      );
      const lifetime = {
        available: Boolean(stripeReady && (STRIPE_LIFETIME_PRICES.pro || STRIPE_LIFETIME_PRICES.max)),
        pro: Boolean(stripeReady && STRIPE_LIFETIME_PRICES.pro),
        max: Boolean(stripeReady && STRIPE_LIFETIME_PRICES.max),
        slots: FOUNDER_SLOTS,
        left: founderSlotsLeft(account?.id ?? ""),
        owned: account?.planLifetime ?? null,
        founder: Boolean(account?.founder),
      };
      const addon = {
        available: Boolean(stripeReady && seatPrice("month") && account && activeSubscription(account) && !planRevoked(account) && !bundleInterval(account)),
        // Stripe keeps every item on one subscription to the same billing period, and seats are sold monthly or yearly.
        bundle: Boolean(account && bundleInterval(account)),
        // The game server half works without Discord; attaching the seat half needs a
        // linked Discord account, so the dashboard asks for one instead of blocking the sale.
        linkRequired: Boolean(stripeReady && seatPrice("month") && account && activeSubscription(account) && !account.discordId),
        extraServers: Math.max(0, Number(account?.extraServers) || 0),
        max: MAX_EXTRA_SERVERS,
        monthly: Boolean(seatPrice("month")),
        yearly: Boolean(seatPrice("year")),
      };
      return json(res, 200, {
        ...result,
        addon,
        checkoutAvailable: checkoutReady,
        checkoutProvider: stripeReady ? "stripe" : legacyCheckoutUrl ? "external" : null,
        checkoutOptions,
        lifetime,
        planInterval: account?.planInterval ?? null,
        portalAvailable: Boolean(stripeConfigured && account?.stripeCustomerId),
        subscriptionActive: Boolean(account && activeSubscription(account)),
        revoked: planRevoked(account),
        accountPlan: planRevoked(account) ? "basic" : account?.plan ?? "basic",
      });
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not load the plan." });
    }
  }

  if (path === "/api/plan/trial" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    if (account.planLifetime) return json(res, 409, { ok: false, code: "lifetime_active", error: "This account already has a lifetime plan, so it does not need a trial." });
    if (planRevoked(account)) {
      return json(res, 403, { ok: false, code: "plan_revoked", error: "Access is on Basic after a chargeback. Solve the dispute or buy a plan to start a trial." });
    }
    if (!account.discordId) return json(res, 400, { ok: false, code: "discord_required", error: "Link Discord first so KOBAbot can verify who owns this server." });
    if (!session.guildId) return json(res, 400, { ok: false, error: "Connect the Discord server first." });
    const body = await readBody(req);
    const tier = body.tier === "max" ? "max" : body.tier === "pro" ? "pro" : null;
    if (!tier) return json(res, 400, { ok: false, error: "Choose Pro or Max for the trial." });
    try {
      const result = await callBridge(`/v1/guilds/${session.guildId}/plan/trial`, {
        method: "POST",
        body: { tier, actorId: account.discordId },
      });
      account.requestedPlan = undefined;
      account.plan = result.plan?.id === "max" ? "max" : result.plan?.id === "pro" ? "pro" : account.plan ?? "basic";
      account.planTrial = Boolean(result.plan?.trial);
      account.planStatus = result.plan?.trial ? "trialing" : account.planStatus;
      account.planExpiresAt = Number(result.plan?.expiresAt) || null;
      session.requestedPlan = undefined;
      save();
      return json(res, 200, result);
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not start the trial." });
    }
  }

  if (path === "/api/plan/checkout" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const body = await readBody(req);
    const tier = billingTier(body.tier) ?? "pro";
    const interval = billingInterval(body.interval);
    if (account.planLifetime && TIER_RANK[tier] <= TIER_RANK[account.planLifetime]) {
      return json(res, 409, { ok: false, code: "lifetime_active", error: `This account already has ${account.planLifetime === "max" ? "Max" : "Pro"} for life. Nothing to buy.` });
    }
    if (activeSubscription(account)) {
      return json(res, 409, {
        ok: false,
        code: "subscription_active",
        error: "This account already has a subscription. Use Manage billing to change or cancel it.",
      });
    }
    const lockKey = `checkout:${account.id}`;
    if (billingLocks.has(lockKey)) {
      return json(res, 409, { ok: false, code: "checkout_in_progress", error: "A checkout is already being created. Please wait a moment." });
    }
    if (!allowBillingAttempt(lockKey)) {
      return json(res, 429, {
        ok: false,
        code: "rate_limited",
        error: "Too many checkout attempts. Please wait a few minutes before trying again.",
        retryAfter: Math.ceil(BILLING_ATTEMPT_WINDOW_MS / 1000),
      });
    }
    billingLocks.add(lockKey);
    try {
      if (stripeReady) {
        const price = stripePrice(tier, interval);
        if (!price) {
          return json(res, 501, {
            ok: false,
            code: "interval_unavailable",
            error: interval !== "month" ? `Paying ${INTERVAL_WORDS[interval]} is not connected yet. Choose another billing period or start the trial.` : "Card checkout is not connected for this plan yet. Start the trial or contact business@koba.games.",
          });
        }
        try {
          const customer = await ensureStripeCustomer(account);
          const origin = requestOrigin(req);
          const checkout = await stripeRequest<any>("checkout/sessions", {
            body: {
              mode: "subscription",
              customer,
              client_reference_id: account.id,
              line_items: [{ price, quantity: 1 }],
              success_url: `${origin}/business/app/?checkout=success#/owner`,
              cancel_url: `${origin}/business/app/?checkout=cancelled#/owner`,
              allow_promotion_codes: true,
              billing_address_collection: "auto",
              metadata: { accountId: account.id, tier, interval, ...(session.guildId ? { guildId: session.guildId } : {}) },
              subscription_data: { metadata: { accountId: account.id, tier, interval } },
            },
            // Reuse the same session for rapid retries, but not across different
            // plans or long enough for a deliberate second purchase.
            idempotencyKey: `koba-checkout-${account.id}-${tier}-${interval}-${session.guildId || "none"}-${Math.floor(Date.now() / 300_000)}`,
          });
          if (!checkout?.url) throw new Error("Stripe did not return a checkout URL.");
          recordBillingAttempt(lockKey);
          return json(res, 200, { ok: true, url: checkout.url, tier, interval, provider: "stripe" });
        } catch (err) {
          console.error("Stripe checkout failed:", err instanceof Error ? err.message : err);
          return json(res, 502, { ok: false, error: "Card checkout is temporarily unavailable. Please try again or start the trial." });
        }
      }
      if (legacyCheckoutUrl && interval === "month") {
        const target = new URL(legacyCheckoutUrl);
        target.searchParams.set("plan", tier);
        if (session.guildId) target.searchParams.set("guild", session.guildId);
        recordBillingAttempt(lockKey);
        return json(res, 200, { ok: true, url: target.toString(), tier, interval, provider: "external" });
      }
      return json(res, 501, {
        ok: false,
        code: interval !== "month" ? "interval_unavailable" : "checkout_unavailable",
        error: interval !== "month" ? `Paying ${INTERVAL_WORDS[interval]} is not connected yet. Choose another billing period or start the trial.` : "Card checkout is not connected on this site yet. Start the 60-day trial or contact business@koba.games.",
      });
    } finally {
      billingLocks.delete(lockKey);
    }
  }

  // Founder lifetime: one payment for Pro or Max for good, while founder slots last.
  if (path === "/api/plan/lifetime" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const body = await readBody(req);
    const tier = billingTier(body.tier);
    if (!tier) return json(res, 400, { ok: false, error: "Choose Pro or Max." });
    const price = STRIPE_LIFETIME_PRICES[tier];
    if (!stripeReady || !price) return json(res, 501, { ok: false, code: "lifetime_unavailable", error: "Founder lifetime checkout is not open yet." });
    if (planRevoked(account)) return json(res, 403, { ok: false, code: "plan_revoked", error: "Lifetime cannot be bought while a chargeback is open. Contact business@koba.games." });
    if (account.planLifetime && TIER_RANK[account.planLifetime] >= TIER_RANK[tier]) {
      return json(res, 409, { ok: false, code: "lifetime_active", error: "This account already has this lifetime plan." });
    }
    if (account.planLifetime) {
      return json(res, 409, { ok: false, code: "lifetime_upgrade", error: "To move a Pro lifetime plan to Max, contact business@koba.games so the price you paid is counted." });
    }
    if (activeSubscription(account)) {
      return json(res, 409, { ok: false, code: "subscription_active", error: "Cancel your current subscription in Manage billing first, then buy lifetime, so you are not charged twice." });
    }
    // The Founder role goes to a Discord account, and a linked Discord makes slot hoarding with throwaway accounts harder.
    if (!account.discordId) return json(res, 409, { ok: false, code: "discord_required", error: "Link your Discord account first. The Founder role is given to it." });
    const lockKey = `lifetime:${account.id}`;
    if (billingLocks.has(lockKey)) return json(res, 409, { ok: false, code: "checkout_in_progress", error: "A checkout is already being created. Please wait a moment." });
    if (!allowBillingAttempt(lockKey)) {
      return json(res, 429, { ok: false, code: "rate_limited", error: "Too many checkout attempts. Please wait a few minutes before trying again.", retryAfter: Math.ceil(BILLING_ATTEMPT_WINDOW_MS / 1000) });
    }
    // The check and the hold happen together, before any await, so two buyers cannot both take the last slot.
    if (founderSlotsLeft(account.id) <= 0) return json(res, 410, { ok: false, code: "sold_out", error: "Founder lifetime is sold out." });
    const hold = { key: `pending:${account.id}:${Date.now()}`, accountId: account.id, until: Date.now() + FOUNDER_HOLD_MS };
    db.founderHolds = [...founderHolds().filter((entry) => entry.accountId !== account.id), hold];
    save();
    billingLocks.add(lockKey);
    try {
      const customer = await ensureStripeCustomer(account);
      const origin = requestOrigin(req);
      const checkout = await stripeRequest<any>("checkout/sessions", {
        body: {
          mode: "payment",
          customer,
          client_reference_id: account.id,
          line_items: [{ price, quantity: 1 }],
          success_url: `${origin}/business/app/?checkout=success#/owner`,
          cancel_url: `${origin}/business/app/?checkout=cancelled#/owner`,
          expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
          billing_address_collection: "auto",
          metadata: { accountId: account.id, tier, lifetime: "1" },
          payment_intent_data: { metadata: { accountId: account.id, tier, lifetime: "1" } },
        },
        idempotencyKey: `koba-lifetime-${account.id}-${tier}-${Math.floor(Date.now() / 300_000)}`,
      });
      if (!checkout?.url) throw new Error("Stripe did not return a checkout URL.");
      hold.key = String(checkout.id || hold.key);
      save();
      recordBillingAttempt(lockKey);
      return json(res, 200, { ok: true, url: checkout.url, tier, provider: "stripe" });
    } catch (err) {
      db.founderHolds = founderHolds().filter((entry) => entry !== hold);
      save();
      console.error("Stripe lifetime checkout failed:", err instanceof Error ? err.message : err);
      return json(res, 502, { ok: false, error: "Card checkout is temporarily unavailable. Please try again." });
    } finally {
      billingLocks.delete(lockKey);
    }
  }

  // Sends the code a paid change needs. The address comes from the account, never
  // from the request, so a hijacked session cannot have it sent somewhere else.
  if (path === "/api/plan/step-up" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    if (!stepUpEnabled()) {
      return json(res, 501, {
        ok: false,
        code: "stepup_unavailable",
        error: "Email confirmation is not configured on this dashboard. Contact business@koba.games to change your plan.",
      });
    }
    if (!account.email) return json(res, 400, { ok: false, error: "This account has no email address to confirm with." });
    try {
      const sent = await sendStepUpCode(account);
      if (!sent.ok) return json(res, sent.status, { ok: false, code: sent.code, error: sent.error });
      return json(res, 200, { ok: true, sentTo: maskEmail(account.email), expiresIn: Math.round(STEPUP_TTL_MS / 1000) });
    } catch (err) {
      console.error("Step-up code send failed:", err instanceof Error ? err.message : err);
      return json(res, 502, { ok: false, code: "stepup_send_failed", error: "Could not send the confirmation email. Please try again." });
    }
  }

  if (path === "/api/plan/addon" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    if (planRevoked(account)) {
      return json(res, 403, { ok: false, code: "plan_revoked", error: "Extra servers cannot be changed while a chargeback is open. Contact business@koba.games." });
    }
    if (!stripeReady) {
      return json(res, 501, {
        ok: false,
        code: "addon_unavailable",
        error: "Extra servers are not sold on this site yet. Contact business@koba.games and we'll add one to your plan.",
      });
    }
    const subscriptionId = account.stripeSubscriptionId;
    if (!subscriptionId || !activeSubscription(account)) {
      return json(res, 409, { ok: false, code: "no_subscription", error: "Start or buy a Pro or Max plan first, then add servers to it." });
    }
    const body = await readBody(req);
    const request = seatRequestFrom(body);
    if (!isSeatRequest(request)) return json(res, request.status, { ok: false, code: request.code, error: request.error });
    if (request.op === "add" && bundleInterval(account)) {
      return json(res, 409, { ok: false, code: "bundle_interval", error: `Extra servers are billed monthly or yearly, and your plan renews ${INTERVAL_WORDS[account.planInterval as BillingInterval]}. Contact business@koba.games to add a server.` });
    }
    const { op, interval, price, quantity } = request;
    // One id per click, reused on a retry: a request that timed out after Stripe
    // applied it is replayed instead of buying the server twice.
    const requestId = String(body.requestId ?? "").trim();
    const replayId = /^[A-Za-z0-9_-]{8,64}$/.test(requestId) ? requestId : "";
    const lockKey = `addon:${account.id}`;
    if (billingLocks.has(lockKey)) {
      return json(res, 409, { ok: false, code: "checkout_in_progress", error: "A billing change is already in progress. Please wait a moment." });
    }
    if (!allowBillingAttempt(lockKey)) {
      return json(res, 429, {
        ok: false,
        code: "rate_limited",
        error: "Too many billing changes. Please wait a few minutes before trying again.",
        retryAfter: Math.ceil(BILLING_ATTEMPT_WINDOW_MS / 1000),
      });
    }
    billingLocks.add(lockKey);
    try {
      try {
        const subscription = await stripeRequest<any>(`subscriptions/${encodeURIComponent(subscriptionId)}`, { method: "GET" });
        const items: any[] = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
        const seatIds = seatPriceIds();
        const seatItem = items.find((item) => seatIds.includes(String(item?.price?.id || "")));
        // One interval per subscription keeps Stripe from mixing a monthly and a
        // yearly seat item on the same plan. Removing keeps whatever interval the
        // item already has, so only an add can mismatch.
        if (op === "add" && seatItem && String(seatItem?.price?.id || "") !== price) {
          return json(res, 409, {
            ok: false,
            code: "interval_mismatch",
            error: "Your extra servers are already billed on the other interval. Change them in Manage billing, or contact business@koba.games.",
          });
        }
        const change = buildSeatChange(items, op, quantity, price);
        if (!isSeatChange(change)) return json(res, 409, { ok: false, code: change.code, error: change.error });
        // A preview's date is reused so the invoice matches the amount quoted.
        const proration = prorationDateFrom(body.prorationDate);
        if (!proration.ok) {
          return json(res, 409, {
            ok: false,
            code: "quote_expired",
            error: "That price quote is too old to rely on. Check the new amount and confirm again.",
          });
        }
        const prorationDate = proration.date;
        // A change that carries a quote must carry the amount too: a timestamp
        // alone cannot prove the customer ever saw a figure, and would let a stale
        // page through the check below.
        const blank = (value: unknown) => value === undefined || value === null || value === "";
        if (!blank(body.prorationDate) && (blank(body.quotedAmount) || !Number.isFinite(Number(body.quotedAmount)))) {
          return json(res, 400, {
            ok: false,
            code: "quote_incomplete",
            error: "Reload the dashboard and confirm the price again before this change is applied.",
          });
        }
        // Best effort: the same two reads the preview does, so the log records what
        // this change did to the next invoice instead of a guess. A failure here
        // must not block a change the customer already confirmed.
        let quoted: { amountDue: number; currency: string } | null = null;
        try {
          quoted = await seatChangeAmount(subscriptionId, change.updateItems, prorationDate);
        } catch (err) {
          console.error("Stripe add-on quote failed:", err instanceof Error ? err.message : err);
        }
        // The customer confirmed a figure. If Stripe now prices the same instant
        // differently, refuse and hand back the real number instead of charging
        // something they never saw.
        const confirmedAmount = Number(body.quotedAmount);
        if (quoted && Number.isFinite(confirmedAmount) && confirmedAmount !== quoted.amountDue) {
          return json(res, 409, {
            ok: false,
            code: "quote_changed",
            error: `The price is now ${formatMoneyMinor(quoted.amountDue, quoted.currency)}${quoted.amountDue < 0 ? " as a credit" : ""}. Review it and confirm again.`,
            amountDue: quoted.amountDue,
            credit: quoted.amountDue < 0,
            currency: quoted.currency,
            formatted: formatMoneyMinor(quoted.amountDue, quoted.currency),
            proratedAt: prorationDate,
          });
        }
        // Past every quote check, adding servers costs money: ask for the code that
        // proves the person at the keyboard owns the account, not just the cookie.
        if (op === "add" && stepUpEnabled()) {
          if (!String(body.stepUp ?? "").trim()) {
            return json(res, 403, { ok: false, code: "stepup_required", error: "Confirm this charge with the code we email you." });
          }
          const verified = consumeStepUpCode(account.id, String(body.stepUp));
          if (!verified.ok) return json(res, 403, { ok: false, code: verified.code, error: verified.error });
        }
        const updated = await stripeRequest<any>(`subscriptions/${encodeURIComponent(subscriptionId)}`, {
          body: { items: change.updateItems, proration_behavior: "create_prorations", proration_date: prorationDate },
          // The click id is what makes a retry replayable. Without one (older
          // clients) the target quantity is used, which at least makes two
          // identical repeats of the same final count one Stripe request.
          idempotencyKey: `koba-seat-${account.id}-${op}-${replayId || change.target}`,
        });
        recordBillingAttempt(lockKey);
        applyStripeSubscription(account, updated);
        // Reconcile with the invoice Stripe will actually send, so the log stops
        // being a projection as soon as the proration line exists.
        const settled = await reconciledLine(subscriptionId, prorationDate);
        logBillingChange({
          accountId: account.id,
          email: account.email,
          op,
          quantity,
          interval,
          target: change.target,
          proratedAt: prorationDate,
          amountDue: quoted ? quoted.amountDue : null,
          currency: quoted?.currency ?? "usd",
          status: String(updated?.status || ""),
          ...settled,
        });
        return json(res, 200, {
          ok: true,
          extraServers: Math.max(0, Number(account.extraServers) || 0),
          removed: op === "remove" ? quantity : 0,
          interval,
          proratedAt: prorationDate,
          pending: Boolean(updated?.pending_update),
        });
      } catch (err) {
        console.error("Stripe add-on failed:", err instanceof Error ? err.message : err);
        return json(res, 502, { ok: false, error: "Could not update your extra servers right now. Please try again or contact business@koba.games." });
      }
    } finally {
      billingLocks.delete(lockKey);
    }
  }

  // Why was I charged? The add-on audit log, scoped to the signed-in account.
  if (path === "/api/plan/changes" && req.method === "GET") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in to see billing changes." });
    const mine = db.billingChanges.filter((entry) => entry.accountId === account.id);
    return json(res, 200, { ok: true, changes: mine.slice(0, 25), total: mine.length });
  }

  // The same log as a file, for support and bookkeeping.
  if (path === "/api/plan/changes/export" && req.method === "GET") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in to export billing changes." });
    const mine = db.billingChanges.filter((entry) => entry.accountId === account.id);
    const rows = mine.slice(0, 1000);
    const money = (value: number | null | undefined) =>
      value === null || value === undefined ? "" : (Number(value) / 100).toFixed(2);
    // A leading =, +, - or @ makes a spreadsheet treat a text cell as a formula.
    // Strings that are just numbers (amounts, counts) are left alone.
    const cell = (value: unknown) => {
      if (value === null || value === undefined) return "";
      const text = String(value);
      const numeric = text !== "" && Number.isFinite(Number(text));
      const safe = !numeric && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const header = ["changed_at", "kind", "plan", "servers", "interval", "extra_servers_after", "quoted", "settled", "currency", "invoice", "status", "ends_at"];
    const lines = rows.map((entry) =>
      [
        new Date(entry.at).toISOString(),
        entry.op,
        entry.plan ?? "",
        entry.quantity,
        entry.interval,
        entry.target,
        money(entry.amountDue),
        money(entry.settledAmount),
        entry.settledCurrency || entry.currency,
        entry.invoiceId ?? "",
        entry.status,
        entry.endsAt ? new Date(entry.endsAt * 1000).toISOString() : "",
      ]
        .map(cell)
        .join(","),
    );
    res.writeHead(200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="koba-billing-${account.id}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      // A capped export says so in the response, not only in the dashboard.
      "X-Export-Rows": String(rows.length),
      "X-Export-Total": String(mine.length),
      "X-Export-Truncated": rows.length < mine.length ? "1" : "0",
    });
    res.end(`${[header.join(","), ...lines].join("\n")}\n`);
    return;
  }

  // Prices a seat change without applying it, so the confirm step can name the
  // amount. A preview writes nothing, so it never spends a billing slot.
  if (path === "/api/plan/addon/preview" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    if (planRevoked(account)) {
      return json(res, 403, { ok: false, code: "plan_revoked", error: "Extra servers cannot be changed while a chargeback is open. Contact business@koba.games." });
    }
    if (!stripeReady) return json(res, 501, { ok: false, code: "addon_unavailable", error: "Extra servers are not sold on this site yet." });
    const subscriptionId = account.stripeSubscriptionId;
    if (!subscriptionId || !activeSubscription(account)) {
      return json(res, 409, { ok: false, code: "no_subscription", error: "Start or buy a Pro or Max plan first, then add servers to it." });
    }
    const body = await readBody(req);
    const request = seatRequestFrom(body);
    if (!isSeatRequest(request)) return json(res, request.status, { ok: false, code: request.code, error: request.error });
    if (request.op === "add" && bundleInterval(account)) {
      return json(res, 409, { ok: false, code: "bundle_interval", error: `Extra servers are billed monthly or yearly, and your plan renews ${INTERVAL_WORDS[account.planInterval as BillingInterval]}. Contact business@koba.games to add a server.` });
    }
    const { op, interval, price, quantity } = request;
    // Price checks never queue behind a change, and never lock a customer out of
    // one; they only stop a loop from spending somebody's Stripe quota.
    const previewKey = `addon-preview:${account.id}`;
    if (!allowBillingAttempt(previewKey, ADDON_PREVIEW_MAX_ATTEMPTS)) {
      return json(res, 429, {
        ok: false,
        code: "rate_limited",
        error: "Too many price checks. Please wait a few minutes before trying again.",
        retryAfter: Math.ceil(BILLING_ATTEMPT_WINDOW_MS / 1000),
      });
    }
    recordBillingAttempt(previewKey);
    const lockKey = `addon:${account.id}`;
    if (billingLocks.has(lockKey)) {
      return json(res, 409, { ok: false, code: "checkout_in_progress", error: "A billing change is already in progress. Please wait a moment." });
    }
    try {
      const subscription = await stripeRequest<any>(`subscriptions/${encodeURIComponent(subscriptionId)}`, { method: "GET" });
      const items: any[] = Array.isArray(subscription?.items?.data) ? subscription.items.data : [];
      const seatItem = items.find((item) => seatPriceIds().includes(String(item?.price?.id || "")));
      if (op === "add" && seatItem && String(seatItem?.price?.id || "") !== price) {
        return json(res, 409, { ok: false, code: "interval_mismatch", error: "Your extra servers are already billed on the other interval." });
      }
      const change = buildSeatChange(items, op, quantity, price);
      if (!isSeatChange(change)) return json(res, 409, { ok: false, code: change.code, error: change.error });
      const prorationDate = Math.floor(Date.now() / 1000);
      const { amountDue, currency } = await seatChangeAmount(subscriptionId, change.updateItems, prorationDate);
      return json(res, 200, {
        ok: true,
        op,
        target: change.target,
        amountDue,
        credit: amountDue < 0,
        currency,
        formatted: formatMoneyMinor(amountDue, currency),
        proratedAt: prorationDate,
      });
    } catch (err) {
      console.error("Stripe add-on preview failed:", err instanceof Error ? err.message : err);
      return json(res, 502, { ok: false, error: "Could not price that change right now. Please try again." });
    }
  }

  // Self-serve Discord-server seats from the dashboard: attach this server,
  // release it, or move a seat here from another one. The bridge re-checks that
  // the caller owns or manages the Discord server before anything changes.
  if (path === "/api/plan/seat" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    if (planRevoked(account)) {
      return json(res, 403, { ok: false, code: "plan_revoked", error: "Seats stay on Basic while a chargeback is open. Contact business@koba.games." });
    }
    if (!account.discordId) return json(res, 409, { ok: false, code: "discord_required", error: "Link your Discord account before moving seats." });
    const body = await readBody(req);
    const action = String(body.action ?? "").trim();
    if (!["attach", "detach", "transfer"].includes(action)) return json(res, 400, { ok: false, error: "Unknown seat action." });
    const guildId = String(body.guildId ?? session.guildId ?? "").trim();
    if (!SNOWFLAKE.test(guildId)) return json(res, 400, { ok: false, error: "Connect a Discord server first." });
    const payload: Record<string, unknown> = { actorId: account.discordId };
    if (action === "transfer") {
      const fromGuildId = String(body.fromGuildId ?? "").trim();
      if (!SNOWFLAKE.test(fromGuildId)) return json(res, 400, { ok: false, error: "Choose the server to move the seat from." });
      payload.fromGuildId = fromGuildId;
    }
    try {
      const result = await callBridge(`/v1/guilds/${guildId}/plan/${action}`, { method: "POST", body: payload });
      return json(res, 200, result);
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not move that seat." });
    }
  }

  if (path === "/api/plan/portal" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account || session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    if (!stripeConfigured) return json(res, 501, { ok: false, error: "Billing management is not connected on this site yet." });
    if (!account.stripeCustomerId) return json(res, 400, { ok: false, code: "no_billing_account", error: "There is no billing account yet. Choose a plan first." });
    const lockKey = `portal:${account.id}`;
    if (billingLocks.has(lockKey)) {
      return json(res, 409, { ok: false, code: "portal_in_progress", error: "Billing management is already opening. Please wait a moment." });
    }
    if (!allowBillingAttempt(lockKey)) {
      return json(res, 429, {
        ok: false,
        code: "rate_limited",
        error: "Too many billing requests. Please wait a few minutes before trying again.",
        retryAfter: Math.ceil(BILLING_ATTEMPT_WINDOW_MS / 1000),
      });
    }
    billingLocks.add(lockKey);
    try {
      const origin = requestOrigin(req);
      const portal = await stripeRequest<any>("billing_portal/sessions", {
        body: {
          customer: account.stripeCustomerId,
          return_url: `${origin}/business/app/#/owner`,
        },
      });
      if (!portal?.url) throw new Error("Stripe did not return a billing portal URL.");
      recordBillingAttempt(lockKey);
      return json(res, 200, { ok: true, url: portal.url, provider: "stripe" });
    } catch (err) {
      console.error("Stripe billing portal failed:", err instanceof Error ? err.message : err);
      return json(res, 502, { ok: false, error: "Billing management is temporarily unavailable. Please try again later." });
    } finally {
      billingLocks.delete(lockKey);
    }
  }

  // Staff block a Discord server or user here; KOBAbot polls the internal route
  // below and leaves/refuses anything on the list. Same address allowlist as the
  // quote leads, because both expose moderation decisions.
  // KOBAbot polls this every three minutes with BOT_API_SECRET. Only IDs are
  // listed: reasons and staff emails stay on the dashboard.
  if (path === "/api/internal/blacklist" && req.method === "GET") {
    if (!BOT_API_SECRET) return json(res, 503, { ok: false, error: "BOT_API_SECRET is not set on the dashboard." });
    if (!botAuthorized(req)) return json(res, 401, { ok: false, error: "Unauthorized." });
    return json(res, 200, {
      ok: true,
      guilds: db.blacklist.guilds.filter(blockActive).map((entry) => entry.id),
      users: db.blacklist.users.filter(blockActive).map((entry) => entry.id),
    });
  }

  // KOBAbot polls this with BOT_API_SECRET. It is the source of truth for the
  // account plan shown on the bot's /checkout panel and its seat/entitlement checks.
  const internalGuildPlan = /^\/api\/internal\/guild-plan\/(\d{15,25})$/.exec(path);
  if (internalGuildPlan && req.method === "GET") {
    if (!BOT_API_SECRET) return json(res, 503, { ok: false, error: "BOT_API_SECRET is not set on the dashboard." });
    if (!botAuthorized(req)) return json(res, 401, { ok: false, error: "Unauthorized." });
    const guildId = internalGuildPlan[1];
    const owner = String(url.searchParams.get("owner") ?? "").trim();
    const planRank = (entry: Account) =>
      planRevoked(entry) || (entry.planExpiresAt && entry.planExpiresAt <= Date.now()) ? 0 : entry.plan === "max" ? 2 : entry.plan === "pro" ? 1 : 0;
    const isOwner = (entry: Account) => Boolean(owner) && entry.role === "owner" && entry.discordId === owner;
    const account =
      db.accounts
        .filter((entry) => entry.guildIds?.includes(guildId) || (isOwner(entry) && !entry.unlinkedGuildIds?.includes(guildId)))
        .sort((a, b) => planRank(b) - planRank(a) || Number(isOwner(b)) - Number(isOwner(a)))[0] ??
      db.accounts.find((entry) => entry.unlinkedGuildIds?.includes(guildId));
    if (!account) return json(res, 200, { ok: true, linked: false });
    const alreadyLinked = Boolean(account.guildIds?.includes(guildId));
    const ownedByCaller = Boolean(owner && account.discordId === owner);
    if (!alreadyLinked && account.unlinkedGuildIds?.includes(guildId)) {
      // The owner disconnected this server from the dashboard. Do not let the
      // convenience auto-link silently re-add it; a manual connect clears this.
      return json(res, 200, { ok: true, linked: false, disconnected: true });
    }
    const auto = !alreadyLinked && ownedByCaller;
    if (auto) {
      account.guildIds = [...new Set([...(account.guildIds ?? []), guildId])].slice(-20);
      account.unlinkedGuildIds = (account.unlinkedGuildIds ?? []).filter((id) => id !== guildId);
      save();
    }
    // A missed renewal webhook must not leave a paid account active forever,
    // and an unresolved chargeback revokes the plan regardless of Stripe.
    const revoked = planRevoked(account);
    const planExpired = Boolean(account.planExpiresAt && account.planExpiresAt <= Date.now());
    const plan = planExpired || revoked ? "basic" : account.plan ?? "basic";
    return json(res, 200, {
      ok: true,
      linked: true,
      auto,
      plan,
      revoked,
      trial: !planExpired && !revoked && Boolean(account.planTrial),
      planStatus: revoked ? "revoked" : planExpired ? "expired" : account.planStatus ?? null,
      planExpiresAt: planExpired || revoked ? null : account.planExpiresAt ?? null,
      extraServers: plan === "basic" ? 0 : Math.max(0, Number(account.extraServers) || 0),
      lifetime: !revoked && Boolean(account.planLifetime),
      founder: !revoked && Boolean(account.founder),
      // KOBAbot turns each extra server into a Discord-server seat for this account.
      ownerDiscordId: account.discordId ?? null,
    });
  }

  // KOBAbot gives founders the Founder role in the KOBA Discord.
  if (path === "/api/internal/founders" && req.method === "GET") {
    if (!BOT_API_SECRET) return json(res, 503, { ok: false, error: "BOT_API_SECRET is not set on the dashboard." });
    if (!botAuthorized(req)) return json(res, 401, { ok: false, error: "Unauthorized." });
    const discordIds = db.accounts.filter((entry) => entry.founder && entry.discordId && !planRevoked(entry)).map((entry) => String(entry.discordId));
    return json(res, 200, { ok: true, discordIds: [...new Set(discordIds)] });
  }

  // A new account that has not chosen yet picks Player or Business, once, during setup.
  if (path === "/api/auth/account-type" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (account.roleChosen !== false) return json(res, 409, { ok: false, error: "This account type is already set. Use Settings to open a Business account." });
    const body = await readBody(req);
    if (body.type !== "player" && body.type !== "business") return json(res, 400, { ok: false, error: "Choose Player or Business." });
    const role = nextRole(account.email, body.type);
    if (role !== account.role) {
      account.role = role;
      // The KOBAid prefix says which kind of account it is, so it changes with the choice.
      account.kobaId = generateKobaId(role);
    }
    account.roleChosen = true;
    save();
    Object.assign(session, { role: account.role, kobaId: account.kobaId, roleChosen: true });
    return json(res, 200, { ok: true, role: account.role, kobaId: account.kobaId });
  }

  if (path === "/api/auth/region" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    const body = await readBody(req);
    const region = String(body.region ?? "") as PlayRegion;
    if (!PLAY_REGION_IDS.includes(region)) return json(res, 400, { ok: false, error: "Choose a valid play region." });
    // Setup also asks for interests: at least 4 hashtags, letters, numbers and underscores, up to 12.
    let interests: string[] | undefined;
    if (body.interests !== undefined) {
      if (!Array.isArray(body.interests)) return json(res, 400, { ok: false, error: "Choose your interests." });
      interests = [...new Set(body.interests.map((tag: unknown) => String(tag ?? "").trim().toLowerCase().replace(/^#/, "")))].filter(Boolean) as string[];
      if (interests.some((tag) => !/^[a-z0-9_]{2,24}$/.test(tag))) return json(res, 400, { ok: false, error: "Hashtags can use letters, numbers and underscores (2 to 24 characters)." });
      if (interests.length < 4) return json(res, 400, { ok: false, error: "Choose at least 4 interests." });
      if (interests.length > 12) return json(res, 400, { ok: false, error: "Choose up to 12 interests." });
    }
    account.region = region;
    session.region = region;
    if (interests) {
      account.interests = interests;
      session.interests = interests;
    }
    save();
    return json(res, 200, { ok: true, region, interests: account.interests ?? [] });
  }

  if (path === "/api/public-page" && req.method === "GET") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const record = ownerPublicPage(account.id);
    return json(res, 200, record ? publicPageResponse(record, requestOrigin(req)) : publicPagePreview(account, session, requestOrigin(req)));
  }

  if (path === "/api/public-page" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const body = await readBody(req);
    const mode = String(body.mode ?? "draft");
    if (!["draft", "publish", "unpublish"].includes(mode)) return json(res, 400, { ok: false, error: "Unknown page action." });
    let record = ownerPublicPage(account.id);
    if (mode === "unpublish") {
      if (!record) return json(res, 404, { ok: false, error: "There is no public page to unpublish." });
      record.published = null;
      record.publishedAt = null;
      record.updatedAt = Date.now();
      save();
      return json(res, 200, publicPageResponse(record, requestOrigin(req)));
    }
    try {
      const content = publicPageContent(body, account.id, record);
      if (!record) {
        record = {
          id: `pg-${randomUUID().slice(0, 8)}`,
          ownerId: account.id,
          guildId: session.guildId || "",
          draft: content,
          published: null,
          publishedAt: null,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        db.publicPages.push(record);
      } else {
        record.draft = content;
        record.guildId = session.guildId || record.guildId || "";
        record.updatedAt = Date.now();
      }
      if (mode === "publish") {
        record.published = { ...content };
        record.publishedAt = Date.now();
      }
      save();
      return json(res, 200, publicPageResponse(record, requestOrigin(req)));
    } catch (err) {
      if (err instanceof PublicPageError) return json(res, err.status, { ok: false, error: err.message });
      return json(res, 400, { ok: false, error: err instanceof Error ? err.message : "Could not save the page." });
    }
  }

  // Console linking: the dashboard starts the same attempt KOBAbot's /link uses.
  // Both platforms verify with the in-game quick chat before the KOBAid DM.
  if (path === "/api/link/start" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (!account.discordId) return json(res, 400, { ok: false, code: "discord_required", error: "Link Discord first — KOBAbot sends your KOBAid check as a Discord DM." });
    if (!session.guildId) return json(res, 400, { ok: false, error: "Connect a Discord server first." });
    const body = await readBody(req);
    const platform = body.platform === "playstation" ? "playstation" : body.platform === "xbox" ? "xbox" : null;
    const gamertag = String(body.gamertag ?? "").trim();
    if (!platform) return json(res, 400, { ok: false, error: "Choose Xbox or PlayStation." });
    if (!/^[\w .\-\[\]]{2,32}$/.test(gamertag)) return json(res, 400, { ok: false, error: "Enter the exact Xbox gamertag or PSN online ID." });
    try {
      const attempt = await callBridge(`/v1/guilds/${session.guildId}/links`, {
        method: "POST",
        body: { userId: account.discordId, platform, gamertag },
      });
      return json(res, 200, attempt);
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not start console verification." });
    }
  }

  if (path === "/api/link/status" && req.method === "GET") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (!account.discordId || !session.guildId) return json(res, 200, { ok: true, attempt: null, link: primaryConsole(account) ?? null, links: consoleLinks(account) });
    try {
      const status = await callBridge(`/v1/guilds/${session.guildId}/links/${account.discordId}`);
      const links = Array.isArray(status.links) ? status.links : status.link ? [status.link] : [];
      const verified = links.filter((link: any) => link?.gamertag);
      if (verified.length) {
        for (const link of verified) {
          const platform = link.platform === "playstation" ? "playstation" : "xbox";
          setConsoleLink(account, { platform, gamertag: String(link.gamertag), linkedAt: Number(link.verifiedAt) || Date.now() });
        }
        session.console = primaryConsole(account);
        session.consoles = account.consoles;
        const linkedTags = consoleLinks(account).map((entry) => entry.gamertag.toLowerCase());
        const demo = db.players.find((p) => linkedTags.includes(p.gamertag.toLowerCase()));
        if (demo) session.playerId = demo.id;
        sessions.touch();
        save();
      }
      return json(res, 200, { ...status, link: primaryConsole(account) ?? null, links: consoleLinks(account) });
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not check console verification." });
    }
  }

  if (path === "/api/link/cancel" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    if (!account.discordId || !session.guildId) return json(res, 400, { ok: false, error: "Nothing to cancel." });
    try {
      return json(res, 200, await callBridge(`/v1/guilds/${session.guildId}/links/${account.discordId}`, { method: "DELETE" }));
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not cancel." });
    }
  }

  if (path === "/me" || path === "/me/") {
    res.writeHead(302, { Location: "/#profile" });
    return res.end();
  }
  if (path === "/store" || path === "/store/") {
    res.writeHead(302, { Location: "/" });
    return res.end();
  }
  if (path === "/servers" || path === "/servers/") {
    res.writeHead(302, { Location: "/business/app/#/servers" });
    return res.end();
  }

  if (path === "/me/settings" && req.method === "GET") {
    res.writeHead(302, { Location: "/#settings" });
    return res.end();
  }

  // Pictures from connected accounts the player can use as their profile picture, and picking one.
  // "Get notified at launch" on the landing page: just an email address.
  if (path === "/api/waitlist" && req.method === "POST") {
    if (!allowWaitlistRequest(waitlistRequests, clientAddress(req))) return json(res, 429, { ok: false, error: "Too many tries. Please wait a little and try again." });
    const body = await readBody(req);
    const cleaned = cleanWaitlistEmail(body?.email);
    if (!cleaned.ok) return json(res, 400, { ok: false, error: cleaned.error });
    const list = ((db as any).waitlist ??= []) as WaitlistEntry[];
    if (addToWaitlist(list, cleaned.email, body?.source)) save();
    return json(res, 200, { ok: true });
  }

  if (path === "/api/profile/pictures" && req.method === "GET") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    return json(res, 200, { ok: true, options: pictureOptions(account as any), current: profileFor(session).avatar ?? "" });
  }
  if (path === "/api/profile/picture" && req.method === "POST") {
    const session = sessionOf(req);
    const account = accountForSession(session);
    if (!session || !account) return json(res, 401, { ok: false, error: "Sign in first." });
    const body = await readBody(req);
    const option = pictureOptions(account as any).find((o) => o.source === body?.source);
    if (!option) return json(res, 400, { ok: false, error: "Connect that account first, then pick its picture." });
    try {
      const avatar = saveImageDataUrl(await fetchPicture(option.url));
      const key = profileKey(session);
      db.profileImages[key] = { ...(db.profileImages[key] ?? {}), avatar };
      save();
      pruneUploads();
      return json(res, 200, { ok: true, profile: db.profileImages[key] });
    } catch (err) {
      return json(res, 400, { ok: false, error: err instanceof Error ? err.message : "That picture didn't save. Try again." });
    }
  }

  if (path === "/api/profile" && (req.method === "GET" || req.method === "POST")) {
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, error: "Sign in first." });
    if (req.method === "GET") return json(res, 200, { ok: true, profile: profileFor(session) });
    const body = await readBody(req);
    const key = profileKey(session);
    const entry: { avatar?: string; banner?: string } = { ...(db.profileImages[key] ?? {}) };
    try {
      if ("avatar" in body) entry.avatar = body.avatar ? saveImageDataUrl(body.avatar) : undefined;
      if ("banner" in body) entry.banner = body.banner ? saveImageDataUrl(body.banner) : undefined;
    } catch (err) {
      return json(res, 400, { ok: false, error: err instanceof Error ? err.message : "Could not save that image." });
    }
    if (!entry.avatar) delete entry.avatar;
    if (!entry.banner) delete entry.banner;
    db.profileImages[key] = entry;
    save();
    pruneUploads();
    return json(res, 200, { ok: true, profile: entry });
  }

  if (path === "/api/bot/status" && req.method === "GET") {
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, error: "Sign in first." });
    if (session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const guild = url.searchParams.get("guild") || session.guildId || DEFAULT_GUILD_ID;
    const pendingDeletes = db.entities.spawned.filter(
      (row) => row.status !== "removed" && row.deletePending && (!guild || !row.deleteGuildId || row.deleteGuildId === guild),
    ).length;
    const status: Record<string, any> = {
      bridgeUrl: BRIDGE_URL,
      secretConfigured: Boolean(BRIDGE_SECRET),
      online: false,
      error: null,
      guild: null,
      pendingDeletes,
      catalog: botCatalog(),
    };
    if (!BRIDGE_SECRET) {
      status.error = "BRIDGE_SECRET is not set in the dashboard environment.";
      bridgeHealthy = false;
    } else {
      try {
        try {
          status.health = await callBridge("/v1/health", { timeout: 4000 });
        } catch (healthError: any) {
          status.healthError = healthError?.message ?? "Health check failed";
        }
        if (guild && SNOWFLAKE.test(guild)) {
          try {
            await assertGuildAccess(session, guild);
            status.guild = await callBridge(`/v1/guilds/${guild}`, { timeout: 4000 });
          } catch (err: any) {
            // Being refused this server says nothing about the bridge itself.
            if (err?.status !== 403) throw err;
            status.error = err.message;
            status.code = 403;
          }
        } else await callBridge("/v1/players/koba", { timeout: 4000 });
        status.online = !status.error;
        // A healthy probe is the recovery signal for pending deletes. The
        // cooldown stops a repeatedly polled card from burning auto attempts.
        if (status.health?.ok) {
          const recovered = !bridgeHealthy || Date.now() - lastDeleteRetryAt > DELETE_RETRY_RECOVERY_COOLDOWN_MS;
          bridgeHealthy = true;
          if (recovered && pendingDeletes) retryPendingDeletesInBackground("bridge recovered");
        } else {
          bridgeHealthy = false;
        }
      } catch (err: any) {
        bridgeHealthy = false;
        status.error = err?.message ?? "Bridge error";
        status.code = err?.status ?? 502;
      }
    }
    return json(res, 200, { ok: true, ...status });
  }

  if (path === "/api/bot/overview" && req.method === "GET") {
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, error: "Sign in first." });
    if (session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const guild = url.searchParams.get("guild") || session.guildId || DEFAULT_GUILD_ID;
    if (!guild || !SNOWFLAKE.test(guild)) return json(res, 400, { ok: false, error: "Add your Discord server ID to load bot data." });
    try {
      await assertGuildAccess(session, guild);
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not verify that server." });
    }
    const safe = async (promise: Promise<any>) =>
      promise.then((data) => ({ data })).catch((err: any) => ({ error: err?.message ?? "Request failed" }));
    const [guildInfo, servers, health, config, setup] = await Promise.all([
      safe(callBridge(`/v1/guilds/${guild}`)),
      safe(callBridge(`/v1/guilds/${guild}/servers`)),
      safe(callBridge(`/v1/guilds/${guild}/health`)),
      safe(callBridge(`/v1/guilds/${guild}/config`)),
      safe(callBridge(`/v1/guilds/${guild}/setup`)),
    ]);
    return json(res, 200, { ok: true, guildId: guild, guildInfo, servers, health, config, setup, catalog: botCatalog() });
  }

  // Authenticated passthrough to the bot bridge: every control the bot exposes to its site lives at /v1/*.
  if (path.startsWith("/api/bot/") && ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(req.method ?? "")) {
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, error: "Sign in to use the KOBAbot bridge." });
    const rest = path.slice("/api/bot/".length);
    if (rest.includes("..") || rest.includes("\\")) return json(res, 400, { ok: false, error: "Invalid bridge path." });
    const parts = rest.split("/").filter(Boolean).map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return "";
      }
    });
    const isRead = req.method === "GET";
    const isOwnPlayer =
      session.role === "player" &&
      Boolean(session.kobaId) &&
      parts[0] === "players" &&
      String(parts[1]).toLowerCase() === String(session.kobaId).toLowerCase();
    const isDailyClaim = req.method === "POST" && isOwnPlayer && parts[2] === "daily";
    const isPassClaim = req.method === "POST" && isOwnPlayer && parts[2] === "pass" && parts[4] === "claim";
    if (session.role !== "owner" && !isOwnPlayer) return json(res, 403, { ok: false, error: "Owner access only." });
    if (!isRead && session.role !== "owner" && !isDailyClaim && !isPassClaim) return json(res, 403, { ok: false, error: "Owner access only." });
    if (parts.some((part) => !part || part === "." || part === "..")) return json(res, 400, { ok: false, error: "Invalid bridge path." });
    const ownKobaId = parts[0] === "players" && Boolean(session.kobaId) && parts[1]?.toLowerCase() === String(session.kobaId).toLowerCase();
    const query = new URLSearchParams(url.search);
    let body = isRead ? undefined : await readBody(req);
    try {
      if (session.role === "owner" && !ownKobaId) {
        // Only the caller's own server is reachable: platform routes (link codes,
        // official updates, other players) are not part of the dashboard.
        if (parts[0] !== "guilds" || !parts[1]) return json(res, 403, { ok: false, error: "That bridge route is not available." });
        await assertGuildAccess(session, parts[1]);
        // The bot acts as the signed-in owner, never as someone the browser names: the actor is always
        // set here, in the body and in the query string, whatever the request sent.
        const actorId = accountForSession(session)?.discordId ?? "";
        if (!isRead) body = { ...(body && typeof body === "object" ? body : {}), actor: session.name, actorId };
        query.delete("actorId");
        if (query.has("actor") || isRead) query.set("actor", actorId);
      }
      const search = query.toString();
      const target = `/v1/${parts.map(encodeURIComponent).join("/")}${search ? `?${search}` : ""}`;
      return json(res, 200, await callBridge(target, { method: req.method, body, timeout: isPassClaim ? 20000 : 6000 }));
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Bot bridge error" });
    }
  }

  if (path === "/api/entities/export" && req.method === "GET") {
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, error: "Sign in first." });
    if (session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    return json(res, 200, { ok: true, ...entityPresetPayload() });
  }

  if (path === "/api/entities/import" && req.method === "POST") {
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, error: "Sign in first." });
    if (session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    const body = await readBody(req);
    const imported = importEntityPreset(body);
    save();
    return json(res, 200, { ok: true, imported, state: publicState(session) });
  }

  if (path === "/api/entities/catalog-sync" && req.method === "POST") {
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, error: "Sign in first." });
    if (session.role !== "owner") return json(res, 403, { ok: false, error: "Owner access only." });
    if (!session.guildId) return json(res, 400, { ok: false, error: "Connect a Discord server before syncing the catalog." });
    try {
      await assertGuildAccess(session, session.guildId);
      const data = await callBridge(`/v1/guilds/${session.guildId}/entity-catalog`, { timeout: 8000 });
      if (data?.available === false) return json(res, 400, { ok: false, error: "KOBAbot has no catalog from the server plugin yet." });
      const entities = (Array.isArray(data?.entities) ? data.entities : [])
        .map((entry: any) => ({ name: String(entry?.name ?? "").trim().slice(0, 80), group: String(entry?.group ?? "Plugin").trim().slice(0, 40) || "Plugin" }))
        .filter((entry: any) => entry.name)
        .slice(0, 500);
      const vehicles = (Array.isArray(data?.vehicles) ? data.vehicles : [])
        .map((vehicle: any) => String(vehicle ?? "").trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, 200);
      if (!entities.length) return json(res, 400, { ok: false, error: "The plugin catalog was empty." });
      db.entities.catalog = { source: "live", syncedAt: Date.now(), entities, vehicles };
      save();
      audit("Admin", "Entity catalog synced", `${entities.length} entities · ${vehicles.length} vehicles from the plugin`);
      return json(res, 200, { ok: true, entities: entities.length, vehicles: vehicles.length, syncedAt: db.entities.catalog.syncedAt });
    } catch (err: any) {
      return json(res, err?.status ?? 502, { ok: false, error: err?.message ?? "Could not read the plugin catalog." });
    }
  }

  if (path === "/api/state" && req.method === "GET") {
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, error: "Sign in first." });
    return json(res, 200, publicState(session));
  }

  if (path === "/api/bot/heartbeat" && req.method === "POST") {
    const body = await readBody(req);
    const heartbeatSecret = process.env.BOT_HEARTBEAT_SECRET || "";
    if (!heartbeatSecret) return json(res, 503, { ok: false, error: "BOT_HEARTBEAT_SECRET is not configured on the dashboard." });
    const given = Buffer.from(String(body.secret ?? ""));
    const expected = Buffer.from(heartbeatSecret);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return json(res, 401, { ok: false, error: "Bad heartbeat secret." });
    db.bot = { lastSeen: Date.now(), tag: String(body.tag ?? "bot") };
    return json(res, 200, { ok: true, online: db.players.filter((p) => p.online).length, tracked: db.players.length });
  }

  if (path === "/api/action" && req.method === "POST") {
    const body = (await readBody(req)) as Action;
    if (!body?.type) return json(res, 400, { ok: false, message: "Missing action type" });
    const session = sessionOf(req);
    if (!session) return json(res, 401, { ok: false, message: "Sign in to make changes." });
    if (session.role !== "owner") {
      const ownCheckout = body.type === "checkout" && Boolean(session.playerId) && String(body.playerId ?? body.buyerId ?? "") === session.playerId;
      const playerAction = ["playerTransfer", "playerBank", "playerBounty", "claimDaily", "claimKit", "ticketCreate", "ticketReply", "ticketClose"].includes(body.type);
      const moderatorAction = MODERATOR_ENTITY_ACTIONS.has(body.type) && entityAccess(session) === "moderator" && Boolean(session.playerId);
      if (!ownCheckout && !playerAction && !moderatorAction) return json(res, 403, { ok: false, message: "Server controls are owner-only. Your dashboard can shop, claim rewards and view your own profile." });
      // A moderator may only target their own linked console account.
      if (moderatorAction) body.playerId = session.playerId;
    }
    const result = await handleAction(body, session);
    return json(res, 200, { ...result, state: result.ok ? publicState(session) : undefined });
  }

  if (path.startsWith("/uploads/") && (req.method === "GET" || req.method === "HEAD")) {
    const name = path.slice("/uploads/".length);
    if (!UPLOAD_NAME.test(name)) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      return res.end("Not found");
    }
    return serveFile(res, join(UPLOAD_DIR, name), "public, max-age=31536000, immutable", req.method === "HEAD", 200, req.headers.range);
  }

  if (path.startsWith("/skin-images/") && (req.method === "GET" || req.method === "HEAD")) {
    const name = path.slice("/skin-images/".length);
    if (!SKIN_IMAGE_NAME.test(name)) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      return res.end("Not found");
    }
    return serveFile(res, join(SKIN_IMAGE_DIR, name), "public, max-age=86400", req.method === "HEAD", 200, req.headers.range);
  }

  if (path.startsWith("/api/")) return json(res, 404, { ok: false, error: "Unknown API route." });

  // KOBA Rivals is the front door at the root; server owners have /business (the pitch) and
  // /business/app (their dashboard). The old /app address redirects, keeping any query string.
  // A player's public page: koba.games/@username (the Rivals build's /u page reads the name from the address).
  if (/^\/@[A-Za-z0-9_]{1,30}\/?$/.test(path) && (req.method === "GET" || req.method === "HEAD")) {
    const page = join(RIVALS_OUT, "u", "index.html");
    if (existsSync(page)) return serveFile(res, page, "no-store", req.method === "HEAD");
  }
  if (path === "/" || path === "") {
    const rivals = join(RIVALS_OUT, "index.html");
    return serveFile(res, existsSync(rivals) ? rivals : join(PUBLIC, "business.html"), "no-store", req.method === "HEAD");
  }
  if (path.startsWith("/_next/") && (req.method === "GET" || req.method === "HEAD")) {
    const asset = normalize(join(RIVALS_OUT, path));
    if (!asset.startsWith(RIVALS_OUT + "/") || !existsSync(asset) || !statSync(asset).isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      return res.end("Not found");
    }
    // Next's build files carry a content hash in their names, so they can be cached for good.
    return serveFile(res, asset, "public, max-age=31536000, immutable", req.method === "HEAD");
  }
  if (path === "/business" || path === "/business/") {
    return serveFile(res, join(PUBLIC, "business.html"), "no-store", req.method === "HEAD");
  }
  if (path === "/business/app" || path === "/business/app/") {
    return serveFile(res, join(PUBLIC, "index.html"), "no-store", req.method === "HEAD");
  }
  // KOBA is the KOBA Rivals app now: the old tools, skin store, kit builder and marketplace are gone, and their
  // addresses send people to the app instead of a dead page.
  if (REMOVED_PAGES.has(path.replace(/\/+$/, "").replace(/\.(html|js)$/, ""))) {
    res.writeHead(301, { Location: "/" });
    return res.end();
  }
  if (path === "/app" || path === "/app/" || path === "/landing" || path === "/landing/") {
    res.writeHead(301, { Location: (path.startsWith("/app") ? "/business/app/" : "/business") + (url.search || "") });
    return res.end();
  }
  if (path === "/coc" || path === "/coc/") {
    return serveFile(res, join(PUBLIC, "coc.html"), "no-store", req.method === "HEAD");
  }
  if (path === "/terms" || path === "/terms/") {
    return serveFile(res, join(PUBLIC, "terms.html"), "no-store", req.method === "HEAD");
  }
  if (path === "/privacy" || path === "/privacy/") {
    return serveFile(res, join(PUBLIC, "privacy.html"), "no-store", req.method === "HEAD");
  }
  const publicPageRoute = /^\/s\/([a-z0-9-]{2,32})\/?$/.exec(path);
  if (publicPageRoute && (req.method === "GET" || req.method === "HEAD")) {
    const slug = publicPageRoute[1];
    const record = (db.publicPages ?? []).find((page) => page.published?.slug === slug && isActive(db.accounts.find((a) => a.id === page.ownerId) as any));
    return servePublicPage(req, res, record);
  }
  // Public pages live at the root, matching their share URL. Keep /s/<slug>
  // as an alias for older links and for pages created before this route.
  const rootPageRoute = /^\/([a-z0-9-]{2,32})\/?$/.exec(path);
  if (rootPageRoute && (req.method === "GET" || req.method === "HEAD")) {
    const slug = rootPageRoute[1];
    const record = (db.publicPages ?? []).find((page) => (page.draft.slug === slug || page.published?.slug === slug) && isActive(db.accounts.find((a) => a.id === page.ownerId) as any));
    return servePublicPage(req, res, record?.published?.slug === slug ? record : null);
  }

  let rel: string;
  try {
    rel = decodeURIComponent(path).replace(/^\/+/, "");
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain" });
    return res.end("Bad request");
  }
  if (rel.includes("..")) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    return res.end("Forbidden");
  }
  const file = join(PUBLIC, rel);
  if (existsSync(file) && statSync(file).isFile()) {
    // Item icons are stable filenames used by the public builder; cache them so
    // filtering the 1,203-item gallery does not re-download 1,100 images.
    const cache = rel.startsWith("assets/items/") ? "public, max-age=86400" : "no-cache";
    return serveFile(res, file, cache, req.method === "HEAD", 200, req.headers.range);
  }
  return serveFile(res, join(PUBLIC, "index.html"));
}

const CATALOG_BY_SHORTNAME = new Map(KIT_CATALOG.map((item: any) => [String(item.shortname), item]));

const kitRcon = createKitRcon({ allowPrivate: process.env.KIT_RCON_ALLOW_PRIVATE === "true" });

const admin = createAdmin(adminConfigFromEnv(process.env, join(ROOT, "admin-ui")), {
  db: () => db,
  save,
  json,
  readBody,
  parseCookies,
  callBridge,
  emailDeadLetterList,
  forwardInboundEmail,
  resendWebhookLog,
  csvCell,
  csvDate,
  catalog: CATALOG_BY_SHORTNAME,
  saveImage: saveImageDataUrl,
  pictureDirs: [
    { prefix: "/uploads/", dir: UPLOAD_DIR },
    { prefix: "/skin-images/", dir: SKIN_IMAGE_DIR },
    { prefix: "/assets/items/", dir: join(PUBLIC, "assets", "items") },
  ],
  status: () => ({
    uptimeSec: Math.round(process.uptime()),
    stripe: Boolean(STRIPE_SECRET_KEY),
    stripeWebhook: Boolean(STRIPE_WEBHOOK_SECRET),
    resend: Boolean(RESEND_API_KEY),
    emailWebhook: Boolean(RESEND_WEBHOOK_SECRET),
    bridge: Boolean(BRIDGE_SECRET),
    discordSignIn: providerReady("discord"),
    xboxSignIn: providerReady("xbox"),
  }),
});
setInterval(() => pruneExpiredBlocks(), 60 * 60_000).unref?.();

/** Removes accounts whose 30-day deletion hold has ended: the account, its photo, its pages and its Rivals data. */
function purgeDeletedAccounts() {
  const due = dueForPurge(db.accounts as any, Date.now());
  if (!due.length) return;
  for (const account of due) {
    db.accounts = db.accounts.filter((a) => a.id !== account.id);
    rivalsForget(db as any, account.id);
    groupsForget(db as any, account.id);
    if (db.profileImages) delete db.profileImages[`account:${account.id}`];
    db.publicPages = (db.publicPages ?? []).filter((page) => page.ownerId !== account.id);
    sessions.endForAccount(account.id);
    audit("system", "Account removed", `Deleted account ${account.kobaId ?? account.id} removed after its 30-day hold`);
  }
  save();
  pruneUploads(0);
}
// PlayFab: every player with a card gets fresh scores every 10 minutes (one at a time, so PlayFab isn't flooded).
setInterval(async () => {
  if (!playfabReady()) return;
  let changed = false;
  for (const account of db.accounts) if (account.rivals && !account.status) changed = (await syncPlayfab(account)) || changed;
  if (changed) save();
}, 10 * 60_000).unref?.();

// Achievements: check every connected player for new unlocks every 6 hours (one at a time).
setInterval(async () => {
  for (const account of db.accounts) {
    const links = (account as any).achievements?.links;
    if (!account.status && links && (links.steam || links.xbox)) await syncAchievements(account).catch(() => undefined);
  }
}, 6 * 60 * 60_000).unref?.();

// Saved sign-ins: load them, write changes every 30 seconds, and once more when the server stops.
console.log(`Restored ${sessions.load()} saved sign-in(s).`);
purgeDeletedAccounts();
setInterval(() => sessions.flush(), 30_000).unref?.();
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    try {
      sessions.flush();
    } finally {
      process.exit(0);
    }
  });
}
setInterval(purgeDeletedAccounts, 60 * 60_000).unref?.();

const server = createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error(`Request failed: ${req.method} ${String(req.url).split("?")[0]}`, err);
    if (res.headersSent) res.destroy();
    else json(res, 500, { ok: false, error: "Something went wrong." });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`KOBA dashboard → http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
  console.log(`API → http://localhost:${PORT}/api/state`);
});

setInterval(simulateTick, 5000);
let ticks = 0;
setInterval(() => {
  ticks += 1;
  if (ticks % 12 === 0) save();
}, 5000);
setInterval(() => pruneUploads(), 15 * 60_000);
setInterval(() => retryPendingDeletesInBackground("scheduled"), DELETE_RETRY_INTERVAL_MS);

