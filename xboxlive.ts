/**
 * Xbox for KOBA achievements.
 *
 * Linking: the player signs in with Microsoft once more and allows "Xbox Live" access (scope XboxLive.signin and
 * offline_access) through KOBA's existing Microsoft app and return address. KOBA swaps that for Xbox Live tokens
 * (user token, then an XSTS token for xboxlive.com) to learn the player's XUID and gamertag, and keeps the Microsoft
 * refresh token (encrypted, secret-box.ts) for the background check.
 *
 * Points: each game's current Gamerscore (titlehub). Feed: the most recent unlocks (achievements service), with
 * rarity when Xbox reports it.
 *
 * Environment: XBOX_CLIENT_ID / XBOX_CLIENT_SECRET (the same app as Xbox sign-in); the *_URL / XBL_*_BASE variables
 * only for tests.
 */

import type { GameSummary, Unlock } from "./achievements.ts";

const AUTHORIZE = () => process.env.XBL_AUTHORIZE_URL || "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize";
const TOKEN = () => process.env.XBL_TOKEN_URL || "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const USER_AUTH = () => process.env.XBL_USER_AUTH_URL || "https://user.auth.xboxlive.com/user/authenticate";
const XSTS = () => process.env.XBL_XSTS_URL || "https://xsts.auth.xboxlive.com/xsts/authorize";
const TITLEHUB = () => (process.env.XBL_TITLEHUB_BASE || "https://titlehub.xboxlive.com").replace(/\/$/, "");
const ACHIEVEMENTS = () => (process.env.XBL_ACHIEVEMENTS_BASE || "https://achievements.xboxlive.com").replace(/\/$/, "");
// openid + email: Microsoft also says which account signed in, so the player can see if it's the one on their Xbox.
const SCOPE = "XboxLive.signin offline_access openid email";

const clientId = () => process.env.XBOX_CLIENT_ID || "";
const clientSecret = () => process.env.XBOX_CLIENT_SECRET || "";
export const xblReady = () => Boolean(clientId() && clientSecret());

export function xblAuthorizeUrl(redirectUri: string, state: string) {
  const url = new URL(AUTHORIZE());
  url.searchParams.set("client_id", clientId());
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("response_mode", "query");
  url.searchParams.set("scope", SCOPE);
  url.searchParams.set("state", state);
  // Always show Microsoft's full sign-in: phone browsers stay signed in to one Microsoft account and the account
  // picker only offers that one, which is often not the account on the player's Xbox.
  url.searchParams.set("prompt", "login");
  return url.toString();
}

async function microsoftToken(params: Record<string, string>) {
  const res = await fetch(TOKEN(), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), scope: SCOPE, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!data.access_token) throw new Error(data.error_description || "Microsoft didn't allow Xbox access.");
  return { accessToken: String(data.access_token), refreshToken: data.refresh_token ? String(data.refresh_token) : undefined, email: emailFromIdToken(data.id_token) };
}

/** The signed-in Microsoft account's email, read from the sign-in token Microsoft just sent us (only shown, never kept). */
function emailFromIdToken(idToken: unknown) {
  if (typeof idToken !== "string") return undefined;
  try {
    const claims = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
    const email = claims.email || claims.preferred_username;
    return typeof email === "string" && email.includes("@") ? email : undefined;
  } catch {
    return undefined;
  }
}

export const xblFromCode = (code: string, redirectUri: string) => microsoftToken({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
export const xblFromRefresh = (refreshToken: string) => microsoftToken({ grant_type: "refresh_token", refresh_token: refreshToken });

async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", "x-xbl-contract-version": "1" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    // XSTS explains some refusals with an XErr code; these are the ones players can fix.
    const reasons: Record<string, string> = {
      "2148916233": "This Microsoft account doesn't have an Xbox profile yet. Sign in to Xbox once, then try again.",
      "2148916238": "Xbox blocks this for child accounts unless a parent adds it to a family. Ask a parent, then try again.",
    };
    throw new Error(reasons[String(data.XErr)] ?? "Xbox didn't allow access. Please try again.");
  }
  return data;
}

