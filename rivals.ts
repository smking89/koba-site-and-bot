/**
 * KOBA Rivals player profiles: what a player shows on their swipe card.
 *
 * Stored on the account (account.rivals). Stats (kills, wipes, play time) are not editable here; they come
 * from linked servers later, so a new profile shows zeros. The avatar is the account's profile picture
 * (POST /api/profile), so it is the same picture everywhere on KOBA.
 */

import { kobaStats } from "./playfab.ts";
import { streakView } from "./streaks.ts";
import { cardLook, isBoosted } from "./rewards.ts";

/** KOBA supports Xbox and Steam (PC). PlayStation is not supported. */
export const RIVALS_PLATFORMS = ["xbox", "steam"] as const;
export const RIVALS_REGIONS = ["na", "eu", "oce", "asia-sa"] as const;
export const RIVALS_GROUPS = ["Solo", "Duo", "Trio", "Quad", "Zerg"] as const;
/** Playstyle tags a player can pick (up to three). */
export const RIVALS_TAGS = [
  "PvP Roamer", "Raider", "Defender", "Builder", "Electrician", "Farmer", "Monuments", "Clan",
  "Mic Required", "Chill", "Night Owl", "Weekend", "Wipe Day", "New Player", "Competitive",
] as const;
const SOCIAL_KEYS = ["discord", "kick", "twitch", "youtube", "website"] as const;
const MAX_TAGS = 3;

export type RivalsProfile = {
  gamertag: string;
  platform: (typeof RIVALS_PLATFORMS)[number];
  region: (typeof RIVALS_REGIONS)[number];
  /** ISO 3166 two-letter code for the flag, or "". */
  country: string;
  groupSize: (typeof RIVALS_GROUPS)[number];
  bio: string;
  tags: string[];
  socials: Partial<Record<(typeof SOCIAL_KEYS)[number], string>>;
  /** Appear in other players' matchmaking. */
  discoverable: boolean;
  /** Show the green online dot. */
  showOnline: boolean;
  /** Other players can follow me. */
  allowFollows: boolean;
  /** Show me on the player leaderboards. */
  leaderboard: boolean;
  /** Who can invite me to a clan or team. */
  groupInvites: "everyone" | "nobody";
  updatedAt: number;
};

type Result = { ok: true; profile: RivalsProfile } | { ok: false; error: string };

const pick = <T extends readonly string[]>(list: T, value: unknown, fallback: T[number]): T[number] =>
  (list as readonly string[]).includes(String(value)) ? (String(value) as T[number]) : fallback;

function cleanUrl(raw: unknown, label: string): string | { error: string } {
  let value = String(raw ?? "").trim();
  if (!value) return "";
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname.includes(".")) return { error: `Enter a valid https ${label} link.` };
    if (url.href.length > 200) return { error: `${label} links must be 200 characters or less.` };
    return url.href;
  } catch {
    return { error: `Enter a valid ${label} link.` };
  }
}

