#!/usr/bin/env node
/**
 * Blacklist check. Starts a throwaway dashboard and a fake Stripe API, then
 * verifies three things KOBAbot depends on:
 *   - staff can block and unblock a Discord server or user on the staff dashboard (admin.ts);
 *   - the BOT_API_SECRET route lists only ids and rejects everyone else;
 *   - a chargeback blocks the payer's Discord account and connected servers,
 *     and a won dispute lifts only what that dispute added.
 *
 *   npm run blacklist:check
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { adminCall, adminSignIn, startFakeDiscord } from "./admin-test-helpers.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const STAFF = "staff@example.com";
const OUTSIDER = "outsider@example.com";
const PASSWORD = "test-password-1234";
const BOT_SECRET = "blacklist-check-secret-0123456789";
const WEBHOOK_SECRET = "whsec_blacklist_check";
const CUSTOMER = "cus_chargeback_test";
const USER = "222222222222222222";
const GUILD = "1284221931473768450";
const STAFF_GUILD = "777777777777777777";
const DISPUTE = "dp_chargeback_test";
// The staff member signs in to admin.koba.games with Discord; this ID is a bootstrap superadmin.
const STAFF_DISCORD = "333333333333333333";
const STAFF_NAME = "Staff Tester";
const discord = await startFakeDiscord();
const temp = mkdtempSync(join(tmpdir(), "koba-blacklist-"));
const appPort = 9200 + Math.floor(Math.random() * 60);
const appBase = `http://127.0.0.1:${appPort}`;
const children = [];
let chargeLookups = 0;
let failures = 0;

const check = (label, ok, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

const readRaw = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });

async function waitFor(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      /* not listening yet */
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
  child.stdout.on("data", (chunk) => process.stdout.write(`  ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
  children.push(child);
  await waitFor(`${appBase}/api/health`);
  return child;
}

async function stop(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {
        /* already gone */
      }
      resolve();
    }, 5000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

async function call(path, { method = "GET", body, cookie, auth } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  if (auth) headers.authorization = `Bearer ${auth}`;
  const res = await fetch(`${appBase}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ ok: false, error: "non-JSON response" }));
  return { status: res.status, data, cookie: (res.headers.get("set-cookie") || "").split(";")[0] };
}

const sign = (raw) => {
  const timestamp = Math.floor(Date.now() / 1000);
  return `t=${timestamp},v1=${createHmac("sha256", WEBHOOK_SECRET).update(`${timestamp}.${raw}`).digest("hex")}`;
};

async function deliver(event) {
  const raw = JSON.stringify(event);
  const res = await fetch(`${appBase}/api/stripe/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": sign(raw) },
    body: raw,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

const login = async (email) => {
  const res = await call("/api/auth/login", { method: "POST", body: { email, password: PASSWORD } });
  if (res.status !== 200 || !res.cookie) throw new Error(`login failed for ${email}: ${JSON.stringify(res.data)}`);
  return res.cookie;
};

const staffSignIn = async () => {
  const result = await adminSignIn(appPort, discord, { id: STAFF_DISCORD, name: STAFF_NAME });
  if (!result.ok) throw new Error(`staff sign-in failed: ${result.error}`);
  return result.cookie;
};
const block = async (cookie, body) => {
  const res = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie, body: { reason: "staff check", ...body } });
  return { status: res.status, data: res.data };
};
const blacklist = async (cookie) => {
  const res = await adminCall(appPort, "/api/admin/blacklist", { cookie });
  if (res.status !== 200) throw new Error(`blacklist read failed: ${res.status} ${JSON.stringify(res.data)}`);
  return res.data;
};

const disputeEvent = (type, status, disputeId = DISPUTE) => ({
  id: `evt_${type.replace(/\W/g, "_")}_${status ?? "open"}_${disputeId}`,
  type,
  data: {
    object: {
      id: disputeId,
      object: "dispute",
      charge: "ch_chargeback_test",
      amount: 1799,
      currency: "usd",
      reason: "fraudulent",
      status: status ?? "needs_response",
    },
  },
});

const appEnv = (stripePort) => ({
  BOT_API_SECRET: BOT_SECRET,
  OWNER_EMAILS: STAFF,
  STRIPE_SECRET_KEY: "sk_test_blacklist",
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  STRIPE_API_BASE: `http://127.0.0.1:${stripePort}/v1`,
  ...discord.env,
  ADMIN_SUPERADMIN_IDS: STAFF_DISCORD,
});

