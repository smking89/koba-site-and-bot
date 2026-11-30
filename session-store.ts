/**
 * Sign-ins that survive a server restart.
 *
 * Every sign-in is kept in memory (fast lookups) and written to data/sessions.json. The file never holds the
 * session key itself, only a SHA-256 hash of it, so a copy of the file can't be used to sign in. On start-up each
 * saved sign-in is rebuilt from its account, so names, roles and plans are always current.
 *
 * Browsers stay signed in for 7 days from sign-in; the phone apps for 180 days after they were last used.
 */

import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export const WEB_TTL_MS = 7 * 86_400_000;
export const APP_IDLE_MS = 180 * 86_400_000;
/** How often "last used" is written down; more often would rewrite the file on every request. */
const SEEN_EVERY_MS = 60 * 60_000;

export type StoredSession = { createdAt: number; seenAt?: number; app?: boolean; accountId?: string; guildId?: string; playerId?: string };
type Saved = { hash: string; accountId: string; createdAt: number; seenAt: number; app: boolean; guildId?: string; playerId?: string };

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** A new session key: 32 random bytes, URL-safe. */
export const newToken = () => randomBytes(32).toString("base64url");

export function createSessionStore<S extends StoredSession>(file: string, rebuild: (saved: Saved) => S | null) {
  const byHash = new Map<string, S>();
  let dirty = false;

  const expired = (s: S, now: number) => (s.app ? now - (s.seenAt ?? s.createdAt) > APP_IDLE_MS : now - s.createdAt > WEB_TTL_MS);

  function load() {
    if (!existsSync(file)) return 0;
    try {
      const data = JSON.parse(readFileSync(file, "utf8")) as { sessions?: Saved[] };
      const now = Date.now();
      for (const saved of data.sessions ?? []) {
        const session = rebuild(saved);
        if (!session) continue;
        Object.assign(session, { createdAt: saved.createdAt, seenAt: saved.seenAt, app: saved.app });
        if (saved.guildId !== undefined) session.guildId = saved.guildId;
        if (saved.playerId !== undefined) session.playerId = saved.playerId;
        if (!expired(session, now)) byHash.set(saved.hash, session);
      }
    } catch (err) {
      // A broken file only signs people out; it must never stop the site from starting.
      console.error("Could not read saved sign-ins; everyone will sign in again:", err);
    }
    return byHash.size;
  }

  function flush() {
    if (!dirty) return;
    dirty = false;
    const sessions: Saved[] = [];
    for (const [hash, s] of byHash) {
      if (!s.accountId) continue;
      sessions.push({ hash, accountId: s.accountId, createdAt: s.createdAt, seenAt: s.seenAt ?? s.createdAt, app: Boolean(s.app), guildId: s.guildId, playerId: s.playerId });
    }
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ version: 1, sessions }), { mode: 0o600 });
    renameSync(tmp, file);
  }

  return {
    load,
    flush,
    /** Starts a sign-in and returns its key (only the caller ever sees the key). */
    start(session: S, opts: { app?: boolean } = {}) {
      const token = newToken();
      session.app = Boolean(opts.app);
      session.seenAt = Date.now();
      byHash.set(hashToken(token), session);
      dirty = true;
      return token;
    },
    get(token: string | undefined, now = Date.now()) {
      if (!token) return null;
      const hash = hashToken(token);
      const session = byHash.get(hash);
      if (!session) return null;
      if (expired(session, now)) {
        byHash.delete(hash);
        dirty = true;
        return null;
      }
      if (now - (session.seenAt ?? 0) > SEEN_EVERY_MS) {
        session.seenAt = now;
        dirty = true;
      }
      return session;
    },
    end(token: string | undefined) {
      if (token && byHash.delete(hashToken(token))) dirty = true;
    },
    /** Signs an account out everywhere, except the sign-in whose key is `keep`. */
    endForAccount(accountId: string, keep?: string) {
      const keepHash = keep ? hashToken(keep) : "";
      for (const [hash, s] of byHash) if (s.accountId === accountId && hash !== keepHash) {
        byHash.delete(hash);
        dirty = true;
      }
    },
    /** Something on a live sign-in changed (the server picked in the dashboard, say): write it at the next flush. */
    touch() {
      dirty = true;
    },
    get size() {
      return byHash.size;
    },
  };
}
