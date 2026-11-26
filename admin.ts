/**
 * KOBA staff dashboard: admin.koba.games.
 *
 * Kept apart from the customer site on purpose. It answers only on an `admin.` host, has its own sign-in (Discord only),
 * its own short-lived cookie that the customer site never reads, and no customer route answers here. Staff level comes
 * from the staff's roles in the official KOBA Discord, read through KOBAbot's bridge, and is checked again every minute.
 * Every change asks for a reason and is written to the audit log.
 *
 *   support    look up accounts, see plan status and quote leads, add notes
 *   mod        support without emails or billing, plus the safety tools and temporary blocks
 *   admin      mod with emails and billing, plus permanent blocks, undelivered email and the audit log
 *   superadmin everything (phase 2 adds staff management and site-wide switches)
 */
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { SkinError, normalizeSkin, parseSkinImport, publicSkin } from "./skins.ts";

export const ADMIN_LEVELS = ["support", "mod", "admin", "superadmin"] as const;
export type AdminLevel = (typeof ADMIN_LEVELS)[number];
const RANK: Record<AdminLevel, number> = { support: 1, mod: 2, admin: 3, superadmin: 4 };
export const atLeast = (level: AdminLevel | null | undefined, wanted: AdminLevel) => Boolean(level) && RANK[level as AdminLevel] >= RANK[wanted];

export type AdminConfig = {
  /** Public origin of the staff site, e.g. https://admin.koba.games. Empty: taken from the request. */
  origin: string;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  profileUrl: string;
  /** The official KOBA Discord server whose roles decide staff levels. */
  guildId: string;
  roleIds: Record<AdminLevel, string[]>;
  /** Discord user IDs that are superadmin without a role: for the first sign-in, before roles exist. */
  superadminIds: string[];
  requireMfa: boolean;
  uiDir: string;
};

const ids = (value: unknown) =>
  String(value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => /^\d{15,25}$/.test(entry));

export function adminConfigFromEnv(env: Record<string, string | undefined>, uiDir: string): AdminConfig {
  return {
    origin: String(env.ADMIN_ORIGIN ?? "").replace(/\/+$/, ""),
    clientId: env.DISCORD_CLIENT_ID ?? "",
    clientSecret: env.DISCORD_CLIENT_SECRET ?? "",
    authorizeUrl: env.DISCORD_OAUTH_AUTHORIZE_URL || "https://discord.com/oauth2/authorize",
    tokenUrl: env.DISCORD_OAUTH_TOKEN_URL || "https://discord.com/api/oauth2/token",
    profileUrl: env.DISCORD_OAUTH_PROFILE_URL || "https://discord.com/api/users/@me",
    guildId: String(env.ADMIN_GUILD_ID || env.STAFF_GUILD_ID || env.KOBABOT_GUILD_ID || "").trim(),
    roleIds: {
      support: ids(env.ADMIN_ROLE_SUPPORT),
      mod: ids(env.ADMIN_ROLE_MOD),
      admin: ids(env.ADMIN_ROLE_ADMIN),
      superadmin: ids(env.ADMIN_ROLE_SUPERADMIN),
    },
    superadminIds: ids(env.ADMIN_SUPERADMIN_IDS),
    requireMfa: String(env.ADMIN_REQUIRE_MFA ?? "true").toLowerCase() !== "false",
    uiDir,
  };
}

/** True for admin.koba.games, admin.localhost:8787 and the like. The customer site never answers there. */
export function isAdminHost(req: any) {
  const host = String(req.headers?.host ?? "").toLowerCase();
  return /^admin\.[a-z0-9.-]+(:\d+)?$/.test(host);
}

export type AdminAuditEntry = {
  id: string;
  at: number;
  staffId: string;
  staffName: string;
  level: AdminLevel;
  action: string;
  target: string;
  reason: string;
};
export type StaffNote = { id: string; accountId: string; at: number; staffId: string; staffName: string; text: string };

type AdminSession = { discordId: string; name: string; level: AdminLevel; createdAt: number; authAt: number; checkedAt: number };

