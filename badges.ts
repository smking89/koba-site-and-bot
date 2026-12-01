/**
 * KOBA badges: one catalog shared by the KOBA dashboard, KOBAbot and Rivals.
 *
 * A badge belongs to a family (its shape) and a tier (its colour and effects). Most badges are earned
 * automatically from account data and are worked out on every request, so they appear and disappear with
 * the data (a cancelled plan loses its badge, a chargeback hides Founder). Grant-only badges are given by
 * staff and stored in db.badgeGrants. Players pin up to six badges to the front of their badge row.
 *
 * Art: the v1 outline rank set (CC0, RhosGFX Vector Ranks) in public/assets/badges/ranks/<id>.svg —
 * shields for loyalty (Wood to Master), hexagons for earned recognition, diamonds for plans and roles.
 */

export type BadgeFamily = "role" | "founder" | "membership" | "verified" | "loyalty" | "recognition" | "streak";

export type BadgeDef = {
  id: string;
  family: BadgeFamily;
  /** 0-5, the BadgeForge tier its art uses. */
  tier: number;
  name: string;
  /** How it is earned, shown in the tooltip. */
  how: string;
  /** Only staff can give it (stored in db.badgeGrants). */
  grantOnly?: boolean;
  /** The Koba Mark file in public/assets/badges/, when it differs from the id. */
  art?: string;
  /** A full art path instead of a Koba Mark (streak badges use the rewards art in public/assets/streaks/). */
  artUrl?: string;
};

export type EarnedBadge = { id: string; at: number };

type AccountLike = {
  id: string;
  role: "owner" | "player";
  createdAt: number;
  discordId?: string;
  founder?: boolean;
  founderAt?: number;
  plan?: string;
  planStatus?: string;
  planTrial?: boolean;
  planLifetime?: "pro" | "max" | null;
  /** Daily streak (streaks.ts): when each streak milestone was first reached. */
  streak?: { milestones?: Partial<Record<number, number>> };
  chargebackDisputes?: string[];
  consoles?: Record<string, { linkedAt?: number } | undefined>;
  console?: { linkedAt?: number };
  badgePins?: string[];
};

export type BadgeGrant = { accountId: string; badgeId: string; at: number; by: string; note?: string; revokedAt?: number };

const DAY = 86_400_000;