/** Checks and cleans a profile from the app. Unknown fields are ignored; missing ones keep their old value. */
export function normalizeRivalsProfile(body: Record<string, any>, existing?: RivalsProfile | null): Result {
  const base: RivalsProfile = existing ?? {
    gamertag: "", platform: "xbox", region: "na", country: "", groupSize: "Duo", bio: "", tags: [], socials: {}, discoverable: true, showOnline: true, allowFollows: true, leaderboard: true, groupInvites: "everyone", updatedAt: 0,
  };
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);

  const gamertag = has("gamertag") ? String(body.gamertag ?? "").trim() : base.gamertag;
  if (!/^[A-Za-z0-9 _.\-]{2,24}$/.test(gamertag)) return { ok: false, error: "Gamertags are 2 to 24 letters, numbers, spaces, dots, dashes or underscores." };

  const bio = has("bio") ? String(body.bio ?? "").trim().replace(/\s+/g, " ") : base.bio;
  if (bio.length > 200) return { ok: false, error: "Keep your bio to 200 characters." };

  const country = has("country") ? String(body.country ?? "").trim().toUpperCase() : base.country;
  if (country && !/^[A-Z]{2}$/.test(country)) return { ok: false, error: "Choose a country." };

  let tags = base.tags;
  if (has("tags")) {
    if (!Array.isArray(body.tags)) return { ok: false, error: "Choose your playstyle." };
    tags = [...new Set(body.tags.map((tag: unknown) => String(tag)))].filter((tag) => (RIVALS_TAGS as readonly string[]).includes(tag));
    if (tags.length > MAX_TAGS) return { ok: false, error: `Pick up to ${MAX_TAGS} playstyle tags.` };
  }

  const socials: RivalsProfile["socials"] = { ...base.socials };
  if (has("socials")) {
    for (const key of SOCIAL_KEYS) {
      const cleaned = cleanUrl(body.socials?.[key], key === "website" ? "website" : key[0].toUpperCase() + key.slice(1));
      if (typeof cleaned === "object") return { ok: false, error: cleaned.error };
      if (cleaned) socials[key] = cleaned;
      else delete socials[key];
    }
  }

  return {
    ok: true,
    profile: {
      gamertag,
      platform: has("platform") ? pick(RIVALS_PLATFORMS, body.platform, base.platform) : base.platform,
      region: has("region") ? pick(RIVALS_REGIONS, body.region, base.region) : base.region,
      country,
      groupSize: has("groupSize") ? pick(RIVALS_GROUPS, body.groupSize, base.groupSize) : base.groupSize,
      bio,
      tags,
      socials,
      discoverable: has("discoverable") ? Boolean(body.discoverable) : base.discoverable,
      showOnline: has("showOnline") ? Boolean(body.showOnline) : base.showOnline,
      allowFollows: has("allowFollows") ? Boolean(body.allowFollows) : base.allowFollows ?? true,
      leaderboard: has("leaderboard") ? Boolean(body.leaderboard) : base.leaderboard ?? true,
      groupInvites: has("groupInvites") ? (body.groupInvites === "nobody" ? "nobody" : "everyone") : base.groupInvites ?? "everyone",
      updatedAt: Date.now(),
    },
  };
}

/** The signed-in player's own view: profile (or null before onboarding), account basics and starting stats. */
export function rivalsMe(account: { id: string; name: string; email?: string; kobaId?: string; passwordHash?: string; discordId?: string; xboxId?: string; role: string; createdAt: number; rivals?: RivalsProfile }, avatar?: string) {
  return {
    ok: true,
    profile: account.rivals ?? null,
    account: {
      name: account.name,
      email: account.email ?? "",
      kobaId: account.kobaId ?? "",
      role: account.role,
      hasPassword: Boolean(account.passwordHash),
      linked: { discord: Boolean(account.discordId), xbox: Boolean(account.xboxId) },
      avatar: avatar ?? "",
      createdAt: account.createdAt,
    },
    // One KOBA Score across every game, from PlayFab (playfab.ts); a new player starts at zero.
    stats: kobaStats(account as any),
    options: { platforms: RIVALS_PLATFORMS, regions: RIVALS_REGIONS, groups: RIVALS_GROUPS, tags: RIVALS_TAGS },
  };
}

// ── Matchmaking, matches and messages ─────────────────────────────────────

export type RivalsSwipe = { from: string; to: string; like: boolean; at: number };
export type RivalsMatch = { id: string; a: string; b: string; at: number; closedAt?: number; readAt?: Record<string, number> };
/** A chat message: text, a GIF from KLIPY (checked by the server before it gets here), or both. */
export type RivalsGif = { id: string; url: string; width: number; height: number };
export type RivalsMessage = { id: string; matchId: string; from: string; text: string; at: number; gif?: RivalsGif };
export type RivalsReport = { id: string; from: string; about: string; reason: string; detail: string; at: number };
export type RivalsBlock = { from: string; to: string; at: number };

type AccountLike = {
  id: string;
  name: string;
  role: string;
  createdAt: number;
  rivals?: RivalsProfile;
  rivalsSeenAt?: number;
  /** Set while the account is deactivated or deleted (account-lifecycle.ts). */
  status?: string;
};
type Store = {
  accounts: AccountLike[];
  rivalsSwipes?: RivalsSwipe[];
  rivalsMatches?: RivalsMatch[];
  rivalsMessages?: RivalsMessage[];
  rivalsReports?: RivalsReport[];
  rivalsBlocks?: RivalsBlock[];
};

