// Achievements from Xbox and Steam, and the KOBA Score they add up to.
import * as WebBrowser from "expo-web-browser";
import { api } from "./api";
import { returnAddress } from "./social";

export type AchPlatform = "xbox" | "steam" | "playstation";
export type Achievements = {
  score: number;
  unlocked: number;
  parts: Record<AchPlatform | "koba", number>;
  platforms: { platform: AchPlatform; name: string; games: number; unlocked: number; points: number; syncedAt: number | null; problem: string | null }[];
  recent: { platform: AchPlatform; game: string; name: string; description?: string; icon?: string; at: number; rarity?: number; points: number }[];
  available: { steam: boolean; xbox: boolean };
};

export const PLATFORM_WORD: Record<AchPlatform, string> = { xbox: "Xbox", steam: "Steam", playstation: "PlayStation" };

export const loadAchievements = () => api<Achievements>("/api/achievements/me");

/**
 * Opens Steam's or Microsoft's sign-in in the browser to connect the account; koba.games shows "connected" and the
 * player closes the page. Returns the achievements once KOBA has started loading them.
 */
export async function connectPlatform(platform: "steam" | "xbox") {
  const ticket = await api<{ steam: string; xbox: string }>("/api/link/ticket", {});
  if (!ticket.ok) return ticket;
  // The "connected" page gets a Back to KOBA Rivals button that opens this app again.
  const start = `${platform === "steam" ? ticket.steam : ticket.xbox}&return=${encodeURIComponent(returnAddress())}`;
  await WebBrowser.openBrowserAsync(start).catch(() => null);
  // The history loads in the background; give it a moment, then show what's there.
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await loadAchievements();
    if (!res.ok || res.platforms.some((p) => p.platform === platform)) return res;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return loadAchievements();
}

export const disconnectPlatform = (platform: "steam" | "xbox") => api<Achievements>(`/api/link/${platform}/remove`, {});
export const refreshAchievements = () => api("/api/achievements/refresh", {});
