#!/usr/bin/env node
/**
 * 3- and 6-month bundles and the founder lifetime plan, against a fake Stripe and a throwaway dashboard:
 * the right prices and modes reach Stripe, bundles cannot take monthly add-on seats, founder slots run out
 * and come back when a checkout expires, a paid lifetime survives stray subscription events, and a full
 * refund takes it back. KOBAbot's guild-plan sync is read at each step.
 *
 *   npm run founder:check
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BOT_SECRET = "test-bot-api-secret-0123456789";
const WEBHOOK_SECRET = "whsec_test_koba";
const temp = mkdtempSync(join(tmpdir(), "koba-founder-"));
const appPort = 9160 + Math.floor(Math.random() * 60);
const appBase = `http://127.0.0.1:${appPort}`;
const children = [];
const sessions = [];
let sessionSeq = 0;
let failures = 0;
let checks = 0;
const check = (label, ok, detail = "") => {
  checks += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

const readRaw = (req) => new Promise((resolve) => {
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
});

const subscription = (id, accountId, price, status = "active") => ({
  id,
  customer: `cus_${accountId}`,
  status,
  current_period_end: Math.floor(Date.now() / 1000) + 90 * 86_400,
  metadata: { accountId, tier: "pro" },
  items: { data: [{ id: `si_${id}`, price: { id: price, recurring: { interval: "month", interval_count: 3 } }, quantity: 1 }] },
});

const stripe = createServer(async (req, res) => {
  const url = new URL(req.url, "http://stripe.test");
  const form = Object.fromEntries(new URLSearchParams(await readRaw(req)));
  res.setHeader("content-type", "application/json");
  if (req.method === "POST" && url.pathname === "/v1/customers") return res.end(JSON.stringify({ id: `cus_${form["metadata[accountId]"]}` }));
  if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    sessionSeq += 1;
    sessions.push(form);
    return res.end(JSON.stringify({ id: `cs_${sessionSeq}`, url: `https://checkout.stripe.test/cs_${sessionSeq}` }));
  }
  const sub = /^\/v1\/subscriptions\/(sub_[a-z0-9_-]+)$/i.exec(url.pathname);
  if (req.method === "GET" && sub) return res.end(JSON.stringify(subscription(sub[1], "x", "price_pro_3mo")));
  res.statusCode = 404;
  res.end(JSON.stringify({ error: { message: `not in fake Stripe: ${req.method} ${url.pathname}` } }));
});

const sign = (raw) => {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${createHmac("sha256", WEBHOOK_SECRET).update(`${t}.${raw}`).digest("hex")}`;
};
let eventSeq = 0;
const deliver = (type, object) => {
  const raw = JSON.stringify({ id: `evt_${++eventSeq}`, type, data: { object } });
  return fetch(`${appBase}/api/stripe/webhook`, { method: "POST", headers: { "content-type": "application/json", "stripe-signature": sign(raw) }, body: raw });
};
async function call(path, { method = "GET", body, cookie, headers = {} } = {}) {
  const res = await fetch(`${appBase}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
async function owner(name, guild) {
  const res = await fetch(`${appBase}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: `${name}-${Date.now()}@example.com`, password: "test-password-123", accountType: "business", timezone: "UTC" }),
  });
  const data = await res.json();
  const cookie = (res.headers.get("set-cookie") || "").split(";")[0];
  await call("/api/auth/guild", { method: "POST", cookie, body: { guildId: guild } });
  return { id: data.session.accountId, cookie, guild };
}
const guildPlan = async (guild) => (await call(`/api/internal/guild-plan/${guild}`, { headers: { authorization: `Bearer ${BOT_SECRET}` } })).data;

try {
  await new Promise((resolve) => stripe.listen(0, "127.0.0.1", resolve));
  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) cpSync(join(ROOT, file), join(temp, file));
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");
  const env = {
    ...process.env,
    PORT: String(appPort), HOST: "127.0.0.1", APP_ORIGIN: appBase, BOT_API_SECRET: BOT_SECRET,
    STRIPE_SECRET_KEY: "sk_test_koba", STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET, STRIPE_API_BASE: `http://127.0.0.1:${stripe.address().port}/v1`,
    STRIPE_PRICE_PRO: "price_pro", STRIPE_PRICE_MAX: "price_max", STRIPE_PRICE_SEAT: "price_seat",
    STRIPE_PRICE_PRO_3MO: "price_pro_3mo", STRIPE_PRICE_PRO_6MO: "price_pro_6mo", STRIPE_PRICE_MAX_3MO: "price_max_3mo", STRIPE_PRICE_MAX_6MO: "price_max_6mo",
    STRIPE_PRICE_PRO_LIFETIME: "price_pro_life", STRIPE_PRICE_MAX_LIFETIME: "price_max_life", FOUNDER_LIFETIME_SLOTS: "2",
  };
  const startApp = async () => {
    const child = spawn(process.execPath, ["--experimental-strip-types", "server.ts"], { cwd: temp, stdio: ["ignore", "ignore", "pipe"], env });
    children.push(child);
    child.stderr.on("data", (chunk) => { if (!/over the .*-slot limit/.test(String(chunk))) process.stderr.write(`  ${chunk}`); });
    for (let i = 0; i < 80; i += 1) {
      try { if ((await fetch(`${appBase}/api/health`)).ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    return child;
  };
  let app = await startApp();
  // Owners that buy lifetime need a linked Discord; set it straight in the throwaway database.
  const pending = {};
  for (const name of ["a", "b", "c", "d", "e"]) pending[name] = await owner(`founder-${name}`, `10000000000000000${["a", "b", "c", "d", "e"].indexOf(name) + 1}`);
  const nodiscord = await owner("founder-nodiscord", "100000000000000009");
  app.kill("SIGTERM");
  await once(app, "exit");
  const dbFile = join(temp, "data", "db.json");
  const saved = JSON.parse(readFileSync(dbFile, "utf8"));
  for (const [index, name] of ["b", "c", "d", "e"].entries()) saved.accounts.find((entry) => entry.id === pending[name].id).discordId = `70000000000000000${index + 1}`;
  writeFileSync(dbFile, JSON.stringify(saved));
  app = await startApp();
  const relogin = async (who) => {
    const email = saved.accounts.find((entry) => entry.id === who.id).email;
    const res = await fetch(`${appBase}/api/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "test-password-123" }) });
    return { ...who, cookie: (res.headers.get("set-cookie") || "").split(";")[0] };
  };
  for (const name of Object.keys(pending)) pending[name] = await relogin(pending[name]);

  // ── bundles ──
  const a = pending.a;
  let res = await call("/api/plan/checkout", { method: "POST", cookie: a.cookie, body: { tier: "pro", interval: "quarter" } });
  check("a 3-month checkout uses the 3-month price", res.status === 200 && sessions.at(-1)["line_items[0][price]"] === "price_pro_3mo" && sessions.at(-1).mode === "subscription" && sessions.at(-1)["metadata[interval]"] === "quarter", JSON.stringify(res.data));
  res = await call("/api/plan/checkout", { method: "POST", cookie: a.cookie, body: { tier: "max", interval: "half" } });
  check("a 6-month checkout uses the 6-month price", res.status === 200 && sessions.at(-1)["line_items[0][price]"] === "price_max_6mo");
  res = await call("/api/plan/checkout", { method: "POST", cookie: a.cookie, body: { tier: "max", interval: "weekly" } });
  check("an unknown period falls back to monthly", res.status === 200 && sessions.at(-1)["line_items[0][price]"] === "price_max");
  await deliver("customer.subscription.updated", subscription("sub_bundle", a.id, "price_pro_3mo"));
  let plan = await guildPlan(a.guild);
  check("a paid 3-month plan reaches KOBAbot as Pro", plan.plan === "pro" && plan.lifetime === false, JSON.stringify(plan));
  res = await call("/api/plan/addon", { method: "POST", cookie: a.cookie, body: { quantity: 1 } });
  check("a 3-month plan cannot take a monthly add-on seat", res.status === 409 && res.data.code === "bundle_interval", JSON.stringify(res.data));
  res = await call("/api/plan/lifetime", { method: "POST", cookie: a.cookie, body: { tier: "pro" } });
  check("lifetime is refused while a subscription is running", res.status === 409 && res.data.code === "subscription_active", JSON.stringify(res.data));

  // ── founder lifetime ──
  const { b, c, d, e } = pending;
  const nd = await relogin(nodiscord);
  res = await call("/api/plan/lifetime", { method: "POST", cookie: nd.cookie, body: { tier: "pro" } });
  check("lifetime needs a linked Discord", res.status === 409 && res.data.code === "discord_required", JSON.stringify(res.data));
  res = await call("/api/plan/lifetime", { method: "POST", cookie: b.cookie, body: { tier: "max" } });
  const lifetimeBody = sessions.at(-1);
  check("lifetime is a one-time payment at the lifetime price", res.status === 200 && lifetimeBody.mode === "payment" && lifetimeBody["line_items[0][price]"] === "price_max_life" && lifetimeBody["metadata[lifetime]"] === "1" && Number(lifetimeBody.expires_at) > Date.now() / 1000, JSON.stringify(lifetimeBody));
  res = await call("/api/plan/lifetime", { method: "POST", cookie: c.cookie, body: { tier: "pro" } });
  check("the second founder slot is held", res.status === 200);
  const cSessionId = `cs_${sessionSeq}`;
  res = await call("/api/plan/lifetime", { method: "POST", cookie: d.cookie, body: { tier: "pro" } });
  check("with every slot held, lifetime is sold out", res.status === 410 && res.data.code === "sold_out", JSON.stringify(res.data));
  res = await call("/api/plan/lifetime", { method: "POST", cookie: d.cookie, body: { tier: "gold" } });
  check("only Pro or Max can be bought for life", res.status === 400);

  await deliver("checkout.session.completed", { id: "cs_b_unpaid", client_reference_id: b.id, customer: `cus_${b.id}`, payment_status: "unpaid", payment_intent: "pi_b", amount_total: 29999, currency: "usd", metadata: { accountId: b.id, tier: "max", lifetime: "1" } });
  plan = await guildPlan(b.guild);
  check("an unpaid lifetime session grants nothing", plan.plan === "basic" && !plan.lifetime, JSON.stringify(plan));
  await deliver("checkout.session.completed", { id: "cs_b", client_reference_id: b.id, customer: `cus_${b.id}`, payment_status: "paid", payment_intent: "pi_b", amount_total: 29999, currency: "usd", metadata: { accountId: b.id, tier: "max", lifetime: "1" } });
  plan = await guildPlan(b.guild);
  check("a paid lifetime gives Max for good with founder perks", plan.plan === "max" && plan.lifetime === true && plan.founder === true && plan.planExpiresAt === null, JSON.stringify(plan));
  res = await call("/api/plan/checkout", { method: "POST", cookie: b.cookie, body: { tier: "pro" } });
  check("a lifetime owner is not sold the same or a lower subscription", res.status === 409 && res.data.code === "lifetime_active");
  res = await call("/api/plan/trial", { method: "POST", cookie: b.cookie, body: { tier: "pro" } });
  check("a lifetime owner cannot start a trial", res.status === 409 && res.data.code === "lifetime_active", JSON.stringify(res.data));
  await deliver("customer.subscription.deleted", { ...subscription("sub_old_b", b.id, "price_pro", "canceled") });
  plan = await guildPlan(b.guild);
  check("a stray cancelled subscription does not take lifetime away", plan.plan === "max" && plan.lifetime === true, JSON.stringify(plan));

  const cSession = cSessionId;
  await deliver("checkout.session.expired", { id: "cs_some_older_session", client_reference_id: c.id, metadata: { accountId: c.id, tier: "pro", lifetime: "1" } });
  res = await call("/api/plan/lifetime", { method: "POST", cookie: d.cookie, body: { tier: "pro" } });
  check("an older session expiring does not free a newer checkout's slot", res.status === 410, JSON.stringify(res.data));
  app.kill("SIGTERM");
  await once(app, "exit");
  app = await startApp();
  for (const who of [b, c, d, e]) Object.assign(who, await relogin(who));
  res = await call("/api/plan/lifetime", { method: "POST", cookie: d.cookie, body: { tier: "pro" } });
  check("held slots survive a restart", res.status === 410, JSON.stringify(res.data));
  await deliver("checkout.session.expired", { id: cSession, client_reference_id: c.id, metadata: { accountId: c.id, tier: "pro", lifetime: "1" } });
  res = await call("/api/plan/lifetime", { method: "POST", cookie: d.cookie, body: { tier: "pro" } });
  check("an expired checkout gives its slot back", res.status === 200, JSON.stringify(res.data));
  await deliver("checkout.session.completed", { id: "cs_d", client_reference_id: d.id, customer: `cus_${d.id}`, payment_status: "paid", payment_intent: "pi_d", amount_total: 17999, currency: "usd", metadata: { accountId: d.id, tier: "pro", lifetime: "1" } });
  res = await call("/api/plan/lifetime", { method: "POST", cookie: c.cookie, body: { tier: "pro" } });
  check("with both slots sold, lifetime stays sold out", res.status === 410, JSON.stringify(res.data));

  res = await call("/api/internal/founders");
  check("the founder list needs KOBAbot's secret", res.status === 401);
  res = await call("/api/internal/founders", { headers: { authorization: `Bearer ${BOT_SECRET}` } });
  check("KOBAbot can read the founder list", res.status === 200 && Array.isArray(res.data.discordIds), JSON.stringify(res.data));

  // A chargeback on D's lifetime payment takes it away, paying for something else does not bring it back, winning does.
  await deliver("charge.dispute.created", { id: "dp_d", charge: "ch_d", payment_intent: "pi_d", customer: `cus_${d.id}`, status: "needs_response", amount: 17999, currency: "usd", metadata: {} });
  plan = await guildPlan(d.guild);
  check("a chargeback on the lifetime payment takes lifetime away", plan.plan === "basic" && !plan.lifetime, JSON.stringify(plan));
  await deliver("checkout.session.completed", { id: "cs_d_other", client_reference_id: d.id, customer: `cus_${d.id}`, payment_status: "paid", amount_total: 999, currency: "usd", metadata: { accountId: d.id, tier: "pro", interval: "month" } });
  plan = await guildPlan(d.guild);
  check("paying for something else does not restore a charged-back lifetime", !plan.lifetime, JSON.stringify(plan));
  await deliver("charge.dispute.closed", { id: "dp_d", charge: "ch_d", payment_intent: "pi_d", customer: `cus_${d.id}`, status: "won", amount: 17999, currency: "usd", metadata: {} });
  plan = await guildPlan(d.guild);
  check("a won dispute gives the lifetime back", plan.lifetime === true && plan.founder === true, JSON.stringify(plan));

  await deliver("charge.refunded", { id: "ch_b_partial", payment_intent: "pi_b", refunded: false, amount_refunded: 1000, currency: "usd" });
  plan = await guildPlan(b.guild);
  check("a partial refund keeps lifetime", plan.plan === "max" && plan.lifetime === true);
  await deliver("charge.refunded", { id: "ch_b", payment_intent: "pi_b", refunded: true, amount_refunded: 29999, currency: "usd" });
  plan = await guildPlan(b.guild);
  check("a full refund takes lifetime and the founder perks back", plan.plan === "basic" && plan.lifetime === false && plan.founder === false, JSON.stringify(plan));
  const both = await Promise.all([c, e].map((who) => call("/api/plan/lifetime", { method: "POST", cookie: who.cookie, body: { tier: "pro" } })));
  check("two buyers racing for the last slot: exactly one gets it", both.filter((r) => r.status === 200).length === 1 && both.filter((r) => r.status === 410).length === 1, JSON.stringify(both.map((r) => r.status)));
} catch (error) {
  console.error(`\nfounder check failed: ${error?.stack ?? error}`);
  failures += 1;
} finally {
  for (const child of children) child.kill("SIGTERM");
  stripe.close();
  rmSync(temp, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} of ${checks} founder plan checks failed` : `\nAll ${checks} founder plan checks passed.`);
process.exit(failures ? 1 : 0);
