import type { Family, Platform } from "./types";

/** Skill Score brackets. Players mostly discover others in their own bracket. */
export const BRACKETS = [
  { id: "bronze", label: "Bronze", min: 0, color: "#c07a45" },
  { id: "silver", label: "Silver", min: 500, color: "#c9ced6" },
  { id: "gold", label: "Gold", min: 1000, color: "#f2c14e" },
  { id: "diamond", label: "Diamond", min: 2500, color: "#6fd3ff" },
  { id: "apex", label: "Apex", min: 5000, color: "#ff3b2f" },
] as const;

export function bracketOf(score: number) {
  return [...BRACKETS].reverse().find((bracket) => score >= bracket.min) ?? BRACKETS[0];
}

export const familyOf = (platform: Platform): Family => (platform === "steam" ? "pc" : "console");

export const PLATFORM_LABEL: Record<Platform, string> = { steam: "Steam", xbox: "Xbox", playstation: "PlayStation" };

/** "3d 04h" / "04:12:09" until a time. */
export function countdown(at: number, now: number) {
  const left = Math.max(0, at - now);
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor((left % 86_400_000) / 3_600_000);
  const minutes = Math.floor((left % 3_600_000) / 60_000);
  const seconds = Math.floor((left % 60_000) / 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (left === 0) return "Wiping now";
  return days > 0 ? `${days}d ${pad(hours)}h ${pad(minutes)}m` : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

/** Small seeded random numbers, so generated art is the same every visit. */
export function seeded(seed: number) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 100000) / 100000;
  };
}

export function hashString(text: string) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return hash >>> 0;
}
