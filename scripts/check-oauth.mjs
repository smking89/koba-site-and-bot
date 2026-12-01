#!/usr/bin/env node
/**
 * End-to-end OAuth flow check against a local fake provider. This exercises the
 * same start -> state cookie -> token exchange -> profile -> session path used
 * by Discord and Xbox without needing real provider credentials.
 */
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "koba-oauth-"));
const children = [];
const appPort = 9300 + Math.floor(Math.random() * 80);
const appBase = `http://127.0.0.1:${appPort}`;
let providerPort = 0;

const start = (command, args, options = {}) => {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options });
  child.stdout.on("data", (chunk) => process.stdout.write(`  ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
  children.push(child);
  return child;
};

async function waitFor(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return res;
    } catch {
      /* not listening yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

const readRaw = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });

const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

const provider = createServer(async (req, res) => {
  const url = new URL(req.url, "http://provider.test");
  const providerName = url.pathname.split("/")[1];
  const raw = req.method === "POST" ? await readRaw(req) : "";
  if (url.pathname.endsWith("/authorize")) {
    const redirect = url.searchParams.get("redirect_uri");
    const state = url.searchParams.get("state");
    expect(redirect && state, `${providerName} authorize request was missing redirect/state`);
    res.writeHead(302, { location: `${redirect}?code=code_${providerName}&state=${encodeURIComponent(state)}` });
    res.end();
    return;
  }
  if (url.pathname.endsWith("/token")) {
    const form = new URLSearchParams(raw);
    expect(form.get("grant_type") === "authorization_code", `${providerName} token grant was wrong`);
    expect(form.get("code") === `code_${providerName}`, `${providerName} code was wrong`);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ access_token: `token_${providerName}`, token_type: "Bearer" }));
    return;
  }
  if (url.pathname.endsWith("/profile")) {
    const authorization = req.headers.authorization;
    expect(authorization === `Bearer token_${providerName}`, `${providerName} profile bearer was wrong`);
    res.writeHead(200, { "content-type": "application/json" });
    if (providerName === "discord") {
      res.end(JSON.stringify({ id: "discord-check-1", username: "discord_check", global_name: "Discord Check", email: "discord-check@example.com", verified: true }));
    } else {
      res.end(JSON.stringify({ sub: "xbox-check-1", name: "Xbox Check", email: "xbox-check@example.com" }));
    }
    return;
  }
  // Role-based staff: the dashboard asks Discord for the caller's roles in the
  // staff guild with the bot token.
  if (url.pathname.startsWith("/api/v10/guilds/")) {
    expect(req.headers.authorization === "Bot bot-check", `staff role lookup used ${req.headers.authorization}`);
    expect(url.pathname === "/api/v10/guilds/guild-check-1/members/discord-check-1", `staff role lookup hit ${url.pathname}`);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ roles: ["role-check-1"] }));
    return;
  }
  res.writeHead(404, { "content-type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

const cookieNamed = (headers, name) => {
  const values = typeof headers.getSetCookie === "function" ? headers.getSetCookie() : String(headers.get("set-cookie") || "").split(/,(?=\s*[^;]+=)/);
  return values.find((value) => value.startsWith(`${name}=`))?.split(";")[0] ?? "";
};

async function oauth(providerName) {
  const startRes = await fetch(`${appBase}/api/auth/oauth/${providerName}/start?role=business`, { redirect: "manual" });
  expect(startRes.status === 302, `${providerName} start returned ${startRes.status}`);
  const stateCookie = cookieNamed(startRes.headers, "koba_oauth_state");
  expect(stateCookie, `${providerName} did not set the state cookie`);
  const authorize = startRes.headers.get("location");
  expect(authorize?.startsWith(`http://127.0.0.1:${providerPort}/`), `${providerName} did not redirect to the fake provider`);

  const authorizeRes = await fetch(authorize, { redirect: "manual" });
  expect(authorizeRes.status === 302, `${providerName} authorize returned ${authorizeRes.status}`);
  const callback = authorizeRes.headers.get("location");
  expect(callback?.includes(`/api/auth/oauth/${providerName}/callback`), `${providerName} callback URL was wrong`);

  // A callback without the browser-bound state cookie must be rejected.
  const noState = await fetch(callback, { redirect: "manual" });
  expect(noState.status === 302, `${providerName} callback without state returned ${noState.status}`);
  expect((noState.headers.get("location") || "").includes("auth_error="), `${providerName} callback without state did not fail`);

  const callbackRes = await fetch(callback, { redirect: "manual", headers: { cookie: stateCookie } });
  expect(callbackRes.status === 302, `${providerName} callback returned ${callbackRes.status}`);
  expect(callbackRes.headers.get("location") === "/business/app/", `${providerName} callback did not go to the dashboard (location=${callbackRes.headers.get("location")})`);
  const sessionCookie = cookieNamed(callbackRes.headers, "koba_session");
  expect(sessionCookie, `${providerName} callback did not create a session`);

  const sessionRes = await fetch(`${appBase}/api/auth/session`, { headers: { cookie: sessionCookie } });
  const session = await sessionRes.json();
  expect(session.session?.accountId, `${providerName} session did not contain an account`);
  return { session: session.session, sessionCookie };
}

/** The phone app's sign-in: start with a challenge, see "You're signed in", then collect the sign-in with the secret. */
async function appOauth(providerName) {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const startRes = await fetch(`${appBase}/api/auth/oauth/${providerName}/start?${new URLSearchParams({ from: "app", return: "kobarivals://auth", challenge })}`, { redirect: "manual" });
  expect(startRes.status === 302, `app ${providerName} start returned ${startRes.status}`);
  const stateCookie = cookieNamed(startRes.headers, "koba_oauth_state");
  const authorizeRes = await fetch(startRes.headers.get("location"), { redirect: "manual" });
  const callbackRes = await fetch(authorizeRes.headers.get("location"), { redirect: "manual", headers: { cookie: stateCookie } });
  const page = await callbackRes.text();
  expect(callbackRes.status === 200 && (page.includes("You're signed in") || page.includes("You&#39;re signed in")), `app ${providerName} callback did not show the signed-in page (${callbackRes.status})`);
  expect(!cookieNamed(callbackRes.headers, "koba_session"), `app ${providerName} callback also set a browser session`);
  expect(page.includes('href="kobarivals://auth"') && page.includes("Back to KOBA Rivals"), `app ${providerName} signed-in page has no Back to KOBA Rivals button`);
  const claim = (v) => fetch(`${appBase}/api/auth/app/claim`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ verifier: v }) }).then(async (r) => ({ status: r.status, data: await r.json() }));
  return { claim: (v = verifier) => claim(v) };
}

