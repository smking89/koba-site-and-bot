import { createHmac, timingSafeEqual } from "node:crypto";

// Resend owns inbound mail for koba.games. The free plan allows three inboxes;
// every public alias below is forwarded into one of them by the webhook relay.
export const EMAIL_DOMAIN = "koba.games";
export const EMAIL_INBOXES = Object.freeze([
  "support@koba.games",
  "biz@koba.games",
  "legal@koba.games",
]);
export const EMAIL_DEFAULT_INBOX = "support@koba.games";

export const EMAIL_ROUTES = Object.freeze({
  "support@koba.games": "support@koba.games",
  "biz@koba.games": "biz@koba.games",
  "legal@koba.games": "legal@koba.games",
  "business@koba.games": "biz@koba.games",
  "creator@koba.games": "biz@koba.games",
  "partner@koba.games": "biz@koba.games",
  "safety@koba.games": "support@koba.games",
  "admin@koba.games": "support@koba.games",
});

export const EMAIL_ALIASES = Object.freeze(
  Object.fromEntries(Object.entries(EMAIL_ROUTES).filter(([from, to]) => from !== to)),
);

// Addresses that may appear on a public page. The landing footer lists the seven
// the owner chose (biz@ included); business@ stays published on the sign-in and account pages.
export const EMAIL_PUBLIC = Object.freeze([
  "support@koba.games",
  "admin@koba.games",
  "creator@koba.games",
  "partner@koba.games",
  "biz@koba.games",
  "business@koba.games",
  "safety@koba.games",
  "legal@koba.games",
]);

/** Return a bare lower-case address, accepting "Name <address>" display names. */
export function normalizeEmailAddress(value) {
  const raw = String(value ?? "").trim();
  const bracketed = raw.match(/<([^<>\s]+@[^<>\s]+)>/);
  const address = (bracketed ? bracketed[1] : raw).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) ? address : "";
}

/** Route a koba.games recipient to its inbox. Unknown koba.games addresses go to support. */
export function routeEmail(value) {
  const address = normalizeEmailAddress(value);
  if (!address || !address.endsWith(`@${EMAIL_DOMAIN}`)) return null;
  return EMAIL_ROUTES[address] ?? EMAIL_DEFAULT_INBOX;
}

/**
 * Verify a Resend/Svix webhook signature.
 * Signed content is `${svix-id}.${svix-timestamp}.${rawBody}`; the secret is
 * `whsec_` followed by base64. Accepts any matching v1 signature and rejects
 * timestamps outside the five-minute replay window.
 */
export function verifyResendSignature(rawBody, headers, secret, now = Math.floor(Date.now() / 1000)) {
  const id = String(headers?.["svix-id"] ?? "");
  const timestamp = String(headers?.["svix-timestamp"] ?? "");
  const signatures = String(headers?.["svix-signature"] ?? "");
  if (!id || !/^\d+$/.test(timestamp) || !signatures || !secret) return false;
  if (Math.abs(now - Number(timestamp)) > 300) return false;

  const encoded = String(secret).replace(/^whsec_/, "");
  const key = Buffer.from(encoded, "base64");
  if (key.length < 16) return false;

  const raw = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ""));
  const expected = createHmac("sha256", key)
    .update(Buffer.concat([Buffer.from(`${id}.${timestamp}.`), raw]))
    .digest("base64");
  const wanted = Buffer.from(expected);

  return signatures.split(/\s+/).some((part) => {
    const comma = part.indexOf(",");
    if (comma < 0 || part.slice(0, comma) !== "v1") return false;
    const given = Buffer.from(part.slice(comma + 1));
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  });
}