export type AdminDeps = {
  db: () => any;
  save: () => void;
  json: (res: any, status: number, body: unknown) => any;
  readBody: (req: any) => Promise<any>;
  parseCookies: (header?: string) => Record<string, string>;
  /** The KOBAbot bridge (same secret as the rest of the site). */
  callBridge: (path: string, options?: { method?: string; body?: unknown; timeout?: number }) => Promise<any>;
  emailDeadLetterList: () => any[];
  forwardInboundEmail: (event: any, options?: { skipSenderLimit?: boolean }) => Promise<any>;
  resendWebhookLog: () => Promise<any>;
  csvCell: (value: unknown) => string;
  csvDate: (value: unknown) => string;
  status: () => Record<string, unknown>;
  /** The KOBA item catalogue by shortname, for the skin store. */
  catalog: Map<string, any>;
  /** Saves an uploaded data: URL image and returns its /uploads/ path. */
  saveImage: (dataUrl: unknown) => string;
  /** Folders whose pictures the staff site may show: uploads and the item catalogue's images. */
  pictureDirs?: { prefix: string; dir: string }[];
  fetchImpl?: typeof fetch;
  now?: () => number;
};

const SESSION_TTL_MS = 8 * 3_600_000;
const LEVEL_TTL_MS = 60_000;
/** Deleting or retrying mail, blocking or unblocking: the sign-in must be this recent. */
const FRESH_MS = 30 * 60_000;
const AUDIT_MAX = 5000;
const NOTES_MAX = 5000;
const SESSION_COOKIE = "koba_admin";
const STATE_COOKIE = "koba_admin_state";
const SNOWFLAKE = /^\d{15,25}$/;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data: https:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "no-store",
};

