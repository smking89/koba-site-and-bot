#!/usr/bin/env node
/**
 * Throwaway integration check for two console links and the site-side trial
 * endpoint. It uses a temp database and the mock KOBAbot bridge, never the
 * running dashboard.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const GUILD = "1284221931473768450";
const SECRET = "test-bridge-secret-0123456789";
const email = `multi-console-${Date.now()}@example.com`;
const password = "test-password-123";
const appPort = 9600 + Math.floor(Math.random() * 250);
const bridgePort = appPort + 300;
const appBase = `http://127.0.0.1:${appPort}`;
const temp = mkdtempSync(join(tmpdir(), "koba-identity-"));
const children = [];

const start = (command, args, options = {}) => {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options });
  child.stdout.on("data", (chunk) => process.stdout.write(`  ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
  children.push(child);
  return child;
};

async function waitFor(url, options = {}) {
  for (let attempt = 0; attempt < 70; attempt += 1) {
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

const appEnv = {
  ...process.env,
  PORT: String(appPort),
  HOST: "127.0.0.1",
  BRIDGE_SECRET: SECRET,
  KOBABOT_BRIDGE_URL: `http://127.0.0.1:${bridgePort}`,
  KOBABOT_GUILD_ID: GUILD,
  APP_ORIGIN: appBase,
  KOBA_PLAN_CHECKOUT_URL: "https://checkout.example.test/koba",
};

const startApp = async () => {
  const child = start(process.execPath, ["--experimental-strip-types", "server.ts"], { cwd: temp, env: appEnv });
  await waitFor(`${appBase}/api/health`);
  return child;
};

try {
  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) cpSync(join(ROOT, file), join(temp, file));
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");

  start(process.execPath, ["scripts/mock-bridge.mjs"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(bridgePort), BRIDGE_SECRET: SECRET },
  });
  await waitFor(`http://127.0.0.1:${bridgePort}/v1/guilds/${GUILD}`, { headers: { authorization: `Bearer ${SECRET}` } });

  let app = await startApp();
  const registered = await call("/api/auth/register", {
    method: "POST",
    body: { email, password, accountType: "business", plan: "pro", timezone: "UTC" },
  });
  expect(registered.status === 200 && registered.data.ok, `register failed: ${JSON.stringify(registered.data)}`);
  expect(registered.data.session?.requestedPlan === "pro", "sign-up did not carry the selected plan");

  app.kill("SIGTERM");
  await once(app, "exit");
  await new Promise((resolve) => setTimeout(resolve, 250));

  // Add the Discord identity and both verified consoles the way the real link
  // flow would, then restart so sessionFor() reads the updated account.
  const dbFile = join(temp, "data", "db.json");
  const db = JSON.parse(readFileSync(dbFile, "utf8"));
  const account = db.accounts.find((entry) => entry.email === email);
  expect(account, "registered account missing from the temp database");
  account.discordId = "111111111111111111";
  account.console = { platform: "xbox", gamertag: "KOBA Gamer", linkedAt: Date.now() - 2000 };
  account.consoles = {
    xbox: { platform: "xbox", gamertag: "KOBA Gamer", linkedAt: Date.now() - 2000 },
    playstation: { platform: "playstation", gamertag: "KOBA_PSN", linkedAt: Date.now() - 1000 },
  };
  writeFileSync(dbFile, JSON.stringify(db, null, 2));

  app = await startApp();
  const loggedIn = await call("/api/auth/login", { method: "POST", body: { email, password, timezone: "UTC" } });
  expect(loggedIn.status === 200 && loggedIn.data.ok, `login failed: ${JSON.stringify(loggedIn.data)}`);
  const cookie = loggedIn.setCookie.split(";")[0];
  const session = loggedIn.data.session;
  expect(session?.consoles?.xbox?.gamertag === "KOBA Gamer", "Xbox link was not restored");
  expect(session?.consoles?.playstation?.gamertag === "KOBA_PSN", "PlayStation link was not restored");
  expect(session?.console?.platform === "xbox", "the primary console should remain Xbox");

  const plan = await call("/api/plan", { cookie });
  expect(plan.status === 200 && plan.data.ok && plan.data.plan?.id === "basic", `plan read failed: ${JSON.stringify(plan.data)}`);

  const trial = await call("/api/plan/trial", { method: "POST", cookie, body: { tier: "pro" } });
  expect(trial.status === 200 && trial.data.ok && trial.data.plan?.trial === true, `trial start failed: ${JSON.stringify(trial.data)}`);
  expect(trial.data.plan?.id === "pro", "trial did not activate Pro");

  const checkout = await call("/api/plan/checkout", { method: "POST", cookie, body: { tier: "max" } });
  expect(checkout.status === 200 && checkout.data.ok, `checkout failed: ${JSON.stringify(checkout.data)}`);
  expect(checkout.data.url?.startsWith("https://checkout.example.test/koba"), "checkout URL was not returned");
  expect(checkout.data.url?.includes("plan=max") && checkout.data.url?.includes(`guild=${GUILD}`), "checkout URL lost the plan or guild");

  const after = await call("/api/auth/session", { cookie });
  expect(after.data.session?.requestedPlan === undefined, "requestedPlan should be cleared after activation");
  expect(after.data.session?.consoles?.playstation?.gamertag === "KOBA_PSN", "session lost the PlayStation identity after trial activation");

  console.log("Multi-console/trial check passed: both consoles restored and the dashboard trial endpoint activated Pro.");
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
