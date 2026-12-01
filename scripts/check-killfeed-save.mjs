#!/usr/bin/env node
/**
 * End-to-end authenticated killfeed test: starts the mock KOBAbot bridge and a
 * throwaway copy of the site, registers a Business account, saves a template
 * through /api/bot/.../config/killfeed, reads it back, and sends a test kill.
 * It never touches data/db.json or the running dashboard.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const GUILD = "1284221931473768450";
const SECRET = "test-bridge-secret-0123456789";
const appPort = 9000 + Math.floor(Math.random() * 500);
const bridgePort = appPort + 500;
const appBase = `http://127.0.0.1:${appPort}`;
const bridgeBase = `http://127.0.0.1:${bridgePort}`;
const temp = mkdtempSync(join(tmpdir(), "koba-killfeed-"));
const children = [];

function start(command, args, options = {}) {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options });
  child.stdout.on("data", (chunk) => process.stdout.write(`  ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
  children.push(child);
  return child;
}

async function waitFor(url, options = {}) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const res = await fetch(url, options);
      if (res.status < 500) return res;
    } catch {
      /* not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function call(path, { method = "GET", body, cookie } = {}) {
  const res = await fetch(`${appBase}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ ok: false, error: "non-JSON response" }));
  return { status: res.status, data, setCookie: res.headers.get("set-cookie") || "" };
}

const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

try {
  // A copy of the app keeps the test mutations out of data/db.json.
  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) cpSync(join(ROOT, file), join(temp, file));
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");

  start(process.execPath, ["scripts/mock-bridge.mjs"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(bridgePort), BRIDGE_SECRET: SECRET },
  });
  await waitFor(`${bridgeBase}/v1/guilds/${GUILD}`, { headers: { authorization: `Bearer ${SECRET}` } });

  const startApp = async () => {
    const child = start(process.execPath, ["--experimental-strip-types", "server.ts"], {
      cwd: temp,
      env: {
        ...process.env,
        PORT: String(appPort),
        HOST: "127.0.0.1",
        BRIDGE_SECRET: SECRET,
        KOBABOT_BRIDGE_URL: bridgeBase,
        KOBABOT_GUILD_ID: GUILD,
        APP_ORIGIN: appBase,
      },
    });
    await waitFor(`${appBase}/api/health`);
    return child;
  };
  const app = await startApp();

  const unauth = await call(`/api/bot/guilds/${GUILD}/config`);
  expect(unauth.status === 401, `unauthenticated config request should be 401, got ${unauth.status}`);

  const email = `killfeed-test-${Date.now()}@example.com`;
  const registered = await call("/api/auth/register", {
    method: "POST",
    body: { email, password: "test-password-123", accountType: "business", plan: "pro", timezone: "UTC" },
  });
  expect(registered.status === 200 && registered.data.ok, `register failed: ${JSON.stringify(registered.data)}`);
  expect(registered.setCookie.startsWith("koba_session="), "register did not return a session cookie");
  expect(registered.data.session?.requestedPlan === "pro", "requestedPlan was not stored on the session");

  // Without a linked Discord the account cannot prove it manages this server.
  const unlinked = await call(`/api/bot/guilds/${GUILD}/config`, { cookie: registered.setCookie.split(";")[0] });
  expect(unlinked.status === 403, `an account without Discord must not reach the bridge, got ${unlinked.status}`);

  app.kill("SIGTERM");
  await once(app, "exit");
  const dbFile = join(temp, "data", "db.json");
  const db = JSON.parse(readFileSync(dbFile, "utf8"));
  db.accounts.find((entry) => entry.email === email).discordId = "111111111111111111";
  writeFileSync(dbFile, JSON.stringify(db, null, 2));
  await startApp();
  const loggedIn = await call("/api/auth/login", { method: "POST", body: { email, password: "test-password-123" } });
  const cookie = loggedIn.setCookie.split(";")[0];

  const configBefore = await call(`/api/bot/guilds/${GUILD}/config`, { cookie });
  expect(configBefore.status === 200 && configBefore.data.ok, `config read failed: ${JSON.stringify(configBefore.data)}`);
  expect(configBefore.data.sections?.some((section) => section.id === "killfeed"), "mock bridge did not expose the killfeed section");

  const template = "**[KOBA] {KillerPlayerName}** eliminated **{VictimPlayerName}** · {KillerKD} K/D";
  const saved = await call(`/api/bot/guilds/${GUILD}/config/killfeed`, {
    method: "PUT",
    cookie,
    body: { values: { "killfeed.layout": template }, actor: "killfeed-test" },
  });
  expect(saved.status === 200 && saved.data.ok && saved.data.saved === 1, `save failed: ${JSON.stringify(saved.data)}`);

  const configAfter = await call(`/api/bot/guilds/${GUILD}/config`, { cookie });
  const field = configAfter.data.sections?.find((section) => section.id === "killfeed")?.fields?.find((entry) => entry.path === "killfeed.layout");
  expect(field?.value === template, "saved killfeed template was not returned by the bridge");

  const testKill = await call(`/api/bot/guilds/${GUILD}/killfeed/test`, {
    method: "POST",
    cookie,
    body: { layout: template, actor: "killfeed-test" },
  });
  expect(testKill.status === 200 && testKill.data.ok && /test kill sent/i.test(testKill.data.message || ""), `test kill failed: ${JSON.stringify(testKill.data)}`);

  console.log("Killfeed save check passed: authenticated save, read-back and test kill all succeeded.");
} finally {
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      /* already gone */
    }
  }
  rmSync(temp, { recursive: true, force: true });
}
