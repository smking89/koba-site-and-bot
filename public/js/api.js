// Thin client for the local dashboard API.

async function request(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method,
    cache: "no-store",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ ok: false, error: "Malformed server response" }));
  return { ...data, status: res.status, ok: res.ok && data.ok !== false };
}

export async function getState() {
  const res = await fetch("/api/state", { cache: "no-store" });
  if (!res.ok) throw new Error(`State request failed (${res.status})`);
  return res.json();
}

export async function sendAction(type, payload = {}) {
  const res = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type, ...payload }),
  });
  const body = await res.json().catch(() => ({ ok: false, message: "Malformed server response" }));
  return { ...body, ok: res.ok && body.ok !== false };
}

// ── sessions / roles ───────────────────────────────────────────────────────
export function getSession() {
  return request("/api/auth/session");
}

export function login(payload) {
  return request("/api/auth/login", { method: "POST", body: payload });
}

export function register(payload) {
  return request("/api/auth/register", { method: "POST", body: payload });
}

export function startLink(payload) {
  return request("/api/link/start", { method: "POST", body: payload });
}

export function linkStatus() {
  return request("/api/link/status");
}

export function cancelLink() {
  return request("/api/link/cancel", { method: "POST", body: {} });
}

export function logout() {
  return request("/api/auth/logout", { method: "POST" });
}

export function saveGuild(guildId) {
  return request("/api/auth/guild", { method: "POST", body: { guildId } });
}

export function unlinkGuild(guildId) {
  return request("/api/auth/guild", { method: "DELETE", body: { guildId } });
}

export function saveRegion(region) {
  return request("/api/auth/region", { method: "POST", body: { region } });
}

export function savePreferences(payload) {
  return request("/api/auth/preferences", { method: "POST", body: payload });
}

export function openBusinessAccount() {
  return request("/api/auth/business", { method: "POST", body: {} });
}

// ── plans / trial ─────────────────────────────────────────────────────────
export function getPlan(guild) {
  return request(`/api/plan${guild ? `?guild=${encodeURIComponent(guild)}` : ""}`);
}

export function startTrial(tier) {
  return request("/api/plan/trial", { method: "POST", body: { tier } });
}

export function checkoutPlan(tier, interval = "month") {
  return request("/api/plan/checkout", { method: "POST", body: { tier, interval } });
}

// One id per click: the server puts it in the Stripe idempotency key, so a retry
// of the same click is replayed instead of buying a second server.
const clickId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function planChanges() {
  return request("/api/plan/changes");
}

// Emails the six-digit code a paid change needs; the address comes from the account.
export function planStepUp() {
  return request("/api/plan/step-up", { method: "POST", body: {} });
}

export function previewPlanServer(payload = {}) {
  return request("/api/plan/addon/preview", { method: "POST", body: { quantity: 1, op: "add", ...payload } });
}

// prorationDate comes back from the preview and is reused here, so the invoice
// charges exactly the amount the customer was shown.
export function addPlanServer(quantity = 1, interval = "month", prorationDate = null, quotedAmount = null, stepUp = "") {
  return request("/api/plan/addon", {
    method: "POST",
    body: {
      quantity,
      interval,
      op: "add",
      requestId: clickId(),
      ...(prorationDate ? { prorationDate } : {}),
      ...(quotedAmount === null || quotedAmount === undefined ? {} : { quotedAmount }),
      ...(stepUp ? { stepUp } : {}),
    },
  });
}

export function removePlanServer(quantity = 1, prorationDate = null, quotedAmount = null) {
  return request("/api/plan/addon", {
    method: "POST",
    body: {
      quantity,
      op: "remove",
      requestId: clickId(),
      ...(prorationDate ? { prorationDate } : {}),
      ...(quotedAmount === null || quotedAmount === undefined ? {} : { quotedAmount }),
    },
  });
}

export function planSeat(action, payload = {}) {
  return request("/api/plan/seat", { method: "POST", body: { action, ...payload } });
}

export function openBillingPortal() {
  return request("/api/plan/portal", { method: "POST", body: {} });
}

// ── profile images ─────────────────────────────────────────────────────────
export function saveProfile(payload) {
  return request("/api/profile", { method: "POST", body: payload });
}

// ── public server page ────────────────────────────────────────────────────
export function getPublicPage() {
  return request("/api/public-page");
}

export function savePublicPage(payload) {
  return request("/api/public-page", { method: "POST", body: payload });
}

export function getPublicPageBySlug(slug) {
  return request(`/api/public-pages/${encodeURIComponent(slug)}`);
}

// ── email relay ───────────────────────────────────────────────────────────
export function emailDeadLetters() {
  return request("/api/email/dead-letters");
}

export function emailWebhookDeliveries() {
  return request("/api/email/webhook-deliveries");
}

export function retryEmailDeadLetter(id) {
  return request(`/api/email/dead-letters/${encodeURIComponent(id)}/retry`, { method: "POST", body: {} });
}

export function quoteLeads() {
  return request("/api/owner/quotes");
}

export function setQuoteContacted(id, contacted) {
  return request("/api/owner/quotes", { method: "POST", body: { id, contacted } });
}

export function getBlacklist() {
  return request("/api/owner/blacklist");
}

export function setBlacklistEntry({ kind, id, blocked, reason }) {
  return request("/api/owner/blacklist", { method: "POST", body: { kind, id, blocked, reason } });
}

export function deleteEmailDeadLetter(id) {
  return request(`/api/email/dead-letters/${encodeURIComponent(id)}`, { method: "DELETE", body: {} });
}

// ── KOBAbot bridge (server-side secret) ────────────────────────────────────
export function botStatus(guild) {
  return request(`/api/bot/status${guild ? `?guild=${encodeURIComponent(guild)}` : ""}`);
}

export function botOverview(guild) {
  return request(`/api/bot/overview${guild ? `?guild=${encodeURIComponent(guild)}` : ""}`);
}

export function bridgeGet(path) {
  return request(`/api/bot/${path}`);
}

export function bridgeSend(path, method, body) {
  return request(`/api/bot/${path}`, { method, body: body ?? {} });
}