export function createAdmin(config: AdminConfig, deps: AdminDeps) {
  const sessions = new Map<string, AdminSession>();
  const states = new Map<string, number>();
  const now = deps.now ?? (() => Date.now());
  const fetchImpl = deps.fetchImpl ?? fetch;

  const origin = (req: any) => {
    if (config.origin) return config.origin;
    const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
    return `${proto === "https" ? "https" : "http"}://${String(req.headers.host)}`;
  };
  const secure = (req: any) => (origin(req).startsWith("https://") ? "; Secure" : "");
  const redirectUri = (req: any) => `${origin(req)}/api/admin/auth/callback`;
  const reply = (res: any, status: number, body: unknown) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);
    return deps.json(res, status, body);
  };
  const redirect = (res: any, location: string, cookies: string[] = []) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);
    res.writeHead(302, { Location: location, ...(cookies.length ? { "Set-Cookie": cookies } : {}) });
    return res.end();
  };

  /** The staff level of a Discord user, or null. Throws when Discord cannot be asked, so callers fail closed. */
  async function levelOf(discordId: string): Promise<AdminLevel | null> {
    if (config.superadminIds.includes(discordId)) return "superadmin";
    const anyRoles = ADMIN_LEVELS.some((level) => config.roleIds[level].length);
    if (!anyRoles || !config.guildId) return null;
    const access = await deps.callBridge(`/v1/guilds/${config.guildId}/access/${discordId}`, { timeout: 4000 });
    const roles = new Set<string>((Array.isArray(access?.roles) ? access.roles : []).map(String));
    if (!access?.member) return null;
    for (const level of [...ADMIN_LEVELS].reverse()) if (config.roleIds[level].some((id) => roles.has(id))) return level;
    return null;
  }

  function audit(session: AdminSession, action: string, target: string, reason: string) {
    const db = deps.db();
    db.adminAudit ??= [];
    db.adminAudit.unshift({
      id: randomUUID(),
      at: now(),
      staffId: session.discordId,
      staffName: session.name,
      level: session.level,
      action,
      target: String(target).slice(0, 200),
      reason: String(reason).slice(0, 500),
    });
    if (db.adminAudit.length > AUDIT_MAX) db.adminAudit.length = AUDIT_MAX;
  }

  /** The signed-in staff member, with the level checked again when it is more than a minute old. */
  async function current(req: any): Promise<{ session: AdminSession; token: string } | { error: number; message: string }> {
    const token = deps.parseCookies(req.headers.cookie || "")[SESSION_COOKIE];
    const session = token ? sessions.get(token) : undefined;
    if (!token || !session) return { error: 401, message: "Sign in to the staff dashboard." };
    if (now() - session.createdAt > SESSION_TTL_MS) {
      sessions.delete(token);
      return { error: 401, message: "Your staff session ended. Sign in again." };
    }
    if (now() - session.checkedAt > LEVEL_TTL_MS) {
      let level: AdminLevel | null;
      try {
        level = await levelOf(session.discordId);
      } catch {
        return { error: 503, message: "KOBAbot could not confirm your staff role. Try again in a moment." };
      }
      if (!level) {
        sessions.delete(token);
        return { error: 403, message: "You no longer have a KOBA staff role." };
      }
      session.level = level;
      session.checkedAt = now();
    }
    return { session, token };
  }

  const reasonOf = (body: any) => String(body?.reason ?? "").trim().slice(0, 500);

  const accountSummary = (account: any, level: AdminLevel) => ({
    id: account.id,
    name: account.name,
    role: account.role === "owner" ? "business" : "player",
    kobaId: account.kobaId ?? null,
    discordId: account.discordId ?? null,
    email: atLeast(level, "admin") || level === "support" ? account.email ?? null : account.email ? "hidden" : null,
    plan: level === "mod" ? undefined : account.plan ?? "basic",
    createdAt: account.createdAt,
  });

  function accountDetail(account: any, level: AdminLevel) {
    const db = deps.db();
    const blocked = account.discordId ? (db.blacklist?.users ?? []).find((entry: any) => entry.id === account.discordId) ?? null : null;
    const billing =
      level === "mod"
        ? undefined
        : {
            plan: account.plan ?? "basic",
            status: account.planStatus ?? null,
            renewsOrEnds: account.planExpiresAt ?? null,
            trial: Boolean(account.planTrial),
            extraServers: account.extraServers ?? 0,
            chargebackHold: Boolean(account.chargebackDisputes?.length),
            stripeCustomer: atLeast(level, "admin") ? account.stripeCustomerId ?? null : account.stripeCustomerId ? "on file" : null,
          };
    return {
      ...accountSummary(account, level),
      xboxLinked: Boolean(account.xboxId),
      consoles: Object.values(account.consoles ?? {}).map((link: any) => ({ platform: link.platform, gamertag: link.gamertag, linkedAt: link.linkedAt })),
      guildIds: account.guildIds ?? [],
      region: account.region ?? null,
      billing,
      blocked,
      notes: (db.staffNotes ?? []).filter((note: StaffNote) => note.accountId === account.id).slice(0, 50),
    };
  }

  function searchAccounts(query: string, level: AdminLevel) {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    const accounts: any[] = deps.db().accounts ?? [];
    return accounts
      .filter((account) => {
        if (String(account.id).toLowerCase() === q) return true;
        if (String(account.kobaId ?? "").toLowerCase() === q) return true;
        if (String(account.discordId ?? "") === q) return true;
        if (String(account.name ?? "").toLowerCase().includes(q)) return true;
        // Mods do not see emails, so they cannot search by one either.
        return level !== "mod" && String(account.email ?? "").toLowerCase().includes(q);
      })
      .slice(0, 25)
      .map((account) => accountSummary(account, level));
  }

  function blacklistView(level: AdminLevel) {
    const db = deps.db();
    const view = (entry: any) => ({ ...entry, by: atLeast(level, "admin") ? entry.by : entry.by ? "staff" : "" });
    return { guilds: (db.blacklist?.guilds ?? []).map(view), users: (db.blacklist?.users ?? []).map(view) };
  }

  async function serveUi(req: any, res: any, path: string) {
    const rel = path === "/" || path === "" ? "index.html" : path.replace(/^\/+/, "");
    const file = normalize(join(config.uiDir, rel));
    if (!file.startsWith(normalize(config.uiDir)) || !existsSync(file) || !statSync(file).isFile()) {
      if (!extname(rel)) return serveUi(req, res, "/");
      return reply(res, 404, { ok: false, error: "Not found." });
    }
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);
    res.writeHead(200, { "Content-Type": MIME[extname(file)] ?? "application/octet-stream" });
    if (req.method === "HEAD") return res.end();
    return res.end(readFileSync(file));
  }

  /** Answers every request on the admin host. */
  async function handle(req: any, res: any, url: URL) {
    const path = url.pathname;
    const method = String(req.method ?? "GET");

    if (!path.startsWith("/api/admin/")) {
      if (method !== "GET" && method !== "HEAD") return reply(res, 405, { ok: false, error: "Not allowed." });
      // Skin and item pictures, read-only, so the Skins section can show them. Only image files in those two folders.
      for (const { prefix, dir } of deps.pictureDirs ?? []) {
        if (!path.startsWith(prefix)) continue;
        const file = normalize(join(dir, decodeURIComponent(path.slice(prefix.length))));
        if (!file.startsWith(normalize(dir) + "/") || !/\.(png|jpe?g|webp|gif)$/i.test(file) || !existsSync(file) || !statSync(file).isFile()) {
          return reply(res, 404, { ok: false, error: "Not found." });
        }
        res.writeHead(200, { "Content-Type": `image/${extname(file).slice(1).replace("jpg", "jpeg")}`, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" });
        return res.end(req.method === "HEAD" ? undefined : readFileSync(file));
      }
      return serveUi(req, res, path);
    }

    // Writes must come from this site: the Origin header has to be present and match.
    if (method !== "GET" && method !== "HEAD") {
      if (String(req.headers.origin ?? "") !== origin(req)) return reply(res, 403, { ok: false, error: "Cross-origin request blocked." });
    }

    if (path === "/api/admin/auth/start" && method === "GET") {
      if (!config.clientId || !config.clientSecret) {
        return reply(res, 503, { ok: false, error: `Discord sign-in is not configured. Set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET, and register ${redirectUri(req)} as a redirect.` });
      }
      for (const [key, at] of states) if (now() - at > 600_000) states.delete(key);
      const state = randomUUID();
      states.set(state, now());
      const target = new URL(config.authorizeUrl);
      target.searchParams.set("client_id", config.clientId);
      target.searchParams.set("redirect_uri", redirectUri(req));
      target.searchParams.set("response_type", "code");
      target.searchParams.set("scope", "identify");
      target.searchParams.set("state", state);
      return redirect(res, target.toString(), [`${STATE_COOKIE}=${state}; HttpOnly; Path=/api/admin/auth; SameSite=Lax; Max-Age=600${secure(req)}`]);
    }

    if (path === "/api/admin/auth/callback" && method === "GET") {
      const clearState = `${STATE_COOKIE}=; HttpOnly; Path=/api/admin/auth; SameSite=Lax; Max-Age=0${secure(req)}`;
      const fail = (message: string) => redirect(res, `/?error=${encodeURIComponent(message)}`, [clearState]);
      const state = url.searchParams.get("state") ?? "";
      const started = states.get(state);
      if (!started || now() - started > 600_000 || deps.parseCookies(req.headers.cookie || "")[STATE_COOKIE] !== state) {
        return fail("That sign-in link expired. Try again.");
      }
      states.delete(state);
      const code = url.searchParams.get("code");
      if (!code) return fail("Sign-in was cancelled.");
      try {
        const tokenRes = await fetchImpl(config.tokenUrl, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
          body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, grant_type: "authorization_code", code, redirect_uri: redirectUri(req) }),
        });
        const tokens: any = await tokenRes.json().catch(() => ({}));
        if (!tokens.access_token) throw new Error("Discord did not complete the sign-in.");
        const profileRes = await fetchImpl(config.profileUrl, { headers: { authorization: `Bearer ${tokens.access_token}` } });
        if (!profileRes.ok) throw new Error("Discord did not return your profile.");
        const profile: any = await profileRes.json();
        const discordId = String(profile.id ?? "");
        if (!SNOWFLAKE.test(discordId)) throw new Error("Discord did not return your profile.");
        if (config.requireMfa && profile.mfa_enabled !== true) throw new Error("Turn on two-factor authentication for your Discord account, then sign in again.");
        let level: AdminLevel | null;
        try {
          level = await levelOf(discordId);
        } catch {
          throw new Error("KOBAbot could not confirm your staff role. Try again in a moment.");
        }
        if (!level) throw new Error("This Discord account does not have a KOBA staff role.");
        const token = randomUUID();
        const t = now();
        sessions.set(token, { discordId, name: String(profile.global_name || profile.username || "Staff").slice(0, 60), level, createdAt: t, authAt: t, checkedAt: t });
        const session = sessions.get(token)!;
        audit(session, "signed in", discordId, "");
        deps.save();
        return redirect(res, "/", [clearState, `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${SESSION_TTL_MS / 1000}${secure(req)}`]);
      } catch (err) {
        return fail(err instanceof Error ? err.message : "Sign-in failed.");
      }
    }

    if (path === "/api/admin/auth/logout" && method === "POST") {
      const token = deps.parseCookies(req.headers.cookie || "")[SESSION_COOKIE];
      if (token) sessions.delete(token);
      res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0${secure(req)}`);
      return reply(res, 200, { ok: true });
    }

    const who = await current(req);
    if ("error" in who) return reply(res, who.error, { ok: false, error: who.message, signIn: who.error === 401 || who.error === 403 });
    const { session } = who;
    const level = session.level;
    const deny = (wanted: AdminLevel) => reply(res, 403, { ok: false, error: `This needs the ${wanted} level or higher.` });
    const fresh = () => now() - session.authAt < FRESH_MS;
    const db = deps.db();

    if (path === "/api/admin/me" && method === "GET") {
      return reply(res, 200, {
        ok: true,
        staff: { name: session.name, discordId: session.discordId, level, signedInAt: session.authAt, expiresAt: session.createdAt + SESSION_TTL_MS },
        can: {
          emails: level !== "mod",
          billing: level !== "mod",
          safety: atLeast(level, "mod"),
          permanentBlocks: atLeast(level, "admin"),
          email: atLeast(level, "admin"),
          audit: atLeast(level, "admin"),
          skins: atLeast(level, "admin"),
        },
      });
    }

    if (path === "/api/admin/overview" && method === "GET") {
      const accounts: any[] = db.accounts ?? [];
      let bot: unknown = null;
      try {
        bot = await deps.callBridge("/v1/health", { timeout: 4000 });
      } catch (err) {
        bot = { ok: false, error: err instanceof Error ? err.message : "unreachable" };
      }
      return reply(res, 200, {
        ok: true,
        accounts: {
          total: accounts.length,
          business: accounts.filter((entry) => entry.role === "owner").length,
          players: accounts.filter((entry) => entry.role !== "owner").length,
          ...(level !== "mod"
            ? { paying: accounts.filter((entry) => ["active", "trialing", "past_due"].includes(String(entry.planStatus ?? ""))).length, chargebackHolds: accounts.filter((entry) => entry.chargebackDisputes?.length).length }
            : {}),
        },
        blocked: { guilds: db.blacklist?.guilds?.length ?? 0, users: db.blacklist?.users?.length ?? 0 },
        email: atLeast(level, "admin") ? { undelivered: db.emailDeadLetters?.length ?? 0, lastWebhookAt: db.emailLastWebhookAt ?? 0 } : undefined,
        quotes: { open: (db.quotes ?? []).filter((entry: any) => !entry.contacted).length },
        bot,
        site: deps.status(),
      });
    }

    if (path === "/api/admin/accounts" && method === "GET") {
      return reply(res, 200, { ok: true, accounts: searchAccounts(url.searchParams.get("q") ?? "", level) });
    }

    const accountRoute = /^\/api\/admin\/accounts\/([A-Za-z0-9_-]{1,40})(\/notes)?$/.exec(path);
    if (accountRoute) {
      const account = (db.accounts ?? []).find((entry: any) => entry.id === accountRoute[1]);
      if (!account) return reply(res, 404, { ok: false, error: "No account with that ID." });
      if (!accountRoute[2] && method === "GET") {
        audit(session, "viewed account", account.id, "");
        deps.save();
        return reply(res, 200, { ok: true, account: accountDetail(account, level) });
      }
      if (accountRoute[2] && method === "POST") {
        const body = await deps.readBody(req);
        const text = String(body?.text ?? "").trim().slice(0, 1000);
        if (!text) return reply(res, 400, { ok: false, error: "Write the note first." });
        db.staffNotes ??= [];
        db.staffNotes.unshift({ id: randomUUID(), accountId: account.id, at: now(), staffId: session.discordId, staffName: session.name, text });
        if (db.staffNotes.length > NOTES_MAX) db.staffNotes.length = NOTES_MAX;
        audit(session, "added a note", account.id, text);
        deps.save();
        return reply(res, 200, { ok: true, account: accountDetail(account, level) });
      }
    }

    if (path === "/api/admin/quotes" && (method === "GET" || method === "POST")) {
      if (method === "GET") return reply(res, 200, { ok: true, quotes: (db.quotes ?? []).slice(0, 100), total: db.quotes?.length ?? 0 });
      const body = await deps.readBody(req);
      const lead = (db.quotes ?? []).find((entry: any) => entry.id === String(body?.id ?? ""));
      if (!lead) return reply(res, 404, { ok: false, error: "That lead is no longer stored." });
      lead.contacted = Boolean(body?.contacted);
      audit(session, lead.contacted ? "marked a lead contacted" : "reopened a lead", lead.id, "");
      deps.save();
      return reply(res, 200, { ok: true, id: lead.id, contacted: lead.contacted });
    }

    if (path === "/api/admin/blacklist" && (method === "GET" || method === "POST")) {
      if (!atLeast(level, "mod")) return deny("mod");
      if (method === "POST") {
        if (!fresh()) return reply(res, 401, { ok: false, error: "Sign in again to change blocks.", reauth: true });
        const body = await deps.readBody(req);
        const kind = body?.kind === "guild" || body?.kind === "user" ? body.kind : null;
        if (!kind) return reply(res, 400, { ok: false, error: "Choose whether to block a server or a user." });
        const id = String(body?.id ?? "").trim();
        if (!SNOWFLAKE.test(id)) return reply(res, 400, { ok: false, error: "Enter a Discord server or user ID." });
        const reason = reasonOf(body);
        if (!reason) return reply(res, 400, { ok: false, error: "Give a reason. It goes into the audit log." });
        db.blacklist ??= { guilds: [], users: [] };
        const list = kind === "guild" ? db.blacklist.guilds : db.blacklist.users;
        const index = list.findIndex((entry: any) => entry.id === id);
        if (body?.blocked === false) {
          if (index < 0) return reply(res, 404, { ok: false, error: "That ID is not blocked." });
          // Mods may lift their own kind of block (temporary); permanent and chargeback blocks need an admin.
          if (!atLeast(level, "admin") && !list[index].expiresAt) return deny("admin");
          list.splice(index, 1);
          if (kind === "user") {
            const account = (db.accounts ?? []).find((entry: any) => entry.discordId === id);
            if (account?.chargebackDisputes?.length) account.chargebackDisputes = [];
          }
          audit(session, `unblocked a ${kind}`, id, reason);
        } else {
          const days = Number(body?.days);
          const temporary = Number.isFinite(days) && days > 0;
          if (!temporary && !atLeast(level, "admin")) return reply(res, 403, { ok: false, error: "Mods can block for up to 30 days. Choose a number of days." });
          if (temporary && days > 30 && !atLeast(level, "admin")) return reply(res, 403, { ok: false, error: "Mods can block for up to 30 days." });
          const entry = {
            id,
            reason: reason.slice(0, 200),
            at: now(),
            by: session.name,
            source: "staff",
            ...(temporary ? { expiresAt: now() + Math.min(days, 365) * 86_400_000 } : {}),
          };
          if (index >= 0) {
            if (!atLeast(level, "admin") && !list[index].expiresAt) return deny("admin");
            list[index] = entry;
          } else {
            if (list.length >= 1000) return reply(res, 409, { ok: false, error: "The blacklist is full. Remove an entry first." });
            list.unshift(entry);
          }
          audit(session, `blocked a ${kind}${temporary ? ` for ${Math.min(days, 365)} day(s)` : ""}`, id, reason);
        }
        deps.save();
      }
      return reply(res, 200, { ok: true, ...blacklistView(level) });
    }

    if (path.startsWith("/api/admin/email/")) {
      if (!atLeast(level, "admin")) return deny("admin");
      if (path === "/api/admin/email/undelivered" && method === "GET") {
        return reply(res, 200, { ok: true, deadLetters: deps.emailDeadLetterList(), lastWebhookAt: db.emailLastWebhookAt ?? 0 });
      }
      if (path === "/api/admin/email/deliveries" && method === "GET") {
        try {
          return reply(res, 200, { ok: true, ...(await deps.resendWebhookLog()) });
        } catch (err) {
          return reply(res, 502, { ok: false, error: err instanceof Error ? err.message : "Resend delivery log unavailable." });
        }
      }
      if (path === "/api/admin/email/undelivered.csv" && method === "GET") {
        const columns = ["received_at", "email_id", "alias", "target", "from", "to", "subject", "reason"];
        const rows = [...(db.emailDeadLetters ?? [])]
          .reverse()
          .map((entry: any) => [deps.csvDate(entry.at), entry.emailId, entry.alias, entry.target, entry.from, (entry.to ?? []).join("; "), entry.subject, entry.reason].map(deps.csvCell).join(","));
        audit(session, "exported undelivered email", "csv", "");
        deps.save();
        for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);
        res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="koba-undelivered-email.csv"' });
        return res.end(`${columns.join(",")}\r\n${rows.join("\r\n")}${rows.length ? "\r\n" : ""}`);
      }
      const letter = /^\/api\/admin\/email\/undelivered\/([A-Za-z0-9-]{1,80})(\/retry)?$/.exec(path);
      if (letter && (method === "POST" || method === "DELETE")) {
        if (!fresh()) return reply(res, 401, { ok: false, error: "Sign in again to change undelivered email.", reauth: true });
        const body = await deps.readBody(req);
        const reason = reasonOf(body);
        if (!reason) return reply(res, 400, { ok: false, error: "Give a reason. It goes into the audit log." });
        const entry = (db.emailDeadLetters ?? []).find((item: any) => item.id === letter[1]);
        if (!entry) return reply(res, 404, { ok: false, error: "That email is no longer stored." });
        if (letter[2] && method === "POST") {
          const to = entry.alias ? String(entry.alias).split(",").map((value: string) => value.trim()).filter(Boolean) : entry.to;
          try {
            const result = await deps.forwardInboundEmail({ data: { email_id: entry.emailId, from: entry.from, to, subject: entry.subject } }, { skipSenderLimit: true });
            audit(session, "retried undelivered email", entry.id, reason);
            deps.save();
            return reply(res, 200, { ok: true, ...result });
          } catch (err) {
            return reply(res, 502, { ok: false, error: err instanceof Error ? err.message : "Retry failed." });
          }
        }
        if (!letter[2] && method === "DELETE") {
          db.emailDeadLetters = (db.emailDeadLetters ?? []).filter((item: any) => item.id !== entry.id);
          audit(session, "deleted undelivered email", entry.id, reason);
          deps.save();
          return reply(res, 200, { ok: true });
        }
      }
    }

    if (path.startsWith("/api/admin/skins")) {
      if (!atLeast(level, "admin")) return deny("admin");
      db.skins ??= [];
      const list = () => ({
        skins: [...db.skins].sort((a: any, b: any) => b.updatedAt - a.updatedAt).map((entry: any) => ({ ...publicSkin(entry, deps.catalog), hidden: entry.hidden, updatedAt: entry.updatedAt, updatedBy: entry.updatedBy })),
        items: [...deps.catalog.values()].map((item: any) => ({ shortname: item.shortname, name: item.name, category: item.category })),
      });
      const fail = (err: unknown) => reply(res, 400, { ok: false, error: err instanceof SkinError || err instanceof Error ? err.message : "That skin could not be saved." });
      if (path === "/api/admin/skins" && method === "GET") return reply(res, 200, { ok: true, ...list() });

      if (path === "/api/admin/skins" && method === "POST") {
        const body = await deps.readBody(req);
        const existing = body?.id ? db.skins.find((entry: any) => entry.id === String(body.id)) : undefined;
        if (body?.id && !existing) return reply(res, 404, { ok: false, error: "That skin no longer exists." });
        try {
          const input = { ...body };
          if (body?.imageData) input.image = deps.saveImage(body.imageData);
          else if (body?.image === undefined && existing) input.image = existing.image;
          const entry = normalizeSkin(input, deps.catalog, session.name, existing, now());
          if (entry.skinId && db.skins.some((other: any) => other.id !== entry.id && other.skinId === entry.skinId)) throw new SkinError(`Skin ID ${entry.skinId} is already in the store.`);
          if (existing) Object.assign(existing, entry);
          else db.skins.unshift(entry);
          audit(session, existing ? "edited a skin" : "added a skin", `${entry.name} (${entry.item})`, "");
          deps.save();
          return reply(res, 200, { ok: true, id: entry.id, ...list() });
        } catch (err) {
          return fail(err);
        }
      }

      if (path === "/api/admin/skins/import" && method === "POST") {
        const body = await deps.readBody(req);
        let rows: any[];
        try {
          rows = parseSkinImport(String(body?.text ?? ""));
        } catch (err) {
          return fail(err);
        }
        if (rows.length > 5000) return reply(res, 400, { ok: false, error: "Import at most 5,000 skins at a time." });
        // All or nothing: a file with mistakes changes nothing, and every bad row is reported.
        const problems: string[] = [];
        const planned: { entry: any; existing?: any }[] = [];
        const seenIds = new Set<string>();
        rows.forEach((row, index) => {
          try {
            const skinId = String(row?.skinId ?? row?.skin_id ?? row?.catalog_id ?? "").trim();
            const itemKey = String(row?.item ?? row?.base_item_shortname ?? row?.shortname ?? "").trim().toLowerCase();
            const existing = db.skins.find((entry: any) => (skinId && entry.skinId === skinId) || (!skinId && entry.name.toLowerCase() === String(row?.name ?? "").trim().toLowerCase() && entry.item === itemKey));
            const entry = normalizeSkin(row, deps.catalog, session.name, existing, now());
            if (entry.skinId) {
              if (seenIds.has(entry.skinId)) throw new SkinError(`skin ID ${entry.skinId} appears twice in this file`);
              seenIds.add(entry.skinId);
            }
            planned.push({ entry, existing });
          } catch (err) {
            if (problems.length < 25) problems.push(`Row ${index + 2}: ${err instanceof Error ? err.message : "could not be read"}`);
            else if (problems.length === 25) problems.push("…and more.");
          }
        });
        if (problems.length) return reply(res, 400, { ok: false, error: "Nothing was imported. Fix these rows and try again.", problems });
        let added = 0;
        for (const { entry, existing } of planned) {
          if (existing) Object.assign(existing, entry);
          else {
            db.skins.unshift(entry);
            added += 1;
          }
        }
        audit(session, "imported skins", `${added} new, ${planned.length - added} updated`, "");
        deps.save();
        return reply(res, 200, { ok: true, added, updated: planned.length - added, ...list() });
      }

      if (path === "/api/admin/skins/seen" && method === "POST") {
        const body = await deps.readBody(req);
        const ids = new Set((Array.isArray(body?.ids) ? body.ids : []).map(String));
        const day = String(body?.date ?? "");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return reply(res, 400, { ok: false, error: "Choose the shop date." });
        let marked = 0;
        for (const entry of db.skins) {
          if (!ids.has(entry.id)) continue;
          entry.lastSeenAt = day;
          entry.updatedAt = now();
          entry.updatedBy = session.name;
          marked += 1;
        }
        if (!marked) return reply(res, 400, { ok: false, error: "Tick the skins that were in the shop." });
        audit(session, `marked ${marked} skin(s) in the shop`, day, "");
        deps.save();
        return reply(res, 200, { ok: true, marked, ...list() });
      }

      const one = /^\/api\/admin\/skins\/(sk-[a-f0-9-]{1,40})$/.exec(path);
      if (one && method === "DELETE") {
        const body = await deps.readBody(req);
        const reason = reasonOf(body);
        if (!reason) return reply(res, 400, { ok: false, error: "Give a reason. It goes into the audit log." });
        const entry = db.skins.find((item: any) => item.id === one[1]);
        if (!entry) return reply(res, 404, { ok: false, error: "That skin no longer exists." });
        db.skins = db.skins.filter((item: any) => item.id !== entry.id);
        audit(session, "deleted a skin", `${entry.name} (${entry.item})`, reason);
        deps.save();
        return reply(res, 200, { ok: true, ...list() });
      }
    }

    if (path === "/api/admin/audit" && method === "GET") {
      if (!atLeast(level, "admin")) return deny("admin");
      const q = String(url.searchParams.get("q") ?? "").trim().toLowerCase();
      const entries = (db.adminAudit ?? []).filter((entry: AdminAuditEntry) =>
        !q || [entry.staffName, entry.staffId, entry.action, entry.target, entry.reason].some((value) => String(value).toLowerCase().includes(q)),
      );
      return reply(res, 200, { ok: true, entries: entries.slice(0, 200), total: entries.length });
    }

    return reply(res, 404, { ok: false, error: "Unknown staff route." });
  }

  return { handle, levelOf, sessionsForTests: sessions };
}
