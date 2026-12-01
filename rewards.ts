/**
 * KOBA Rivals rewards: everything here is earned by playing, never bought, so nothing is gambling.
 *
 * - KOBA Points: every daily check-in pays points (10 on day 1 up to 50 on day 7, a little more each full week, up to
 *   double), plus a bonus at the 3, 7, 14 and 30-day milestones. Points can't be bought and have no cash value.
 * - Free spins: one on every 7th day in a row (7, 14, 21, 28...) and one on day 30. The wheel's odds are public
 *   (WHEEL below, shown in the app). There is no way to buy a spin.
 * - Prizes: points, a profile boost (your card shows first in other players' decks for an hour), a streak shield
 *   (saves your streak when you miss a day), or a card look.
 * - Card looks: frames for the player card, name colours, avatar rings and card backgrounds. They show on your card
 *   in the deck, on your profile and on your public page.
 */

import { randomInt } from "node:crypto";

export type LookKind = "frame" | "name" | "ring" | "background";
export type Look = { id: string; kind: LookKind; name: string; colors: string[] };

/** Every card look. Colours: frame and ring are gradients (2-3 stops), name is one colour, background two stops. */
export const LOOKS: Look[] = [
  { id: "frame-gold", kind: "frame", name: "Gold frame", colors: ["#fff3a6", "#ffc531", "#e98b00"] },
  { id: "frame-crimson", kind: "frame", name: "Crimson frame", colors: ["#ff8a7e", "#f80801", "#8a0300"] },
  { id: "frame-ice", kind: "frame", name: "Ice frame", colors: ["#e8fbff", "#7fd8ff", "#2b8cff"] },
  { id: "frame-emerald", kind: "frame", name: "Emerald frame", colors: ["#c8ffd9", "#2fd27a", "#0c7a3e"] },
  { id: "frame-violet", kind: "frame", name: "Violet frame", colors: ["#f1d6ff", "#b65cff", "#5b1aa8"] },
  { id: "name-gold", kind: "name", name: "Gold name", colors: ["#ffc531"] },
  { id: "name-ice", kind: "name", name: "Ice name", colors: ["#8fe3ff"] },
  { id: "name-crimson", kind: "name", name: "Crimson name", colors: ["#ff5a4e"] },
  { id: "name-mint", kind: "name", name: "Mint name", colors: ["#6ff0b0"] },
  { id: "name-violet", kind: "name", name: "Violet name", colors: ["#d29bff"] },
  { id: "ring-gold", kind: "ring", name: "Gold ring", colors: ["#fff3a6", "#ffc531", "#e98b00"] },
  { id: "ring-fire", kind: "ring", name: "Fire ring", colors: ["#ffd36b", "#ff6a00", "#f80801"] },
  { id: "ring-ice", kind: "ring", name: "Ice ring", colors: ["#e8fbff", "#7fd8ff", "#2b8cff"] },
  { id: "ring-toxic", kind: "ring", name: "Toxic ring", colors: ["#efffa3", "#8fe33a", "#1f8a3a"] },
  { id: "bg-ember", kind: "background", name: "Ember card", colors: ["#7a1a12", "#2a0b16"] },
  { id: "bg-aurora", kind: "background", name: "Aurora card", colors: ["#0f6b6b", "#16205e"] },
  { id: "bg-royal", kind: "background", name: "Royal card", colors: ["#4b1f8f", "#141a52"] },
  { id: "bg-midnight", kind: "background", name: "Midnight card", colors: ["#1a1f3a", "#05070f"] },
];
const LOOK_BY_ID = new Map(LOOKS.map((l) => [l.id, l]));

export type Prize =
  | { type: "points"; amount: number }
  | { type: "boost" }
  | { type: "shield" }
  | { type: "look" };