export const REGION_LABEL: Record<string, string> = { na: "NA", eu: "EU", oce: "OCE", "asia-sa": "Asia / SA" };
const ONLINE_MS = 5 * 60_000;
const MAX_MESSAGE = 500;
export const REPORT_REASONS = ["Harassment or hate", "Cheating", "Scam or spam", "Fake profile", "Underage", "Other"] as const;

/** Makes sure the Rivals tables exist on an older database. */
export function rivalsTables(db: Store) {
  db.rivalsSwipes ??= [];
  db.rivalsMatches ??= [];
  db.rivalsMessages ??= [];
  db.rivalsReports ??= [];
  db.rivalsBlocks ??= [];
  return db as Required<Store>;
}

const familyOf = (platform: string) => (platform === "steam" ? "pc" : "console");

/** A player's public card: only what they chose to show. Stats are zero until servers report them. */
/**
 * The name on a player's card: their KOBA username, never an Xbox, Steam or Discord name. The capitals
 * they typed are kept (stored in the card's gamertag field when it matches the username). Players who haven't picked
 * a username yet fall back to the card name until they do.
 */
export function cardName(account: { username?: string; rivals?: { gamertag?: string } | null }) {
  const typed = account.rivals?.gamertag ?? "";
  if (!account.username) return typed;
  return typed.toLowerCase() === account.username ? typed : account.username;
}

export function publicCard(account: AccountLike, avatar: string | undefined, now: number) {
  const p = account.rivals!;
  return {
    id: account.id,
    name: cardName(account as any),
    platform: p.platform,
    online: p.showOnline && now - (account.rivalsSeenAt ?? 0) < ONLINE_MS,
    bio: p.bio,
    ...kobaStats(account as any),
    /** Days in a row the player has checked in (shown as a flame on the card). */
    streak: streakView((account as any).streak, now, undefined, Number((account as any).rewards?.shields) || 0).current,
    /** Card looks won on the rewards wheel (frame, name colour, avatar ring, background), as colours. */
    look: cardLook(account),
    country: p.country,
    groupSize: p.groupSize,
    region: REGION_LABEL[p.region] ?? p.region,
    tags: p.tags,
    socials: p.socials,
    avatar: avatar || undefined,
  };
}

function blocked(db: Required<Store>, a: string, b: string) {
  return db.rivalsBlocks.some((x) => (x.from === a && x.to === b) || (x.from === b && x.to === a));
}

/** Players to swipe on: discoverable, not me, not already swiped, not blocked either way. Same region first. */
export function rivalsDeck(store: Store, me: AccountLike, opts: { family?: string }, avatarOf: (id: string) => string | undefined, now: number) {
  const db = rivalsTables(store);
  const swiped = new Set(db.rivalsSwipes.filter((s) => s.from === me.id).map((s) => s.to));
  const matched = new Set(db.rivalsMatches.filter((m) => !m.closedAt && (m.a === me.id || m.b === me.id)).map((m) => (m.a === me.id ? m.b : m.a)));
  const mine = me.rivals;
  return db.accounts
    .filter((a) => a.id !== me.id && !a.status && a.rivals?.discoverable && !swiped.has(a.id) && !matched.has(a.id) && !blocked(db, me.id, a.id))
    .filter((a) => !opts.family || opts.family === "all" || familyOf(a.rivals!.platform) === opts.family)
    .sort((x, y) => {
      // Players using a profile boost come first, then players in my region, then the most recently active.
      const bx = Number(isBoosted(x, now)), by = Number(isBoosted(y, now));
      const rx = Number(x.rivals!.region === mine?.region), ry = Number(y.rivals!.region === mine?.region);
      return by - bx || ry - rx || (y.rivalsSeenAt ?? 0) - (x.rivalsSeenAt ?? 0);
    })
    .slice(0, 50)
    .map((a) => publicCard(a, avatarOf(a.id), now));
}

