/**
 * Steam for KOBA achievements.
 *
 * Linking: Steam's own sign-in (OpenID 2.0). It needs no keys; it proves the player owns the Steam account and
 * gives KOBA their 64-bit Steam id. Reading achievements needs a Steam Web API key (STEAM_WEB_API_KEY, server only).
 * The player's Steam "Game details" must be public, or Steam returns nothing; KOBA then tells them so.
 *
 * Environment: STEAM_WEB_API_KEY; STEAM_API_BASE and STEAM_OPENID_URL only for tests.
 */

import { steamPoints, type GameSummary, type Unlock } from "./achievements.ts";

const OPENID = () => process.env.STEAM_OPENID_URL || "https://steamcommunity.com/openid/login";
const API = () => (process.env.STEAM_API_BASE || "https://api.steampowered.com").replace(/\/$/, "");
const key = () => (process.env.STEAM_WEB_API_KEY || "").trim();
export const steamReady = () => Boolean(key());

/** Where to send the player to sign in with Steam. */
export function steamLoginUrl(returnTo: string, realm: string) {
  const params = new URLSearchParams({
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "checkid_setup",
    "openid.return_to": returnTo,
    "openid.realm": realm,
    "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
    "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
  });
  return `${OPENID()}?${params}`;
}

/** Checks Steam's answer with Steam itself and returns the Steam id, or null. */
export async function steamVerify(query: URLSearchParams, expectedReturnTo: string): Promise<string | null> {
  if (query.get("openid.mode") !== "id_res") return null;
  const returnTo = query.get("openid.return_to") ?? "";
  if (!returnTo.startsWith(expectedReturnTo)) return null;
  const claimed = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/.exec(query.get("openid.claimed_id") ?? "");
  if (!claimed) return null;
  const body = new URLSearchParams();
  for (const [k, v] of query) if (k.startsWith("openid.")) body.set(k, v);
  body.set("openid.mode", "check_authentication");
  const res = await fetch(OPENID(), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  return /(^|\n)is_valid\s*:\s*true/.test(text) ? claimed[1] : null;
}

async function get<T>(path: string, params: Record<string, string | number>): Promise<T | null> {
  const url = `${API()}${path}?${new URLSearchParams({ key: key(), format: "json", ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (res.status === 400 || res.status === 403) return null; // no stats for this game, or private
  if (!res.ok) throw new Error(`Steam ${path} answered ${res.status}`);
  return (await res.json()) as T;
}

type OwnedGame = { appid: number; name?: string; playtime_forever?: number; img_icon_url?: string };

/**
 * Reads achievements for a Steam player. `onlyRecent` checks just the games played in the last two weeks (the
 * background check); otherwise every game they've played (the history sync on link).
 */
export async function steamSync(steamId: string, opts: { onlyRecent?: boolean } = {}) {
  const summary = await get<{ response?: { players?: { personaname?: string; avatarfull?: string }[] } }>("/ISteamUser/GetPlayerSummaries/v2/", { steamids: steamId });
  const name = summary?.response?.players?.[0]?.personaname;
  const picture = summary?.response?.players?.[0]?.avatarfull;
  const owned = opts.onlyRecent
    ? await get<{ response?: { games?: OwnedGame[] } }>("/IPlayerService/GetRecentlyPlayedGames/v1/", { steamid: steamId })
    : await get<{ response?: { games?: OwnedGame[] } }>("/IPlayerService/GetOwnedGames/v1/", { steamid: steamId, include_appinfo: 1, include_played_free_games: 1 });
  const games = (owned?.response?.games ?? []).filter((g) => opts.onlyRecent || (g.playtime_forever ?? 0) > 0);
  if (!owned?.response?.games && !opts.onlyRecent) {
    return { name, picture, games: [] as GameSummary[], unlocks: [] as Unlock[], problem: "Your Steam game details are private. Set them to Public in Steam, then refresh." };
  }

  const summaries: GameSummary[] = [];
  const unlocks: Unlock[] = [];
  const queue = [...games];
  const worker = async () => {
    for (let game = queue.shift(); game; game = queue.shift()) {
      const stats = await get<{ playerstats?: { success?: boolean; gameName?: string; achievements?: { apiname: string; achieved: number; unlocktime: number; name?: string; description?: string }[] } }>(
        "/ISteamUserStats/GetPlayerAchievements/v1/",
        { steamid: steamId, appid: game.appid, l: "english" },
      );
      const list = stats?.playerstats?.achievements;
      if (!list?.length) continue;
      const got = list.filter((a) => a.achieved);
      const pct = await get<{ achievementpercentages?: { achievements?: { name: string; percent: number | string }[] } }>("/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/", { gameid: game.appid });
      const rarity = new Map((pct?.achievementpercentages?.achievements ?? []).map((a) => [a.name, Number(a.percent)]));
      let icons = new Map<string, string>();
      if (got.length) {
        const schema = await get<{ game?: { availableGameStats?: { achievements?: { name: string; icon?: string; displayName?: string }[] } } }>("/ISteamUserStats/GetSchemaForGame/v2/", { appid: game.appid, l: "english" });
        icons = new Map((schema?.game?.availableGameStats?.achievements ?? []).map((a) => [a.name, a.icon ?? ""]));
      }
      const gameName = game.name || stats?.playerstats?.gameName || `Steam game ${game.appid}`;
      let points = 0;
      let last = 0;
      for (const a of got) {
        const r = rarity.get(a.apiname);
        const p = steamPoints(r);
        points += p;
        last = Math.max(last, a.unlocktime * 1000);
        unlocks.push({ platform: "steam", game: gameName, gameId: String(game.appid), name: a.name || a.apiname, description: a.description, icon: icons.get(a.apiname) || undefined, at: a.unlocktime * 1000, rarity: r, points: p });
      }
      summaries.push({ platform: "steam", gameId: String(game.appid), name: gameName, unlocked: got.length, total: list.length, points, lastUnlock: last, icon: game.img_icon_url ? `https://media.steampowered.com/steamcommunity/public/images/apps/${game.appid}/${game.img_icon_url}.jpg` : undefined });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return { name, picture, games: summaries, unlocks, problem: undefined as string | undefined };
}
