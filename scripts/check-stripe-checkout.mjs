#!/usr/bin/env node
/**
 * Server-side Stripe checkout check. Starts a fake Stripe API and a throwaway
 * dashboard, creates a Checkout Session, sends a signed checkout webhook, and
 * verifies the account plan that KOBAbot's guild-plan sync reads back.
 */
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const GUILD = "1284221931473768450";
const BOT_SECRET = "test-bot-api-secret-0123456789";
const WEBHOOK_SECRET = "whsec_test_koba";
const email = `stripe-test-${Date.now()}@example.com`;
const password = "test-password-123";
const temp = mkdtempSync(join(tmpdir(), "koba-stripe-"));
const children = [];
const stripeRequests = [];
const checkoutBodies = [];
let stripePort = 0;
let checkoutBody = null;

const appPort = 9100 + Math.floor(Math.random() * 60);
const appBase = `http://127.0.0.1:${appPort}`;

const start = (command, args, options = {}) => {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options });
  child.stdout.on("data", (chunk) => process.stdout.write(`  ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
  children.push(child);
  return child;
};

async function waitFor(url, options = {}) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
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

async function call(path, { method = "GET", body, cookie, headers = {} } = {}) {
  const res = await fetch(`${appBase}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ ok: false, error: "non-JSON response" }));
  return { status: res.status, data, setCookie: res.headers.get("set-cookie") || "" };
}

const expect = (condition, message) => {
  if (!condition) throw new Error(message);
};

const readRaw = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
  });

