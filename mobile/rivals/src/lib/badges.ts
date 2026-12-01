// KOBA badges: the full list (to show locked ones) and the ones this player has earned.
import { api } from "./api";

export type BadgeInfo = { id: string; name: string; how: string; art: string; tier: number; family: string; grantOnly?: boolean };

/** Staff and business badges (Business, Founder, Pro, Max, Lifetime) are for the website only; the app never shows them. */
const WEBSITE_ONLY = new Set(["role", "founder", "membership"]);
const EARNABLE = new Set(["loyalty", "streak", "verified"]);

export async function loadBadges() {
  const [all, session] = await Promise.all([
    api<{ badges: BadgeInfo[] }>("/api/badges/catalog"),
    api<{ session: { badges?: { badges?: { id: string }[] } } | null }>("/api/auth/session"),
  ]);
  if (!all.ok) return null;
  const earned = new Set((session.ok ? session.session?.badges?.badges ?? [] : []).map((b) => b.id));
  // Only badges a player can earn by playing are goals. Staff, business, paid-plan and partner badges show only once you have them.
  const shown = all.badges.filter((b) => !WEBSITE_ONLY.has(b.family) && (EARNABLE.has(b.family) || b.id === "bug-hunter" || earned.has(b.id)));
  // Count only badges the app shows, so "X of Y" adds up.
  return { all: shown, earned: new Set(shown.filter((b) => earned.has(b.id)).map((b) => b.id)) };
}
