import http from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

const USER = process.env.TUNNEL_USER || "";
const PASS = process.env.TUNNEL_PASS || "";
const listenHost = process.env.KOBA_PROXY_HOST || "127.0.0.1";
const listenPort = Number(process.env.KOBA_PROXY_PORT || 8788);
const upstreamUrl = new URL(process.env.KOBA_APP_URL || `http://127.0.0.1:${process.env.KOBA_PORT || "8787"}`);

if (!USER || !PASS) {
  console.error("TUNNEL_USER and TUNNEL_PASS are required");
  process.exit(1);
}

function positiveInt(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

const AUTH_MAX_FAILURES = positiveInt("KOBA_AUTH_MAX_FAILURES", 10);
const AUTH_WINDOW_MS = positiveInt("KOBA_AUTH_WINDOW_MS", 15 * 60 * 1000);
const AUTH_BLOCK_MS = positiveInt("KOBA_AUTH_BLOCK_MS", 15 * 60 * 1000);
const TRUST_CLOUDFLARE_IP = process.env.KOBA_AUTH_TRUST_CLOUDFLARE !== "false";
const authFailures = new Map();

const expected = createHash("sha256").update(`Basic ${Buffer.from(`${USER}:${PASS}`).toString("base64")}`).digest();

function isLoopback(address) {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function clientKey(req) {
  const remote = req.socket.remoteAddress || "unknown";
  if (TRUST_CLOUDFLARE_IP && isLoopback(remote)) {
    const cloudflareIp = req.headers["cf-connecting-ip"];
    if (typeof cloudflareIp === "string" && isIP(cloudflareIp)) return cloudflareIp;
  }
  return remote;
}

function authFailure(req, res) {
  const now = Date.now();
  const key = clientKey(req);
  let state = authFailures.get(key);
  if (!state) {
    state = { failures: 0, windowStart: now, blockedUntil: 0 };
    authFailures.set(key, state);
  }
  if (state.blockedUntil && state.blockedUntil <= now) {
    state.failures = 0;
    state.windowStart = now;
    state.blockedUntil = 0;
  } else if (now - state.windowStart >= AUTH_WINDOW_MS) {
    state.failures = 0;
    state.windowStart = now;
  }

  if (state.blockedUntil > now) {
    const retryAfter = Math.max(1, Math.ceil((state.blockedUntil - now) / 1000));
    res.writeHead(429, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": String(retryAfter),
    });
    res.end("Too many authentication failures. Try again later.");
    return;
  }

  state.failures += 1;
  if (state.failures >= AUTH_MAX_FAILURES) {
    state.blockedUntil = now + AUTH_BLOCK_MS;
    console.warn(`[auth] temporarily blocked ${key} after ${state.failures} failures`);
    const retryAfter = Math.ceil(AUTH_BLOCK_MS / 1000);
    res.writeHead(429, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": String(retryAfter),
    });
    res.end("Too many authentication failures. Try again later.");
    return;
  }

  res.writeHead(401, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "WWW-Authenticate": 'Basic realm="KOBA preview", charset="UTF-8"',
  });
  res.end("Authentication required.");
}

const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [key, state] of authFailures) {
    if (state.blockedUntil <= now && now - state.windowStart >= AUTH_WINDOW_MS) authFailures.delete(key);
  }
}, 60_000);
sweeper.unref();

const server = http.createServer((req, res) => {
  const key = clientKey(req);
  const state = authFailures.get(key);
  if (state?.blockedUntil > Date.now()) {
    authFailure(req, res);
    return;
  }

  const supplied = createHash("sha256").update(req.headers.authorization || "").digest();
  if (!timingSafeEqual(supplied, expected)) {
    authFailure(req, res);
    return;
  }
  authFailures.delete(key);

  const headers = { ...req.headers };
  delete headers.authorization;
  delete headers["proxy-authorization"];
  headers.host = req.headers.host || upstreamUrl.host;

  const upstream = http.request({
    protocol: upstreamUrl.protocol,
    hostname: upstreamUrl.hostname,
    port: upstreamUrl.port || (upstreamUrl.protocol === "https:" ? 443 : 80),
    path: req.url,
    method: req.method,
    headers,
  }, (response) => {
    res.writeHead(response.statusCode || 502, response.headers);
    response.pipe(res);
  });

  upstream.on("error", () => {
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
    }
    res.end("KOBA server unavailable.");
  });
  req.on("aborted", () => upstream.destroy());
  req.pipe(upstream);
});

server.listen(listenPort, listenHost, () => {
  console.log(`KOBA auth proxy on http://${listenHost}:${listenPort} -> ${upstreamUrl.origin}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 3000).unref();
  });
}
