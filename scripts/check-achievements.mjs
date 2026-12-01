#!/usr/bin/env node
/**
 * Achievements and KOBA Score check, against stand-ins for Steam, Xbox Live and PlayFab. A player connects Steam and
 * Xbox from the app, their history loads, the KOBA Score adds Steam points (with rarity bonus), Xbox Gamerscore and
 * KOBA badges, and the score is written to PlayFab. Private Steam profiles get a plain message; ids and tokens never
 * reach the public page or the data download.
 *
 *   npm run achievements:check
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILES = ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts"];
const STEAM_ID = "76561198000000001";
const XUID = "2533274900000001";
const REFRESH = "ms-refresh-token-should-be-sealed";
let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

let steamPrivate = false;
const playfab = { writes: [], created: new Set() };
const stub = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, "http://stub");
  const json = (data, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
  const p = url.pathname;
  // Steam sign-in (OpenID) and Web API
  if (p === "/openid/login" && req.method === "POST") { res.writeHead(200); return res.end("ns:http://specs.openid.net/auth/2.0\nis_valid:true\n"); }
  if (p === "/ISteamUser/GetPlayerSummaries/v2/") return json({ response: { players: [{ personaname: "SteamKova" }] } });
  if (p === "/IPlayerService/GetOwnedGames/v1/" || p === "/IPlayerService/GetRecentlyPlayedGames/v1/") return json(steamPrivate ? { response: {} } : { response: { games: [{ appid: 252490, name: "Rust", playtime_forever: 900, img_icon_url: "abc" }, { appid: 10, name: "Unplayed", playtime_forever: 0 }] } });
  if (p === "/ISteamUserStats/GetPlayerAchievements/v1/") return json({ playerstats: { success: true, achievements: [
    { apiname: "COMMON", achieved: 1, unlocktime: 1700000000, name: "First Night" },
    { apiname: "RARE", achieved: 1, unlocktime: 1710000000, name: "Raid Boss" },
    { apiname: "ULTRA", achieved: 1, unlocktime: 1720000000, name: "Untouchable" },
    { apiname: "LOCKED", achieved: 0, unlocktime: 0, name: "Locked" }] } });
  if (p === "/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/") return json({ achievementpercentages: { achievements: [{ name: "COMMON", percent: "50.1" }, { name: "RARE", percent: 3.2 }, { name: "ULTRA", percent: "0.4" }, { name: "LOCKED", percent: 1 }] } });
  if (p === "/ISteamUserStats/GetSchemaForGame/v2/") return json({ game: { availableGameStats: { achievements: [{ name: "RARE", icon: "https://cdn.test/rare.jpg" }] } } });
  // Microsoft + Xbox Live
  if (p === "/ms/token") { const form = new URLSearchParams(raw); return json({ access_token: `ms-access-${form.get("grant_type")}`, refresh_token: REFRESH }); }
  if (p === "/xbl/user") return json({ Token: "user-token", DisplayClaims: { xui: [{ uhs: "UHS1" }] } });
  if (p === "/xbl/xsts") return json({ Token: "xsts-token", DisplayClaims: { xui: [{ uhs: "UHS1", xid: XUID, gtg: "XboxKova" }] } });
  if (p.startsWith("/titlehub/")) {
    if (req.headers.authorization !== "XBL3.0 x=UHS1;xsts-token") return json({}, 401);
    return json({ titles: [{ titleId: "1144039928", name: "Rust Console Edition", displayImage: "https://cdn.test/rce.png", achievement: { currentAchievements: 12, totalAchievements: 50, currentGamerscore: 250 }, titleHistory: { lastTimePlayed: "2026-11-29T10:00:00Z" } }, { titleId: "999", name: "Halo", achievement: { currentAchievements: 40, totalAchievements: 100, currentGamerscore: 1000 } }, { titleId: "5", name: "No achievements", achievement: { currentAchievements: 0, currentGamerscore: 0 } }] });
  }
  if (p.startsWith("/xblach/")) return json({ achievements: [{ name: "Wipe Day Warrior", titleAssociations: [{ name: "Rust Console Edition", id: 1144039928 }], progression: { timeUnlocked: "2026-11-29T09:00:00Z" }, rarity: { currentPercentage: 2.5 }, rewards: [{ type: "Gamerscore", value: "50" }] }] });
  // PlayFab
  const ok = (data) => json({ code: 200, status: "OK", data });
  if (p === "/Server/LoginWithServerCustomId") return ok({ PlayFabId: "PF1", EntityToken: { EntityToken: "p", Entity: { Id: "ENT1", Type: "title_player_account" } } });
  if (p === "/Authentication/GetEntityToken") return ok({ EntityToken: "title-token", TokenExpiration: "2030-01-01T00:00:00Z" });
  if (p === "/Statistic/GetStatistics") return ok({ Statistics: {} });
  if (p === "/Statistic/CreateStatisticDefinition") { playfab.created.add(JSON.parse(raw).Name); return ok({}); }
  if (p === "/Statistic/UpdateStatistics") {
    const body = JSON.parse(raw);
    if (!body.Statistics.every((s) => playfab.created.has(s.Name))) return json({ code: 400, status: "BadRequest", error: "StatisticNotFound", errorCode: 1195, errorMessage: "Statistic not found" }, 400);
    playfab.writes.push(Object.fromEntries(body.Statistics.map((s) => [s.Name, Number(s.Scores[0])])));
    return ok({});
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => stub.listen(0, "127.0.0.1", r));
const S = `http://127.0.0.1:${stub.address().port}`;

const temp = mkdtempSync(join(tmpdir(), "koba-achievements-"));
for (const file of FILES) cpSync(join(ROOT, file), join(temp, file));
for (const optional of ["promotions.ts"]) try { cpSync(join(ROOT, optional), join(temp, optional)); } catch {}
cpSync(join(ROOT, "package.json"), join(temp, "package.json"));
symlinkSync(join(ROOT, "node_modules"), join(temp, "node_modules"));
symlinkSync(join(ROOT, "public"), join(temp, "public"));
const port = 9500 + Math.floor(Math.random() * 60);
const base = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["--experimental-strip-types", "server.ts"], {
  cwd: temp,
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", APP_ORIGIN: base, STEAM_WEB_API_KEY: "steam-key", STEAM_API_BASE: S, STEAM_OPENID_URL: `${S}/openid/login`,
    XBOX_CLIENT_ID: "xbox-client", XBOX_CLIENT_SECRET: "xbox-secret", XBL_AUTHORIZE_URL: `${S}/ms/authorize`, XBL_TOKEN_URL: `${S}/ms/token`, XBL_USER_AUTH_URL: `${S}/xbl/user`, XBL_XSTS_URL: `${S}/xbl/xsts`, XBL_TITLEHUB_BASE: `${S}/titlehub`, XBL_ACHIEVEMENTS_BASE: `${S}/xblach`,
    PLAYFAB_TITLE_ID: "T", PLAYFAB_SECRET_KEY: "pf-secret", PLAYFAB_API_BASE: S },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", () => {}); child.stderr.on("data", () => {});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 6000) { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await wait(150); } return null; }

try {
  await until(async () => { try { return (await fetch(`${base}/api/health`)).ok; } catch { return false; } }, 15000);
  const call = (path, { body, key } = {}) => fetch(base + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", "x-koba-client": "app", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const j = async (r) => ({ status: r.status, data: await r.json().catch(() => null), location: r.headers.get("location") });
  const key = (await j(await call("/api/auth/register", { body: { email: "ach@example.test", password: "ach-pass-1234", accountType: "player" } }))).data.token;
  await call("/api/rivals/me", { body: { gamertag: "Kova" }, key });
  await call("/api/auth/username", { body: { username: "kova_ach" }, key });

  // Steam: the app gets a ticket, the browser goes to Steam and back.
  const ticket = (await j(await call("/api/link/ticket", { body: {}, key }))).data;
  const steamStart = await fetch(`${ticket.steam}&return=${encodeURIComponent("kobarivals://auth")}`, { redirect: "manual" });
  const toSteam = new URL(steamStart.headers.get("location"));
  check("connect Steam sends the player to Steam's sign-in", toSteam.pathname === "/openid/login" && toSteam.searchParams.get("openid.mode") === "checkid_setup");
  const back = new URL(toSteam.searchParams.get("openid.return_to"));
  back.searchParams.set("openid.mode", "id_res");
  back.searchParams.set("openid.claimed_id", `https://steamcommunity.com/openid/id/${STEAM_ID}`);
  back.searchParams.set("openid.identity", `https://steamcommunity.com/openid/id/${STEAM_ID}`);
  back.searchParams.set("openid.return_to", toSteam.searchParams.get("openid.return_to"));
  const steamDone = await fetch(back);
  const steamPage = await steamDone.text();
  check("Steam's answer is checked and the page says Steam connected", steamDone.status === 200 && steamPage.includes("Steam connected"));
  check("…with a Back to KOBA Rivals button that opens the app", steamPage.includes('href="kobarivals://auth"') && steamPage.includes("Back to KOBA Rivals"));
  const afterSteam = await until(async () => { const r = await j(await call("/api/achievements/me", { key })); return r.data?.parts?.steam ? r.data : null; });
  check("Steam history loads with the rarity bonus (10 + 30 + 50 = 90)", afterSteam?.parts?.steam === 90, JSON.stringify(afterSteam?.parts));

  // Xbox: through the same Microsoft return address.
  const t2 = (await j(await call("/api/link/ticket", { body: {}, key }))).data;
  const xStart = await fetch(`${t2.xbox}&return=${encodeURIComponent("https://evil.example/auth")}`, { redirect: "manual" });
  const toMs = new URL(xStart.headers.get("location"));
  check("connect Xbox asks Microsoft for Xbox access", toMs.searchParams.get("scope") === "XboxLive.signin offline_access openid email" && toMs.searchParams.get("state").startsWith("xbl."));
  const cb = new URL(toMs.searchParams.get("redirect_uri"));
  cb.searchParams.set("code", "ms-code"); cb.searchParams.set("state", toMs.searchParams.get("state"));
  const xDone = await fetch(cb);
  const xPage = await xDone.text();
  check("the page says Xbox connected", xDone.status === 200 && xPage.includes("Xbox connected"));
  check("…and never links back to an address that isn't the app", !xPage.includes("evil.example") && !xPage.includes('class="back"'));
  check("connecting Xbox always shows Microsoft's full sign-in", toMs.searchParams.get("prompt") === "login");
  const all = await until(async () => { const r = await j(await call("/api/achievements/me", { key })); return r.data?.parts?.xbox ? r.data : null; });
  check("Xbox Gamerscore counts (250 + 1000)", all?.parts?.xbox === 1250, JSON.stringify(all?.parts));
  check("the KOBA Score adds Steam, Xbox and KOBA badges", all?.score === 90 + 1250 + all?.parts?.koba, JSON.stringify(all));
  check("the feed has the newest unlocks from both", all?.recent?.[0]?.name === "Wipe Day Warrior" && all.recent.some((u) => u.name === "Untouchable" && u.points === 50), JSON.stringify(all?.recent?.slice(0, 3)));
  const written = await until(async () => playfab.writes.find((w) => w.score === all.score));
  check("the KOBA Score is written to PlayFab (statistics created the first time)", Boolean(written) && playfab.created.has("score"), JSON.stringify(playfab.writes));

  const page = await (await fetch(`${base}/api/players/kova_ach`)).text();
  check("the public page shows the score and achievements, never Steam/Xbox ids", page.includes('"score":' + all.score) && page.includes("Untouchable") && !page.includes(STEAM_ID) && !page.includes(XUID), page.slice(0, 200));
  const exported = await (await call("/api/auth/export", { key })).text();
  check("Download my data never includes the Xbox access token", !exported.includes(REFRESH) && !exported.includes("xblRefresh"));
  await until(async () => false, 400);
  const stored = readFileSync(join(temp, "data", "db.json"), "utf8");
  check("the Xbox access token is stored encrypted", stored.includes("xblRefresh") && !stored.includes(REFRESH));

  const removed = await j(await call("/api/link/steam/remove", { body: {}, key }));
  check("disconnecting Steam takes its points off the score", removed.data?.parts?.steam === 0 && removed.data.score === 1250 + removed.data.parts.koba, JSON.stringify(removed.data?.parts));

  // A private Steam profile gets a plain message.
  steamPrivate = true;
  const t3 = (await j(await call("/api/link/ticket", { body: {}, key }))).data;
  const s3 = new URL((await fetch(t3.steam, { redirect: "manual" })).headers.get("location"));
  const b3 = new URL(s3.searchParams.get("openid.return_to"));
  for (const [k, v] of [["openid.mode", "id_res"], ["openid.claimed_id", `https://steamcommunity.com/openid/id/${STEAM_ID}`], ["openid.return_to", s3.searchParams.get("openid.return_to")]]) b3.searchParams.set(k, v);
  await fetch(b3);
  const priv = await until(async () => { const r = await j(await call("/api/achievements/me", { key })); return r.data?.platforms?.find((x) => x.platform === "steam" && x.problem) ?? null; });
  check("a private Steam profile is told how to fix it", /private/i.test(priv?.problem ?? ""), JSON.stringify(priv));
  check("an expired or reused link is refused politely", (await fetch(t3.steam)).status === 400);
} catch (err) {
  console.error(err);
  failures += 1;
} finally {
  child.kill("SIGTERM");
  stub.close();
  await wait(300);
  rmSync(temp, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} check(s) failed.` : "\nAchievements and KOBA Score: all checks passed.");
process.exit(failures ? 1 : 0);
