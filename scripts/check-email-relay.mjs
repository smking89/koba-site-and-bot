#!/usr/bin/env node
/**
 * End-to-end inbound email relay test.
 *
 * Starts a throwaway dashboard and a fake Resend API, then checks:
 *
 *   - Svix signatures: invalid signatures are rejected
 *   - alias identity: creator@ and partner@ get separate, labelled forwards
 *   - dedupe: a replayed webhook sends nothing, including after a restart
 *   - rate limits: the third message from one sender is refused
 *   - dead letters: the rate-limited alias is retained
 *   - alerts: one alert is posted for the failure
 *
 * It copies server.ts/seed.ts into a temp directory and never touches
 * data/db.json or a running dashboard:
 *
 *   npm run relay:check
 */
import { createHmac } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { adminCall, adminSignIn, startFakeDiscord } from "./admin-test-helpers.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// Undelivered email is handled on the staff dashboard; an admin signs in there with Discord.
const discord = await startFakeDiscord();
const STAFF_DISCORD = "333333333333333333";
const temp = mkdtempSync(join(tmpdir(), "koba-email-relay-"));
const secret = `whsec_${Buffer.from("koba-relay-test-secret").toString("base64")}`;
const sent = [];
const alerts = [];
const alertAttempts = [];
const children = [];
let checks = 0;
let appPort = 0;
let appBase = "";
let apiPort = 0;
let apiBase = "";
let child = null;
let logs = "";

const expect = (condition, message) => {
  checks += 1;
  if (!condition) throw new Error(message);
  console.log(`PASS ${message}`);
};

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });

const readBody = (req) =>
  new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => resolve(raw));
  });

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const startApp = async () => {
  child = spawn(process.execPath, ["--experimental-strip-types", "server.ts"], {
    cwd: temp,
    env: {
      ...process.env,
      PORT: String(appPort),
      HOST: "127.0.0.1",
      RESEND_API_KEY: "re_relay_test",
      RESEND_WEBHOOK_SECRET: secret,
      RESEND_API_BASE: apiBase,
      RESEND_WEBHOOK_ID: "wh_relay_test",
      KOBA_ALERT_WEBHOOK: `${apiBase}/alert`,
      KOBA_EMAIL_SENDER_LIMIT: "2",
      KOBA_EMAIL_ALERT_COOLDOWN_SECONDS: "900",
      OWNER_EMAILS: "owner@example.com",
      APP_ORIGIN: appBase,
      ...discord.env,
      ADMIN_SUPERADMIN_IDS: STAFF_DISCORD,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => { logs += chunk; });
  child.stderr.on("data", (chunk) => { logs += chunk; });
  children.push(child);
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${appBase}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`dashboard did not start\n${logs}`);
};

const stopApp = async () => {
  if (!child) return;
  const running = child;
  child = null;
  const exited = new Promise((resolve) => running.once("exit", resolve));
  running.kill("SIGTERM");
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))]);
  if (running.exitCode === null) running.kill("SIGKILL");
};

const sign = (id, timestamp, raw) =>
  createHmac("sha256", Buffer.from(secret.slice(6), "base64"))
    .update(Buffer.concat([Buffer.from(`${id}.${timestamp}.`), raw]))
    .digest("base64");

const deliver = async (emailId, to, from = "player@example.com", signature, timestampOverride) => {
  const raw = Buffer.from(JSON.stringify({
    type: "email.received",
    data: { email_id: emailId, from, to, subject: "Need help" },
  }));
  const id = `msg_${emailId}_${to.length}`;
  const timestamp = timestampOverride ?? String(Math.floor(Date.now() / 1000));
  const response = await fetch(`${appBase}/api/email/inbound`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": signature ?? `v1,${sign(id, timestamp, raw)}`,
    },
    body: raw,
  });
  return { status: response.status, body: await response.json() };
};

