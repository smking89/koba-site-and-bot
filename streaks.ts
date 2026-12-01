/**
 * Daily streaks. A player checks in once a day in the app, by the day on their own phone: the app sends its time zone
 * (an IANA name like "America/Chicago") and days are counted in that zone. Before this, days were UTC, so a US player
 * who checked in in the evening had already used "tomorrow"; old streaks get a one-time allowance for that (see
 * lastLocalDay). Changing the phone's zone can't buy extra check-ins: two counted check-ins are always 6 hours apart.
 * Streak shields (won on the rewards wheel, rewards.ts) cover missed days after the grace day: one shield per day. Checking in the day after the last check-in grows
 * the streak; missing exactly one day is forgiven once per streak (the grace day, for work, school or an Xbox
 * outage); missing more starts again at 1. Reaching 3, 7, 14 and 30 days unlocks streak badges (badges.ts), which
 * add to the KOBA Score. The current and longest streak also go to PlayFab as statistics.
 */

export const MILESTONES = [3, 7, 14, 30] as const;
export type Milestone = (typeof MILESTONES)[number];

export type Streak = {
  current: number;
  longest: number;
  /** Day of the last check-in, YYYY-MM-DD, in `tz` (UTC for streaks from before time zones). */
  lastDay: string;
  /** The player's time zone at their last check-in. */
  tz?: string;
  /** When the last check-in counted. */
  lastAt?: number;
  /** The grace day was used in this streak. */
  graceUsed?: boolean;
  /** When each milestone was first reached (kept even after the streak breaks: the badge stays). */
  milestones: Partial<Record<Milestone, number>>;
};

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** Two counted check-ins are at least this far apart, whatever time zones are sent. */
export const MIN_GAP_MS = 6 * 3_600_000;

/** A real IANA time zone name, or undefined. */
export function cleanTz(tz: unknown): string | undefined {
  const name = String(tz ?? "").trim();
  if (!name || name.length > 64) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return name;
  } catch {
    return undefined;
  }
}

/** The calendar day (YYYY-MM-DD) at `ms` in time zone `tz`. */
export function localDay(ms: number, tz = "UTC") {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
}

/** Minutes the zone is ahead of UTC at `ms` (negative in the Americas). */
function offsetMinutes(ms: number, tz: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(ms)).map((p) => [p.type, p.value]));
  const wall = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute));
  return Math.round((wall - Math.floor(ms / 60_000) * 60_000) / 60_000);
}

const shiftDay = (day: string, by: number) => new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10);

/**
 * The last check-in's day in the player's zone. Streaks saved before time zones hold a UTC day; west of UTC, a UTC
 * day mostly started the evening before on the phone, so it reads as the day before (one-time, generous).
 */
function lastLocalDay(streak: Streak, tz: string, now: number) {
  if (streak.tz) return streak.tz === tz ? streak.lastDay : streak.lastAt ? localDay(streak.lastAt, tz) : streak.lastDay;
  return offsetMinutes(now, tz) < 0 ? shiftDay(streak.lastDay, -1) : streak.lastDay;
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The streak as it stands today, without checking in (a streak with a gap too long reads as broken). */
/** How the days missed since the last check-in get covered: the grace day first, then shields. null = they can't. */
function cover(streak: Streak, gap: number, shields: number) {
  const missed = Math.max(0, gap - 1);
  if (!missed) return { grace: false, shields: 0 };
  const grace = !streak.graceUsed;
  const needShields = missed - (grace ? 1 : 0);
  return needShields <= shields ? { grace, shields: needShields } : null;
}

export function streakView(streak: Streak | undefined, now: number, tzIn?: unknown, shields = 0) {
  if (!streak) return { current: 0, longest: 0, checkedInToday: false, nextMilestone: MILESTONES[0], milestones: {}, graceAvailable: true };
  const tz = cleanTz(tzIn) ?? streak.tz ?? "UTC";
  const today = localDay(now, tz);
  const gap = daysBetween(lastLocalDay(streak, tz, now), today);
  const saved = gap <= 1 ? { grace: false, shields: 0 } : cover(streak, gap, shields);
  const alive = Boolean(saved);
  const current = alive ? streak.current : 0;
  return {
    current,
    longest: streak.longest,
    checkedInToday: gap <= 0,
    /** Missed yesterday but the grace day still covers it: checking in today keeps the streak. */
    usingGraceToday: Boolean(saved?.grace),
    /** Shields that checking in today would use up to keep the streak. */
    shieldsNeededToday: saved?.shields ?? 0,
    graceAvailable: !streak.graceUsed,
    nextMilestone: MILESTONES.find((m) => m > current) ?? null,
    milestones: streak.milestones,
  };
}

/** Today's check-in. Returns the new streak and any milestone it just reached. Checking in twice a day does nothing. */
export function checkIn(streak: Streak | undefined, now: number, tzIn?: unknown, shields = 0): { streak: Streak; counted: boolean; reached: Milestone | null; usedGrace: boolean; usedShields: number } {
  const tz = cleanTz(tzIn) ?? streak?.tz ?? "UTC";
  const today = localDay(now, tz);
  if (!streak) {
    const fresh: Streak = { current: 1, longest: 1, lastDay: today, tz, lastAt: now, milestones: {} };
    return { streak: fresh, counted: true, reached: null, usedGrace: false, usedShields: 0 };
  }
  const gap = daysBetween(lastLocalDay(streak, tz, now), today);
  if (gap <= 0 || (streak.lastAt && now - streak.lastAt < MIN_GAP_MS)) return { streak, counted: false, reached: null, usedGrace: false, usedShields: 0 };
  let usedGrace = false;
  let usedShields = 0;
  let next: Streak;
  const saved = gap === 1 ? null : cover(streak, gap, shields);
  if (gap === 1) next = { ...streak, current: streak.current + 1, lastDay: today, tz, lastAt: now };
  else if (saved) {
    usedGrace = saved.grace;
    usedShields = saved.shields;
    next = { ...streak, current: streak.current + 1, lastDay: today, tz, lastAt: now, graceUsed: streak.graceUsed || saved.grace };
  } else next = { ...streak, current: 1, lastDay: today, tz, lastAt: now, graceUsed: false };
  next.longest = Math.max(next.longest, next.current);
  let reached: Milestone | null = null;
  for (const m of MILESTONES) {
    if (next.current >= m && !next.milestones[m]) {
      next.milestones = { ...next.milestones, [m]: now };
      reached = m;
    }
  }
  return { streak: next, counted: true, reached, usedGrace, usedShields };
}
