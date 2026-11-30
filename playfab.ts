/**
 * KOBA <-> PlayFab. Every KOBA account (email, Discord or Xbox sign-in) is one PlayFab player, signed in by the KOBA
 * server with the KOBA account id as its server custom id. The PlayFab secret key never leaves the server.
 *
 * One KOBA Score per player, across every game and every platform (PC and console alike). Each game reports into
 * the same player-wide PlayFab Statistics (the newer, entity-based kind): score (the KOBA Score), level, exp, kills,
 * deaths, wins, matches, hours, and any others. KOBA reads all of a player's statistics as one set; it keeps no list
 * of games. Statistic names are read lower case; names with a dot are ignored.
 *
 * KOBA keeps the last values it read on the account (account.kobaStats) so cards and pages don't wait on PlayFab.
 * Environment: PLAYFAB_TITLE_ID, PLAYFAB_SECRET_KEY (and PLAYFAB_API_BASE only for tests).
 */

/** A player's stats as PlayFab last reported them, e.g. { score: 1512, level: 37, kills: 1842 }. */
export type PlayerStats = Record<string, number>;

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

/** Reads all of a player's statistics (their title_player_account entity) as one set. */
export async function playfabStats(entityId: string): Promise<PlayerStats> {
  const token = await titleEntityToken();
  const data = await call<{ Statistics?: Record<string, { Name?: string; Scores?: string[] }> | { Name: string; Scores?: string[] }[] }>(
    "/Statistic/GetStatistics",
    { Entity: { Id: entityId, Type: "title_player_account" } },
    { "X-EntityToken": token },
  );
  const list = Array.isArray(data?.Statistics) ? data.Statistics : Object.entries(data?.Statistics ?? {}).map(([name, value]) => ({ ...value, Name: value?.Name ?? name }));
  const stats: PlayerStats = {};
  for (const stat of list) {
    const name = String(stat.Name ?? "").toLowerCase();
    if (!name || name.includes(".")) continue;
    stats[name] = Number(stat.Scores?.[0]) || 0;
  }
  return stats;
}

/**
 * Writes player-wide statistics (the KOBA Score is "score"). The first time, PlayFab doesn't know the statistic
 * yet, so KOBA creates it (latest value wins) and tries again.
 */
export async function playfabSetStats(entityId: string, values: Record<string, number>) {
  const token = await titleEntityToken();
  const auth = { "X-EntityToken": token };
  const body = { Entity: { Id: entityId, Type: "title_player_account" }, Statistics: Object.entries(values).map(([Name, value]) => ({ Name, Scores: [String(Math.round(value))] })) };
  try {
    await call("/Statistic/UpdateStatistics", body, auth);
  } catch (err) {
    if (!/not ?found|StatisticNotFound/i.test(err instanceof Error ? err.message : "")) throw err;
    for (const Name of Object.keys(values)) {
      await call("/Statistic/CreateStatisticDefinition", { Name, EntityType: "title_player_account", Columns: [{ Name: "Value", AggregationMethod: "Last" }], VersionConfiguration: { MaxQueryableVersions: 1, ResetInterval: "Manual" } }, auth).catch(() => undefined);
    }
    await call("/Statistic/UpdateStatistics", body, auth);
  }
}

type AccountLike = { id: string; playfabId?: string; playfabEntityId?: string; kobaStats?: PlayerStats; statsUpdatedAt?: number };

/**
 * Makes sure the account has a PlayFab player and fresh-enough stats. Never throws: if PlayFab is down or not set
 * up, KOBA keeps working with the stats it already has. Returns true when the account changed (save it).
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
    if (account.statsUpdatedAt && now - account.statsUpdatedAt < STATS_TTL_MS) return changed;
    account.kobaStats = await playfabStats(account.playfabEntityId);
    account.statsUpdatedAt = now;
    changed = true;
  } catch (err) {
    console.error(`PlayFab sync failed for ${account.id}:`, err instanceof Error ? err.message : err);
  }
  return changed;
}

/** The player's core numbers: the KOBA Score and the rest (zeros before anything is reported). */
export function kobaStats(account: AccountLike) {
  const s = account.kobaStats ?? {};
  return { score: s.score ?? 0, level: Math.max(1, s.level ?? 1), exp: s.exp ?? 0, kills: s.kills ?? 0, deaths: s.deaths ?? 0, wipes: s.wipes ?? 0, raids: s.raids ?? 0, hours: s.hours ?? 0 };
}
