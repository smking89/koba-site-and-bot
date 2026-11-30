/**
 * KOBA <-> PlayFab. Every KOBA account (email, Discord or Xbox sign-in) is one PlayFab player, signed in by the KOBA
 * server with the KOBA account id as its server custom id. The PlayFab secret key never leaves the server.
 *
 * Scores come from PlayFab Statistics (the newer, entity-based kind; new titles don't have the older player
 * statistics), named <game>_<stat>: rust_score, rust_level, rust_exp, rust_kills, rust_deaths, rust_wipes,
 * rust_raids, rust_hours. KOBA reads them with a title entity token it gets with the secret key. A new game adds its own prefix and an entry in GAMES. KOBA keeps
 * the last values it read on the account (account.games) so cards and public pages don't wait on PlayFab.
 *
 * Environment: PLAYFAB_TITLE_ID, PLAYFAB_SECRET_KEY (and PLAYFAB_API_BASE only for tests).
 */

export const GAMES = [{ id: "rust", name: "Rust" }] as const;
export const STATS = ["score", "level", "exp", "kills", "deaths", "wipes", "raids", "hours"] as const;
export type GameStats = Record<(typeof STATS)[number], number> & { updatedAt: number };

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

/** Reads one game's scores for a player (their title_player_account entity). Missing statistics count as 0. */
export async function playfabStats(entityId: string, game: string): Promise<GameStats> {
  const token = await titleEntityToken();
  const data = await call<{ Statistics?: Record<string, { Name?: string; Scores?: string[] }> | { Name: string; Scores?: string[] }[] }>(
    "/Statistic/GetStatistics",
    { Entity: { Id: entityId, Type: "title_player_account" } },
    { "X-EntityToken": token },
  );
  const list = Array.isArray(data?.Statistics) ? data.Statistics : Object.entries(data?.Statistics ?? {}).map(([name, value]) => ({ ...value, Name: value?.Name ?? name }));
  const values = Object.fromEntries(list.map((stat) => [stat.Name, Number(stat.Scores?.[0]) || 0]));
  const stats = Object.fromEntries(STATS.map((stat) => [stat, values[`${game}_${stat}`] ?? 0])) as Record<(typeof STATS)[number], number>;
  return { ...stats, updatedAt: Date.now() };
}

type AccountLike = { id: string; playfabId?: string; playfabEntityId?: string; games?: Record<string, GameStats> };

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
    for (const game of GAMES) {
      const current = account.games?.[game.id];
      if (current && now - current.updatedAt < STATS_TTL_MS) continue;
      account.games = { ...(account.games ?? {}), [game.id]: await playfabStats(account.playfabEntityId, game.id) };
      changed = true;
    }
  } catch (err) {
    console.error(`PlayFab sync failed for ${account.id}:`, err instanceof Error ? err.message : err);
  }
  return changed;
}

/** The scores KOBA shows for a game: what PlayFab last said, or zeros before the first game is played. */
export function gameStats(account: AccountLike, game = "rust"): Omit<GameStats, "updatedAt"> {
  const s = account.games?.[game];
  return { score: s?.score ?? 0, level: Math.max(1, s?.level ?? 1), exp: s?.exp ?? 0, kills: s?.kills ?? 0, deaths: s?.deaths ?? 0, wipes: s?.wipes ?? 0, raids: s?.raids ?? 0, hours: s?.hours ?? 0 };
}
