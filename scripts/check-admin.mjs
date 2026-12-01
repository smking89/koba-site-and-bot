#!/usr/bin/env node
/**
 * Staff dashboard check (admin.ts). Starts a throwaway dashboard with a fake Discord and a fake KOBAbot bridge, then checks:
 *   - admin.koba.games is separate: its own routes, cookie and headers; the customer site does not answer there or vice versa;
 *   - sign-in needs a staff role in the official Discord and two-factor, and fails closed when the bot cannot say;
 *   - support, mod and admin see and do only what their level allows;
 *   - changes need a reason and land in the audit log; temporary blocks stop applying once they expire.
 *
 *   npm run admin:check
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { adminCall, adminSignIn, startFakeDiscord } from "./admin-test-helpers.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "koba-admin-"));
const appPort = 9600 + Math.floor(Math.random() * 60);
const appBase = `http://127.0.0.1:${appPort}`;
const BRIDGE_SECRET = "admin-check-bridge-secret-0123456789";
const BOT_SECRET = "admin-check-bot-secret-0123456789";
const GUILD = "500000000000000001";
const ROLE = { support: "600000000000000001", mod: "600000000000000002", admin: "600000000000000003", superadmin: "600000000000000004" };
const PEOPLE = {
  support: "700000000000000001",
  mod: "700000000000000002",
  admin: "700000000000000003",
  member: "700000000000000004",
  outsider: "700000000000000005",
};
const BLOCKED_USER = "800000000000000001";
const PERMA_USER = "800000000000000002";
let failures = 0;
let checks = 0;
let bridgeUp = true;
const children = [];

const check = (label, ok, detail = "") => {
  checks += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

// Fake KOBAbot bridge: who is in the official guild and with which roles.
const members = new Map([
  [PEOPLE.support, [ROLE.support]],
  [PEOPLE.mod, [ROLE.mod]],
  [PEOPLE.admin, [ROLE.admin, "999"]],
  [PEOPLE.member, ["123"]],
]);
const bridge = createServer((req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (req.headers.authorization !== `Bearer ${BRIDGE_SECRET}`) return send(401, { ok: false });
  if (!bridgeUp) return req.socket.destroy();
  const url = new URL(req.url, "http://bridge");
  if (url.pathname === "/v1/health") return send(200, { ok: true, status: "ok", guilds: 1 });
  const access = /^\/v1\/guilds\/(\d+)\/access\/(\d+)$/.exec(url.pathname);
  if (access) {
    const roles = access[1] === GUILD ? members.get(access[2]) : undefined;
    return send(200, { ok: true, member: Boolean(roles), owner: false, canManage: false, roles: roles ?? [] });
  }
  return send(404, { ok: false });
});

async function waitFor(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function boot(env) {
  const child = spawn(process.execPath, ["--experimental-strip-types", "server.ts"], {
    cwd: temp,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PORT: String(appPort), HOST: "127.0.0.1", APP_ORIGIN: appBase, ...env },
  });
  child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
  children.push(child);
  await waitFor(`${appBase}/api/health`);
  return child;
}
const stop = (child) =>
  new Promise((resolve) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once("exit", resolve);
    child.kill("SIGTERM");
  });

const discord = await startFakeDiscord();
try {
  await new Promise((resolve) => bridge.listen(0, "127.0.0.1", resolve));
  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) cpSync(join(ROOT, file), join(temp, file));
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");
  symlinkSync(join(ROOT, "admin-ui"), join(temp, "admin-ui"), "dir");
  const env = {
    ...discord.env,
    BRIDGE_SECRET,
    BOT_API_SECRET: BOT_SECRET,
    KOBABOT_BRIDGE_URL: `http://127.0.0.1:${bridge.address().port}`,
    ADMIN_GUILD_ID: GUILD,
    ADMIN_ROLE_SUPPORT: ROLE.support,
    ADMIN_ROLE_MOD: ROLE.mod,
    ADMIN_ROLE_ADMIN: ROLE.admin,
    ADMIN_ROLE_SUPERADMIN: ROLE.superadmin,
  };
  let app = await boot(env);

  // A customer with an email, plan and Discord, for lookups.
  const reg = await fetch(`${appBase}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "customer@example.com", password: "customer-password-1", accountType: "business", timezone: "UTC" }),
  });
  const customer = await reg.json();
  const customerCookie = String(reg.headers.get("set-cookie") ?? "").split(";")[0];
  check("a customer account exists to look up", reg.status === 200 && Boolean(customer.session?.accountId), JSON.stringify(customer));
  const accountId = customer.session?.accountId;

  // ── separation ────────────────────────────────────────────────────────────
  const mainAdmin = await fetch(`${appBase}/api/admin/me`);
  check("the customer site does not serve staff routes", mainAdmin.status === 404, `${mainAdmin.status}`);
  const stateOnAdmin = await adminCall(appPort, "/api/state", { cookie: customerCookie });
  check("customer data is not served on the staff host", typeof stateOnAdmin.data !== "object" || stateOnAdmin.data.ok !== true, JSON.stringify(stateOnAdmin.data).slice(0, 120));
  const customerOnAdmin = await adminCall(appPort, "/api/admin/me", { cookie: customerCookie });
  check("a customer session does not open the staff dashboard", customerOnAdmin.status === 401, `${customerOnAdmin.status}`);
  const page = await adminCall(appPort, "/");
  check("the staff page is served with strict headers", page.status === 200 && /frame-ancestors 'none'/.test(page.headers["content-security-policy"] ?? "") && page.headers["x-frame-options"] === "DENY" && /noindex/.test(page.headers["x-robots-tag"] ?? ""), JSON.stringify(page.headers));

  // ── sign-in rules ─────────────────────────────────────────────────────────
  const noMfa = await adminSignIn(appPort, discord, { id: PEOPLE.admin, mfa: false });
  check("sign-in needs two-factor on the Discord account", !noMfa.ok && /two-factor/i.test(noMfa.error), noMfa.error);
  const noRole = await adminSignIn(appPort, discord, { id: PEOPLE.member });
  check("a guild member without a staff role is refused", !noRole.ok && /staff role/i.test(noRole.error), noRole.error);
  const notMember = await adminSignIn(appPort, discord, { id: PEOPLE.outsider });
  check("someone outside the official guild is refused", !notMember.ok && /staff role/i.test(notMember.error), notMember.error);
  bridgeUp = false;
  const botDown = await adminSignIn(appPort, discord, { id: PEOPLE.admin });
  check("sign-in fails closed when KOBAbot cannot confirm the role", !botDown.ok && /could not confirm/i.test(botDown.error), botDown.error);
  bridgeUp = true;
  const forged = await adminCall(appPort, `/api/admin/auth/callback?code=x&state=not-a-state`);
  check("a callback without a started sign-in is refused", forged.status === 302 && /expired/i.test(decodeURIComponent(forged.location)), forged.location);

  const support = await adminSignIn(appPort, discord, { id: PEOPLE.support, name: "Sam Support" });
  const mod = await adminSignIn(appPort, discord, { id: PEOPLE.mod, name: "Mo Mod" });
  const admin = await adminSignIn(appPort, discord, { id: PEOPLE.admin, name: "Ada Admin" });
  check("support, mod and admin can sign in", support.ok && mod.ok && admin.ok, [support.error, mod.error, admin.error].join(" | "));
  check("the staff cookie is HttpOnly, SameSite=Strict and short-lived", /HttpOnly/.test(admin.cookieLine) && /SameSite=Strict/.test(admin.cookieLine) && /Max-Age=28800/.test(admin.cookieLine), admin.cookieLine);
  const meAdmin = await adminCall(appPort, "/api/admin/me", { cookie: admin.cookie });
  check("the role decides the level", meAdmin.data.staff?.level === "admin", JSON.stringify(meAdmin.data));
  const adminCookieOnMain = await fetch(`${appBase}/api/state`, { headers: { cookie: admin.cookie } });
  check("a staff cookie is not a customer session", adminCookieOnMain.status === 401, `${adminCookieOnMain.status}`);

  // ── writes must come from the staff site ─────────────────────────────────
  const crossOrigin = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: admin.cookie, origin: "https://evil.example", body: { kind: "user", id: BLOCKED_USER, reason: "x" } });
  check("a write from another origin is blocked", crossOrigin.status === 403, `${crossOrigin.status}`);
  const fromMain = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: admin.cookie, origin: appBase, body: { kind: "user", id: BLOCKED_USER, reason: "x" } });
  check("a write from the customer site's origin is blocked", fromMain.status === 403, `${fromMain.status}`);

  // ── support ───────────────────────────────────────────────────────────────
  const supportSearch = await adminCall(appPort, "/api/admin/accounts?q=customer@example", { cookie: support.cookie });
  check("support finds a customer by email and sees it", supportSearch.data.accounts?.length === 1 && supportSearch.data.accounts[0].email === "customer@example.com", JSON.stringify(supportSearch.data));
  const supportView = await adminCall(appPort, `/api/admin/accounts/${accountId}`, { cookie: support.cookie });
  check("support sees plan status", supportView.status === 200 && supportView.data.account?.billing?.plan === "basic", JSON.stringify(supportView.data.account?.billing));
  const note = await adminCall(appPort, `/api/admin/accounts/${accountId}/notes`, { method: "POST", cookie: support.cookie, body: { text: "Asked about Pro pricing." } });
  check("support adds a staff note", note.status === 200 && note.data.account?.notes?.[0]?.text === "Asked about Pro pricing." && note.data.account.notes[0].staffName === "Sam Support", JSON.stringify(note.data));
  for (const [path, label] of [["/api/admin/blacklist", "blocks"], ["/api/admin/email/undelivered", "undelivered email"], ["/api/admin/audit", "the audit log"]]) {
    const res = await adminCall(appPort, path, { cookie: support.cookie });
    check(`support cannot open ${label}`, res.status === 403, `${res.status}`);
  }
  const quotes = await adminCall(appPort, "/api/admin/quotes", { cookie: support.cookie });
  check("support sees quote leads", quotes.status === 200 && Array.isArray(quotes.data.quotes), `${quotes.status}`);

  // ── mod ───────────────────────────────────────────────────────────────────
  const modByEmail = await adminCall(appPort, "/api/admin/accounts?q=customer@example", { cookie: mod.cookie });
  check("a mod cannot search by email", modByEmail.data.accounts?.length === 0, JSON.stringify(modByEmail.data));
  const modView = await adminCall(appPort, `/api/admin/accounts/${accountId}`, { cookie: mod.cookie });
  check("a mod sees no email and no billing", modView.data.account?.email === "hidden" && modView.data.account?.billing === undefined, JSON.stringify(modView.data.account));
  const modPermanent = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: mod.cookie, body: { kind: "user", id: BLOCKED_USER, reason: "spam" } });
  check("a mod cannot block permanently", modPermanent.status === 403, `${modPermanent.status}`);
  const modLong = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: mod.cookie, body: { kind: "user", id: BLOCKED_USER, reason: "spam", days: 40 } });
  check("a mod cannot block for more than 30 days", modLong.status === 403, `${modLong.status}`);
  const modNoReason = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: mod.cookie, body: { kind: "user", id: BLOCKED_USER, days: 7 } });
  check("a block needs a reason", modNoReason.status === 400, `${modNoReason.status}`);
  const modTemp = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: mod.cookie, body: { kind: "user", id: BLOCKED_USER, reason: "spam in #general", days: 7 } });
  const tempEntry = modTemp.data.users?.find((entry) => entry.id === BLOCKED_USER);
  check("a mod blocks for 7 days", modTemp.status === 200 && tempEntry?.expiresAt > Date.now() + 6 * 86_400_000, JSON.stringify(tempEntry));
  check("a mod does not see which staff member placed a block", tempEntry?.by === "staff", JSON.stringify(tempEntry));
  const modEmail = await adminCall(appPort, "/api/admin/email/undelivered", { cookie: mod.cookie });
  check("a mod cannot open undelivered email", modEmail.status === 403, `${modEmail.status}`);

  // ── admin ─────────────────────────────────────────────────────────────────
  const permanent = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: admin.cookie, body: { kind: "user", id: PERMA_USER, reason: "ban evasion" } });
  check("an admin blocks permanently", permanent.status === 200 && permanent.data.users?.some((entry) => entry.id === PERMA_USER && !entry.expiresAt && entry.by === "Ada Admin"), JSON.stringify(permanent.data.users));
  const modLift = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: mod.cookie, body: { kind: "user", id: PERMA_USER, blocked: false, reason: "appeal" } });
  check("a mod cannot lift a permanent block", modLift.status === 403, `${modLift.status}`);
  const modLiftOwn = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: mod.cookie, body: { kind: "user", id: BLOCKED_USER, blocked: false, reason: "apologised" } });
  check("a mod can lift a temporary block", modLiftOwn.status === 200 && !modLiftOwn.data.users?.some((entry) => entry.id === BLOCKED_USER), JSON.stringify(modLiftOwn.data.users));
  const botList = await fetch(`${appBase}/api/internal/blacklist`, { headers: { authorization: `Bearer ${BOT_SECRET}` } }).then((res) => res.json());
  check("KOBAbot receives the permanent block", JSON.stringify(botList.users) === JSON.stringify([PERMA_USER]), JSON.stringify(botList));
  const audit = await adminCall(appPort, "/api/admin/audit", { cookie: admin.cookie });
  const actions = (audit.data.entries ?? []).map((entry) => `${entry.staffName}:${entry.action}:${entry.reason}`);
  check("the audit log records who did what and why",
    actions.includes("Ada Admin:blocked a user:ban evasion") && actions.includes("Mo Mod:blocked a user for 7 day(s):spam in #general") && actions.includes("Mo Mod:unblocked a user:apologised") && actions.includes("Sam Support:added a note:Asked about Pro pricing.") && actions.some((entry) => entry.startsWith("Mo Mod:viewed account")),
    actions.join(" | "));
  const overview = await adminCall(appPort, "/api/admin/overview", { cookie: admin.cookie });
  check("the overview reports accounts, blocks and KOBAbot health", overview.data.accounts?.total >= 1 && overview.data.blocked?.users === 1 && overview.data.bot?.ok === true, JSON.stringify(overview.data));

  // ── temporary blocks expire ───────────────────────────────────────────────
  const again = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: mod.cookie, body: { kind: "user", id: BLOCKED_USER, reason: "again", days: 1 } });
  check("a second temporary block is placed", again.status === 200, `${again.status}`);
  await stop(app);
  const dbFile = join(temp, "data", "db.json");
  const saved = JSON.parse(readFileSync(dbFile, "utf8"));
  saved.blacklist.users.find((entry) => entry.id === BLOCKED_USER).expiresAt = Date.now() - 1000;
  writeFileSync(dbFile, JSON.stringify(saved));
  app = await boot(env);
  const afterExpiry = await fetch(`${appBase}/api/internal/blacklist`, { headers: { authorization: `Bearer ${BOT_SECRET}` } }).then((res) => res.json());
  check("an expired temporary block no longer reaches KOBAbot", !afterExpiry.users?.includes(BLOCKED_USER) && afterExpiry.users?.includes(PERMA_USER), JSON.stringify(afterExpiry));
  const persisted = JSON.parse(readFileSync(dbFile, "utf8"));
  check("the audit log and notes survive a restart", persisted.adminAudit?.length > 5 && persisted.staffNotes?.length === 1, `${persisted.adminAudit?.length}/${persisted.staffNotes?.length}`);
  const oldSession = await adminCall(appPort, "/api/admin/me", { cookie: admin.cookie });
  check("staff sign in again after a restart", oldSession.status === 401, `${oldSession.status}`);

  // ── sign out ──────────────────────────────────────────────────────────────
  const fresh = await adminSignIn(appPort, discord, { id: PEOPLE.admin, name: "Ada Admin" });
  await adminCall(appPort, "/api/admin/auth/logout", { method: "POST", cookie: fresh.cookie });
  const afterLogout = await adminCall(appPort, "/api/admin/me", { cookie: fresh.cookie });
  check("signing out ends the staff session", afterLogout.status === 401, `${afterLogout.status}`);
} catch (error) {
  console.error(`\nadmin check failed: ${error?.stack ?? error}`);
  failures += 1;
} finally {
  for (const child of children) await stop(child);
  await new Promise((resolve) => bridge.close(resolve));
  await discord.close();
  rmSync(temp, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} of ${checks} admin checks failed` : `\nAll ${checks} admin checks passed.`);
process.exit(failures ? 1 : 0);