const run = async () => {
  appPort = await freePort();
  apiPort = await freePort();
  while (apiPort === appPort) apiPort = await freePort();
  appBase = `http://127.0.0.1:${appPort}`;
  apiBase = `http://127.0.0.1:${apiPort}`;

  let failAlias = "";
  const api = createServer(async (req, res) => {
    const url = new URL(req.url, "http://api");
    if (url.pathname === "/alert") {
      const payload = JSON.parse(await readBody(req));
      alertAttempts.push(payload);
      if (alertAttempts.length <= 2) return json(res, 502, { error: "alert unavailable" });
      alerts.push(payload);
      return json(res, 200, { ok: true });
    }
    if (req.method === "GET" && url.pathname === "/webhooks/wh_relay_test/events") {
      return json(res, 200, {
        data: [
          { id: "evt_1", type: "email.received", status: "success", created_at: "2026-11-25T10:00:00.000Z" },
          { id: "evt_2", type: "email.received", status: "failed", created_at: "2026-11-25T09:58:00.000Z" },
        ],
      });
    }
    if (req.method === "GET" && url.pathname.endsWith("/attachments")) {
      return json(res, 200, { object: "list", data: [] });
    }
    if (req.method === "GET" && url.pathname.startsWith("/emails/receiving/")) {
      return json(res, 200, {
        object: "email",
        from: "player@example.com",
        subject: "Need help",
        html: "<p>Hello</p>",
        text: "Hello",
        message_id: "<relay-test@example.com>",
      });
    }
    if (req.method === "POST" && url.pathname === "/emails") {
      const payload = JSON.parse(await readBody(req));
      if (failAlias && payload.headers?.["X-KOBA-Alias"] === failAlias) return json(res, 502, { error: "send failed" });
      sent.push({ ...payload, idempotencyKey: req.headers["idempotency-key"] ?? "" });
      return json(res, 200, { id: `sent-${sent.length}` });
    }
    return json(res, 404, { error: "not found" });
  });
  await new Promise((resolve) => api.listen(apiPort, "127.0.0.1", resolve));

  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) {
    cpSync(join(ROOT, file), join(temp, file));
  }
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");
  mkdirSync(join(temp, "data"), { recursive: true });

  try {
    await startApp();

    const badSignature = await deliver("email-relay-bad", ["creator@koba.games"], "player@example.com", "v1,not-a-signature");
    expect(badSignature.status === 400, "invalid Svix signature is rejected");

    const stale = await deliver("email-relay-stale", ["creator@koba.games"], "player@example.com", undefined, String(Math.floor(Date.now() / 1000) - 301));
    expect(stale.status === 400, "a signature outside the five-minute window is rejected");

    const loop = await deliver("email-relay-loop", ["creator@koba.games"], "staff@koba.games");
    expect(loop.body.forwarded === 0 && loop.body.ignored === 1, "mail from a koba.games sender is ignored");
    expect(sent.length === 0, "loop senders produce no outbound mail");

    const first = await deliver("email-relay-1", ["creator@koba.games", "partner@koba.games"]);
    expect(first.body.forwarded === 2, "creator@ and partner@ both forward separately");
    expect(sent.length === 2, "two aliases produce two sends");
    expect(sent.map((item) => item.subject).sort().join(" | ") === "Fwd: [creator] Need help | Fwd: [partner] Need help", "each forward is labelled with its alias");
    expect(sent.every((item) => item.to?.[0] === "biz@koba.games"), "both aliases route to the biz@ inbox");
    expect(sent.every((item) => item.headers?.["X-KOBA-Alias"]), "each forward carries X-KOBA-Alias");

    const partialReplay = await deliver("email-relay-1", ["creator@koba.games"]);
    expect(partialReplay.body.forwarded === 0 && partialReplay.body.ignored === 1, "dedupe is tracked per alias");
    expect(sent.length === 2, "a partial replay sends nothing");

    const replay = await deliver("email-relay-1", ["creator@koba.games", "partner@koba.games"]);
    expect(replay.body.forwarded === 0 && replay.body.ignored === 2, "a replayed webhook forwards nothing");
    expect(sent.length === 2, "a replayed webhook sends nothing");

    const creatorSend = sent.find((item) => item.headers?.["X-KOBA-Alias"] === "creator@koba.games");
    expect(creatorSend?.idempotencyKey === "email-relay-1:creator@koba.games", "forwards send a per-alias idempotency key");

    const spam = [];
    for (const id of ["email-relay-2", "email-relay-3", "email-relay-4"]) {
      spam.push(await deliver(id, ["creator@koba.games"], "spam@example.com"));
    }
    expect(spam.filter((item) => item.body.forwarded === 1).length === 2, "two messages from one sender are forwarded");
    expect(spam.some((item) => item.body.rateLimited === 1), "the third message from one sender is rate-limited");
    expect(sent.length === 4, "rate-limited mail is not sent");

    const replayAtLimit = await deliver("email-relay-2", ["creator@koba.games"], "spam@example.com");
    expect(replayAtLimit.body.forwarded === 0 && replayAtLimit.body.ignored === 1, "a retry at the sender limit is still deduped");
    expect(!replayAtLimit.body.rateLimited, "a duplicate retry does not create a false rate-limit result");
    expect(sent.length === 4, "a duplicate retry at the limit sends nothing");

    failAlias = "partner@koba.games";
    const failed = await deliver("email-relay-fail", ["creator@koba.games", "partner@koba.games"], "fail@example.com");
    expect(failed.status === 502, "a failed alias reports the failure");
    expect(sent.length === 5, "the other alias is still forwarded");
    const afterFailure = JSON.parse(readFileSync(join(temp, "data", "db.json"), "utf8"));
    expect(afterFailure.emailDeadLetters?.find((entry) => entry.emailId === "email-relay-fail")?.alias === "partner@koba.games", "the dead letter names only the failed alias");

    failAlias = "";
    const retried = await deliver("email-relay-fail", ["creator@koba.games", "partner@koba.games"], "fail@example.com");
    expect(retried.body.forwarded === 1 && retried.body.ignored === 1, "a retry forwards only the failed alias");
    expect(sent.length === 6, "the successful alias is not sent twice");
    await new Promise((resolve) => setTimeout(resolve, 200));
    const afterRetry = JSON.parse(readFileSync(join(temp, "data", "db.json"), "utf8"));
    expect(!afterRetry.emailDeadLetters?.some((entry) => entry.emailId === "email-relay-fail"), "a successful retry clears the dead letter");

    failAlias = "creator@koba.games";
    const firstAliasFailed = await deliver("email-relay-fail-first", ["creator@koba.games", "partner@koba.games"], "firstfail@example.com");
    expect(firstAliasFailed.status === 502, "a failing first alias is reported");
    expect(sent.length === 7 && sent.at(-1)?.headers?.["X-KOBA-Alias"] === "partner@koba.games", "later aliases are still forwarded when an earlier alias fails");
    const afterFirstAliasFailure = JSON.parse(readFileSync(join(temp, "data", "db.json"), "utf8"));
    expect(afterFirstAliasFailure.emailDeadLetters?.find((entry) => entry.emailId === "email-relay-fail-first")?.alias === "creator@koba.games", "only the failed first alias is queued");
    failAlias = "";
    const firstAliasRetry = await deliver("email-relay-fail-first", ["creator@koba.games", "partner@koba.games"], "firstfail@example.com");
    expect(firstAliasRetry.body.forwarded === 1 && firstAliasRetry.body.ignored === 1, "a replay forwards only the alias that failed");
    expect(sent.length === 8, "the alias forwarded before the failure is not sent twice");

    const bulkAliases = Array.from({ length: 11 }, (_, index) => `alias${index}@koba.games`);
    const bulk = await deliver("email-relay-bulk", bulkAliases, "bulk@example.com");
    expect(bulk.body.rejected === 1 && bulk.body.forwarded === 0, "an alias fan-out is rejected");
    expect(sent.length === 8, "an alias fan-out sends nothing");
    const afterBulk = JSON.parse(readFileSync(join(temp, "data", "db.json"), "utf8"));
    expect(afterBulk.emailDeadLetters?.find((entry) => entry.emailId === "email-relay-bulk")?.reason.includes("Too many recipient aliases"), "the fan-out is recorded as a dead letter");

    const moved = await fetch(`${appBase}/api/email/dead-letters`);
    expect(moved.status === 410, "the customer dashboard no longer serves undelivered email");
    const signedOut = await adminCall(appPort, "/api/admin/email/undelivered");
    expect(signedOut.status === 401, "the staff email view rejects signed-out reads");
    const staff = await adminSignIn(appPort, discord, { id: STAFF_DISCORD, name: "Relay Staff" });
    expect(staff.ok, `staff can sign in to the staff dashboard (${staff.error ?? "ok"})`);
    const cookie = staff.cookie;
    const staffRead = await adminCall(appPort, "/api/admin/email/undelivered", { cookie });
    const staffBody = staffRead.data;
    expect(staffRead.status === 200 && staffBody.deadLetters?.length === 2, "staff can read undelivered email");
    expect(staffBody.deadLetters?.some((entry) => entry.emailId === "email-relay-4" && entry.alias === "creator@koba.games"), "the dead letter retains the rate-limited alias");
    expect(staffBody.lastWebhookAt > 0, "staff see when the last inbound email arrived");
    const deliveryLog = await adminCall(appPort, "/api/admin/email/deliveries", { cookie });
    expect(deliveryLog.status === 200 && deliveryLog.data.failed === 1 && deliveryLog.data.events?.length === 2, "staff see Resend delivery failures");

    const exported = await adminCall(appPort, "/api/admin/email/undelivered.csv", { cookie });
    const csv = String(exported.data);
    expect(exported.status === 200 && String(exported.headers["content-type"]).includes("text/csv"), "staff can export undelivered email as CSV");
    expect(csv.includes("email-relay-bulk") && csv.includes("Too many recipient aliases"), "the export contains the stored failures");

    const bulkId = staffBody.deadLetters.find((entry) => entry.emailId === "email-relay-bulk")?.id;
    const noReason = await adminCall(appPort, `/api/admin/email/undelivered/${encodeURIComponent(bulkId)}`, { method: "DELETE", cookie, body: {} });
    expect(noReason.status === 400 && /reason/i.test(noReason.data?.error ?? ""), "deleting needs a reason");
    const deleted = await adminCall(appPort, `/api/admin/email/undelivered/${encodeURIComponent(bulkId)}`, { method: "DELETE", cookie, body: { reason: "spam fan-out" } });
    expect(deleted.status === 200, "staff can delete undelivered email");

    const rateLimitId = staffBody.deadLetters.find((entry) => entry.emailId === "email-relay-4")?.id;
    const staffRetry = await adminCall(appPort, `/api/admin/email/undelivered/${encodeURIComponent(rateLimitId)}/retry`, { method: "POST", cookie, body: { reason: "sender is legitimate" } });
    expect(staffRetry.status === 200 && staffRetry.data.forwarded === 1, "staff can retry undelivered email");
    expect(sent.length === 9, "the retried email is sent once");
    const afterActions = await adminCall(appPort, "/api/admin/email/undelivered", { cookie });
    expect(afterActions.data.deadLetters?.length === 0, "delete and successful retry clear the list");
    const audit = await adminCall(appPort, "/api/admin/audit?q=undelivered", { cookie });
    expect(audit.data.entries?.some((entry) => entry.action === "deleted undelivered email" && entry.reason === "spam fan-out"), "the delete is in the audit log with its reason");

    await new Promise((resolve) => setTimeout(resolve, 250));
    await stopApp();

    const db = JSON.parse(readFileSync(join(temp, "data", "db.json"), "utf8"));
    const emailLastWebhookAt = Number(db.emailLastWebhookAt) || 0;
    expect(emailLastWebhookAt > 0, "the dashboard records the last inbound webhook");
    expect((db.emailSenderHits?.["spam@example.com"] ?? []).length === 2, "sender hit windows are persisted");
    const keys = Object.keys(db.emailForwards ?? {}).filter((key) => key.startsWith("email-relay-1:"));
    expect(keys.length === 2, "dedupe stores one key per alias");
    expect(keys.some((key) => key.endsWith(":creator@koba.games")) && keys.some((key) => key.endsWith(":partner@koba.games")), "dedupe keys keep aliases distinct");
    expect((db.emailDeadLetters ?? []).length === 0, "dead-letter actions persist");
    expect(alerts.length === 3, "alerts are posted for the rate limit, failed alias and fan-out");
    expect(alertAttempts.length === 5, "failed alert deliveries are retried");
    const alertText = JSON.stringify(alerts[0] ?? {});
    expect(!alertText.includes("spam@example.com") && !alertText.includes("Need help"), "alerts omit sender and subject details");

    await startApp();
    const afterRestart = await deliver("email-relay-1", ["creator@koba.games", "partner@koba.games"]);
    expect(afterRestart.body.forwarded === 0 && afterRestart.body.ignored === 2, "persisted dedupe survives a restart");
    expect(sent.length === 9, "a restart does not resend the message");
    const afterRestartSpam = await deliver("email-relay-5", ["creator@koba.games"], "spam@example.com");
    expect(afterRestartSpam.body.rateLimited === 1, "persisted sender limits survive a restart");
    expect(sent.length === 9, "a persisted sender limit sends nothing");
  } finally {
    await stopApp();
    await new Promise((resolve) => api.close(resolve));
    await discord.close();
  }
};

try {
  await run();
  console.log(`Email relay test passed: ${checks} checks.`);
} catch (error) {
  console.error(`Email relay test failed: ${error instanceof Error ? error.message : error}`);
  if (logs) console.error(logs);
  process.exitCode = 1;
} finally {
  for (const running of children) {
    if (running.exitCode === null) running.kill("SIGKILL");
  }
  rmSync(temp, { recursive: true, force: true });
}