/** The wheel, clockwise from the top. Weights add up to 100, so each weight is that pocket's chance in percent. */
export const WHEEL: { prize: Prize; label: string; weight: number; icon: string }[] = [
  { prize: { type: "points", amount: 25 }, label: "25 points", weight: 20, icon: "coin" },
  { prize: { type: "boost" }, label: "Profile boost", weight: 12, icon: "boost" },
  { prize: { type: "points", amount: 50 }, label: "50 points", weight: 18, icon: "coin" },
  { prize: { type: "look" }, label: "Card look", weight: 10, icon: "look" },
  { prize: { type: "points", amount: 100 }, label: "100 points", weight: 10, icon: "star" },
  { prize: { type: "shield" }, label: "Streak shield", weight: 6, icon: "shield" },
  { prize: { type: "points", amount: 25 }, label: "25 points", weight: 20, icon: "coin" },
  { prize: { type: "points", amount: 250 }, label: "250 points", weight: 4, icon: "gem" },
];

export const BOOST_MS = 60 * 60_000;
/** A "card look" prize when every look is already owned. */
const ALL_LOOKS_OWNED_POINTS = 150;
const MILESTONE_POINTS: Record<number, number> = { 3: 50, 7: 150, 14: 300, 30: 1000 };
const WEEK_DAY_POINTS = [10, 15, 20, 25, 30, 40, 50];

export type Rewards = {
  points: number;
  /** Every point ever earned (for the profile; spending never lowers it). */
  lifetime: number;
  spins: number;
  boosts: number;
  shields: number;
  boostUntil?: number;
  owned: string[];
  equipped: Partial<Record<LookKind, string>>;
  /** The last few things won, newest first. */
  history: { at: number; label: string }[];
};

export function rewardsOf(account: any): Rewards {
  const r = (account.rewards ??= {}) as Partial<Rewards>;
  r.points = Math.max(0, Math.floor(Number(r.points) || 0));
  r.lifetime = Math.max(r.points, Math.floor(Number(r.lifetime) || 0));
  r.spins = Math.max(0, Math.floor(Number(r.spins) || 0));
  r.boosts = Math.max(0, Math.floor(Number(r.boosts) || 0));
  r.shields = Math.max(0, Math.floor(Number(r.shields) || 0));
  r.owned = Array.isArray(r.owned) ? r.owned.filter((id) => LOOK_BY_ID.has(id)) : [];
  r.equipped = r.equipped && typeof r.equipped === "object" ? r.equipped : {};
  for (const [kind, id] of Object.entries(r.equipped)) if (!id || !r.owned.includes(id) || LOOK_BY_ID.get(id)?.kind !== kind) delete (r.equipped as any)[kind];
  r.history = Array.isArray(r.history) ? r.history.slice(0, 10) : [];
  return r as Rewards;
}

const addPoints = (r: Rewards, amount: number) => {
  r.points += amount;
  r.lifetime += amount;
};
const remember = (r: Rewards, label: string, now: number) => {
  r.history = [{ at: now, label }, ...r.history].slice(0, 10);
};

/** Points for checking in on day `day` of a streak: 10 → 50 across the week, each full week worth 25% more (up to 2x). */
export function checkInPoints(day: number) {
  const d = Math.max(1, Math.floor(day));
  const base = WEEK_DAY_POINTS[(d - 1) % 7];
  const week = Math.floor((d - 1) / 7);
  return Math.round(base * Math.min(2, 1 + week * 0.25));
}

/** A spin on every 7th day in a row, and on day 30. */
export const earnsSpin = (day: number) => day > 0 && (day % 7 === 0 || day === 30);

/** Pays a counted check-in: points, the milestone bonus and maybe a free spin. */
export function rewardCheckIn(account: any, day: number, reached: number | null, now: number) {
  const r = rewardsOf(account);
  const points = checkInPoints(day);
  const bonus = reached ? MILESTONE_POINTS[reached] ?? 0 : 0;
  const spin = earnsSpin(day);
  addPoints(r, points + bonus);
  if (spin) r.spins += 1;
  remember(r, `Day ${day} check-in: ${points + bonus} points${spin ? " and a free spin" : ""}`, now);
  return { points, bonus, spin };
}

function pickPocket(): number {
  let roll = randomInt(0, 100);
  for (const [i, pocket] of WHEEL.entries()) {
    if (roll < pocket.weight) return i;
    roll -= pocket.weight;
  }
  return 0;
}