/** Microsoft access token -> Xbox Live identity: XUID, gamertag and the header for Xbox Live services. */
export async function xblIdentity(accessToken: string) {
  const user = await postJson(USER_AUTH(), { Properties: { AuthMethod: "RPS", SiteName: "user.auth.xboxlive.com", RpsTicket: `d=${accessToken}` }, RelyingParty: "http://auth.xboxlive.com", TokenType: "JWT" });
  const xsts = await postJson(XSTS(), { Properties: { SandboxId: "RETAIL", UserTokens: [user.Token] }, RelyingParty: "http://xboxlive.com", TokenType: "JWT" });
  const claims = xsts.DisplayClaims?.xui?.[0] ?? {};
  if (!claims.xid || !claims.uhs) throw new Error("Xbox didn't share your profile. Please try again.");
  return { xuid: String(claims.xid), gamertag: claims.gtg ? String(claims.gtg) : undefined, auth: `XBL3.0 x=${claims.uhs};${xsts.Token}` };
}

async function xblGet(url: string, auth: string, contract: string) {
  const res = await fetch(url, { headers: { Authorization: auth, "x-xbl-contract-version": contract, "Accept-Language": "en-US", Accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Xbox answered ${res.status}`);
  return (await res.json()) as any;
}

/** The player's Xbox profile picture (gamerpic) address, or undefined if Xbox doesn't share it. */
export async function xblPicture(identity: { xuid: string; auth: string }) {
  const base = (process.env.XBL_PROFILE_BASE || "https://profile.xboxlive.com").replace(/\/$/, "");
  const data = await xblGet(`${base}/users/xuid(${identity.xuid})/profile/settings?settings=GameDisplayPicRaw`, identity.auth, "2");
  const value = data?.profileUsers?.[0]?.settings?.find((s: { id?: string }) => s.id === "GameDisplayPicRaw")?.value;
  if (typeof value !== "string" || !/^https?:\/\//.test(value)) return undefined;
  // Xbox hands out plain http addresses; the same picture is served securely from images-eds-ssl.
  const secure = value.replace(/^http:\/\/images-eds\.xboxlive\.com/, "https://images-eds-ssl.xboxlive.com").replace(/^http:/, "https:");
  // Ask for a 512px picture instead of the small default.
  return secure.includes("?") ? `${secure}&w=512&h=512` : `${secure}?w=512&h=512`;
}

/** Every game the player has achievements in (with its Gamerscore), and their most recent unlocks. */
export async function xblSync(identity: { xuid: string; auth: string }) {
  const history = await xblGet(`${TITLEHUB()}/users/xuid(${identity.xuid})/titles/titlehistory/decoration/achievement,image`, identity.auth, "2");
  const games: GameSummary[] = [];
  for (const title of history.titles ?? []) {
    const a = title.achievement ?? {};
    if (!a.currentAchievements && !a.currentGamerscore) continue;
    games.push({
      platform: "xbox",
      gameId: String(title.titleId),
      name: String(title.name ?? "Xbox game"),
      unlocked: Number(a.currentAchievements) || 0,
      total: Number(a.totalAchievements) || 0,
      points: Number(a.currentGamerscore) || 0,
      lastUnlock: Date.parse(title.titleHistory?.lastTimePlayed ?? "") || 0,
      icon: title.displayImage ? String(title.displayImage) : undefined,
    });
  }
  const recent = await xblGet(`${ACHIEVEMENTS()}/users/xuid(${identity.xuid})/achievements?unlockedOnly=true&orderBy=UnlockTime&maxItems=40`, identity.auth, "2");
  const unlocks: Unlock[] = (recent.achievements ?? []).map((a: any) => ({
    platform: "xbox" as const,
    game: String(a.titleAssociations?.[0]?.name ?? "Xbox game"),
    gameId: String(a.titleAssociations?.[0]?.id ?? ""),
    name: String(a.name ?? "Achievement"),
    description: a.description ? String(a.description) : undefined,
    icon: a.mediaAssets?.[0]?.url ? String(a.mediaAssets[0].url) : undefined,
    at: Date.parse(a.progression?.timeUnlocked ?? "") || 0,
    rarity: a.rarity?.currentPercentage !== undefined ? Number(a.rarity.currentPercentage) : undefined,
    points: Number((a.rewards ?? []).find((r: any) => r.type === "Gamerscore")?.value) || 0,
  }));
  return { games, unlocks };
}