const stripe = createServer(async (req, res) => {
  const url = new URL(req.url, "http://stripe.test");
  const raw = await readRaw(req);
  const form = Object.fromEntries(new URLSearchParams(raw));
  stripeRequests.push({ method: req.method, path: url.pathname, auth: req.headers.authorization, form });
  res.setHeader("content-type", "application/json");
  if (req.method === "POST" && url.pathname === "/v1/customers") {
    res.end(JSON.stringify({ id: "cus_test_koba" }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    checkoutBody = form;
    checkoutBodies.push(form);
    res.end(JSON.stringify({ id: "cs_test_koba", url: "https://checkout.stripe.test/cs_test_koba" }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/v1/billing_portal/sessions") {
    res.end(JSON.stringify({ id: "bps_test_koba", url: "https://billing.stripe.test/session" }));
    return;
  }
  if (req.method === "GET" && url.pathname === "/v1/subscriptions/sub_test_koba") {
    res.end(
      JSON.stringify({
        id: "sub_test_koba",
        customer: "cus_test_koba",
        status: "active",
        current_period_end: Math.floor(Date.now() / 1000) + 30 * 86_400,
        metadata: { tier: "pro" },
        items: { data: [{ price: { id: "price_pro_test" }, quantity: 1 }] },
      }),
    );
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: { message: "not found in fake Stripe" } }));
});

const sign = (raw) => {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", WEBHOOK_SECRET).update(`${timestamp}.${raw}`).digest("hex");
  return `t=${timestamp},v1=${signature}`;
};

const deliver = async (event, signature = null) => {
  const raw = JSON.stringify(event);
  return fetch(`${appBase}/api/stripe/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", "stripe-signature": signature ?? sign(raw) },
    body: raw,
  });
};

try {
  await new Promise((resolve) => stripe.listen(0, "127.0.0.1", resolve));
  stripePort = stripe.address().port;

  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs"]) cpSync(join(ROOT, file), join(temp, file));
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");

  start(process.execPath, ["--experimental-strip-types", "server.ts"], {
    cwd: temp,
    env: {
      ...process.env,
      PORT: String(appPort),
      HOST: "127.0.0.1",
      APP_ORIGIN: appBase,
      BOT_API_SECRET: BOT_SECRET,
      STRIPE_SECRET_KEY: "sk_test_koba",
      STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
      STRIPE_PRICE_PRO: "price_pro_test",
      STRIPE_PRICE_MAX: "price_max_test",
      STRIPE_PRICE_PRO_ANNUAL: "price_pro_annual_test",
      STRIPE_PRICE_MAX_ANNUAL: "price_max_annual_test",
      STRIPE_API_BASE: `http://127.0.0.1:${stripePort}/v1`,
    },
  });
  await waitFor(`${appBase}/api/health`);

  const registered = await call("/api/auth/register", {
    method: "POST",
    body: { email, password, accountType: "business", timezone: "UTC" },
  });
  expect(registered.status === 200 && registered.data.ok, `register failed: ${JSON.stringify(registered.data)}`);
  const accountId = registered.data.session?.accountId;
  const cookie = registered.setCookie.split(";")[0];
  expect(accountId && cookie.startsWith("koba_session="), "registration did not return an account session");

  const guild = await call("/api/auth/guild", { method: "POST", cookie, body: { guildId: GUILD } });
  expect(guild.status === 200 && guild.data.ok, `guild save failed: ${JSON.stringify(guild.data)}`);

  const checkout = await call("/api/plan/checkout", { method: "POST", cookie, body: { tier: "pro" } });
  expect(checkout.status === 200 && checkout.data.ok, `checkout failed: ${JSON.stringify(checkout.data)}`);
  expect(checkout.data.url === "https://checkout.stripe.test/cs_test_koba", "Stripe checkout URL was not returned");
  expect(checkoutBody?.mode === "subscription", "checkout was not a subscription session");
  expect(checkoutBody?.customer === "cus_test_koba", "checkout did not use the Stripe customer");
  expect(checkoutBody?.["line_items[0][price]"] === "price_pro_test", "checkout used the wrong price");
  expect(checkoutBody?.["metadata[accountId]"] === accountId, "checkout did not carry the account id");
  expect(checkoutBody?.["metadata[interval]"] === "month", "checkout did not carry the monthly interval");
  expect(checkoutBody?.["subscription_data[metadata][tier]"] === "pro", "checkout did not carry the tier");

  const annualCheckout = await call("/api/plan/checkout", { method: "POST", cookie, body: { tier: "max", interval: "year" } });
  expect(annualCheckout.status === 200 && annualCheckout.data.interval === "year", `annual checkout failed: ${JSON.stringify(annualCheckout.data)}`);
  const annualBody = checkoutBodies.at(-1);
  expect(annualBody?.["line_items[0][price]"] === "price_max_annual_test", "annual checkout used the wrong price");
  expect(annualBody?.["metadata[interval]"] === "year", "annual checkout did not carry the yearly interval");
  expect(annualBody?.["subscription_data[metadata][interval]"] === "year", "annual subscription metadata did not carry the interval");

  const annualPriceEvent = {
    id: "evt_annual_price",
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub_annual_test",
        customer: "cus_test_koba",
        status: "active",
        current_period_end: Math.floor(Date.now() / 1000) + 365 * 86_400,
        metadata: { accountId },
        items: { data: [{ price: { id: "price_max_annual_test" }, quantity: 1 }] },
      },
    },
  };
  expect((await deliver(annualPriceEvent)).status === 200, "annual price webhook failed");
  const annualLinked = await fetch(`${appBase}/api/internal/guild-plan/${GUILD}`, {
    headers: { authorization: `Bearer ${BOT_SECRET}` },
  }).then((res) => res.json());
  expect(annualLinked.plan === "max", `annual price did not map to Max: ${JSON.stringify(annualLinked)}`);

  const sessionEvent = {
    id: "evt_checkout",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_koba",
        client_reference_id: accountId,
        customer: "cus_test_koba",
        subscription: "sub_test_koba",
        metadata: { accountId, tier: "pro" },
      },
    },
  };
  const webhook = await deliver(sessionEvent);
  expect(webhook.status === 200, `checkout webhook failed with ${webhook.status}`);

  const linked = await fetch(`${appBase}/api/internal/guild-plan/${GUILD}`, {
    headers: { authorization: `Bearer ${BOT_SECRET}` },
  }).then((res) => res.json());
  expect(linked.ok && linked.linked && linked.plan === "pro", `plan sync did not see Pro: ${JSON.stringify(linked)}`);
  expect(linked.trial === false, "a paid checkout must not be reported as a trial");
  expect(linked.planStatus === "active", `plan sync did not report Stripe active status: ${JSON.stringify(linked)}`);
  expect(linked.planExpiresAt > Date.now(), `plan sync lost the Stripe period end: ${JSON.stringify(linked)}`);

  const activeCheckout = await call("/api/plan/checkout", { method: "POST", cookie, body: { tier: "pro" } });
  expect(activeCheckout.status === 409 && activeCheckout.data.code === "subscription_active", `active subscription allowed a second checkout: ${JSON.stringify(activeCheckout.data)}`);

  const portal = await call("/api/plan/portal", { method: "POST", cookie, body: {} });
  expect(portal.status === 200 && portal.data.url === "https://billing.stripe.test/session", `billing portal failed: ${JSON.stringify(portal.data)}`);
  const portalRequest = stripeRequests.find((request) => request.path === "/v1/billing_portal/sessions");
  expect(portalRequest?.form.customer === "cus_test_koba", "billing portal did not use the Stripe customer");
  expect(String(portalRequest?.form.return_url || "").startsWith(`${appBase}/app/`), "billing portal return URL was not the dashboard");

  const cancelledEvent = {
    id: "evt_cancelled",
    type: "customer.subscription.deleted",
    data: {
      object: {
        id: "sub_test_koba",
        customer: "cus_test_koba",
        status: "canceled",
        metadata: { accountId, tier: "pro" },
      },
    },
  };
  expect((await deliver(cancelledEvent)).status === 200, "cancel webhook failed");
  const cancelled = await fetch(`${appBase}/api/internal/guild-plan/${GUILD}`, {
    headers: { authorization: `Bearer ${BOT_SECRET}` },
  }).then((res) => res.json());
  expect(cancelled.plan === "basic", `cancelled subscription stayed on ${cancelled.plan}`);

  const incompleteEvent = {
    id: "evt_incomplete",
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub_test_koba",
        customer: "cus_test_koba",
        status: "incomplete",
        metadata: { accountId, tier: "max" },
      },
    },
  };
  expect((await deliver(incompleteEvent)).status === 200, "incomplete webhook failed");
  const incomplete = await fetch(`${appBase}/api/internal/guild-plan/${GUILD}`, {
    headers: { authorization: `Bearer ${BOT_SECRET}` },
  }).then((res) => res.json());
  expect(incomplete.plan === "basic", `an unpaid subscription granted ${incomplete.plan}`);

  const invalid = await deliver(sessionEvent, "t=1,v1=deadbeef");
  expect(invalid.status === 400, `invalid webhook signature returned ${invalid.status}`);

  const otherEmail = `stripe-limit-${Date.now()}@example.com`;
  const otherRegistered = await call("/api/auth/register", {
    method: "POST",
    body: { email: otherEmail, password, accountType: "business", timezone: "UTC" },
  });
  expect(otherRegistered.status === 200, `second registration failed: ${JSON.stringify(otherRegistered.data)}`);
  const otherCookie = otherRegistered.setCookie.split(";")[0];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const allowed = await call("/api/plan/checkout", { method: "POST", cookie: otherCookie, body: { tier: "pro" } });
    expect(allowed.status === 200, `rate-limit setup checkout ${attempt + 1} failed: ${JSON.stringify(allowed.data)}`);
  }
  const limited = await call("/api/plan/checkout", { method: "POST", cookie: otherCookie, body: { tier: "pro" } });
  expect(limited.status === 429 && limited.data.code === "rate_limited", `checkout limit was not enforced: ${JSON.stringify(limited.data)}`);

  const disconnected = await call("/api/auth/guild", { method: "DELETE", cookie, body: { guildId: GUILD } });
  expect(disconnected.status === 200 && disconnected.data.ok, `guild disconnect failed: ${JSON.stringify(disconnected.data)}`);
  const afterDisconnect = await fetch(`${appBase}/api/internal/guild-plan/${GUILD}`, {
    headers: { authorization: `Bearer ${BOT_SECRET}` },
  }).then((res) => res.json());
  expect(afterDisconnect.linked === false && afterDisconnect.disconnected === true, `disconnected guild stayed linked: ${JSON.stringify(afterDisconnect)}`);
  const reconnected = await call("/api/auth/guild", { method: "POST", cookie, body: { guildId: GUILD } });
  expect(reconnected.status === 200, `guild reconnect failed: ${JSON.stringify(reconnected.data)}`);
  const afterReconnect = await fetch(`${appBase}/api/internal/guild-plan/${GUILD}`, {
    headers: { authorization: `Bearer ${BOT_SECRET}` },
  }).then((res) => res.json());
  expect(afterReconnect.linked === true && afterReconnect.disconnected !== true, `reconnected guild was not linked: ${JSON.stringify(afterReconnect)}`);

  console.log("Stripe checkout check passed: monthly + annual Checkout, billing portal, active-plan guard, rate limit, signed webhook, plan sync, cancellation and guild disconnect all succeeded.");
} finally {
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      /* already gone */
    }
  }
  stripe.close();
  rmSync(temp, { recursive: true, force: true });
}
