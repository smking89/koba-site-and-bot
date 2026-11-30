/**
 * KOBA <-> PlayFab. Every KOBA account (email, Discord or Xbox sign-in) is one PlayFab player, signed in by the KOBA
 * server with the KOBA account id as its server custom id. The PlayFab secret key never leaves the server.
 *
 * Games: KOBA supports whatever games are in the PlayFab title; it keeps no list of its own. Scores are PlayFab
 * Statistics (the newer, entity-based kind) named <game>.<stat>, e.g. rust.score, rust-console.kills, fortnite.wins.
 * The part before the first dot is the game id (PC and console versions are simply different game ids), the rest is
 * the stat. KOBA reads all of a player's statistics and groups them by game, so a new game appears on cards and
 * public pages as soon as its statistics exist. Common stat names KOBA shows: score (KOBA Score), level, exp, wins,
 * matches, kills, deaths, hours; any other stat is shown too.
 *
 * KOBA keeps the last values it read on the account (account.games) so cards and pages don't wait on PlayFab.
 * Environment: PLAYFAB_TITLE_ID, PLAYFAB_SECRET_KEY (and PLAYFAB_API_BASE only for tests).
 */

/** A game's stats as PlayFab last reported them, e.g. { score: 1512, kills: 1842 }. */
export type GameStats = Record<string, number>;
export type PlayerGames = Record<string, GameStats>;

/** Re-read scores from PlayFab at most this often per player. */
export const STATS_TTL_MS = 10 * 60_000;

const titleId = () => (process.env.PLAYFAB_TITLE_ID || "").trim();
const secret = () => (process.env.PLAYFAB_SECRET_KEY || "").trim();
export const playfabReady = () => Boolean(titleId() && secret());
const base = () => (process.env.PLAYFAB_API_BASE || `https://${titleId()}.playfabapi.com`).replace(/\/$/, "");

async function call<T>(path: string, body: unknown, auth: Record<string, string> = { "X-SecretKey": secret() }): Promise<T> {
  const res = await fetch(`${base()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...auth },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json().catch(() => null)) as any;
  if (!res.ok || !json || (json.code && json.code !== 200)) {
    throw new Error(`PlayFab ${path} failed: ${json?.errorMessage || json?.error || res.status}`);
  }
  // PlayFab wraps results as { code, status, data }.
  return (json.data ?? json) as T;
}

type Login = { PlayFabId: string; NewlyCreated?: boolean; SessionTicket?: string; EntityToken?: { EntityToken: string; TokenExpiration: string; Entity?: { Id: string; Type: string } } };

/** Signs a KOBA account into PlayFab (creating its player the first time). */
export async function playfabLogin(accountId: string) {
  return call<Login>("/Server/LoginWithServerCustomId", { ServerCustomId: accountId, CreateAccount: true });
}

/** A title entity token for reading statistics, reused until shortly before it expires. */
let titleToken: { token: string; expires: number } | null = null;
async function titleEntityToken() {
  if (titleToken && titleToken.expires - Date.now() > 5 * 60_000) return titleToken.token;
  const data = await call<{ EntityToken: string; TokenExpiration: string }>("/Authentication/GetEntityToken", {});
  titleToken = { token: data.EntityToken, expires: Date.parse(data.TokenExpiration) || Date.now() + 60 * 60_000 };
  return titleToken.token;
}

/** Reads every statistic a player (their title_player_account entity) has, grouped by game. */
export async function playfabGames(entityId: string): Promise<PlayerGames> {
  const token = await titleEntityToken();
  const data = await call<{ Statistics?: Record<string, { Name?: string; Scores?: string[] }> | { Name: string; Scores?: string[] }[] }>(
    "/Statistic/GetStatistics",
    { Entity: { Id: entityId, Type: "title_player_account" } },
    { "X-EntityToken": token },
  );
  const list = Array.isArray(data?.Statistics) ? data.Statistics : Object.entries(data?.Statistics ?? {}).map(([name, value]) => ({ ...value, Name: value?.Name ?? name }));
  const games: PlayerGames = {};
  for (const stat of list) {
    const dot = String(stat.Name ?? "").indexOf(".");
    if (dot <= 0) continue;
    const game = stat.Name.slice(0, dot).toLowerCase();
    const name = stat.Name.slice(dot + 1).toLowerCase();
    if (!name) continue;
    (games[game] ??= {})[name] = Number(stat.Scores?.[0]) || 0;
  }
  return games;
}

type AccountLike = { id: string; playfabId?: string; playfabEntityId?: string; games?: PlayerGames; gamesUpdatedAt?: number };

/**
 * Makes sure the account has a PlayFab player and fresh-enough scores. Never throws: if PlayFab is down or not set
 * up, KOBA keeps working with the scores it already has. Returns true when the account changed (save it).
 */
export async function syncPlayfab(account: AccountLike, now = Date.now()): Promise<boolean> {
  if (!playfabReady()) return false;
  let changed = false;
  try {
    if (!account.playfabId || !account.playfabEntityId) {
      const login = await playfabLogin(account.id);
      account.playfabId = login.PlayFabId;
      account.playfabEntityId = login.EntityToken?.Entity?.Id;
      changed = true;
      if (!account.playfabEntityId) return changed;
    }
    if (account.gamesUpdatedAt && now - account.gamesUpdatedAt < STATS_TTL_MS) return changed;
    account.games = await playfabGames(account.playfabEntityId);
    account.gamesUpdatedAt = now;
    changed = true;
  } catch (err) {
    console.error(`PlayFab sync failed for ${account.id}:`, err instanceof Error ? err.message : err);
  }
  return changed;
}

/** "rust-console" -> "Rust Console". */
export const gameName = (id: string) => id.split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/** The core numbers for one game (zeros before the player has played it). */
export function gameStats(account: AccountLike, game: string) {
  const s = account.games?.[game] ?? {};
  return { score: s.score ?? 0, level: Math.max(1, s.level ?? 1), exp: s.exp ?? 0, kills: s.kills ?? 0, deaths: s.deaths ?? 0, wipes: s.wipes ?? 0, raids: s.raids ?? 0, hours: s.hours ?? 0 };
}

/** Every game the player has scores in, best KOBA Score first; `first` (the game on their card) leads when present. */
export function playerGames(account: AccountLike, first?: string) {
  const ids = Object.keys(account.games ?? {});
  ids.sort((a, b) => Number(b === first) - Number(a === first) || (account.games![b].score ?? 0) - (account.games![a].score ?? 0));
  return ids.map((id) => ({ id, name: gameName(id), stats: account.games![id] }));
}