try {
  await new Promise((resolve) => provider.listen(0, "127.0.0.1", resolve));
  providerPort = provider.address().port;

  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts"]) cpSync(join(ROOT, file), join(temp, file));
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");

  const env = {
    ...process.env,
    PORT: String(appPort),
    HOST: "127.0.0.1",
    APP_ORIGIN: appBase,
    DISCORD_CLIENT_ID: "discord-client-check",
    DISCORD_CLIENT_SECRET: "discord-secret-check",
    DISCORD_OAUTH_AUTHORIZE_URL: `http://127.0.0.1:${providerPort}/discord/authorize`,
    DISCORD_OAUTH_TOKEN_URL: `http://127.0.0.1:${providerPort}/discord/token`,
    DISCORD_OAUTH_PROFILE_URL: `http://127.0.0.1:${providerPort}/discord/profile`,
    XBOX_CLIENT_ID: "xbox-client-check",
    XBOX_CLIENT_SECRET: "xbox-secret-check",
    XBOX_OAUTH_AUTHORIZE_URL: `http://127.0.0.1:${providerPort}/xbox/authorize`,
    XBOX_OAUTH_TOKEN_URL: `http://127.0.0.1:${providerPort}/xbox/token`,
    XBOX_OAUTH_PROFILE_URL: `http://127.0.0.1:${providerPort}/xbox/profile`,
    // A Discord-only sign-in has no email; a discord role in the staff guild is
    // what lets it reach staff cards. STAFF_DISCORD_IDS is deliberately unset so
    // this only passes through the role lookup.
    STAFF_ROLE_IDS: "role-check-1",
    STAFF_GUILD_ID: "guild-check-1",
    DISCORD_BOT_TOKEN: "bot-check",
    DISCORD_API_BASE: `http://127.0.0.1:${providerPort}/api/v10`,
  };
  start(process.execPath, ["--experimental-strip-types", "server.ts"], { cwd: temp, env });
  await waitFor(`${appBase}/api/health`);

  const discord = await oauth("discord");
  expect(discord.session.discordId === "discord-check-1", `discord session lost the provider id: ${JSON.stringify(discord.session)}`);
  expect(discord.session.role === "owner", `discord business sign-in got role ${discord.session.role}`);

  // Staff tools moved to admin.koba.games (checked in check-admin.mjs); a customer session gets nothing here.
  const staffRead = await fetch(`${appBase}/api/owner/blacklist`, { headers: { cookie: discord.sessionCookie } });
  expect(staffRead.status === 410, `the customer dashboard still served the blacklist: ${staffRead.status}`);

  const xbox = await oauth("xbox");
  expect(xbox.session.xboxId === "xbox-check-1", `xbox session lost the provider id: ${JSON.stringify(xbox.session)}`);
  expect(xbox.session.role === "owner", `xbox business sign-in got role ${xbox.session.role}`);
  const xboxRead = await fetch(`${appBase}/api/owner/blacklist`, { headers: { cookie: xbox.sessionCookie } });
  expect(xboxRead.status === 410, `the customer dashboard still served the blacklist: ${xboxRead.status}`);

  // Phone app sign-in.
  const badReturn = await fetch(`${appBase}/api/auth/oauth/discord/start?${new URLSearchParams({ from: "app", return: "https://evil.example/auth", challenge: "a".repeat(43) })}`, { redirect: "manual" });
  expect(badReturn.status === 400, `an app sign-in returning to another website was allowed (${badReturn.status})`);
  for (const providerName of ["discord", "xbox"]) {
    const flow = await appOauth(providerName);
    expect((await flow.claim(randomBytes(32).toString("base64url"))).status === 404, `app ${providerName} sign-in was collected without the app's secret`);
    const got = await flow.claim();
    expect(got.status === 200 && typeof got.data.token === "string", `app ${providerName} collect failed: ${JSON.stringify(got.data)}`);
    const viaKey = await fetch(`${appBase}/api/auth/session`, { headers: { authorization: `Bearer ${got.data.token}` } }).then((r) => r.json());
    expect(viaKey.session?.accountId, `app ${providerName} key did not sign in`);
    expect((await flow.claim()).status === 404, `app ${providerName} sign-in was collected twice`);
  }

  console.log("OAuth check passed: Discord and Xbox start, state validation, token exchange, profile fetch and session creation all succeeded, including phone app sign-in (signed-in page, collected only with the app's secret, only once).");
} finally {
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      /* already gone */
    }
  }
  provider.close();
  rmSync(temp, { recursive: true, force: true });
}
