#!/usr/bin/env node
/**
 * Environment preflight for the dashboard and KOBAbot. It reads .env files by
 * key name only: values are validated (prefix, pairing, placeholders) but never
 * printed, logged or written anywhere.
 *
 *   npm run env:check
 *   node scripts/env-preflight.mjs --env /home/haygnky/koba/.env --bot-env /home/haygnky/kobabot/.env
 *   node scripts/env-preflight.mjs --strict     # warnings fail too
 *   node scripts/env-preflight.mjs --json
 *
 * Without a .env the dashboard still runs on demo defaults, so a missing file is
 * a warning instead of a blocker. Real problems (a live Stripe key without its
 * webhook secret or price IDs, half an OAuth pair, mismatched bridge secrets,
 * world-readable env files) exit 1.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const value = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] && !args[index + 1].startsWith("--") ? args[index + 1] : fallback;
};

if (has("--help") || has("-h")) {
  console.log("Usage: node scripts/env-preflight.mjs [--env .env] [--bot-env kobabot/.env] [--strict] [--json]");
  process.exit(0);
}

const envFile = resolve(value("--env", process.env.KOBA_ENV || ".env"));
const botFile = resolve(value("--bot-env", process.env.KOBABOT_ENV || "kobabot/.env"));
const strict = has("--strict");
const asJson = has("--json");

const checks = [];
const add = (level, text) => checks.push({ level, text });
const EXISTS = "pass";

function parseEnv(file) {
  const map = new Map();
  const duplicates = new Set();
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1];
    let raw = match[2].trim();
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) raw = raw.slice(1, -1);
    if (map.has(key)) duplicates.add(key);
    map.set(key, raw);
  }
  return { map, duplicates: [...duplicates] };
}

const PLACEHOLDER = /^(?:changeme|change-me|placeholder|todo|tbd|xxx+|your[-_ ].*|<.*>|\.\.\.|…)$/i;
const isPlaceholder = (raw) => Boolean(raw) && (PLACEHOLDER.test(raw) || /^(?:sk|rk|whsec|price)_(?:x+|your|changeme|\.\.\.)/i.test(raw));
const looksLike = (key, raw, pattern) => Boolean(raw) && pattern.test(raw);

const STRIPE_KEY = /^(?:sk|rk)_(?:live|test)_[A-Za-z0-9]+$/;
const STRIPE_WEBHOOK = /^whsec_[A-Za-z0-9+/=_-]{8,}$/;
const STRIPE_PRICE = /^price_[A-Za-z0-9]{6,}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fileMode(file) {
  try {
    return statSync(file).mode & 0o777;
  } catch {
    return null;
  }
}

function checkPermissions(file, label) {
  const mode = fileMode(file);
  if (mode == null) return;
  if ((mode & 0o077) !== 0) {
    add("warn", `${label} is mode ${mode.toString(8)}; run chmod 600 ${file}`);
  } else {
    add(EXISTS, `${label} is private (mode ${mode.toString(8)})`);
  }
}

const env = { found: existsSync(envFile), map: new Map(), duplicates: [] };
if (env.found) {
  const parsed = parseEnv(envFile);
  env.map = parsed.map;
  env.duplicates = parsed.duplicates;
  checkPermissions(envFile, ".env");
} else {
  add("warn", `No .env at ${envFile}; the dashboard will run on demo defaults`);
}

for (const key of env.duplicates) add("fail", `${key} appears more than once in .env; keep one value`);

for (const key of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "BRIDGE_SECRET", "BOT_API_SECRET", "DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "XBOX_CLIENT_ID", "XBOX_CLIENT_SECRET"]) {
  if (isPlaceholder(env.map.get(key) ?? "")) add("fail", `${key} still holds a placeholder value`);
}

// ── Stripe ────────────────────────────────────────────────────────────────
const stripeKey = env.map.get("STRIPE_SECRET_KEY") ?? "";
const webhookSecret = env.map.get("STRIPE_WEBHOOK_SECRET") ?? "";
const priceKeys = ["STRIPE_PRICE_PRO", "STRIPE_PRICE_MAX", "STRIPE_PRICE_PRO_ANNUAL", "STRIPE_PRICE_MAX_ANNUAL"];
const prices = priceKeys.map((key) => [key, env.map.get(key) ?? ""]).filter(([, raw]) => raw);

if (stripeKey) {
  if (!looksLike("STRIPE_SECRET_KEY", stripeKey, STRIPE_KEY)) {
    add("fail", "STRIPE_SECRET_KEY must start with sk_live_, rk_live_, sk_test_ or rk_test_");
  } else {
    add(EXISTS, `Stripe secret key is set (${prices.length} price ID${prices.length === 1 ? "" : "s"})`);
    if (/^rk_(?:live|test)_/.test(stripeKey)) {
      add("note", "Restricted Stripe key: grant Customers, Checkout Sessions and Billing Portal write, plus Subscriptions and Prices read");
    }
  }
  if (!webhookSecret) add("fail", "STRIPE_WEBHOOK_SECRET is missing; /api/stripe/webhook will reject events");
  if (stripeKey && !webhookSecret) add("note", "Create the endpoint at <APP_ORIGIN>/api/stripe/webhook and paste its signing secret");
} else if (webhookSecret || prices.length) {
  add("warn", "Stripe webhook/prices are set without STRIPE_SECRET_KEY, so checkout stays disabled");
}

if (webhookSecret && !looksLike("STRIPE_WEBHOOK_SECRET", webhookSecret, STRIPE_WEBHOOK)) {
  add("fail", "STRIPE_WEBHOOK_SECRET must be the whsec_… endpoint signing secret");
}

for (const [key, raw] of prices) {
  if (!looksLike(key, raw, STRIPE_PRICE)) add("fail", `${key} must be a recurring price ID (price_…), not a product ID`);
}

// ── Resend inbound aliases ────────────────────────────────────────────────
const resendKey = env.map.get("RESEND_API_KEY") ?? "";
const resendWebhook = env.map.get("RESEND_WEBHOOK_SECRET") ?? "";
if (resendKey) {
  add(EXISTS, "Resend API key is set");
  if (!resendWebhook) add("note", "Set RESEND_WEBHOOK_SECRET and register the email.received webhook to enable alias forwarding");
}
if (resendWebhook) {
  if (!looksLike("RESEND_WEBHOOK_SECRET", resendWebhook, STRIPE_WEBHOOK)) {
    add("fail", "RESEND_WEBHOOK_SECRET must be the whsec_… signing secret");
  } else {
    add(EXISTS, "Resend inbound webhook secret is set");
  }
  if (!resendKey) add("warn", "RESEND_WEBHOOK_SECRET is set without RESEND_API_KEY; forwarding stays disabled");
}
if (stripeKey) {
  const available = (tier) => Boolean(env.map.get(`STRIPE_PRICE_${tier}`) || env.map.get(`STRIPE_PRICE_${tier}_ANNUAL`));
  for (const tier of ["PRO", "MAX"]) {
    if (!available(tier)) add("fail", `STRIPE_PRICE_${tier} (or its _ANNUAL variant) is missing; the ${tier.toLowerCase()} plan cannot be bought`);
  }
  for (const tier of ["PRO", "MAX"]) {
    if (!env.map.get(`STRIPE_PRICE_${tier}_ANNUAL`) && !env.map.get(`STRIPE_PRICE_${tier}_YEARLY`)) {
      add("warn", `STRIPE_PRICE_${tier}_ANNUAL is not set; yearly ${tier.toLowerCase()} checkout stays hidden`);
    }
  }
  if (!env.map.get("STRIPE_PRICE_SEAT")) add("note", "STRIPE_PRICE_SEAT is not set; the dashboard hides the extra-server add-on");
}

// ── Origin, bridge and OAuth pairs ────────────────────────────────────────
const origin = env.map.get("APP_ORIGIN") ?? "";
if (origin) {
  let parsed = null;
  try {
    parsed = new URL(origin);
  } catch {
    add("fail", "APP_ORIGIN must be a full URL such as https://koba.games");
  }
  if (parsed) {
    if (!/^https?:$/.test(parsed.protocol)) add("fail", "APP_ORIGIN must use http:// or https://");
    if (parsed.pathname !== "/" || parsed.search || parsed.hash) add("warn", "APP_ORIGIN should be an origin only (no path, query or hash)");
    if (parsed.protocol === "http:" && /^(?:sk|rk)_live_/.test(stripeKey)) add("warn", "APP_ORIGIN is http:// while live Stripe keys are set; use https:// and secure cookies");
  }
}

const bridgeSecret = env.map.get("BRIDGE_SECRET") ?? "";
const bridgeUrl = env.map.get("KOBABOT_BRIDGE_URL") ?? "";
if (bridgeSecret) {
  if (bridgeSecret.length < 24) add("warn", "BRIDGE_SECRET is shorter than 24 characters; use the same long random value in kobabot/.env");
  else add(EXISTS, "KOBABot bridge secret is set");
  if (!bridgeUrl) add("note", "KOBABOT_BRIDGE_URL is not set; the dashboard uses http://127.0.0.1:8791");
  else {
    try {
      const parsed = new URL(bridgeUrl);
      if (!["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname)) add("warn", `KOBABOT_BRIDGE_URL points at ${parsed.hostname}, not loopback`);
    } catch {
      add("fail", "KOBABOT_BRIDGE_URL must be a full URL such as http://127.0.0.1:8791");
    }
  }
} else {
  add("warn", "BRIDGE_SECRET is not set; entity commands stay in the local RCON log and the page shows Local simulator");
}

if (!env.map.get("BOT_API_SECRET")) add("note", "BOT_API_SECRET is not set; KOBAbot cannot verify KOBAids or read guild plans");
if (env.map.get("BOT_API_SECRET") && env.map.get("BOT_API_SECRET").length < 24) add("warn", "BOT_API_SECRET is shorter than 24 characters");

for (const [idKey, secretKey, label] of [
  ["DISCORD_CLIENT_ID", "DISCORD_CLIENT_SECRET", "Discord"],
  ["XBOX_CLIENT_ID", "XBOX_CLIENT_SECRET", "Xbox"],
]) {
  const id = env.map.get(idKey) ?? "";
  const secret = env.map.get(secretKey) ?? "";
  if (Boolean(id) !== Boolean(secret)) add("fail", `${label} sign-in needs both ${idKey} and ${secretKey}`);
  else if (id && secret) add(EXISTS, `${label} sign-in credentials are paired`);
}
if (env.map.get("OWNER_EMAILS")) {
  const bad = env.map.get("OWNER_EMAILS").split(",").map((entry) => entry.trim()).filter((entry) => entry && !EMAIL.test(entry));
  if (bad.length) add("warn", `OWNER_EMAILS has ${bad.length} entry that does not look like an email`);
}

// Keys an operator may reasonably add that no code reads yet.
const UNUSED_KEYS = new Map([["SAFE_BROWSING_API_KEY", "no code reads SAFE_BROWSING_API_KEY yet, so adding it has no effect"]]);
for (const [key, text] of UNUSED_KEYS) if (env.map.get(key)) add("note", text);

// ── KOBAbot env ───────────────────────────────────────────────────────────
const bot = { found: existsSync(botFile), map: new Map(), duplicates: [] };
if (bot.found) {
  const parsed = parseEnv(botFile);
  bot.map = parsed.map;
  bot.duplicates = parsed.duplicates;
  checkPermissions(botFile, "kobabot/.env");
  for (const key of bot.duplicates) add("fail", `${key} appears more than once in kobabot/.env; keep one value`);

  const token = bot.map.get("DISCORD_TOKEN") ?? "";
  if (!token) add("fail", "DISCORD_TOKEN is missing from kobabot/.env; the bot cannot sign in");
  else if (isPlaceholder(token)) add("fail", "DISCORD_TOKEN still holds a placeholder value");
  else add(EXISTS, "KOBAbot Discord token is set");

  const botBridge = bot.map.get("BRIDGE_SECRET") ?? "";
  if (botBridge && bridgeSecret && botBridge !== bridgeSecret) add("fail", "BRIDGE_SECRET differs between .env and kobabot/.env");
  else if (botBridge && !bridgeSecret) add("warn", "kobabot/.env has BRIDGE_SECRET but .env does not; the dashboard cannot send commands");
  else if (!botBridge && bridgeSecret) add("fail", "kobabot/.env is missing BRIDGE_SECRET; the bridge will not accept dashboard commands");

  const botApi = bot.map.get("BOT_API_SECRET") ?? "";
  const siteApi = env.map.get("BOT_API_SECRET") ?? "";
  if (botApi && siteApi && botApi !== siteApi) add("fail", "BOT_API_SECRET differs between .env and kobabot/.env");
  else if (botApi && !siteApi) add("warn", "kobabot/.env has BOT_API_SECRET but .env does not; KOBAid checks will return 503");
  else if (!botApi && siteApi) add("warn", "kobabot/.env is missing BOT_API_SECRET; the bot cannot call the dashboard");
} else {
  add("note", `No KOBAbot env at ${botFile}; skipping bot checks`);
}

const blockers = checks.filter((check) => check.level === "fail");
const warnings = checks.filter((check) => check.level === "warn");
const ok = blockers.length === 0 && (!strict || warnings.length === 0);

if (asJson) {
  console.log(JSON.stringify({ ok, strict, envFile, envFound: env.found, botEnvFile: botFile, botEnvFound: bot.found, blockers: blockers.length, warnings: warnings.length, checks }, null, 2));
} else {
  console.log(`KOBA env preflight — ${env.found ? envFile : "no .env"}`);
  for (const check of checks) {
    const tag = check.level === "fail" ? "FAIL" : check.level === "warn" ? "warn" : check.level === "note" ? "note" : "ok  ";
    console.log(`  ${tag} ${check.text}`);
  }
  console.log("");
  if (blockers.length) console.log(`Env preflight failed: ${blockers.length} blocker(s)${warnings.length ? `, ${warnings.length} warning(s)` : ""}.`);
  else if (strict && warnings.length) console.log(`Env preflight failed in strict mode: ${warnings.length} warning(s).`);
  else console.log(`Env preflight passed${warnings.length ? ` with ${warnings.length} warning(s)` : ""}.`);
}

process.exit(ok ? 0 : 1);
