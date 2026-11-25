#!/usr/bin/env node
// KOBAbot health check: validates the Discord token, reports the bot identity and
// guild count, and probes the local bridge. Values from the env file are never
// printed, only the result.
//
//   npm run bot:health
//   node scripts/bot-health.mjs --env /home/haygnky/kobabot/.env --json
//   node scripts/bot-health.mjs --bridge http://127.0.0.1:8791 --require-bridge
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const value = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const envPath = resolve(value("--env", process.env.KOBABOT_ENV || "kobabot/.env"));
const bridgeUrl = value("--bridge", process.env.KOBABOT_BRIDGE_URL || "http://127.0.0.1:8791").replace(/\/+$/, "");
const asJson = has("--json");
const requireBridge = has("--require-bridge");
const timeoutMs = Number(value("--timeout", "8000")) || 8000;
const failures = [];

function parseEnv(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let raw = match[2].trim();
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) raw = raw.slice(1, -1);
    out[match[1]] = raw;
  }
  return out;
}

async function request(url, options = {}) {
  try {
    const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
    const text = await response.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    return { status: response.status, body, text };
  } catch (error) {
    return { status: 0, body: null, text: "", error: error?.name === "TimeoutError" ? `timed out after ${timeoutMs}ms` : error?.message ?? String(error) };
  }
}

const env = parseEnv(envPath);
const report = {
  envFile: envPath,
  envFound: existsSync(envPath),
  token: { present: Boolean(env.DISCORD_TOKEN), valid: false, identity: null },
  gateway: null,
  bridge: null,
};

if (!report.envFound) failures.push(`Env file not found: ${envPath}`);
if (!env.DISCORD_TOKEN) failures.push("DISCORD_TOKEN is not set in the env file.");

if (env.DISCORD_TOKEN) {
  const me = await request("https://discord.com/api/v10/users/@me", {
    headers: { authorization: `Bot ${env.DISCORD_TOKEN}` },
  });
  if (me.status === 200 && me.body?.id) {
    report.token.valid = true;
    report.token.identity = {
      id: me.body.id,
      username: me.body.username,
      globalName: me.body.global_name ?? null,
      bot: Boolean(me.body.bot),
    };
    const gateway = await request("https://discord.com/api/v10/gateway/bot", {
      headers: { authorization: `Bot ${env.DISCORD_TOKEN}` },
    });
    if (gateway.status === 200) {
      report.gateway = { url: gateway.body?.url ?? null, shards: gateway.body?.shards ?? null, sessionStartLimit: gateway.body?.session_start_limit?.remaining ?? null };
    } else {
      failures.push(`Gateway lookup failed (${gateway.status}).`);
    }
  } else if (me.status === 401 || me.status === 403) {
    failures.push("Discord rejected the token (401). Issue a new bot token in the Discord Developer Portal and update DISCORD_TOKEN.");
  } else {
    failures.push(`Discord token check failed (${me.status || me.error}).`);
  }
}

if (env.BRIDGE_SECRET) {
  const bridge = await request(`${bridgeUrl}/v1/health`, {
    headers: { authorization: `Bearer ${env.BRIDGE_SECRET}` },
  });
  if (bridge.status === 200 && bridge.body?.ok) {
    report.bridge = {
      url: bridgeUrl,
      status: bridge.body.status ?? "ok",
      discordReady: Boolean(bridge.body.discordReady),
      guilds: Number(bridge.body.guilds ?? 0),
      ping: bridge.body.ping ?? null,
      uptimeSec: Number(bridge.body.uptimeSec ?? 0),
      memoryMb: Number(bridge.body.memoryMb ?? 0),
      catalog: Boolean(bridge.body.catalog),
    };
    if (!report.bridge.discordReady) failures.push("Bridge is up but Discord is not ready.");
  } else {
    report.bridge = { url: bridgeUrl, error: bridge.status === 0 ? bridge.error : `HTTP ${bridge.status}` };
    if (requireBridge) failures.push(`Bridge health check failed at ${bridgeUrl} (${report.bridge.error}).`);
  }
} else if (requireBridge) {
  failures.push("BRIDGE_SECRET is not set, so the bridge cannot be checked.");
}

report.ok = failures.length === 0;

if (asJson) {
  console.log(JSON.stringify({ ...report, failures }, null, 2));
} else {
  console.log(`KOBAbot health — ${report.envFound ? envPath : "env file missing"}`);
  if (report.token.valid) {
    const who = report.token.identity;
    console.log(`  Discord token: valid${who ? ` (${who.globalName ?? who.username}, id ${who.id})` : ""}`);
    if (report.gateway) console.log(`  Gateway: ${report.gateway.url} · shards ${report.gateway.shards}`);
  } else {
    console.log("  Discord token: invalid or missing");
  }
  if (report.bridge) {
    if (report.bridge.error) console.log(`  Bridge: unreachable (${report.bridge.error})`);
    else
      console.log(
        `  Bridge: ${report.bridge.status} · discord ${report.bridge.discordReady ? "ready" : "not ready"} · ${report.bridge.guilds} guilds · up ${report.bridge.uptimeSec}s · ${report.bridge.memoryMb} MB${report.bridge.catalog ? " · plugin catalog" : ""}`,
      );
  } else {
    console.log("  Bridge: not checked (no BRIDGE_SECRET)");
  }
  if (failures.length) {
    console.log("\nFailures:");
    for (const failure of failures) console.log(`  - ${failure}`);
  } else {
    console.log("\nKOBAbot health OK.");
  }
}

process.exit(report.ok ? 0 : 1);