/** Records a swipe. A like back from the other player makes a match. */
export function rivalsSwipe(store: Store, me: AccountLike, targetId: string, like: boolean, now: number, newId: () => string): { ok: true; matchId?: string } | { ok: false; error: string } {
  const db = rivalsTables(store);
  const target = db.accounts.find((a) => a.id === targetId);
  if (!target?.rivals || target.id === me.id) return { ok: false, error: "That player isn't available." };
  if (blocked(db, me.id, target.id)) return { ok: false, error: "That player isn't available." };
  db.rivalsSwipes = db.rivalsSwipes.filter((s) => !(s.from === me.id && s.to === target.id));
  db.rivalsSwipes.push({ from: me.id, to: target.id, like, at: now });
  if (!like) return { ok: true };
  const likedBack = db.rivalsSwipes.some((s) => s.from === target.id && s.to === me.id && s.like);
  if (!likedBack) return { ok: true };
  const existing = db.rivalsMatches.find((m) => !m.closedAt && ((m.a === me.id && m.b === target.id) || (m.a === target.id && m.b === me.id)));
  if (existing) return { ok: true, matchId: existing.id };
  const match: RivalsMatch = { id: newId(), a: target.id, b: me.id, at: now, readAt: {} };
  db.rivalsMatches.push(match);
  return { ok: true, matchId: match.id };
}

/** My matches (newest activity first) with their last message and unread count, plus the likes I sent that wait for an answer. */
export function rivalsMatches(store: Store, me: AccountLike, avatarOf: (id: string) => string | undefined, now: number) {
  const db = rivalsTables(store);
  const byId = new Map(db.accounts.map((a) => [a.id, a]));
  const matches = db.rivalsMatches
    .filter((m) => !m.closedAt && (m.a === me.id || m.b === me.id))
    .map((m) => {
      const other = byId.get(m.a === me.id ? m.b : m.a);
      if (!other?.rivals || other.status) return null;
      const msgs = db.rivalsMessages.filter((x) => x.matchId === m.id);
      const last = msgs[msgs.length - 1];
      const readAt = m.readAt?.[me.id] ?? 0;
      return {
        id: m.id,
        at: m.at,
        player: publicCard(other, avatarOf(other.id), now),
        last: last ? { text: last.text || (last.gif ? "GIF" : ""), at: last.at, mine: last.from === me.id } : null,
        unread: msgs.filter((x) => x.from !== me.id && x.at > readAt).length,
      };
    })
    .filter(Boolean) as NonNullable<unknown>[] as { id: string; at: number; last: { at: number } | null; unread: number }[];
  matches.sort((x, y) => (y.last?.at ?? y.at) - (x.last?.at ?? x.at));
  const matchedIds = new Set(db.rivalsMatches.filter((m) => m.a === me.id || m.b === me.id).flatMap((m) => [m.a, m.b]));
  const sent = db.rivalsSwipes
    .filter((s) => s.from === me.id && s.like && !matchedIds.has(s.to))
    .sort((a, b) => b.at - a.at)
    .slice(0, 30)
    .map((s) => byId.get(s.to))
    .filter((a): a is AccountLike => Boolean(a?.rivals) && !a!.status && !blocked(db, me.id, a!.id))
    .map((a) => publicCard(a, avatarOf(a.id), now));
  return { matches, sent, unread: matches.reduce((n, m) => n + m.unread, 0) };
}

function myMatch(db: Required<Store>, me: AccountLike, matchId: string) {
  const m = db.rivalsMatches.find((x) => x.id === matchId && !x.closedAt && (x.a === me.id || x.b === me.id));
  return m ?? null;
}

/** Messages in one match, oldest first. Reading them marks them read. */
export function rivalsMessages(store: Store, me: AccountLike, matchId: string, now: number) {
  const db = rivalsTables(store);
  const m = myMatch(db, me, matchId);
  if (!m) return { ok: false as const, error: "That chat is closed." };
  m.readAt = { ...(m.readAt ?? {}), [me.id]: now };
  const msgs = db.rivalsMessages.filter((x) => x.matchId === m.id).slice(-200).map((x) => ({ id: x.id, text: x.text, at: x.at, mine: x.from === me.id, ...(x.gif ? { gif: x.gif } : {}) }));
  return { ok: true as const, messages: msgs };
}