/** The catalog, in display order within each family. */
export const BADGES: BadgeDef[] = [
  { id: "staff", family: "role", tier: 4, name: "KOBA Staff", how: "A member of the KOBA team.", artUrl: "/assets/badges/ranks/staff.svg" },
  { id: "business", family: "role", tier: 3, name: "Business", how: "Runs a server with a KOBA Business account.", artUrl: "/assets/badges/ranks/business.svg" },
  { id: "founder", family: "founder", tier: 5, name: "Founder", how: "One of the first ten owners to take a Founder lifetime plan.", artUrl: "/assets/badges/ranks/founder.svg" },
  { id: "lifetime-max", family: "membership", tier: 5, name: "Lifetime Max", how: "Owns KOBA Max for life.", artUrl: "/assets/badges/ranks/lifetime-max.svg" },
  { id: "lifetime-pro", family: "membership", tier: 5, name: "Lifetime Pro", how: "Owns KOBA Pro for life.", artUrl: "/assets/badges/ranks/lifetime-pro.svg" },
  { id: "max", family: "membership", tier: 4, name: "Max", how: "Subscribed to KOBA Max.", artUrl: "/assets/badges/ranks/max.svg" },
  { id: "pro", family: "membership", tier: 3, name: "Pro", how: "Subscribed to KOBA Pro.", artUrl: "/assets/badges/ranks/pro.svg" },
  { id: "console-verified", family: "verified", tier: 2, name: "Console Verified", how: "Linked and verified an Xbox or PlayStation account.", artUrl: "/assets/badges/ranks/console-verified.svg" },
  { id: "loyal-60", family: "loyalty", tier: 5, name: "Primordial", how: "A KOBA member for 5 years.", artUrl: "/assets/badges/ranks/loyal-60.svg" },
  { id: "loyal-48", family: "loyalty", tier: 5, name: "Stromatolite", how: "A KOBA member for 4 years.", artUrl: "/assets/badges/ranks/loyal-48.svg" },
  { id: "loyal-36", family: "loyalty", tier: 5, name: "Bristlecone", how: "A KOBA member for 3 years.", artUrl: "/assets/badges/ranks/loyal-36.svg" },
  { id: "loyal-24", family: "loyalty", tier: 4, name: "Sequoia", how: "A KOBA member for 2 years.", artUrl: "/assets/badges/ranks/loyal-24.svg" },
  { id: "loyal-12", family: "loyalty", tier: 4, name: "Redwood", how: "A KOBA member for 1 year.", artUrl: "/assets/badges/ranks/loyal-12.svg" },
  { id: "loyal-6", family: "loyalty", tier: 3, name: "Blossom", how: "A KOBA member for 6 months.", artUrl: "/assets/badges/ranks/loyal-6.svg" },
  { id: "loyal-3", family: "loyalty", tier: 2, name: "Sapling", how: "A KOBA member for 3 months.", artUrl: "/assets/badges/ranks/loyal-3.svg" },
  { id: "loyal-2", family: "loyalty", tier: 1, name: "Bud", how: "A KOBA member for 2 months.", artUrl: "/assets/badges/ranks/loyal-2.svg" },
  { id: "loyal-1", family: "loyalty", tier: 1, name: "Sprout", how: "A KOBA member for 1 month.", artUrl: "/assets/badges/ranks/loyal-1.svg" },
  { id: "loyal-0", family: "loyalty", tier: 0, name: "Seed", how: "Joined KOBA.", artUrl: "/assets/badges/ranks/loyal-0.svg" },
  { id: "streak-30", family: "streak", tier: 4, name: "Phoenix Streak", how: "Checked in to KOBA 30 days in a row.", artUrl: "/assets/streaks/streak-30.png" },
  { id: "streak-14", family: "streak", tier: 3, name: "Gold Streak", how: "Checked in to KOBA 14 days in a row.", artUrl: "/assets/streaks/streak-14.png" },
  { id: "streak-7", family: "streak", tier: 2, name: "Silver Streak", how: "Checked in to KOBA 7 days in a row.", artUrl: "/assets/streaks/streak-7.png" },
  { id: "streak-3", family: "streak", tier: 1, name: "Bronze Streak", how: "Checked in to KOBA 3 days in a row.", artUrl: "/assets/streaks/streak-3.png" },
  { id: "partner", family: "recognition", tier: 4, name: "Partner", how: "A KOBA partner server or creator.", grantOnly: true, artUrl: "/assets/badges/ranks/partner.svg" },
  { id: "bug-hunter", family: "recognition", tier: 3, name: "Bug Hunter", how: "Found and reported a bug that KOBA fixed.", grantOnly: true, artUrl: "/assets/badges/ranks/bug-hunter.svg" },
  { id: "early-supporter", family: "recognition", tier: 3, name: "Early Supporter", how: "Supported KOBA in its first months.", grantOnly: true, artUrl: "/assets/badges/ranks/early-supporter.svg" },
];

export const BADGE_BY_ID = new Map(BADGES.map((badge) => [badge.id, badge]));
const FAMILY_ORDER: BadgeFamily[] = ["role", "founder", "membership", "recognition", "streak", "verified", "loyalty"];
const LOYALTY: [string, number][] = [["loyal-60", 1826], ["loyal-48", 1461], ["loyal-36", 1096], ["loyal-24", 730], ["loyal-12", 365],
  ["loyal-6", 182], ["loyal-3", 91], ["loyal-2", 60], ["loyal-1", 30], ["loyal-0", 0]];
export const MAX_PINS = 6;
/** Role badges always lead the row; they cannot be unpinned or hidden. */
const ALWAYS_FIRST = new Set(["staff", "business"]);

const revoked = (account: AccountLike) => Boolean(account.chargebackDisputes?.length);

