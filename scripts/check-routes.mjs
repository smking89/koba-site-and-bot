#!/usr/bin/env node
// Smoke-check the public route map against a running KOBA instance.
// Usage: KOBA_BASE_URL=https://koba.games npm run routes:check
const base = (process.env.KOBA_BASE_URL || `http://127.0.0.1:${process.env.KOBA_PORT || "8787"}`).replace(/\/+$/, "");
const checks = [
  { path: "/", status: 200, text: ["One dashboard for your whole server.", "84/100", "215", "Pick the size that fits your community.", "support@koba.games", "role=business&amp;plan=pro", "KOBA-PLR-7K2M9Q4X"] },
  { path: "/assets/social/playstation.svg", status: 200, type: "image/svg+xml" },
  { path: "/assets/social/xbox.svg", status: 200, type: "image/svg+xml" },
  { path: "/assets/social/discord.svg", status: 200, type: "image/svg+xml" },
  { path: "/app/", status: 200, text: ["KOBA"] },
  { path: "/kit-builder", status: 200, text: ["Kit"] },
  { path: "/kit-management", status: 200, text: ["Kit"] },
  { path: "/parser-generator", status: 200, text: ["Parser"] },
  { path: "/rce-rgb-text", status: 200, text: ["RGB"] },
  { path: "/rce-random-seed-generator", status: 200, text: ["Seed"] },
  { path: "/rce-terrain-editor", status: 200, text: ["Terrain"] },
  { path: "/colour-picker", status: 200, text: ["Colour"] },
  { path: "/server-reference", status: 200, text: ["Server"] },
  { path: "/skins", status: 200, text: ["Skin"] },
  { path: "/coc", status: 200, text: ["Code of Conduct"] },
  { path: "/landing.html", status: [301, 302], location: "/" },
  { path: "/me", status: [301, 302], location: "/app/#/player" },
  { path: "/store", status: [301, 302], location: "/app/#/store" },
  { path: "/servers", status: [301, 302], location: "/app/#/server" },
  { path: "/styles.css", status: 200, type: "text/css" },
  { path: "/landing.css", status: 200, type: "text/css" },
  { path: "/js/app.js", status: 200, type: "javascript" },
  { path: "/api/health", status: 200, json: (body) => body.ok === true && Number.isFinite(body.players) },
  {
    path: "/api/auth/session",
    status: 200,
    json: (body) => body.ok === true && "session" in body && typeof body.providers?.discord === "boolean",
  },
  { path: "/api/state", status: 401, json: (body) => body.ok === false },
  // 401 when BOT_API_SECRET is set, 503 when it is not; 404 means the route is missing.
  { path: "/api/internal/blacklist", status: [401, 503], json: (body) => body.ok === false },
  { path: "/api/owner/blacklist", status: 410, json: (body) => body.ok === false && body.moved === true },
  { path: "/api/admin/me", status: 404, json: (body) => body.ok === false },
  { path: "/server.html", status: 404 },
  { path: "/definitely-not-a-koba-route", status: 404 },
];

const failures = [];
let passed = 0;

for (const check of checks) {
  const url = `${base}${check.path}`;
  let response;
  try {
    response = await fetch(url, { redirect: "manual", headers: { "user-agent": "KOBA route check" } });
  } catch (error) {
    failures.push(`${check.path}: request failed — ${error.message}`);
    continue;
  }

  const expected = Array.isArray(check.status) ? check.status : [check.status];
  if (!expected.includes(response.status)) {
    failures.push(`${check.path}: expected ${expected.join("/")} but received ${response.status}`);
    continue;
  }

  if (check.location) {
    const location = response.headers.get("location") || "";
    if (!location.endsWith(check.location)) {
      failures.push(`${check.path}: expected Location ending ${check.location}, received ${location || "(none)"}`);
      continue;
    }
  }

  if (check.type) {
    const type = response.headers.get("content-type") || "";
    if (!type.toLowerCase().includes(check.type)) {
      failures.push(`${check.path}: expected ${check.type}, received ${type || "(none)"}`);
      continue;
    }
  }

  if (check.json) {
    let body;
    try {
      body = await response.json();
    } catch {
      failures.push(`${check.path}: response was not JSON`);
      continue;
    }
    if (!check.json(body)) {
      failures.push(`${check.path}: JSON payload did not match the expected shape`);
      continue;
    }
  }

  if (check.text) {
    const html = await response.text();
    for (const marker of check.text) {
      if (!html.includes(marker)) {
        failures.push(`${check.path}: missing marker ${JSON.stringify(marker)}`);
        break;
      }
    }
    if (failures.some((failure) => failure.startsWith(`${check.path}:`))) continue;
  }

  passed += 1;
  console.log(`ok   ${check.path} → ${response.status}`);
}

if (failures.length) {
  console.error(`\n${failures.length} route check${failures.length === 1 ? "" : "s"} failed:`);
  for (const failure of failures) console.error(`fail ${failure}`);
  process.exit(1);
}

console.log(`\nAll ${passed} route checks passed against ${base}.`);
