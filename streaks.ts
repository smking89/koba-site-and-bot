/**
 * Daily streaks. A player checks in once a day (UTC) in the app. Checking in the day after the last check-in grows
 * the streak; missing exactly one day is forgiven once per streak (the grace day, for work, school or an Xbox/PSN
 * outage); missing more starts again at 1. Reaching 3, 7, 14 and 30 days unlocks streak badges (badges.ts), which
 * add to the KOBA Score. The current and longest streak also go to PlayFab as statistics.
 */

export const MILESTONES = [3, 7, 14, 30] as const;
export type Milestone = (typeof MILESTONES)[number];

export type Streak = {
  current: number;
  longest: number;
  /** UTC day of the last check-in, YYYY-MM-DD. */
  lastDay: string;
  /** The grace day was used in this streak. */
  graceUsed?: boolean;
  /** When each milestone was first reached (kept even after the streak breaks: the badge stays). */
  milestones: Partial<Record<Milestone, number>>;
};

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The streak as it stands today, without checking in (a streak with a gap too long reads as broken). */
export function streakView(streak: Streak | undefined, now: number) {
  const today = utcDay(now);
  if (!streak) return { current: 0, longest: 0, checkedInToday: false, nextMilestone: MILESTONES[0], milestones: {}, graceAvailable: true };
  const gap = daysBetween(streak.lastDay, today);
  const alive = gap <= 1 || (gap === 2 && !streak.graceUsed);
  const current = alive ? streak.current : 0;
  return {
    current,
    longest: streak.longest,
    checkedInToday: gap === 0,
    /** Missed yesterday but the grace day still covers it: checking in today keeps the streak. */
    usingGraceToday: gap === 2 && !streak.graceUsed,
    graceAvailable: !streak.graceUsed,
    nextMilestone: MILESTONES.find((m) => m > current) ?? null,
    milestones: streak.milestones,
  };
}

/** Today's check-in. Returns the new streak and any milestone it just reached. Checking in twice a day does nothing. */
export function checkIn(streak: Streak | undefined, now: number): { streak: Streak; counted: boolean; reached: Milestone | null; usedGrace: boolean } {
  const today = utcDay(now);
  if (!streak) {
    const fresh: Streak = { current: 1, longest: 1, lastDay: today, milestones: {} };
    return { streak: fresh, counted: true, reached: null, usedGrace: false };
  }
  const gap = daysBetween(streak.lastDay, today);
  if (gap <= 0) return { streak, counted: false, reached: null, usedGrace: false };
  let usedGrace = false;
  let next: Streak;
  if (gap === 1) next = { ...streak, current: streak.current + 1, lastDay: today };
  else if (gap === 2 && !streak.graceUsed) {
    usedGrace = true;
    next = { ...streak, current: streak.current + 1, lastDay: today, graceUsed: true };
  } else next = { ...streak, current: 1, lastDay: today, graceUsed: false };
  next.longest = Math.max(next.longest, next.current);
  let reached: Milestone | null = null;
  for (const m of MILESTONES) {
    if (next.current >= m && !next.milestones[m]) {
      next.milestones = { ...next.milestones, [m]: now };
      reached = m;
    }
  }
  return { streak: next, counted: true, reached, usedGrace };
}