const stripe = createServer(async (req, res) => {
  await readRaw(req);
  const url = new URL(req.url, "http://stripe.test");
  res.setHeader("content-type", "application/json");
  if (req.method === "GET" && /^\/v1\/charges\/[A-Za-z0-9_]+$/.test(url.pathname)) {
    chargeLookups += 1;
    res.end(JSON.stringify({ id: url.pathname.split("/").pop(), customer: CUSTOMER }));
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: { message: `not found in fake Stripe: ${req.method} ${url.pathname}` } }));
});

try {
  await new Promise((resolve) => stripe.listen(0, "127.0.0.1", resolve));
  const stripePort = stripe.address().port;

  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) {
    cpSync(join(ROOT, file), join(temp, file));
  }
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");

  let app = await boot(appEnv(stripePort));

  const registered = await call("/api/auth/register", {
    method: "POST",
    body: { email: STAFF, password: PASSWORD, accountType: "business", timezone: "UTC" },
  });
  check("staff registers as an owner", registered.status === 200 && registered.data.session?.role === "owner", JSON.stringify(registered.data));
  const accountId = registered.data.session?.accountId;
  const session = registered.cookie;
  check("registration returns a session cookie", Boolean(accountId) && session.startsWith("koba_session="));

  const connected = await call("/api/auth/guild", { method: "POST", cookie: session, body: { guildId: GUILD } });
  check("staff connects a Discord server", connected.status === 200 && connected.data.ok, JSON.stringify(connected.data));

  // A completed checkout attaches the Stripe customer that the dispute needs.
  const checkout = await deliver({
    id: "evt_blacklist_checkout",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_blacklist_check",
        client_reference_id: accountId,
        customer: CUSTOMER,
        payment_status: "paid",
        amount_total: 1799,
        currency: "usd",
        created: Math.floor(Date.now() / 1000),
        metadata: { tier: "pro", interval: "month" },
      },
    },
  });
  check("checkout webhook records the Stripe customer", checkout.status === 200 && checkout.data.ok, JSON.stringify(checkout.data));

  let admin = await staffSignIn();
  const empty = await blacklist(admin);
  check("blacklist starts empty", Array.isArray(empty.guilds) && Array.isArray(empty.users) && !empty.guilds.length && !empty.users.length, JSON.stringify(empty));

  const blocked = await block(admin, { kind: "guild", id: GUILD, reason: "Raiding the feed" });
  check("staff blocks a server", blocked.status === 200 && blocked.data.guilds?.length === 1 && blocked.data.guilds[0].id === GUILD, JSON.stringify(blocked.data));
  check("entry keeps reason, author and staff source", blocked.data.guilds?.[0]?.reason === "Raiding the feed" && blocked.data.guilds[0]?.by === STAFF_NAME && blocked.data.guilds[0]?.source === "staff", JSON.stringify(blocked.data.guilds?.[0]));

  const again = await block(admin, { kind: "guild", id: GUILD });
  check("blocking twice does not duplicate", again.data.guilds?.length === 1, `len=${again.data.guilds?.length}`);

  const badId = await block(admin, { kind: "guild", id: "not-an-id" });
  check("a non-Discord id is rejected", badId.status === 400, `${badId.status}`);
  const badKind = await block(admin, { kind: "channel", id: GUILD });
  const noReason = await block(admin, { kind: "guild", id: GUILD, reason: "" });
  check("a block without a reason is rejected", noReason.status === 400, `${noReason.status}`);
  check("an unknown kind is rejected", badKind.status === 400, `${badKind.status}`);

  const botRead = await call("/api/internal/blacklist", { auth: BOT_SECRET });
  check("bot reads the block list", botRead.status === 200 && botRead.data.ok === true, `${botRead.status}`);
  check("bot gets plain guild ids", JSON.stringify(botRead.data.guilds) === JSON.stringify([GUILD]), JSON.stringify(botRead.data.guilds));
  const wrongSecret = await call("/api/internal/blacklist", { auth: "wrong" });
  check("a wrong bot secret is 401", wrongSecret.status === 401, `${wrongSecret.status}`);
  const noSecret = await call("/api/internal/blacklist");
  check("a missing bot secret is 401", noSecret.status === 401, `${noSecret.status}`);

  const cleared = await block(admin, { kind: "guild", id: GUILD, blocked: false });
  check("unblocking clears the manual block", cleared.status === 200 && cleared.data.guilds?.length === 0, JSON.stringify(cleared.data.guilds));

  const outsider = await call("/api/auth/register", {
    method: "POST",
    body: { email: OUTSIDER, password: PASSWORD, accountType: "business", timezone: "UTC" },
  });
  check("a second account registers", outsider.status === 200, `${outsider.status}`);
  const oldRead = await call("/api/owner/blacklist", { cookie: session });
  check("the customer dashboard no longer serves the blacklist", oldRead.status === 410, `${oldRead.status}`);
  const customerOnAdmin = await adminCall(appPort, "/api/admin/blacklist", { cookie: outsider.cookie });
  check("a customer session does not open the staff dashboard", customerOnAdmin.status === 401, `${customerOnAdmin.status}`);
  const stranger = await adminSignIn(appPort, discord, { id: "444444444444444444" });
  check("a Discord user without a staff role cannot sign in", !stranger.ok && /staff role/i.test(stranger.error), stranger.error);

  // The Discord id only arrives through sign-in, so it is added to the saved
  // account the same way a real session would leave it.
  await stop(app);
  const dbFile = join(temp, "data", "db.json");
  const saved = JSON.parse(readFileSync(dbFile, "utf8"));
  const account = saved.accounts.find((entry) => entry.id === accountId);
  account.discordId = USER;
  writeFileSync(dbFile, JSON.stringify(saved, null, 2));
  app = await boot(appEnv(stripePort));
  const staffSession = await login(STAFF);
  admin = await staffSignIn();

  const created = await deliver(disputeEvent("charge.dispute.created"));
  check("chargeback webhook is accepted", created.status === 200 && created.data.ok, `${created.status} ${JSON.stringify(created.data)}`);
  check("the dispute finds the customer through its charge", chargeLookups > 0, `lookups=${chargeLookups}`);
  const afterDispute = await blacklist(admin);
  check("chargeback blocks the payer's server", afterDispute.guilds?.some((entry) => entry.id === GUILD), JSON.stringify(afterDispute.guilds));
  check("chargeback blocks the payer's account", afterDispute.users?.some((entry) => entry.id === USER), JSON.stringify(afterDispute.users));
  const disputeEntry = afterDispute.guilds?.find((entry) => entry.id === GUILD);
  check("the block says why and where it came from", disputeEntry?.source === "stripe" && disputeEntry?.by === "Stripe dispute" && disputeEntry?.reason?.includes(DISPUTE) && disputeEntry?.ref === DISPUTE, JSON.stringify(disputeEntry));

  const botAfterDispute = await call("/api/internal/blacklist", { auth: BOT_SECRET });
  check("bot receives both chargeback ids", JSON.stringify(botAfterDispute.data.guilds) === JSON.stringify([GUILD]) && JSON.stringify(botAfterDispute.data.users) === JSON.stringify([USER]), JSON.stringify(botAfterDispute.data));

  const guildPlanPath = `/api/internal/guild-plan/${GUILD}?owner=${USER}`;
  const planWhileRevoked = await call(guildPlanPath, { auth: BOT_SECRET });
  check("a chargeback revokes the plan", planWhileRevoked.data.plan === "basic" && planWhileRevoked.data.revoked === true && planWhileRevoked.data.planStatus === "revoked" && planWhileRevoked.data.extraServers === 0, JSON.stringify(planWhileRevoked.data));

  const changesAfterDispute = await call("/api/plan/changes", { cookie: staffSession });
  const blockedLine = changesAfterDispute.data.changes?.find((entry) => entry.sourceId === `dispute:${DISPUTE}:blocked`);
  check("the chargeback is in the billing log", blockedLine?.op === "dispute" && blockedLine?.status === "blocked" && blockedLine?.amountDue === 1799 && blockedLine?.currency === "usd", JSON.stringify(blockedLine));

  await deliver(disputeEvent("charge.dispute.created"));
  const replay = await blacklist(admin);
  check("a replayed dispute does not duplicate", replay.guilds?.length === 1 && replay.users?.length === 1, `${replay.guilds?.length}/${replay.users?.length}`);
  const replayedChanges = await call("/api/plan/changes", { cookie: staffSession });
  const blockedLines = replayedChanges.data.changes?.filter((entry) => entry.sourceId === `dispute:${DISPUTE}:blocked`) ?? [];
  check("a replayed dispute logs once", blockedLines.length === 1, `lines=${blockedLines.length}`);

  await deliver(disputeEvent("charge.dispute.closed", "lost"));
  const lost = await blacklist(admin);
  check("a lost dispute stays blocked", lost.guilds?.length === 1 && lost.users?.length === 1, `${lost.guilds?.length}/${lost.users?.length}`);

  const staffBlock = await block(admin, { kind: "guild", id: STAFF_GUILD, reason: "Staff decision" });
  check("staff blocks a second server", staffBlock.status === 200 && staffBlock.data.guilds?.some((entry) => entry.id === STAFF_GUILD && entry.source === "staff"));

  await deliver(disputeEvent("charge.dispute.closed", "won"));
  const won = await blacklist(admin);
  check("a won dispute lifts the chargeback block", !won.guilds?.some((entry) => entry.id === GUILD) && !won.users?.some((entry) => entry.id === USER), JSON.stringify(won));
  check("a won dispute leaves the staff block alone", won.guilds?.some((entry) => entry.id === STAFF_GUILD && entry.source === "staff"), JSON.stringify(won.guilds));
  const planAfterWon = await call(guildPlanPath, { auth: BOT_SECRET });
  check("a won dispute restores the plan", planAfterWon.data.plan === "pro" && planAfterWon.data.revoked === false, JSON.stringify(planAfterWon.data));
  const wonChanges = await call("/api/plan/changes", { cookie: staffSession });
  const releasedLine = wonChanges.data.changes?.find((entry) => entry.sourceId === `dispute:${DISPUTE}:released`);
  check("the release is in the billing log", releasedLine?.op === "dispute" && releasedLine?.status === "released", JSON.stringify(releasedLine));

  const botAfterWon = await call("/api/internal/blacklist", { auth: BOT_SECRET });
  check("bot sees only the staff block afterwards", JSON.stringify(botAfterWon.data.guilds) === JSON.stringify([STAFF_GUILD]) && JSON.stringify(botAfterWon.data.users) === "[]", JSON.stringify(botAfterWon.data));

  // A staff block placed on top of a chargeback must outlive the won dispute.
  await deliver(disputeEvent("charge.dispute.created"));
  const takenOver = await block(admin, { kind: "guild", id: GUILD, reason: "Also banned by staff" });
  const adopted = takenOver.data.guilds?.find((entry) => entry.id === GUILD);
  check("staff can take over a chargeback block", adopted?.source === "staff" && adopted?.by === STAFF_NAME && adopted?.reason === "Also banned by staff", JSON.stringify(adopted));
  const revokedAgain = await call(guildPlanPath, { auth: BOT_SECRET });
  check("a second dispute revokes the plan again", revokedAgain.data.revoked === true && revokedAgain.data.plan === "basic", JSON.stringify(revokedAgain.data));

  // Paying again is the other recovery path, without waiting for Stripe.
  await deliver({
    id: "evt_blacklist_repay",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_blacklist_repay",
        client_reference_id: accountId,
        customer: CUSTOMER,
        payment_status: "paid",
        amount_total: 1799,
        currency: "usd",
        created: Math.floor(Date.now() / 1000),
        metadata: { tier: "pro", interval: "month" },
      },
    },
  });
  const planAfterRepay = await call(guildPlanPath, { auth: BOT_SECRET });
  check("paying again restores the plan", planAfterRepay.data.revoked === false && planAfterRepay.data.plan === "pro", JSON.stringify(planAfterRepay.data));
  await deliver(disputeEvent("charge.dispute.closed", "won"));
  const afterWonAdopted = await blacklist(admin);
  check("a won dispute leaves the adopted staff block in place", afterWonAdopted.guilds?.some((entry) => entry.id === GUILD && entry.source === "staff"), JSON.stringify(afterWonAdopted.guilds));

  // A staff unblock has to outrank the automation in both places: the list and
  // the plan hold, or the bot would be back while KOBAbot still saw Basic.
  await deliver(disputeEvent("charge.dispute.created", "needs_response", "dp_chargeback_staff_override"));
  const revokedForOverride = await call(guildPlanPath, { auth: BOT_SECRET });
  check("a third dispute revokes the plan", revokedForOverride.data.revoked === true, JSON.stringify(revokedForOverride.data));
  await block(admin, { kind: "user", id: USER, blocked: false });
  const afterStaffOverride = await call(guildPlanPath, { auth: BOT_SECRET });
  check("a staff unblock lifts the plan hold", afterStaffOverride.data.revoked === false && afterStaffOverride.data.plan === "pro", JSON.stringify(afterStaffOverride.data));

  // A bank inquiry (warning_*) is not a chargeback: no money moved, so nothing
  // is blocked, revoked or logged as one.
  await deliver(disputeEvent("charge.dispute.created", "warning_needs_response", "dp_warning_inquiry"));
  const afterWarning = await blacklist(admin);
  check("a warning inquiry does not block", !afterWarning.users?.some((entry) => entry.id === USER), JSON.stringify(afterWarning.users));
  const planAfterWarning = await call(guildPlanPath, { auth: BOT_SECRET });
  check("a warning inquiry does not revoke the plan", planAfterWarning.data.revoked === false, JSON.stringify(planAfterWarning.data));
  const warningLines = (await call("/api/plan/changes", { cookie: staffSession })).data.changes?.filter((entry) => entry.sourceId === "dispute:dp_warning_inquiry:blocked") ?? [];
  check("a warning inquiry is not logged as a chargeback", warningLines.length === 0, `lines=${warningLines.length}`);

  for (const id of [GUILD, STAFF_GUILD]) {
    await block(admin, { kind: "guild", id, blocked: false });
  }
  const unblocked = await blacklist(admin);
  check("staff unblocks by hand", unblocked.guilds?.length === 0 && unblocked.users?.length === 0, JSON.stringify(unblocked));

  // A database written before the blacklist existed must still boot.
  await stop(app);
  const legacy = JSON.parse(readFileSync(dbFile, "utf8"));
  delete legacy.blacklist;
  writeFileSync(dbFile, JSON.stringify(legacy, null, 2));
  app = await boot(appEnv(stripePort));
  admin = await staffSignIn();
  const migrated = await blacklist(admin);
  check("an older database loads with an empty blacklist", Array.isArray(migrated.guilds) && Array.isArray(migrated.users) && !migrated.guilds.length && !migrated.users.length, JSON.stringify(migrated));
} catch (error) {
  console.error(`\nblacklist check failed: ${error?.message ?? error}`);
  failures += 1;
} finally {
  for (const child of children) await stop(child);
  await new Promise((resolve) => stripe.close(resolve));
  await discord.close();
  rmSync(temp, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} check${failures === 1 ? "" : "s"} failed` : "\nAll blacklist checks passed.");
process.exit(failures ? 1 : 0);