/** Every badge this account has right now, with when it was earned. */
export function earnedBadges(account: AccountLike, opts: { staffDiscordIds?: Set<string>; grants?: BadgeGrant[]; now?: number } = {}): EarnedBadge[] {
  const now = opts.now ?? Date.now();
  const out: EarnedBadge[] = [];
  const add = (id: string, at: number) => out.push({ id, at: Number(at) || account.createdAt });

  if (account.discordId && opts.staffDiscordIds?.has(String(account.discordId))) add("staff", account.createdAt);
  if (account.role === "owner") add("business", account.createdAt);
  if (account.founder && !revoked(account)) add("founder", account.founderAt ?? account.createdAt);

  // Membership: the one current plan. Lifetime beats a subscription; trials and unpaid plans earn nothing.
  if (!revoked(account)) {
    if (account.planLifetime === "max" || account.planLifetime === "pro") add(`lifetime-${account.planLifetime}`, account.founderAt ?? account.createdAt);
    else if ((account.plan === "pro" || account.plan === "max") && account.planStatus === "active" && !account.planTrial) add(account.plan, account.createdAt);
  }

  const links = [...Object.values(account.consoles ?? {}), account.console].filter(Boolean) as { linkedAt?: number }[];
  if (links.length) add("console-verified", Math.min(...links.map((link) => Number(link.linkedAt) || account.createdAt)));

  // Loyalty: only the highest step shows, like a tenure gem.
  const ageDays = (now - account.createdAt) / DAY;
  const step = LOYALTY.find(([, days]) => ageDays >= days);
  if (step) add(step[0], account.createdAt + step[1] * DAY);

  // Streak milestones: every one reached stays, even after the streak breaks.
  for (const days of [30, 14, 7, 3]) {
    const at = account.streak?.milestones?.[days];
    if (at) add(`streak-${days}`, at);
  }

  for (const grant of opts.grants ?? []) {
    if (grant.accountId === account.id && !grant.revokedAt && BADGE_BY_ID.has(grant.badgeId) && !out.some((b) => b.id === grant.badgeId)) add(grant.badgeId, grant.at);
  }
  return out;
}

/** Badges in display order: role badges, then the player's pins, then the rest by family and tier. */
export function orderBadges(earned: EarnedBadge[], pins: string[] = []): EarnedBadge[] {
  const rank = (badge: EarnedBadge) => {
    const def = BADGE_BY_ID.get(badge.id)!;
    if (ALWAYS_FIRST.has(badge.id)) return [0, FAMILY_ORDER.indexOf(def.family), -def.tier];
    const pin = pins.indexOf(badge.id);
    if (pin >= 0) return [1, pin, 0];
    return [2, FAMILY_ORDER.indexOf(def.family), -def.tier];
  };
  return [...earned].sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
  });
}

/** Share of accounts holding each badge, for "held by 2.3% of players". */
export function rarities(accounts: AccountLike[], opts: Parameters<typeof earnedBadges>[1] = {}): Map<string, number> {
  const counts = new Map<string, number>();
  for (const account of accounts) for (const badge of earnedBadges(account, opts)) counts.set(badge.id, (counts.get(badge.id) ?? 0) + 1);
  const total = Math.max(1, accounts.length);
  return new Map([...counts].map(([id, count]) => [id, count / total]));
}

/** What the dashboard shows: each badge with its name, how it was earned, art, rarity and pinned state. */
export function badgeView(account: AccountLike, opts: Parameters<typeof earnedBadges>[1] & { rarity?: Map<string, number> } = {}) {
  const pins = (account.badgePins ?? []).filter((id) => BADGE_BY_ID.has(id));
  const earned = orderBadges(earnedBadges(account, opts), pins);
  return {
    pins,
    maxPins: MAX_PINS,
    badges: earned.map((badge) => {
      const def = BADGE_BY_ID.get(badge.id)!;
      return {
        id: def.id,
        name: def.name,
        family: def.family,
        tier: def.tier,
        how: def.how,
        art: def.artUrl ?? `/assets/badges/${def.art ?? def.id}.svg`,
        earnedAt: badge.at,
        rarity: opts.rarity?.get(def.id) ?? null,
        pinned: pins.includes(def.id),
        fixed: ALWAYS_FIRST.has(def.id),
      };
    }),
  };
}

/** Checks a new pin list: only badges the account holds, no role badges (they always lead), at most six. */
export function cleanPins(ids: unknown, earned: EarnedBadge[]): { ok: true; pins: string[] } | { ok: false; error: string } {
  if (!Array.isArray(ids)) return { ok: false, error: "Send a list of badge ids." };
  const held = new Set(earned.map((badge) => badge.id));
  const pins: string[] = [];
  for (const raw of ids) {
    const id = String(raw);
    if (!held.has(id)) return { ok: false, error: "You can only pin badges you have." };
    if (ALWAYS_FIRST.has(id) || pins.includes(id)) continue;
    pins.push(id);
  }
  if (pins.length > MAX_PINS) return { ok: false, error: `Pin up to ${MAX_PINS} badges.` };
  return { ok: true, pins };
}

/** The public catalog (for a "all badges" page and Rivals). */
export function catalogView() {
  return BADGES.map(({ id, family, tier, name, how, grantOnly, art, artUrl }) => ({ id, family, tier, name, how, grantOnly: Boolean(grantOnly), art: artUrl ?? `/assets/badges/${art ?? id}.svg` }));
}
