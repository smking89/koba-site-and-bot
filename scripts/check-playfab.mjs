#!/usr/bin/env node
/**
 * PlayFab link check, against a stand-in PlayFab. A new player gets a PlayFab player, their scores in every game
 * show on their card and public page, the app can get a PlayFab session, the secret key never leaves the server, and KOBA keeps
 * working when PlayFab is down.
 *
 *   npm run playfab:check
 */
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILES = ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts"];
const SECRET = "playfab-secret-check-123";
let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

// Stand-in PlayFab: one player per custom id, fixed Rust scores.
const players = new Map();
const seenKeys = new Set();
const fake = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw || "{}");
  if (req.headers["x-secretkey"]) seenKeys.add(req.headers["x-secretkey"]);
  const send = (data) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ code: 200, status: "OK", data })); };
  if (req.url === "/Statistic/GetStatistics") {
    // The newer Statistics: read with the title entity token, values in Scores, keyed by name.
    if (req.headers["x-entitytoken"] !== "title-token") { res.writeHead(401); return res.end("{}"); }
    if (body.Entity?.Type !== "title_player_account" || !/^ENT/.test(body.Entity?.Id ?? "")) { res.writeHead(400); return res.end("{}"); }
    // Two games (Rust Console Edition and a non-Rust game) and one stat with no game, which KOBA ignores.
    const stat = (Name, value) => [Name, { Name, Scores: [String(value)], Version: 0 }];
    return send({ Entity: body.Entity, Statistics: Object.fromEntries([stat("rust-console.score", 1512), stat("rust-console.kills", 1842), stat("rust-console.deaths", 949), stat("rust-console.level", 37), stat("fortnite.score", 2200), stat("fortnite.wins", 41), stat("legacy_total", 5)]) });
  }
  if (req.headers["x-secretkey"] !== SECRET) { res.writeHead(401, { "content-type": "application/json" }); return res.end(JSON.stringify({ code: 401, status: "Unauthorized", error: "NotAuthorized", errorCode: 1074, errorMessage: "bad key" })); }
  if (req.url === "/Server/LoginWithServerCustomId") {
    const created = !players.has(body.ServerCustomId);
    if (created) players.set(body.ServerCustomId, `PF${players.size + 1}`);
    return send({ PlayFabId: players.get(body.ServerCustomId), NewlyCreated: created, SessionTicket: "ticket-abc", EntityToken: { EntityToken: "entity-xyz", TokenExpiration: "2030-01-01T00:00:00Z", Entity: { Id: `ENT${players.size}`, Type: "title_player_account" } } });
  }
  if (req.url === "/Authentication/GetEntityToken") {
    return send({ EntityToken: "title-token", TokenExpiration: "2030-01-01T00:00:00Z", Entity: { Id: "TEST1", Type: "title" } });
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => fake.listen(0, "127.0.0.1", r));

const temp = mkdtempSync(join(tmpdir(), "koba-playfab-"));
for (const file of FILES) cpSync(join(ROOT, file), join(temp, file));
for (const optional of ["promotions.ts"]) try { cpSync(join(ROOT, optional), join(temp, optional)); } catch {}
cpSync(join(ROOT, "package.json"), join(temp, "package.json"));
symlinkSync(join(ROOT, "node_modules"), join(temp, "node_modules"));
symlinkSync(join(ROOT, "public"), join(temp, "public"));

let child;
async function start(apiBase) {
  const port = 9400 + Math.floor(Math.random() * 60);
  child = spawn(process.execPath, ["--experimental-strip-types", "server.ts"], { cwd: temp, env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", PLAYFAB_TITLE_ID: "TEST1", PLAYFAB_SECRET_KEY: SECRET, PLAYFAB_API_BASE: apiBase }, stdio: ["ignore", "pipe", "pipe"] });
  child.stderr.on("data", () => {});
  child.stdout.on("data", () => {});
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${base}/api/health`)).ok) return base; } catch {} await new Promise((r) => setTimeout(r, 150)); }
  throw new Error("server did not start");
}
async function stop() { const done = new Promise((r) => child.once("exit", r)); child.kill("SIGTERM"); await done; }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let base = await start(`http://127.0.0.1:${fake.address().port}`);
  const call = (path, { body, key } = {}) => fetch(base + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", "x-koba-client": "app", ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, text: await r.text() })).then((r) => ({ ...r, data: JSON.parse(r.text) }));
  const reg = await call("/api/auth/register", { body: { email: "pf@example.test", password: "playfab-pass-123", accountType: "player" } });
  const key = reg.data.token;
  await call("/api/rivals/me", { body: { gamertag: "Scorer" }, key });
  await call("/api/auth/username", { body: { username: "scorer_pf" }, key });
  await wait(600);
  const me = await call("/api/rivals/me", { key });
  check("a new player gets a PlayFab player", players.size === 1);
  check("their card shows PlayFab scores", me.data.stats?.score === 1512 && me.data.stats?.kills === 1842 && me.data.stats?.level === 37, JSON.stringify(me.data.stats));
  const page = await call("/api/players/scorer_pf");
  const games = page.data.player?.games ?? [];
  check("their public page leads with the card's game score", games[0]?.id === "rust-console" && games[0]?.stats?.score === 1512, JSON.stringify(games[0]));
  check("…and shows every other game they play, with no list to set up in KOBA", games.some((g) => g.id === "fortnite" && g.name === "Fortnite" && g.stats.wins === 41), JSON.stringify(games));
  check("…and ignores statistics that don't name a game", !games.some((g) => g.id.startsWith("legacy")), JSON.stringify(games.map((g) => g.id)));
  const session = await call("/api/playfab/session", { key });
  check("the app can get a PlayFab session", session.data.sessionTicket === "ticket-abc" && session.data.playfabId === "PF1" && session.data.titleId === "TEST1");
  check("the secret key is never sent to the app", ![me.text, page.text, session.text].some((t) => t.includes(SECRET)));
  check("PlayFab always got the secret key from the server", seenKeys.size === 1 && seenKeys.has(SECRET));
  await stop();

  // PlayFab down: KOBA still signs in and shows the last scores it had.
  base = await start("http://127.0.0.1:9");
  const login = await call("/api/auth/login", { body: { email: "pf@example.test", password: "playfab-pass-123" } });
  const offline = await call("/api/rivals/me", { key: login.data.token });
  check("with PlayFab down, KOBA still works and keeps the last scores", offline.status === 200 && offline.data.stats?.score === 1512, `${offline.status} ${JSON.stringify(offline.data.stats)}`);
  check("…and the app is told game stats are unavailable, not an error page", (await call("/api/playfab/session", { key: login.data.token })).status === 502);
} catch (err) {
  console.error(err);
  failures += 1;
} finally {
  if (child && child.exitCode === null) await stop();
  fake.close();
  rmSync(temp, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} check(s) failed.` : "\nPlayFab link: all checks passed.");
process.exit(failures ? 1 : 0);
