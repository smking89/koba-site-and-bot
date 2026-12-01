#!/usr/bin/env node
/**
 * Saved sign-ins check. Starts a throwaway server, signs in from a browser and from the phone app, restarts the
 * server, and checks both are still signed in. Also checks the saved file never holds a usable key, and that
 * signing out, and changing a password, still end sign-ins after a restart.
 *
 *   npm run sessions:check
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FILES = ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts"];
const temp = mkdtempSync(join(tmpdir(), "koba-sessions-"));
for (const file of FILES) cpSync(join(ROOT, file), join(temp, file));
for (const optional of ["promotions.ts"]) try { cpSync(join(ROOT, optional), join(temp, optional)); } catch {}
cpSync(join(ROOT, "package.json"), join(temp, "package.json"));
symlinkSync(join(ROOT, "node_modules"), join(temp, "node_modules"));
symlinkSync(join(ROOT, "public"), join(temp, "public"));
const port = 9300 + Math.floor(Math.random() * 60);
const base = `http://127.0.0.1:${port}`;
let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

let child;
async function start() {
  child = spawn(process.execPath, ["--experimental-strip-types", "server.ts"], { cwd: temp, env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" }, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) return () => log; } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`server did not start:\n${log}`);
}
async function stop() {
  const done = new Promise((r) => child.once("exit", r));
  child.kill("SIGTERM");
  await done;
}
const call = (path, { body, cookie, bearer, app } = {}) =>
  fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...(app ? { "x-koba-client": "app" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (r) => ({ status: r.status, data: await r.json().catch(() => null), cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] }));

try {
  await start();
  const email = "saved@example.test", password = "saved-password-123";
  const reg = await call("/api/auth/register", { body: { email, password, accountType: "player" } });
  const cookie = reg.cookie;
  const app = await call("/api/auth/login", { body: { email, password }, app: true });
  const key = app.data?.token;
  check("browser sign-in sets a cookie", cookie.startsWith("koba_session="));
  check("app sign-in returns a key", typeof key === "string" && key.length >= 32);

  let logs = await (async () => { await stop(); return start(); })();
  check("the browser is still signed in after a restart", (await call("/api/auth/session", { cookie })).data?.session?.email === email);
  check("the app is still signed in after a restart", (await call("/api/auth/session", { bearer: key })).data?.session?.email === email);
  check("the server says it restored them", /Restored 2 saved sign-in/.test(logs()), logs().slice(0, 300));

  const saved = readFileSync(join(temp, "data", "sessions.json"), "utf8");
  check("the saved file never holds a usable key", !saved.includes(key) && !saved.includes(cookie.split("=")[1]));

  await call("/api/auth/logout", { body: {}, bearer: key });
  await stop(); await start();
  check("signing out stays signed out after a restart", (await call("/api/auth/session", { bearer: key })).data?.session == null);
  check("…and only that sign-in ended", (await call("/api/auth/session", { cookie })).data?.session?.email === email);

  const app2 = await call("/api/auth/login", { body: { email, password }, app: true });
  await call("/api/auth/password", { body: { current: password, next: "another-password-456" }, cookie });
  await stop(); await start();
  check("a password change signs out other devices, even after a restart", (await call("/api/auth/session", { bearer: app2.data?.token })).data?.session == null);
  check("…but keeps the device that changed it", (await call("/api/auth/session", { cookie })).data?.session?.email === email);
} catch (err) {
  console.error(err);
  failures += 1;
} finally {
  if (child && child.exitCode === null) await stop();
  rmSync(temp, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} check(s) failed.` : "\nSaved sign-ins: all checks passed.");
process.exit(failures ? 1 : 0);
