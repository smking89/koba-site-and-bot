#!/usr/bin/env node
/**
 * End-to-end entity flow test for CI: starts a throwaway dashboard and a fake
 * KOBAbot bridge, then drives the real /api/action routes as an owner and a
 * player. It covers:
 *
 *   - delete delivery: entity.delete reaches the bridge before a row is removed
 *   - failed delivery: the row stays live and the action reports the failure
 *   - concurrent deletes: one reservation, one bridge command
 *   - partial delivery: accepted rows are hidden, the failed tail stays live
 *   - cleanup: only entity.delete commands are sent, live rows only
 *   - presets: new presets import once, duplicates and round-trips add nothing
 *   - permissions: signed-out writes are 401, player writes are 403
 *
 * It copies server.ts/seed.ts into a temp directory and never touches
 * data/db.json or a running dashboard:
 *
 *   npm run flows:check
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const GUILD = "1284221931473768450";
const OWNER_DISCORD = "111111111111111111";
const SECRET = "flow-test-bridge-secret-0123456789";
const appPort = 9300 + Math.floor(Math.random() * 400);
const appBase = `http://127.0.0.1:${appPort}`;
const temp = mkdtempSync(join(tmpdir(), "koba-flows-"));
const children = [];
const commands = [];
let bridgeDown = false;
let bridgeDelayMs = 0;
let failOnCommand = "";
const planCalls = [];
let checks = 0;
const failures = [];

const expect = (condition, message) => {
  checks += 1;
  if (condition) {
    console.log(`PASS ${message}`);
    return true;
  }
  console.log(`FAIL ${message}`);
  failures.push(message);
  return false;
};

function start(command, args, options = {}) {
  const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options });
  child.stdout.on("data", (chunk) => process.stdout.write(`  ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
  children.push(child);
  return child;
}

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

async function call(path, { method = "GET", body, cookie } = {}) {
  const res = await fetch(`${appBase}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ ok: false, error: "non-JSON response" }));
  return { status: res.status, data, setCookie: res.headers.get("set-cookie") || "" };
}

async function register(accountType) {
  const email = `flow-${accountType}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`;
  const res = await call("/api/auth/register", {
    method: "POST",
    body: { email, password: "flow-test-password-123", accountType, timezone: "UTC" },
  });
  const cookie = res.setCookie.split(";")[0];
  return { res, cookie, email };
}

function action(payload, cookie) {
  return call("/api/action", { method: "POST", body: payload, cookie });
}

async function waitForState(cookie, predicate, timeoutMs = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const state = await call("/api/state", { cookie });
    if (predicate(state.data)) return state;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

const bridge = createServer((req, res) => {
  const url = new URL(req.url, "http://bridge");
  const send = (status, payload) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(payload));
  };
  if (req.headers.authorization !== `Bearer ${SECRET}`) return send(401, { ok: false, error: "Unauthorized." });
  if (req.headers["x-flow-down"] || bridgeDown) {
    req.socket.destroy();
    return;
  }
  if (url.pathname === "/v1/health") {
    return send(200, { ok: true, status: "ok", discordReady: true, guilds: 1, uptimeSec: 60, ping: 20 });
  }
  const guildRoute = /^\/v1\/guilds\/(\d+)$/.exec(url.pathname);
  if (guildRoute && req.method === "GET") {
    return send(200, { ok: true, id: guildRoute[1], name: "Flow Test", members: 1 });
  }
  // Only the linked test owner manages the server.
  const accessRoute = /^\/v1\/guilds\/(\d+)\/access\/(\d+)$/.exec(url.pathname);
  if (accessRoute && req.method === "GET") {
    return send(200, { ok: true, member: true, owner: false, canManage: accessRoute[1] === GUILD && accessRoute[2] === OWNER_DISCORD });
  }
  // Plan routes record who the bot was told is acting, so the actor checks below can see it.
  if (/^\/v1\/guilds\/\d+\/plan(\/|$)/.test(url.pathname)) {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = null;
      }
      planCalls.push({ method: req.method, actor: url.searchParams.get("actor"), actorId: body?.actorId ?? null });
      send(200, { ok: true });
    });
    return;
  }
  const consoleRoute = /^\/v1\/guilds\/(\d+)\/console$/.exec(url.pathname);
  if (consoleRoute && req.method === "POST") {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      let body = {};
      try {
        body = JSON.parse(raw || "{}");
      } catch {
        return send(400, { ok: false, error: "bad json" });
      }
      const command = String(body.command ?? "");
      if (!command) return send(400, { ok: false, error: "Missing command." });
      if (failOnCommand && command === failOnCommand) return send(503, { ok: false, error: "forced flow-test failure" });
      commands.push({ guildId: consoleRoute[1], command });
      if (bridgeDelayMs) {
        setTimeout(() => send(200, { ok: true, ran: command }), bridgeDelayMs);
        return;
      }
      return send(200, { ok: true, ran: command });
    });
    return;
  }
  return send(404, { ok: false, error: "Not found." });
});

try {
  mkdirSync(join(temp, "data"), { recursive: true });
  for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) cpSync(join(ROOT, file), join(temp, file));
  symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");

  await new Promise((resolve) => bridge.listen(0, "127.0.0.1", resolve));
  const bridgePort = bridge.address().port;
  const bridgeBase = `http://127.0.0.1:${bridgePort}`;

  const startApp = async () => {
    const child = start(process.execPath, ["--experimental-strip-types", "server.ts"], {
      cwd: temp,
      env: {
        ...process.env,
        PORT: String(appPort),
        HOST: "127.0.0.1",
        BRIDGE_SECRET: SECRET,
        KOBABOT_BRIDGE_URL: bridgeBase,
        KOBABOT_GUILD_ID: GUILD,
        KOBA_DELETE_RETRY_BATCH: "2",
        APP_ORIGIN: appBase,
      },
    });
    await waitFor(`${appBase}/api/health`);
    return child;
  };
  const app = await startApp();
  console.log(`Flow test app on ${appBase}, fake bridge on ${bridgeBase}\n`);

  const owner = await register("business");
  expect(owner.res.status === 200 && owner.res.data.ok, "owner business account registers");
  expect(owner.res.data.session?.role === "owner", "business session is owner");

  // Without a linked Discord the account cannot prove it manages the server.
  const unlinked = await action({ type: "entitySpawnedDelete", spawnId: "en1" }, owner.cookie);
  expect(unlinked.data.ok === false && commands.length === 0, "an account without Discord cannot send game commands");
  app.kill("SIGTERM");
  await once(app, "exit");
  const dbFile = join(temp, "data", "db.json");
  const saved = JSON.parse(readFileSync(dbFile, "utf8"));
  saved.accounts.find((entry) => entry.email === owner.email).discordId = OWNER_DISCORD;
  writeFileSync(dbFile, JSON.stringify(saved, null, 2));
  await startApp();
  const relogin = await call("/api/auth/login", { method: "POST", body: { email: owner.email, password: "flow-test-password-123" } });
  owner.cookie = relogin.setCookie.split(";")[0];
  expect(relogin.status === 200, "owner signs in with Discord linked");

  const signedOut = await action({ type: "entityCleanup" });
  expect(signedOut.status === 401, "signed-out action is 401");

  const initial = await call("/api/state", { cookie: owner.cookie });
  expect(initial.status === 200, "owner reads state");
  const en1 = initial.data.entities?.spawned?.find((row) => row.id === "en1");
  const en2 = initial.data.entities?.spawned?.find((row) => row.id === "en2");
  expect(en1?.status === "live" && en2?.status === "live", "seed has two live spawns to delete");

  // ── delete delivery ──────────────────────────────────────────────────────
  let before = commands.length;
  const deleted = await action({ type: "entitySpawnedDelete", spawnId: "en1" }, owner.cookie);
  expect(deleted.data.ok === true, "owner delete succeeds");
  expect(deleted.data.bridge?.sent === true, "delete reports confirmed bridge delivery");
  const deleteCommands = commands.slice(before).map((entry) => entry.command);
  expect(deleteCommands.length === 1 && deleteCommands[0] === 'entity.delete "eid1"', "bridge received entity.delete for the tracked id");
  expect(deleted.data.state?.entities?.spawned?.find((row) => row.id === "en1")?.status === "removed", "delivered delete marks the row removed");

  const again = await action({ type: "entitySpawnedDelete", spawnId: "en1" }, owner.cookie);
  expect(again.data.ok === false && /already removed/i.test(again.data.message), "double delete is refused");

  // ── cleanup sends only entity.delete for live rows ───────────────────────
  before = commands.length;
  const cleanup = await action({ type: "entityCleanup" }, owner.cookie);
  expect(cleanup.data.ok === true && /1 spawned entity removed/i.test(cleanup.data.message), `cleanup removes only the remaining live spawn (${cleanup.data.message})`);
  const cleanupCommands = commands.slice(before).map((entry) => entry.command);
  expect(cleanupCommands.length === 1 && cleanupCommands[0] === 'entity.delete "eid2"', "cleanup sent exactly one delete for eid2");
  expect(cleanupCommands.every((command) => command.startsWith("entity.delete ")), "cleanup sent no other console commands");

  // ── failed delivery keeps the entity tracked ─────────────────────────────
  before = commands.length;
  const spawned = await action({ type: "entitySpawn", playerId: "p1", entity: "Medium Palm Tree", location: "G9 · Dome", confirm: true }, owner.cookie);
  expect(spawned.data.ok === true && spawned.data.bridge?.sent === true, "owner spawn delivers through the bridge");
  const fresh = spawned.data.state?.entities?.spawned?.find((row) => row.status === "live" && /^eid-/.test(row.entityId));
  expect(Boolean(fresh), "spawn created a tracked live row");

  bridgeDown = true;
  const failed = await action({ type: "entitySpawnedDelete", spawnId: fresh.id }, owner.cookie);
  expect(failed.data.ok === false, "delete with an unreachable bridge fails");
  expect(/not delivered/i.test(failed.data.message) && /still tracked as live/i.test(failed.data.message), `failure explains the entity is still live (${failed.data.message})`);
  const afterFailure = await call("/api/state", { cookie: owner.cookie });
  expect(afterFailure.data.entities?.spawned?.find((row) => row.id === fresh.id)?.status === "live", "failed delete leaves the row live");

  bridgeDown = false;
  const retried = await action({ type: "entitySpawnedDelete", spawnId: fresh.id }, owner.cookie);
  expect(retried.data.ok === true && retried.data.bridge?.sent === true, "delete retries once the bridge is reachable");
  expect(retried.data.state?.entities?.spawned?.find((row) => row.id === fresh.id)?.status === "removed", "successful retry marks the row removed");

  // ── simultaneous deletes: one reservation, one bridge command ────────────
  bridgeDelayMs = 200;
  const racedSpawn = await action({ type: "entitySpawn", playerId: "p1", entity: "Medium Palm Tree", location: "G9 · Dome", confirm: true }, owner.cookie);
  const raced = racedSpawn.data.state?.entities?.spawned?.find((row) => row.status === "live");
  expect(Boolean(raced), "spawn created a row for the concurrency check");
  before = commands.length;
  // Start the first delete, then click again while its bridge call is in flight.
  const firstClick = action({ type: "entitySpawnedDelete", spawnId: raced.id }, owner.cookie);
  await new Promise((resolve) => setTimeout(resolve, 50));
  const secondClick = action({ type: "entitySpawnedDelete", spawnId: raced.id }, owner.cookie);
  const [firstClickResult, secondClickResult] = await Promise.all([firstClick, secondClick]);
  const accepted = [firstClickResult, secondClickResult].filter((res) => res.data.ok === true);
  const refused = [firstClickResult, secondClickResult].filter((res) => res.data.ok === false);
  expect(accepted.length === 1 && refused.length === 1, "only one of two simultaneous deletes is accepted");
  expect(/already in progress/i.test(refused[0]?.data.message ?? ""), "the overlapping click is told the delete is already in progress");
  expect(commands.slice(before).filter((entry) => entry.command.startsWith("entity.delete ")).length === 1, "two clicks send one entity.delete");
  bridgeDelayMs = 0;

  // ── partial delivery: delivered rows are hidden, failed rows stay live ───
  await action({ type: "entitySpawn", playerId: "p1", entity: "Medium Palm Tree", location: "G9 · Dome", confirm: true }, owner.cookie);
  await action({ type: "entitySpawn", playerId: "p1", entity: "Medium Palm Tree", location: "G9 · Dome", confirm: true }, owner.cookie);
  const liveRows = (await call("/api/state", { cookie: owner.cookie })).data.entities.spawned.filter((row) => row.status === "live");
  expect(liveRows.length === 2, `two live spawns for the partial test (${liveRows.length})`);
  failOnCommand = `entity.delete "${liveRows[1].entityId}"`;
  const partial = await action({ type: "entityCleanup" }, owner.cookie);
  expect(partial.data.ok === false, "partial cleanup reports failure");
  expect(/1 of 2 deletes delivered/i.test(partial.data.message), `partial cleanup reports the split (${partial.data.message})`);
  expect(partial.data.bridge?.count === 1 && partial.data.bridge?.total === 2, "bridge result counts one delivered of two");
  expect(partial.data.bridge?.results?.filter((entry) => entry.sent === false).length === 1, "bridge result marks the undelivered command");
  const afterPartial = await call("/api/state", { cookie: owner.cookie });
  expect(afterPartial.data.entities.spawned.find((row) => row.id === liveRows[0].id)?.status === "removed", "delivered row is marked removed");
  expect(afterPartial.data.entities.spawned.find((row) => row.id === liveRows[1].id)?.status === "live", "undelivered row stays live");
  failOnCommand = "";
  const finished = await action({ type: "entityCleanup" }, owner.cookie);
  expect(finished.data.ok === true, "retry finishes the remaining delete");
  const afterFinish = await call("/api/state", { cookie: owner.cookie });
  expect(afterFinish.data.entities.spawned.every((row) => row.status === "removed"), "no live rows remain after the retry");

  // ── failed deletes persist as pending and can be retried ─────────────────
  bridgeDown = true;
  const retrySpawn = await action({ type: "entitySpawn", playerId: "p1", entity: "Medium Palm Tree", location: "G9 · Dome", confirm: true }, owner.cookie);
  const retryRow = retrySpawn.data.state?.entities?.spawned?.find((row) => row.status === "live");
  expect(Boolean(retryRow), "spawn created a row for the retry check");
  const failedPending = await action({ type: "entitySpawnedDelete", spawnId: retryRow.id }, owner.cookie);
  expect(failedPending.data.ok === false, "delete fails while the bridge is down");
  const pendingState = await call("/api/state", { cookie: owner.cookie });
  const pendingRow = pendingState.data.entities.spawned.find((row) => row.id === retryRow.id);
  expect(pendingRow?.status === "live" && pendingRow?.deletePending === true, "failed delete is persisted as pending");
  expect(pendingRow?.deleteManualAttempts === 1 && !pendingRow?.deleteAutoAttempts, "pending delete records a manual attempt");
  bridgeDown = false;
  const retriedPending = await action({ type: "entityDeleteRetry", spawnId: retryRow.id }, owner.cookie);
  expect(retriedPending.data.ok === true, "manual retry delivers the pending delete");
  const retriedState = await call("/api/state", { cookie: owner.cookie });
  const retriedRow = retriedState.data.entities.spawned.find((row) => row.id === retryRow.id);
  expect(retriedRow?.status === "removed", "retried delete marks the row removed");
  expect(!retriedRow?.deletePending && !retriedRow?.deleteManualAttempts && !retriedRow?.deleteAutoAttempts, "retry clears the pending flags");

  // ── batch cap and recovery-triggered retry ───────────────────────────────
  bridgeDown = true;
  for (let index = 0; index < 3; index += 1) {
    await action({ type: "entitySpawn", playerId: "p1", entity: "Medium Palm Tree", location: "G9 · Dome", confirm: true }, owner.cookie);
  }
  const batchState = await call("/api/state", { cookie: owner.cookie });
  const batchRows = batchState.data.entities.spawned.filter((row) => row.status === "live");
  expect(batchRows.length === 3, `three live rows for the batch cap (${batchRows.length})`);
  for (const row of batchRows) {
    const failedBatchDelete = await action({ type: "entitySpawnedDelete", spawnId: row.id }, owner.cookie);
    expect(failedBatchDelete.data.ok === false, `delete pending for ${row.entityId}`);
  }
  bridgeDown = false;
  const firstBatch = await action({ type: "entityDeleteRetry" }, owner.cookie);
  expect(firstBatch.data.ok === true, "the capped retry batch succeeds for the rows it handles");
  expect(/2 pending deletes delivered/i.test(firstBatch.data.message) && /1 more waiting/i.test(firstBatch.data.message), `capped batch reports the remainder (${firstBatch.data.message})`);
  const afterBatch = await call("/api/state", { cookie: owner.cookie });
  const stillPending = afterBatch.data.entities.spawned.filter((row) => row.status === "live" && row.deletePending);
  expect(stillPending.length === 1, "the batch limit leaves the rest pending");

  const status = await call("/api/bot/status", { cookie: owner.cookie });
  expect(status.data.ok === true && status.data.pendingDeletes === 1, "owner status reports the pending-delete badge");
  const recovered = await waitForState(owner.cookie, (data) => data.entities.spawned.find((row) => row.id === stillPending[0].id)?.status === "removed");
  expect(Boolean(recovered), "a healthy status poll retries the pending delete");

  // ── the bridge always acts as the signed-in owner ────────────────────────
  const VICTIM = "999999999999999990";
  const spoofPost = await call(`/api/bot/guilds/${GUILD}/plan/attach?actor=${VICTIM}&actorId=${VICTIM}`, { method: "POST", cookie: owner.cookie, body: { actorId: VICTIM } });
  const postCall = planCalls.at(-1);
  expect(spoofPost.data.ok === true && postCall?.method === "POST", "owner plan change reaches the bot");
  expect(postCall?.actorId === OWNER_DISCORD && postCall?.actor === OWNER_DISCORD, `a change names the signed-in owner, not the one in the request (${JSON.stringify(postCall)})`);
  await call(`/api/bot/guilds/${GUILD}/plan/detach?actor=${VICTIM}`, { method: "POST", cookie: owner.cookie });
  expect(planCalls.at(-1)?.actorId === OWNER_DISCORD && planCalls.at(-1)?.actor === OWNER_DISCORD, "a change without a body still names the signed-in owner");
  await call(`/api/bot/guilds/${GUILD}/plan?actor=${VICTIM}`, { cookie: owner.cookie });
  expect(planCalls.at(-1)?.method === "GET" && planCalls.at(-1)?.actor === OWNER_DISCORD, "reading seats shows the signed-in owner's seats");

  // ── presets: dedupe and round-trip ───────────────────────────────────────
  const stamp = Date.now().toString(36);
  const preset = {
    version: 1,
    respawnGroups: [{ name: `CI group ${stamp}`, entity: "Medium Palm Tree", player: "VexedRaccoon", location: "G9 · Dome", intervalMin: 60 }],
    locations: [{ name: `CI spot ${stamp}`, player: "VexedRaccoon", grid: "G9 · Dome", x: 0, y: 0, z: 0 }],
    builds: [{ kind: "nodeSign", player: "CI Tester", grid: "G9 · Dome", line1: `CI ${stamp}`, line2: "keep", material: "Stone" }],
  };
  const firstImport = await call("/api/entities/import", { method: "POST", body: preset, cookie: owner.cookie });
  expect(firstImport.data.imported?.builds === 1 && firstImport.data.imported?.respawnGroups === 1 && firstImport.data.imported?.locations === 1, "new preset imports once");
  const secondImport = await call("/api/entities/import", { method: "POST", body: preset, cookie: owner.cookie });
  expect(secondImport.data.imported?.builds === 0 && secondImport.data.imported?.respawnGroups === 0 && secondImport.data.imported?.locations === 0, "re-importing the same preset adds nothing");

  const exported = await call("/api/entities/export", { cookie: owner.cookie });
  expect(exported.status === 200 && Array.isArray(exported.data.builds) && exported.data.builds.length >= 3, "export returns every saved build once");
  const roundTrip = await call("/api/entities/import", { method: "POST", body: exported.data, cookie: owner.cookie });
  expect(roundTrip.data.imported?.builds === 0 && roundTrip.data.imported?.respawnGroups === 0 && roundTrip.data.imported?.locations === 0, "export -> import round-trip adds no duplicates");

  // ── player permissions ───────────────────────────────────────────────────
  const player = await register("player");
  expect(player.res.data.session?.role === "player", "player account registers");
  const denied = await action({ type: "entityCleanup" }, player.cookie);
  expect(denied.status === 403, "player cannot delete spawned entities");
  const deniedRetry = await action({ type: "entityDeleteRetry" }, player.cookie);
  expect(deniedRetry.status === 403, "player cannot retry pending deletes");

  console.log(`\n${failures.length ? `Flow test failed: ${failures.length} of ${checks} checks.` : `Flow test passed: ${checks} checks.`}`);
  process.exitCode = failures.length ? 1 : 0;
} catch (error) {
  console.error(`Flow test crashed: ${error instanceof Error ? error.stack || error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      /* already gone */
    }
  }
  bridge.close();
  bridge.closeAllConnections?.();
  rmSync(temp, { recursive: true, force: true });
}
