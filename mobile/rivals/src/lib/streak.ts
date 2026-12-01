// Daily streak: check in once a day; 3 / 7 / 14 / 30 days unlock streak badges that add to the KOBA Score.
import { api } from "./api";

export type StreakState = {
  current: number;
  longest: number;
  checkedInToday: boolean;
  usingGraceToday?: boolean;
  /** Streak shields checking in today would use to keep the streak. */
  shieldsNeededToday?: number;
  graceAvailable: boolean;
  nextMilestone: number | null;
  milestones: Partial<Record<"3" | "7" | "14" | "30", number>>;
};

export const MILESTONES = [3, 7, 14, 30] as const;
export const MILESTONE_NAME: Record<number, string> = { 3: "Bronze Streak", 7: "Silver Streak", 14: "Gold Streak", 30: "Phoenix Streak" };

/** The phone's time zone: a streak day is a day on the player's phone, not UTC. */
const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};
export const loadStreak = () => api<StreakState>(`/api/streak?tz=${encodeURIComponent(tz())}`);
/** What a counted check-in paid (rewards.ts on the server). */
export type CheckInReward = { points: number; bonus: number; spin: boolean };
export const checkInToday = () =>
  api<StreakState & { counted: boolean; reached: number | null; usedGrace: boolean; usedShields?: number; reward: CheckInReward | null }>("/api/streak/checkin", { tz: tz() });
