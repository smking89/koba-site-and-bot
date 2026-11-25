#!/usr/bin/env node
// Live smoke test for a deployed KOBA dashboard. Checks the public pages, the
// health endpoint and that signed-out API calls are refused. Optionally signs in
// with KOBA_SMOKE_EMAIL / KOBA_SMOKE_PASSWORD to verify a session works.
//
//   npm run smoke:live
//   npm run smoke:live -- --url https://koba.games
//   KOBA_SMOKE_EMAIL=owner@example.com KOBA_SMOKE_PASSWORD=… npm run smoke:live
const args = process.argv.slice(2);
const value = (flag, fallback) => {
  const index = args.indexOf(flag);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const base = value("--url", process.env.KOBA_LIVE_URL || "https://koba.games").replace(/\/+$/, "");
const timeoutMs = Number(value("--timeout", "10000")) || 10000;
const email = process.env.KOBA_SMOKE_EMAIL || "";
const password = process.env.KOBA_SMOKE_PASSWORD || "";
const failures = [];

async function get(path, { cookie, method = "GET", body } = {}) {
  try {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: response.status, headers: response.headers, text, json };
  } catch (error) {
    return { status: 0, headers: new Headers(), text: "", json: null, error: error?.name === "TimeoutError" ? `timed out after ${timeoutMs}ms` : error?.message ?? String(error) };
  }
}

function check(name, condition, detail) {
  if (condition) {
    console.log(`PASS ${name}${detail ? ` (${detail})` : ""}`);
    return true;
  }
  console.log(`FAIL ${name}${detail ? ` (${detail})` : ""}`);
  failures.push(name);
  return false;
}

console.log(`Live smoke: ${base}\n`);

const health = await get("/api/health");
check("health endpoint", health.status === 200 && health.json?.ok === true, health.status ? `HTTP ${health.status}` : health.error);
if (health.status === 404) {
  console.log("  → /api/health is missing: this origin is probably still serving static hosting, not the KOBA app.");
}
if (health.status === 200) {
  check("health is JSON", (health.headers.get("content-type") || "").includes("application/json"), health.headers.get("content-type") || "no content-type");
}

const landing = await get("/");
check("landing page", landing.status === 200 && /KOBA/i.test(landing.text), landing.status ? `HTTP ${landing.status}, ${landing.text.length} bytes` : landing.error);

// Marker checks catch a static host that answers every path with the landing page.
const pages = [
  ["/app", 'id="app"'],
  ["/kit-builder", "kit-builder.js"],
  ["/skins", "skins.js"],
  ["/server-reference", "server-reference.js"],
];
for (const [path, marker] of pages) {
  const page = await get(path);
  check(`page ${path}`, page.status === 200 && page.text.includes(marker), page.status ? `HTTP ${page.status}${page.text.includes(marker) ? "" : ", wrong content"}` : page.error);
}

for (const path of ["/api/state", "/api/entities/export", "/api/bot/status"]) {
  const api = await get(path);
  check(`signed-out ${path}`, api.status === 401, api.status ? `HTTP ${api.status}` : api.error);
}

const robots = await get("/definitely-not-a-koba-route");
check("unknown route is 404", robots.status === 404, robots.status ? `HTTP ${robots.status}` : robots.error);

let cookie = "";
if (email && password) {
  const login = await get("/api/auth/login", { method: "POST", body: { email, password } });
  const setCookie = login.headers.get("set-cookie") || "";
  cookie = setCookie.split(";")[0];
  check("sign-in", login.status === 200 && login.json?.ok === true, login.status ? `HTTP ${login.status}` : login.error);
  if (cookie) {
    if (base.startsWith("https://")) check("session cookie is Secure", /;\s*secure/i.test(setCookie), "set-cookie");
    check("session cookie is HttpOnly", /;\s*httponly/i.test(setCookie), "set-cookie");
    const state = await get("/api/state", { cookie });
    check("signed-in state", state.status === 200 && state.json?.ok !== false, state.status ? `HTTP ${state.status}` : state.error);
  }
} else {
  console.log("SKIP sign-in (set KOBA_SMOKE_EMAIL and KOBA_SMOKE_PASSWORD to test it)");
}

console.log(`\n${failures.length ? `Live smoke failed: ${failures.length} check(s).` : "Live smoke passed."}`);
process.exit(failures.length ? 1 : 0);