export function rivalsSend(store: Store, me: AccountLike, matchId: string, raw: unknown, now: number, newId: () => string, gif?: RivalsGif | null) {
  const db = rivalsTables(store);
  const m = myMatch(db, me, matchId);
  if (!m) return { ok: false as const, error: "That chat is closed." };
  const text = String(raw ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text && !gif) return { ok: false as const, error: "Type a message first." };
  if (text.length > MAX_MESSAGE) return { ok: false as const, error: `Keep messages to ${MAX_MESSAGE} characters.` };
  const recent = db.rivalsMessages.filter((x) => x.from === me.id && now - x.at < 10_000).length;
  if (recent >= 8) return { ok: false as const, error: "Slow down a little." };
  const msg: RivalsMessage = { id: newId(), matchId: m.id, from: me.id, text, at: now, ...(gif ? { gif } : {}) };
  db.rivalsMessages.push(msg);
  m.readAt = { ...(m.readAt ?? {}), [me.id]: now };
  return { ok: true as const, message: { id: msg.id, text, at: now, mine: true, ...(gif ? { gif } : {}) } };
}

/** Unmatch: the chat closes for both, and neither shows in the other's deck again. */
export function rivalsUnmatch(store: Store, me: AccountLike, matchId: string, now: number) {
  const db = rivalsTables(store);
  const m = myMatch(db, me, matchId);
  if (!m) return { ok: false as const, error: "That chat is already closed." };
  m.closedAt = now;
  return { ok: true as const };
}

/** Report a player to KOBA staff. Reporting also blocks them. */
export function rivalsReport(store: Store, me: AccountLike, targetId: string, reason: unknown, detail: unknown, now: number, newId: () => string) {
  const db = rivalsTables(store);
  if (!db.accounts.some((a) => a.id === targetId) || targetId === me.id) return { ok: false as const, error: "That player isn't available." };
  const why = (REPORT_REASONS as readonly string[]).includes(String(reason)) ? String(reason) : "Other";
  db.rivalsReports.push({ id: newId(), from: me.id, about: targetId, reason: why, detail: String(detail ?? "").trim().slice(0, 500), at: now });
  if (!blocked(db, me.id, targetId)) db.rivalsBlocks.push({ from: me.id, to: targetId, at: now });
  for (const m of db.rivalsMatches) if (!m.closedAt && ((m.a === me.id && m.b === targetId) || (m.b === me.id && m.a === targetId))) m.closedAt = now;
  return { ok: true as const };
}

/** Removes a deleted account's swipes, matches, messages and blocks. Reports stay for staff. */
export function rivalsForget(store: Store, accountId: string) {
  // Squad posts (squads.ts) go with the account.
  (store as any).rivalsSquads = ((store as any).rivalsSquads ?? []).filter((p: any) => p.accountId !== accountId);
  const db = rivalsTables(store);
  db.rivalsSwipes = db.rivalsSwipes.filter((s) => s.from !== accountId && s.to !== accountId);
  const gone = new Set(db.rivalsMatches.filter((m) => m.a === accountId || m.b === accountId).map((m) => m.id));
  db.rivalsMatches = db.rivalsMatches.filter((m) => !gone.has(m.id));
  db.rivalsMessages = db.rivalsMessages.filter((x) => !gone.has(x.matchId));
  db.rivalsBlocks = db.rivalsBlocks.filter((b) => b.from !== accountId && b.to !== accountId);
}

// ── Server listings (from a Business account's published Listing page) ──

export const WIPE_SCHEDULES = ["Weekly", "Biweekly", "Monthly"] as const;

export type RivalsListing = {
  /** Show this server on KOBA Rivals. */
  listed: boolean;
  family: "pc" | "console";
  region: (typeof RIVALS_REGIONS)[number];
  /** "1x", "2x", "5x", "10x"… */
  gather: string;
  wipeSchedule: (typeof WIPE_SCHEDULES)[number];
  /** Next wipe, ms. Rolled forward by the schedule once it passes. */
  nextWipeAt: number;
  maxPlayers: number;
  mapSize: number;
  /** PC: the connect address. Console: what to search for in Play → Community. */
  connect: string;
  hashtags: string[];
};

