#!/usr/bin/env node
/**
 * Email routing guard.
 *
 * Fails when a public page advertises an address that is not in the routed
 * allowlist, when the public business address duplicates the internal biz@
 * inbox, when the alias map points outside the three Resend inboxes, or when
 * the Svix signature verifier accepts tampered/stale payloads.
 */
import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  EMAIL_ALIASES,
  EMAIL_INBOXES,
  EMAIL_PUBLIC,
  EMAIL_ROUTES,
  normalizeEmailAddress,
  routeEmail,
  verifyResendSignature,
} from "../email-routing.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PUBLIC = join(ROOT, "public");
let checks = 0;

const ok = (condition, message) => {
  if (!condition) throw new Error(message);
  checks += 1;
};

const read = (relative) => readFileSync(join(ROOT, relative), "utf8");
const relativePath = (file) => file.slice(ROOT.length + 1);

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(?:html|js)$/i.test(entry.name) ? [full] : [];
  });
}

const publicFiles = walk(PUBLIC);
const published = new Map();
for (const file of publicFiles) {
  const text = readFileSync(file, "utf8");
  const addresses = [...new Set((text.match(/[A-Za-z0-9._%+-]+@koba\.games/gi) ?? []).map((address) => address.toLowerCase()))];
  if (addresses.length) published.set(file, addresses);
}

const publicAllowlist = new Set(EMAIL_PUBLIC);
for (const [file, addresses] of published) {
  for (const address of addresses) {
    ok(publicAllowlist.has(address), `${relativePath(file)} publishes ${address}, which is not a routed public address`);
  }
}

const landing = read("public/landing.html");
for (const name of ["support", "admin", "creator", "partner", "biz", "safety", "legal"]) {
  ok(landing.includes(`mailto:${name}@koba.games`), `landing footer must publish ${name}@`);
}

const auth = read("public/js/auth-view.js");
ok(auth.includes("mailto:business@koba.games"), "sign-in footer must publish business@");
ok(!/\bbiz@koba\.games\b/.test(auth), "sign-in footer must not publish biz@");

const account = read("public/js/views/account.js");
ok(account.includes("mailto:business@koba.games"), "account page must publish business@");
ok(!/\bbiz@koba\.games\b/.test(account), "account page must not publish biz@");
ok(account.includes("mailto:legal@koba.games"), "account page must publish legal@");

const coc = read("public/coc.html");
ok(coc.includes("mailto:safety@koba.games"), "Code of Conduct must publish safety@");
ok(coc.includes("mailto:legal@koba.games"), "Code of Conduct must publish legal@");

ok(EMAIL_INBOXES.length === 3, "the free Resend plan has exactly three inboxes");
for (const inbox of EMAIL_INBOXES) ok(routeEmail(inbox) === inbox, `${inbox} must route to itself`);
for (const [from, to] of Object.entries(EMAIL_ROUTES)) {
  ok(EMAIL_INBOXES.includes(to), `${from} must route to one of the three inboxes`);
}
ok(routeEmail("business@koba.games") === "biz@koba.games", "business@ must route to biz@");
ok(routeEmail("creator@koba.games") === "biz@koba.games", "creator@ must route to biz@");
ok(routeEmail("partner@koba.games") === "biz@koba.games", "partner@ must route to biz@");
ok(routeEmail("safety@koba.games") === "support@koba.games", "safety@ must route to support@");
ok(routeEmail("admin@koba.games") === "support@koba.games", "admin@ must route to support@");
ok(routeEmail("someone@example.com") === null, "external addresses must not be routed");
ok(normalizeEmailAddress("KOBA <Business@Koba.Games>") === "business@koba.games", "display-name addresses must normalize");
for (const address of EMAIL_PUBLIC) ok(EMAIL_INBOXES.includes(routeEmail(address)), `${address} must route to an inbox`);

const secret = `whsec_${Buffer.from("koba-email-guard-secret").toString("base64")}`;
const id = "msg_koba_guard";
const timestamp = "1700000000";
const raw = Buffer.from(JSON.stringify({ type: "email.received", data: { email_id: "email-guard-test" } }));
const key = Buffer.from(secret.slice("whsec_".length), "base64");
const signature = createHmac("sha256", key)
  .update(Buffer.concat([Buffer.from(`${id}.${timestamp}.`), raw]))
  .digest("base64");
const headers = { "svix-id": id, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` };
ok(verifyResendSignature(raw, headers, secret, Number(timestamp)), "valid Resend signature must pass");
ok(!verifyResendSignature(Buffer.from("{}"), headers, secret, Number(timestamp)), "tampered body must fail");
ok(!verifyResendSignature(raw, { ...headers, "svix-signature": "v1,AAAA" }, secret, Number(timestamp)), "bad signature must fail");
ok(!verifyResendSignature(raw, headers, secret, Number(timestamp) + 301), "stale timestamp must fail");

const server = read("server.ts");
for (const needle of ["/api/email/inbound", "verifyResendSignature", "forwardInboundEmail", "RESEND_WEBHOOK_SECRET"]) {
  ok(server.includes(needle), `server.ts must contain ${needle}`);
}
ok(read(".env.example").includes("RESEND_WEBHOOK_SECRET"), ".env.example must document RESEND_WEBHOOK_SECRET");
ok(read(".env.example").includes("KOBA_EMAIL_SENDER_LIMIT"), ".env.example must document the sender limit");
ok(read("README.md").includes("## Email routing"), "README must document email routing");
ok(read("README.md").includes("emailDeadLetters"), "README must document persisted dead letters");
ok(read("scripts/set-env.sh").includes("RESEND_WEBHOOK_SECRET"), "env:setup must prompt for RESEND_WEBHOOK_SECRET");

const seed = read("seed.ts");
ok(seed.includes("emailForwards") && seed.includes("emailDeadLetters"), "seed must initialize the email ledger and dead letters");
for (const needle of ["recentlyForwarded", "rememberForwarded", "recordEmailDeadLetter", "EMAIL_SENDER_LIMIT", "EMAIL_FORWARD_MAX_ALIASES", "X-KOBA-Alias", "Idempotency-Key", "emailSenderHits", "${emailId}:${alias}"]) {
  ok(server.includes(needle), `server.ts must contain ${needle}`);
}
ok(seed.includes("alias: string"), "dead letters must keep the original alias distinct");
ok(seed.includes("emailSenderHits"), "sender hit windows must be persisted");
ok(read("README.md").includes("X-KOBA-Alias"), "README must document per-alias labels");
// Undelivered email is a staff tool on admin.koba.games, not part of the customer dashboard.
const adminServer = read("admin.ts");
for (const needle of ["/api/admin/email/undelivered", "/api/admin/email/undelivered.csv", "/api/admin/email/deliveries", "forwardInboundEmail"]) {
  ok(adminServer.includes(needle), `admin.ts must contain ${needle}`);
}
const adminUi = read("admin-ui/admin.js");
ok(adminUi.includes("/api/admin/email/undelivered") && adminUi.includes("Retry") && adminUi.includes("Export CSV"), "the staff email view must list, retry and export undelivered email");
ok(!read("public/js/api.js").includes("/api/email/dead-letters") && !read("public/js/views/owner.js").includes("data-email-deadletters"), "the customer dashboard must not show undelivered email");
ok(read("package.json").includes("\"relay:check\""), "package.json must expose relay:check");

console.log(
  `Email check passed: ${published.size} public files, ${checks} assertions, ${EMAIL_INBOXES.length} inboxes and ${Object.keys(EMAIL_ALIASES).length} aliases.`,
);
