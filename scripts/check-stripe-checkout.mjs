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
const addonBodies = [];
// The step-up code is emailed; the fake sender keeps what it was asked to send.
const stepUpEmails = [];
// The fake subscription keeps its seat item between calls so add and remove can
// be exercised against the same state the real API would return. Real Stripe
// returns each item's price; an update that only changes quantity sends just the
// id, so the fake remembers which price each id belongs to.
let seatQuantity = 0;
// What the last accepted change prorated, so the upcoming invoice can show the
// same line the way Stripe does.
let lastProration = { date: 0, amount: 0 };
const itemPrices = { si_test_plan: "price_pro_test", si_test_seat: "price_seat_test" };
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
  stripeRequests.push({ method: req.method, path: url.pathname, auth: req.headers.authorization, form, idempotencyKey: req.headers["idempotency-key"] || "" });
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
  if (req.method === "POST" && url.pathname === "/v1/subscriptions/sub_test_koba") {
    addonBodies.push(form);
    const items = {};
    for (const [key, value] of Object.entries(form)) {
      const match = key.match(/^items\[(\d+)\]\[(id|price|quantity)\]$/);
      if (!match) continue;
      items[match[1]] = { ...items[match[1]], [match[2]]: value };
    }
    const previousSeats = seatQuantity;
    const responseItems = Object.entries(items).map(([index, item]) => {
      const id = item.id || `si_test_${index}`;
      const price = item.price || itemPrices[id] || "price_pro_test";
      itemPrices[id] = price;
      return { id, price: { id: price }, quantity: Number(item.quantity) || 1 };
    });
    seatQuantity = responseItems
      .filter((item) => item.price.id === "price_seat_test")
      .reduce((total, item) => total + item.quantity, 0);
    lastProration = {
      date: Number(form["proration_date"]) || 0,
      amount: 100 * (seatQuantity - previousSeats),
    };
    res.end(
      JSON.stringify({
        id: "sub_test_koba",
        customer: "cus_test_koba",
        status: "active",
        current_period_end: Math.floor(Date.now() / 1000) + 30 * 86_400,
        metadata: { tier: "pro" },
        items: { data: responseItems },
      }),
    );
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
        items: {
          data: [
            { id: "si_test_plan", price: { id: "price_pro_test" }, quantity: 1 },
            ...(seatQuantity > 0
              ? [{ id: "si_test_seat", price: { id: "price_seat_test" }, quantity: seatQuantity }]
              : []),
          ],
        },
      }),
    );
    return;
  }
  if (req.method === "GET" && url.pathname === "/v1/invoices/upcoming") {
    // A fixed plan line ($10) plus $1 per seat keeps the delta arithmetic obvious:
    // the plan's own amount cancels out in the difference.
    const params = url.searchParams;
    const rows = {};
    for (const [key, value] of params.entries()) {
      const match = key.match(/^subscription_items\[(\d+)\]\[(id|price|quantity)\]$/);
      if (!match) continue;
      rows[match[1]] = { ...rows[match[1]], [match[2]]: value };
    }
    // When the preview sends a list, that list is the desired end state: an
    // omitted seat item means the add-on is being deleted, not left alone.
    const quoteMode = Object.keys(rows).length > 0;
    let seatQty = quoteMode ? 0 : seatQuantity;
    for (const row of Object.values(rows)) {
      const price = row.price || itemPrices[row.id] || "";
      if (price === "price_seat_test") seatQty = Number(row.quantity);
    }
    const prorationDate = Number(params.get("subscription_proration_date")) || 0;
    // Quote reads price the rows they were given; the post-change read returns
    // the proration line the accepted change produced.
    const lineAmount = quoteMode ? 100 * (seatQty - seatQuantity) : lastProration.date === prorationDate ? lastProration.amount : 0;
    const lines = prorationDate
      ? { data: [{ id: "il_test_proration", object: "line_item", amount: lineAmount, currency: "usd", proration: true, period: { start: prorationDate } }] }
      : { data: [] };
    res.end(JSON.stringify({ id: "in_upcoming_test", amount_due: 1000 + 100 * seatQty, currency: "usd", lines }));
    return;
  }
  // The step-up email. readRaw() already consumed the body above.
  if (req.method === "POST" && url.pathname === "/emails") {
    const body = JSON.parse(raw || "{}");
    stepUpEmails.push({ to: body.to, subject: body.subject, text: body.text });
    res.end(JSON.stringify({ id: `email_${stepUpEmails.length}` }));
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: { message: `not found in fake Stripe: ${req.method} ${url.pathname}` } }));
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

  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) cpSync(join(ROOT, file), join(temp, file));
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
      STRIPE_PRICE_SEAT: "price_seat_test",
      STRIPE_API_BASE: `http://127.0.0.1:${stripePort}/v1`,
      RESEND_API_KEY: "re_test_koba",
      RESEND_API_BASE: `http://127.0.0.1:${stripePort}`,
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

  const earlyAddon = await call("/api/plan/addon", { method: "POST", cookie, body: { quantity: 1 } });
  expect(
    earlyAddon.status === 409 && earlyAddon.data.code === "no_subscription",
    `an extra server was sold before a plan: ${JSON.stringify(earlyAddon.data)}`,
  );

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
        amount_total: 999,
        currency: "usd",
        payment_status: "paid",
        invoice: "in_test_paid",
        created: Math.floor(Date.now() / 1000),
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
  expect(Number(linked.extraServers) === 0, `a fresh plan reported extra servers: ${JSON.stringify(linked)}`);

  // Nothing on the plan yet: removing must refuse before Stripe is touched, or an
  // empty-item update could strip the plan itself.
  const emptyRemove = await call("/api/plan/addon", { method: "POST", cookie, body: { quantity: 1, op: "remove" } });
  expect(emptyRemove.status === 409 && emptyRemove.data.code === "no_extra_servers", `removing from an empty add-on was accepted: ${JSON.stringify(emptyRemove.data)}`);

  // A quote the dialog outlived must not silently reprice.
  const staleQuote = await call("/api/plan/addon", {
    method: "POST",
    cookie,
    body: { quantity: 1, prorationDate: Math.floor(Date.now() / 1000) - 3600 },
  });
  expect(staleQuote.status === 409 && staleQuote.data.code === "quote_expired", `a stale quote was accepted: ${JSON.stringify(staleQuote.data)}`);

  // The confirm step needs the amount before anything is charged.
  const preview = await call("/api/plan/addon/preview", { method: "POST", cookie, body: { op: "add", quantity: 2 } });
  expect(preview.status === 200 && preview.data.ok, `preview failed: ${JSON.stringify(preview.data)}`);
  expect(preview.data.amountDue === 200, `preview priced two servers at ${preview.data.amountDue}: ${JSON.stringify(preview.data)}`);
  expect(preview.data.formatted === "$2.00", `preview did not format the amount: ${JSON.stringify(preview.data)}`);
  expect(preview.data.credit === false && preview.data.target === 2, `preview reported the wrong target: ${JSON.stringify(preview.data)}`);

  // A confirmed figure that Stripe no longer agrees with is refused, not applied.
  const movedQuote = await call("/api/plan/addon", {
    method: "POST",
    cookie,
    body: { quantity: 1, prorationDate: Math.floor(Date.now() / 1000), quotedAmount: 12345 },
  });
  expect(movedQuote.status === 409 && movedQuote.data.code === "quote_changed", `a moved quote was applied: ${JSON.stringify(movedQuote.data)}`);
  expect(movedQuote.data.amountDue === 100 && movedQuote.data.formatted === "$1.00", `the challenge did not quote the real price: ${JSON.stringify(movedQuote.data)}`);

  // A quote date without its amount cannot prove what was confirmed.
  const incompleteQuote = await call("/api/plan/addon", {
    method: "POST",
    cookie,
    body: { quantity: 2, prorationDate: preview.data.proratedAt },
  });
  expect(incompleteQuote.status === 400 && incompleteQuote.data.code === "quote_incomplete", `a quote date without an amount was accepted: ${JSON.stringify(incompleteQuote.data)}`);

  // The step-up challenge: a paid change needs the code from the account's inbox.
  const stepUpCode = async () => {
    const sent = await call("/api/plan/step-up", { method: "POST", cookie });
    expect(sent.status === 200 && sent.data.ok, `step-up send failed: ${JSON.stringify(sent.data)}`);
    expect(/^\w\*\*\*@/.test(String(sent.data.sentTo)), `the confirmation masked the address oddly: ${JSON.stringify(sent.data)}`);
    const code = (stepUpEmails.at(-1)?.text || "").match(/\b(\d{6})\b/)?.[1] || "";
    expect(/^\d{6}$/.test(code), `the confirmation email carried no code: ${JSON.stringify(stepUpEmails.at(-1))}`);
    return code;
  };
  const noCode = await call("/api/plan/addon", {
    method: "POST",
    cookie,
    body: { quantity: 2, prorationDate: preview.data.proratedAt, quotedAmount: preview.data.amountDue },
  });
  expect(noCode.status === 403 && noCode.data.code === "stepup_required", `an add-on without a code was accepted: ${JSON.stringify(noCode.data)}`);

  const addCode = await stepUpCode();
  const addon = await call("/api/plan/addon", {
    method: "POST",
    cookie,
    body: { quantity: 2, prorationDate: preview.data.proratedAt, quotedAmount: preview.data.amountDue, stepUp: addCode },
  });
  expect(addon.status === 200 && addon.data.ok, `add-on failed: ${JSON.stringify(addon.data)}`);
  expect(addon.data.extraServers === 2, `add-on did not grant two servers: ${JSON.stringify(addon.data)}`);
  const addonBody = addonBodies.at(-1);
  expect(addonBody?.["items[0][id]"] === "si_test_plan", "the plan item was not sent back unchanged");
  expect(addonBody?.["items[0][quantity]"] === "1", "the plan item lost its quantity");
  expect(addonBody?.["items[1][price]"] === "price_seat_test", "the seat price was not added to the subscription");
  expect(addonBody?.["items[1][quantity]"] === "2", `the seat quantity was not two: ${JSON.stringify(addonBody)}`);
  // Proration is pinned to one instant and reported back, so the charge shown to
  // the customer is the charge Stripe invoices.
  expect(addonBody?.["proration_behavior"] === "create_prorations", "the add-on did not ask Stripe to prorate");
  expect(Number(addonBody?.["proration_date"]) > 0, "the add-on did not pin a proration date");
  expect(addon.data.proratedAt === Number(addonBody?.["proration_date"]), "the response did not report the proration date");
  expect(addonBody?.["proration_date"] === String(preview.data.proratedAt), "the change did not reuse the quoted proration date");

  const withSeat = await fetch(`${appBase}/api/internal/guild-plan/${GUILD}`, {
    headers: { authorization: `Bearer ${BOT_SECRET}` },
  }).then((res) => res.json());
  expect(Number(withSeat.extraServers) === 2, `plan sync did not see the extra servers: ${JSON.stringify(withSeat)}`);

  // The click id is the Stripe idempotency key, so a retried click buys once.
  // A used code works once, so a replayed request cannot ride on it.
  const reusedCode = await call("/api/plan/addon", { method: "POST", cookie, body: { quantity: 1, op: "add", stepUp: addCode } });
  expect(reusedCode.status === 403, `a spent confirmation code was accepted: ${JSON.stringify(reusedCode.data)}`);

  const clicked = await call("/api/plan/addon", {
    method: "POST",
    cookie,
    body: { quantity: 1, op: "add", requestId: "click-aaaaaaaa", stepUp: await stepUpCode() },
  });
  expect(clicked.status === 200 && clicked.data.extraServers === 3, `the clicked add-on failed: ${JSON.stringify(clicked.data)}`);
  const seatKeys = stripeRequests
    .filter((request) => request.method === "POST" && request.path === "/v1/subscriptions/sub_test_koba")
    .map((request) => request.idempotencyKey);
  expect(String(seatKeys.at(-1)).includes("click-aaaaaaaa"), `the idempotency key did not carry the click id: ${seatKeys.at(-1)}`);

  // Cancelling in Stripe only deletes the subscription weeks later; the intent
  // and the date it takes effect are logged when they are scheduled.
  const periodEnd = Math.floor(Date.now() / 1000) + 20 * 86_400;
  const scheduledEvent = {
    id: "evt_cancel_scheduled",
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub_test_koba",
        customer: "cus_test_koba",
        status: "active",
        cancel_at_period_end: true,
        current_period_end: periodEnd,
        metadata: { accountId, tier: "pro" },
      },
    },
  };
  await deliver(scheduledEvent);
  await deliver(scheduledEvent);
  const scheduledLog = await call("/api/plan/changes", { cookie });
  const scheduled = (scheduledLog.data.changes || []).filter((entry) => entry.op === "cancel" && entry.status === "scheduled");
  expect(scheduled.length === 1, `a scheduled cancellation was not logged exactly once: ${JSON.stringify(scheduledLog.data.changes)}`);
  expect(scheduled[0].endsAt === periodEnd, `the scheduled cancellation named ${scheduled[0].endsAt}, not ${periodEnd}`);

  // Undoing the cancellation answers it once, and a plain renewal logs nothing.
  const resumeEvent = {
    ...scheduledEvent,
    id: "evt_cancel_resumed",
    data: { object: { ...scheduledEvent.data.object, cancel_at_period_end: false } },
  };
  await deliver(resumeEvent);
  await deliver(resumeEvent);
  const resumedLog = await call("/api/plan/changes", { cookie });
  const resumed = (resumedLog.data.changes || []).filter((entry) => entry.status === "resumed");
  expect(resumed.length === 1, `an undone cancellation was not logged exactly once: ${JSON.stringify(resumedLog.data.changes)}`);

  // Rejected changes must not spend billing slots: five 409s in a row still leave
  // a real change possible (the old code would have answered 429 by the fourth).
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const rejected = await call("/api/plan/addon", { method: "POST", cookie, body: { quantity: 5, op: "remove" } });
    expect(rejected.status === 409, `a rejected change returned ${rejected.status}: ${JSON.stringify(rejected.data)}`);
  }

  const removePreview = await call("/api/plan/addon/preview", { method: "POST", cookie, body: { op: "remove", quantity: 3 } });
  expect(removePreview.status === 200 && removePreview.data.credit === true, `a removal was not previewed as a credit: ${JSON.stringify(removePreview.data)}`);
  expect(removePreview.data.amountDue === -300, `the removal credit was ${removePreview.data.amountDue}: ${JSON.stringify(removePreview.data)}`);
  expect(removePreview.data.formatted === "$3.00", `the credit was not formatted: ${JSON.stringify(removePreview.data)}`);

  // Removing the last seats deletes the item, so the recurring line stops, and
  // still sends the plan item back untouched.
  const removeAll = await call("/api/plan/addon", { method: "POST", cookie, body: { quantity: 3, op: "remove" } });
  expect(removeAll.status === 200 && removeAll.data.extraServers === 0, `removing the last servers failed: ${JSON.stringify(removeAll.data)}`);
  const removeAllBody = addonBodies.at(-1);
  expect(removeAllBody?.["items[0][id]"] === "si_test_plan", "removing the add-on dropped the plan item");
  expect(removeAllBody?.["items[1][id]"] === undefined, `removing the add-on left a seat item behind: ${JSON.stringify(removeAllBody)}`);
  expect(Number(removeAllBody?.["proration_date"]) > 0, "removing did not pin a proration date");

  // The audit log: every accepted change, newest first, with what it did to the
  // next invoice. Rejected changes must not appear.
  const changesAfter = await call("/api/plan/changes", { cookie });
  expect(changesAfter.status === 200 && changesAfter.data.ok, `the billing log did not answer: ${JSON.stringify(changesAfter.data)}`);
  // Scheduled-cancellation lines are asserted separately; this block is the
  // seat and plan history.
  const logged = (changesAfter.data.changes || []).filter((entry) => entry.op !== "cancel");
  expect(logged.length === 4, `expected 4 logged changes, got ${logged.length}: ${JSON.stringify(logged)}`);
  expect(logged[3].op === "plan" && logged[3].plan === "pro" && logged[3].settledAmount === 999, `the plan purchase was logged wrong: ${JSON.stringify(logged[3])}`);
  expect(logged[3].sourceId === "checkout:cs_test_koba" && logged[3].invoiceId === "in_test_paid", `the plan purchase lost its Stripe ids: ${JSON.stringify(logged[3])}`);
  expect(logged[0].settledAmount === -300 && logged[0].invoiceId === "in_upcoming_test", `the removal was not reconciled with its invoice line: ${JSON.stringify(logged[0])}`);
  expect(logged[0].op === "remove" && logged[0].quantity === 3 && logged[0].target === 0, `the removal was logged wrong: ${JSON.stringify(logged[0])}`);
  expect(logged[0].amountDue === -300, `the removal credit was logged as ${logged[0].amountDue}`);
  expect(logged[1].op === "add" && logged[1].amountDue === 100, `the single add was logged wrong: ${JSON.stringify(logged[1])}`);
  expect(logged[2].op === "add" && logged[2].target === 2 && logged[2].amountDue === 200, `the two-server add was logged wrong: ${JSON.stringify(logged[2])}`);
  expect(logged.every((entry) => entry.proratedAt > 0 && entry.accountId), "a log entry is missing its account or proration date");

  const tooMany = await call("/api/plan/addon", { method: "POST", cookie, body: { quantity: 99 } });
  expect(tooMany.status === 400, `an oversized seat quantity was accepted: ${JSON.stringify(tooMany.data)}`);
  const zeroSeats = await call("/api/plan/addon", { method: "POST", cookie, body: { quantity: 0 } });
  expect(zeroSeats.status === 400, `a zero seat quantity was accepted: ${JSON.stringify(zeroSeats.data)}`);

  const activeCheckout = await call("/api/plan/checkout", { method: "POST", cookie, body: { tier: "pro" } });
  expect(activeCheckout.status === 409 && activeCheckout.data.code === "subscription_active", `active subscription allowed a second checkout: ${JSON.stringify(activeCheckout.data)}`);

  const portal = await call("/api/plan/portal", { method: "POST", cookie, body: {} });
  expect(portal.status === 200 && portal.data.url === "https://billing.stripe.test/session", `billing portal failed: ${JSON.stringify(portal.data)}`);
  const portalRequest = stripeRequests.find((request) => request.path === "/v1/billing_portal/sessions");
  expect(portalRequest?.form.customer === "cus_test_koba", "billing portal did not use the Stripe customer");
  expect(String(portalRequest?.form.return_url || "").startsWith(`${appBase}/business/app/`), "billing portal return URL was not the dashboard");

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

  // Cancellations belong in the log too, exactly once even if Stripe retries.
  await deliver(cancelledEvent);
  const logAfterCancel = await call("/api/plan/changes", { cookie });
  const cancelEntries = (logAfterCancel.data.changes || []).filter(
    (entry) => entry.op === "cancel" && ["canceled", "unpaid", "incomplete_expired"].includes(entry.status),
  );
  expect(cancelEntries.length === 1, `expected one cancellation entry, got ${cancelEntries.length}: ${JSON.stringify(cancelEntries)}`);
  expect(cancelEntries[0].plan === "pro" && cancelEntries[0].amountDue === null, `the cancellation was logged wrong: ${JSON.stringify(cancelEntries[0])}`);

  // The export is the same log as a file, and numbers stay numeric.
  const exported = await fetch(`${appBase}/api/plan/changes/export`, { headers: { cookie } });
  const csv = await exported.text();
  expect(exported.status === 200, `the billing export answered ${exported.status}`);
  expect((exported.headers.get("content-type") || "").startsWith("text/csv"), `the export was not a CSV: ${exported.headers.get("content-type")}`);
  expect(csv.startsWith("changed_at,kind,plan,servers,interval,extra_servers_after,quoted,settled,currency,invoice,status"), `unexpected CSV header: ${csv.split("\n")[0]}`);
  expect(csv.includes("cancel"), "the export omitted the cancellation");
  expect(csv.includes("-3.00"), `the export mangled a negative amount: ${csv}`);
  expect(exported.headers.get("x-export-truncated") === "0", `the export did not report its truncation state: ${exported.headers.get("x-export-truncated")}`);
  expect(Number(exported.headers.get("x-export-total")) > 0, "the export did not report a total row count");

  // A checkout that expires without ever paying is still worth a log line — it is
  // the case support is asked about most and the one that granted nothing.
  const unpaid = await call("/api/auth/register", {
    method: "POST",
    body: { email: `unpaid-${Date.now()}@example.com`, password, accountType: "business", timezone: "UTC" },
  });
  const unpaidId = unpaid.data.session?.accountId;
  expect(unpaid.status === 200 && unpaidId, `the unpaid account was not created: ${JSON.stringify(unpaid.data)}`);
  expect((await deliver({
    id: "evt_never_paid",
    type: "customer.subscription.deleted",
    data: { object: { id: "sub_never_paid", customer: "cus_never_paid", status: "incomplete_expired", metadata: { accountId: unpaidId, tier: "pro" } } },
  })).status === 200, "the never-paid webhook failed");
  const unpaidLog = await call("/api/plan/changes", { cookie: unpaid.setCookie.split(";")[0] });
  const unpaidEntries = (unpaidLog.data.changes || []).filter((entry) => entry.op === "cancel");
  expect(unpaidEntries.length === 1, `a never-paid cancellation was not logged: ${JSON.stringify(unpaidLog.data)}`);
  expect(unpaidEntries[0].status === "incomplete_expired" && unpaidEntries[0].amountDue === null, `the never-paid line was wrong: ${JSON.stringify(unpaidEntries[0])}`);
  const cancelled = await fetch(`${appBase}/api/internal/guild-plan/${GUILD}`, {
    headers: { authorization: `Bearer ${BOT_SECRET}` },
  }).then((res) => res.json());
  expect(cancelled.plan === "basic", `cancelled subscription stayed on ${cancelled.plan}`);
  expect(Number(cancelled.extraServers) === 0, `a cancelled subscription kept ${cancelled.extraServers} extra servers`);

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
