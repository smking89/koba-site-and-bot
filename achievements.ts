/**
 * Achievements and the KOBA Score.
 *
 * Players link Xbox and Steam (PlayStation later) to their KOBA account. KOBA pulls every achievement they have
 * ever unlocked (history sync on link), checks for new unlocks in the background, and adds them to one KOBA Score
 * together with the KOBA badges they've earned. The score is written to PlayFab as the player-wide "score"
 * statistic (playfab.ts), so it is one number across every game and platform.
 *
 * Points:
 *   Xbox         the achievement's own Gamerscore (Xbox already gives rarer achievements more).
 *   Steam        10 per achievement, plus a rarity bonus: +5 under 25% of players, +10 under 10%, +20 under 5%,
 *                +40 under 1%.
 *   PlayStation  Bronze 15, Silver 30, Gold 90, Platinum 300 (ready for when PSN support is added).
 *   KOBA badges  10 / 20 / 40 / 80 / 150 / 300 by badge tier (0-5).
 *
 * What is stored per account (account.achievements): per platform, a summary per game (unlocked, total, points,
 * last unlock) and the 40 most recent unlocks for the profile feed. Individual achievements aren't all stored:
 * a long-time player can have thousands.
 */

export type Platform = "xbox" | "steam" | "playstation";

export type Unlock = {
  platform: Platform;
  game: string;
  gameId: string;
  name: string;
  description?: string;
  icon?: string;
  /** Unix ms. */
  at: number;
  /** Share of players who have it (0-100), when the platform reports it. */
  rarity?: number;
  /** PlayStation trophy grade. */
  grade?: "bronze" | "silver" | "gold" | "platinum";
  points: number;
};

export type GameSummary = { platform: Platform; gameId: string; name: string; unlocked: number; total: number; points: number; lastUnlock: number; icon?: string };

export type PlatformLink = {
  /** Steam 64-bit id, Xbox XUID, PSN account id. */
  id: string;
  /** Gamertag / persona name, shown on the profile. */
  name?: string;
  /** The account's profile picture address, offered as a KOBA profile picture. */
  picture?: string;
  linkedAt: number;
  syncedAt?: number;
  /** Last sync problem, in plain words, shown to the player (e.g. "Your Steam game details are private."). */
  problem?: string;
  games: Record<string, GameSummary>;
};

export type Achievements = {
  links: Partial<Record<Platform, PlatformLink>>;
  recent: Unlock[];
};

export const RECENT_MAX = 40;

export function steamPoints(rarity?: number) {
  let points = 10;
  if (rarity !== undefined && rarity >= 0) {
    if (rarity < 1) points += 40;
    else if (rarity < 5) points += 20;
    else if (rarity < 10) points += 10;
    else if (rarity < 25) points += 5;
  }
  return points;
}

export const TROPHY_POINTS = { bronze: 15, silver: 30, gold: 90, platinum: 300 } as const;
export const BADGE_POINTS = [10, 20, 40, 80, 150, 300];

export const emptyAchievements = (): Achievements => ({ links: {}, recent: [] });

/** Replaces one platform's games after a sync and merges its new unlocks into the recent feed. */
export function applySync(store: Achievements, platform: Platform, games: GameSummary[], unlocks: Unlock[], now: number) {
  const link = store.links[platform];
  if (!link) return;
  for (const game of games) link.games[game.gameId] = game;
  link.syncedAt = now;
  delete link.problem;
  const seen = new Set(store.recent.map((u) => `${u.platform}:${u.gameId}:${u.name}`));
  const fresh = unlocks.filter((u) => !seen.has(`${u.platform}:${u.gameId}:${u.name}`));
  store.recent = [...store.recent, ...fresh].sort((a, b) => b.at - a.at).slice(0, RECENT_MAX);
}

/** Forgets a platform: its games, points and feed entries. */
export function unlinkPlatform(store: Achievements, platform: Platform) {
  delete store.links[platform];
  store.recent = store.recent.filter((u) => u.platform !== platform);
}

/** The KOBA Score and its parts. `badgeTiers` are the tiers of the KOBA badges the player has earned. */
export function kobaScore(store: Achievements | undefined, badgeTiers: number[] = []) {
  const parts: Record<Platform | "koba", number> = { xbox: 0, steam: 0, playstation: 0, koba: 0 };
  let unlocked = 0;
  for (const [platform, link] of Object.entries(store?.links ?? {}) as [Platform, PlatformLink][]) {
    for (const game of Object.values(link.games)) {
      parts[platform] += game.points;
      unlocked += game.unlocked;
    }
  }
  parts.koba = badgeTiers.reduce((sum, tier) => sum + (BADGE_POINTS[Math.max(0, Math.min(5, tier))] ?? 0), 0);
  const score = parts.xbox + parts.steam + parts.playstation + parts.koba;
  return { score, parts, unlocked, games: Object.values(store?.links ?? {}).reduce((n, link) => n + Object.keys(link!.games).length, 0) };
}

/** What a profile shows: linked platforms (no ids), the score parts and the recent feed. */
export function achievementsView(store: Achievements | undefined, badgeTiers: number[] = [], recent = 12) {
  const total = kobaScore(store, badgeTiers);
  return {
    ...total,
    platforms: (Object.entries(store?.links ?? {}) as [Platform, PlatformLink][]).map(([platform, link]) => ({
      platform,
      name: link.name ?? "",
      games: Object.keys(link.games).length,
      unlocked: Object.values(link.games).reduce((n, g) => n + g.unlocked, 0),
      points: Object.values(link.games).reduce((n, g) => n + g.points, 0),
      syncedAt: link.syncedAt ?? null,
      problem: link.problem ?? null,
    })),
    recent: (store?.recent ?? []).slice(0, recent),
  };
}