/** Uses one free spin. Returns which pocket it landed on and what was won. */
export function spin(account: any, now: number, pick: () => number = pickPocket) {
  const r = rewardsOf(account);
  if (r.spins < 1) return { ok: false as const, error: "No spins yet. Check in every day: every 7th day in a row gives a free spin." };
  r.spins -= 1;
  const index = pick();
  const pocket = WHEEL[index];
  let won: { type: Prize["type"]; amount?: number; look?: Look; label: string };
  if (pocket.prize.type === "points") {
    addPoints(r, pocket.prize.amount);
    won = { type: "points", amount: pocket.prize.amount, label: `${pocket.prize.amount} KOBA Points` };
  } else if (pocket.prize.type === "boost") {
    r.boosts += 1;
    won = { type: "boost", label: "A profile boost" };
  } else if (pocket.prize.type === "shield") {
    r.shields += 1;
    won = { type: "shield", label: "A streak shield" };
  } else {
    const left = LOOKS.filter((l) => !r.owned.includes(l.id));
    if (!left.length) {
      addPoints(r, ALL_LOOKS_OWNED_POINTS);
      won = { type: "points", amount: ALL_LOOKS_OWNED_POINTS, label: `${ALL_LOOKS_OWNED_POINTS} KOBA Points (you own every look)` };
    } else {
      const look = left[randomInt(0, left.length)];
      r.owned.push(look.id);
      won = { type: "look", look, label: look.name };
    }
  }
  remember(r, `Spin: ${won.label}`, now);
  return { ok: true as const, index, won };
}

/** Puts on a look you own (or takes one kind off with id null). */
export function equip(account: any, kind: unknown, id: unknown) {
  const r = rewardsOf(account);
  const k = String(kind) as LookKind;
  if (!["frame", "name", "ring", "background"].includes(k)) return { ok: false as const, error: "Pick a look." };
  if (id === null || id === "" || id === undefined) {
    delete r.equipped[k];
    return { ok: true as const };
  }
  const look = LOOK_BY_ID.get(String(id));
  if (!look || look.kind !== k) return { ok: false as const, error: "That look doesn't exist." };
  if (!r.owned.includes(look.id)) return { ok: false as const, error: "Win this look on the wheel first." };
  r.equipped[k] = look.id;
  return { ok: true as const };
}

/** Uses a boost: an hour at the front of other players' decks (stacks onto one that's running). */
export function useBoost(account: any, now: number) {
  const r = rewardsOf(account);
  if (r.boosts < 1) return { ok: false as const, error: "No boosts yet. Win one on the wheel." };
  r.boosts -= 1;
  r.boostUntil = Math.max(now, r.boostUntil ?? 0) + BOOST_MS;
  return { ok: true as const, boostUntil: r.boostUntil };
}

export const isBoosted = (account: any, now: number) => Number(account?.rewards?.boostUntil ?? 0) > now;

/** The looks a player has on, as colours, for their card (anyone can see these). */
export function cardLook(account: any) {
  const equipped = account?.rewards?.equipped ?? {};
  const owned: string[] = account?.rewards?.owned ?? [];
  const pick = (kind: LookKind) => {
    const look = LOOK_BY_ID.get(equipped[kind]);
    return look && look.kind === kind && owned.includes(look.id) ? look.colors : undefined;
  };
  const look = { frame: pick("frame"), name: pick("name")?.[0], ring: pick("ring"), background: pick("background") };
  return look.frame || look.name || look.ring || look.background ? look : undefined;
}

/** What the app shows on the rewards screens. */
export function rewardsView(account: any, now: number) {
  const r = rewardsOf(account);
  return {
    points: r.points,
    lifetime: r.lifetime,
    spins: r.spins,
    boosts: r.boosts,
    shields: r.shields,
    boostUntil: r.boostUntil && r.boostUntil > now ? r.boostUntil : undefined,
    owned: r.owned,
    equipped: r.equipped,
    history: r.history,
    looks: LOOKS,
    wheel: WHEEL.map((p) => ({ label: p.label, chance: p.weight, icon: p.icon })),
  };
}
