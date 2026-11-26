/**
 * Helpers for checks that use the staff dashboard (admin.ts). The dashboard only answers on an `admin.` host, so requests
 * go through node:http with an explicit Host header (fetch does not let a script set one). A fake Discord answers the
 * OAuth token and profile calls, so a test can sign in as any Discord user, with or without two-factor.
 *
 *   const discord = await startFakeDiscord();           // pass its env to the dashboard
 *   const staff = await adminSignIn(appPort, discord, { id: "111…", mfa: true });
 *   const res = await adminCall(appPort, "/api/admin/blacklist", { method: "POST", cookie: staff.cookie, body: {...} });
 */
import { createServer, request } from "node:http";

export async function startFakeDiscord() {
  const pending = new Map();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://discord.test");
    const send = (status, body) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/token" && req.method === "POST") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const code = new URLSearchParams(raw).get("code") ?? "";
      if (!pending.has(code)) return send(400, { error: "invalid_grant" });
      return send(200, { access_token: `token-${code}`, token_type: "Bearer" });
    }
    if (url.pathname === "/me") {
      const code = String(req.headers.authorization ?? "").replace(/^Bearer token-/, "");
      const profile = pending.get(code);
      if (!profile) return send(401, { message: "401: Unauthorized" });
      return send(200, { id: profile.id, username: profile.name ?? `user${profile.id.slice(-4)}`, global_name: profile.name ?? null, mfa_enabled: profile.mfa !== false });
    }
    return send(404, {});
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    server,
    pending,
    env: {
      DISCORD_CLIENT_ID: "123456789012345678",
      DISCORD_CLIENT_SECRET: "fake-discord-secret",
      DISCORD_OAUTH_AUTHORIZE_URL: `${base}/authorize`,
      DISCORD_OAUTH_TOKEN_URL: `${base}/token`,
      DISCORD_OAUTH_PROFILE_URL: `${base}/me`,
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** A request to the admin host. Writes send the matching Origin unless `origin` says otherwise. */
export function adminCall(appPort, path, { method = "GET", body, cookie, origin, host } = {}) {
  const hostHeader = host ?? `admin.localhost:${appPort}`;
  const payload = body === undefined ? undefined : JSON.stringify(body);
  const headers = { host: hostHeader };
  if (payload !== undefined) {
    headers["content-type"] = "application/json";
    headers["content-length"] = Buffer.byteLength(payload);
  }
  if (cookie) headers.cookie = cookie;
  if (method !== "GET" && method !== "HEAD") headers.origin = origin ?? `http://${hostHeader}`;
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port: appPort, path, method, headers }, (res) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (raw += chunk));
      res.on("end", () => {
        let data;
        try {
          data = JSON.parse(raw);
        } catch {
          data = raw;
        }
        const cookies = [res.headers["set-cookie"] ?? []].flat();
        resolve({ status: res.statusCode, headers: res.headers, data, cookies, location: res.headers.location ?? "" });
      });
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

const cookieValue = (cookies, name) => {
  const line = cookies.find((entry) => entry.startsWith(`${name}=`));
  return line ? line.split(";")[0] : "";
};

/** Runs the whole Discord sign-in. Returns { ok, cookie, error, cookieLine }. */
export async function adminSignIn(appPort, discord, { id, name, mfa = true } = {}) {
  const start = await adminCall(appPort, "/api/admin/auth/start");
  if (start.status !== 302) return { ok: false, error: `start answered ${start.status}: ${JSON.stringify(start.data)}` };
  const state = new URL(start.location).searchParams.get("state");
  const stateCookie = cookieValue(start.cookies, "koba_admin_state");
  const code = `code-${id}-${Math.random().toString(36).slice(2, 8)}`;
  discord.pending.set(code, { id, name, mfa });
  const back = await adminCall(appPort, `/api/admin/auth/callback?code=${code}&state=${state}`, { cookie: stateCookie });
  const cookie = cookieValue(back.cookies, "koba_admin");
  if (!cookie || back.location !== "/") {
    const error = back.location.startsWith("/?error=") ? decodeURIComponent(back.location.slice(8)) : `callback answered ${back.status} ${back.location}`;
    return { ok: false, error };
  }
  return { ok: true, cookie, cookieLine: back.cookies.find((entry) => entry.startsWith("koba_admin=")) ?? "" };
}