/** Checks the KOBA Rivals part of a Listing page. Returns undefined when nothing was sent. */
export function normalizeListing(raw: unknown): RivalsListing | undefined | { error: string } {
  if (raw === undefined || raw === null) return undefined;
  const body = raw as Record<string, any>;
  const listed = Boolean(body.listed);
  const gather = String(body.gather ?? "").trim().toLowerCase().replace(/\s+/g, "");
  const connect = String(body.connect ?? "").trim();
  const nextWipeAt = Number(body.nextWipeAt) || 0;
  const maxPlayers = Math.round(Number(body.maxPlayers) || 0);
  const mapSize = Math.round(Number(body.mapSize) || 0);
  const hashtags = [...new Set((Array.isArray(body.hashtags) ? body.hashtags : String(body.hashtags ?? "").split(/[\s,]+/)).map((t: unknown) => String(t ?? "").trim().replace(/^#/, "")).filter(Boolean))] as string[];
  const out: RivalsListing = {
    listed,
    family: body.family === "pc" ? "pc" : "console",
    region: pick(RIVALS_REGIONS, body.region, "na"),
    gather: gather || "1x",
    wipeSchedule: pick(WIPE_SCHEDULES, body.wipeSchedule, "Weekly"),
    nextWipeAt,
    maxPlayers,
    mapSize,
    connect,
    hashtags,
  };
  if (!listed) return out;
  if (!/^\d{1,3}(\.\d)?x$/.test(out.gather)) return { error: "Gather rate looks like 1x, 2x or 10x." };
  if (!out.nextWipeAt) return { error: "Set your next wipe date and time." };
  if (out.maxPlayers < 1 || out.maxPlayers > 1000) return { error: "Max players must be between 1 and 1000." };
  if (out.mapSize < 1000 || out.mapSize > 6000) return { error: "Map size must be between 1000 and 6000." };
  if (connect.length < 3 || connect.length > 120) return { error: out.family === "pc" ? "Add your connect address, e.g. play.example.gg:28015." : "Add what players search for in Play → Community." };
  if (hashtags.length > 4) return { error: "Use up to 4 hashtags." };
  if (hashtags.some((t) => !/^[A-Za-z0-9_]{1,20}$/.test(t))) return { error: "Hashtags can use letters, numbers and underscores." };
  return out;
}

/** The next wipe after now, rolling a past date forward by the schedule. */
export function nextWipe(listing: RivalsListing, now: number) {
  let at = listing.nextWipeAt;
  let last = 0;
  for (let i = 0; at <= now && i < 400; i += 1) {
    last = at;
    const d = new Date(at);
    if (listing.wipeSchedule === "Monthly") d.setUTCMonth(d.getUTCMonth() + 1);
    else d.setUTCDate(d.getUTCDate() + (listing.wipeSchedule === "Biweekly" ? 14 : 7));
    at = d.getTime();
  }
  if (!last) {
    const d = new Date(at);
    if (listing.wipeSchedule === "Monthly") d.setUTCMonth(d.getUTCMonth() - 1);
    else d.setUTCDate(d.getUTCDate() - (listing.wipeSchedule === "Biweekly" ? 14 : 7));
    last = d.getTime();
  }
  return { wipeAt: at, lastWipeAt: last };
}

type PageLike = { id: string; published: null | { slug: string; name: string; about: string; mapImage?: string; mapUrl?: string; socials: Record<string, string>; rivals?: RivalsListing } };

/** Server cards for KOBA Rivals: every published, listed Business server. Live numbers arrive once servers connect. */
export function rivalsServers(pages: PageLike[], now: number) {
  return pages
    .filter((p) => p.published?.rivals?.listed)
    .map((p) => {
      const page = p.published!;
      const l = page.rivals!;
      const { wipeAt, lastWipeAt } = nextWipe(l, now);
      let seed = 0;
      for (const ch of p.id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
      return {
        id: p.id,
        name: page.name,
        family: l.family,
        platforms: l.family === "pc" ? ["steam"] : ["xbox"],
        region: REGION_LABEL[l.region] ?? l.region,
        mapSize: l.mapSize,
        mapSeed: seed % 100000,
        mapImage: page.mapImage || undefined,
        mapUrl: page.mapUrl || undefined,
        maxPlayers: l.maxPlayers,
        gather: l.gather,
        wipeSchedule: l.wipeSchedule,
        wipeAt,
        lastWipeAt,
        hashtags: l.hashtags,
        socials: page.socials,
        connect: l.connect,
        page: `/${page.slug}`,
      };
    })
    .sort((a, b) => a.wipeAt - b.wipeAt);
}
