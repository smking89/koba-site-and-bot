/**
 * Temporary WebRCON connections for the public Kit Builder.
 *
 * A visitor without a KOBA account can connect the Kit Builder to their own Rust Console server. A browser on
 * https://koba.games cannot open a plain ws:// game connection itself, so the site holds the connection for the page:
 *
 * - The password is kept only in memory, inside the open socket's URL, and is never written to disk or logged.
 *   The connection closes when the page says it is leaving, after 5 minutes without use, or after an hour.
 * - Only Rust Console kit-manager commands pass (the same check KOBAbot uses), so this is not a general console.
 * - Only public internet addresses are reached: private, loopback, link-local and reserved ranges are refused after DNS,
 *   and ws:// connects to the checked IP itself, so a name cannot be re-pointed at an internal host between check and use.
 * - Each connection belongs to the visitor's IP address, and the number of connections and attempts per address is capped.
 */
import { lookup } from "node:dns/promises";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";

const NAME = String.raw`"[^"\\;\u0000-\u001f\u007f]{1,48}"`;
const SHORTNAME = String.raw`"?[a-z0-9][a-z0-9._-]{0,47}"?`;
const NUMBER = String.raw`"?\d{1,5}"?`;
const CONDITION = String.raw`"?(?:0(?:\.\d{1,3})?|1(?:\.0{1,3})?)"?`;
const CONTAINER = String.raw`"?(?:Main|Belt|Wear)"?`;
const KIT_COMMANDS = [
  new RegExp(String.raw`^kit list$`),
  new RegExp(String.raw`^kit (?:info|delete) ${NAME}$`),
  new RegExp(String.raw`^kit add ${NAME} ${SHORTNAME}(?: ${NUMBER}(?: ${CONDITION}(?: ${CONTAINER})?)?)?$`),
  new RegExp(String.raw`^kit remove ${NAME} ${NUMBER}$`),
  new RegExp(String.raw`^kit edit ${NAME} (?:changename|addgroup|removegroup) ${NAME}$`),
];

/** Same rules as kobabot/src/services/kit-commands.js. */
export function isKitCommand(command: unknown) {
  const text = String(command ?? "");
  return text.length <= 300 && KIT_COMMANDS.some((pattern) => pattern.test(text));
}

function ipv4Public(ip: string) {
  const [a, b, c] = ip.split(".").map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

/** True only for addresses on the public internet. */
export function isPublicAddress(ip: string) {
  const kind = isIP(ip);
  if (kind === 4) return ipv4Public(ip);
  if (kind !== 6) return false;
  const v6 = ip.toLowerCase();
  const mapped = /^(?:::ffff:|::|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return ipv4Public(mapped[1]);
  if (v6 === "::" || v6 === "::1") return false;
  // Any other IPv4 wrapped in IPv6 (hex form, NAT64, IPv4-compatible) is refused rather than decoded.
  if (v6.startsWith("::") || v6.startsWith("64:ff9b:")) return false;
  const first = Number.parseInt(v6.split(":")[0] || "0", 16);
  if ((first & 0xfe00) === 0xfc00) return false; // unique local fc00::/7
  if ((first & 0xffc0) === 0xfe80) return false; // link-local fe80::/10
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (v6.startsWith("2001:db8:") || v6.startsWith("2001:0db8:")) return false;
  if (v6.startsWith("2002:")) return false; // 6to4 can wrap any IPv4
  return true;
}

export class KitRconError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type Session = {
  socket: any;
  ip: string;
  label: string;
  createdAt: number;
  lastUsed: number;
  nextId: number;
  pending: Map<number, (output: string) => void>;
  recent: number[];
};

type Options = {
  allowPrivate?: boolean;
  WebSocketImpl?: any;
  lookupImpl?: (host: string) => Promise<{ address: string }[]>;
  now?: () => number;
  idleMs?: number;
  lifeMs?: number;
  timeoutMs?: number;
};

const HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const MAX_PER_IP = 2;
const MAX_TOTAL = 200;
const ATTEMPTS_PER_WINDOW = 6;
const ATTEMPT_WINDOW_MS = 10 * 60_000;
const COMMANDS_PER_MINUTE = 60;

export function createKitRcon(options: Options = {}) {
  const WebSocketImpl = options.WebSocketImpl ?? (globalThis as any).WebSocket;
  const resolveAll = options.lookupImpl ?? ((host: string) => lookup(host, { all: true }));
  const now = options.now ?? (() => Date.now());
  const idleMs = options.idleMs ?? 5 * 60_000;
  const lifeMs = options.lifeMs ?? 60 * 60_000;
  const timeoutMs = options.timeoutMs ?? 8000;
  const sessions = new Map<string, Session>();
  const attempts = new Map<string, number[]>();

  function close(token: string) {
    const session = sessions.get(token);
    if (!session) return false;
    sessions.delete(token);
    for (const resolve of session.pending.values()) resolve("");
    session.pending.clear();
    try {
      session.socket.close();
    } catch {
      /* already closed */
    }
    return true;
  }

  function sweep() {
    const t = now();
    for (const [token, session] of sessions) if (t - session.lastUsed > idleMs || t - session.createdAt > lifeMs) close(token);
    for (const [ip, list] of attempts) {
      const fresh = list.filter((at) => t - at < ATTEMPT_WINDOW_MS);
      if (fresh.length) attempts.set(ip, fresh);
      else attempts.delete(ip);
    }
  }
  const timer = setInterval(sweep, 30_000);
  (timer as any).unref?.();

  async function connect({ host, port, password, secure }: { host: unknown; port: unknown; password: unknown; secure?: unknown }, clientIp: string) {
    sweep();
    const name = String(host ?? "").trim().toLowerCase().replace(/^wss?:\/\//, "").replace(/\/.*$/, "");
    const portNumber = Math.trunc(Number(port));
    const pass = String(password ?? "");
    if (!name || (!isIP(name) && !HOSTNAME.test(name))) throw new KitRconError("Enter the server's IP address or host name.");
    if (!Number.isFinite(portNumber) || portNumber < 1024 || portNumber > 65535) throw new KitRconError("Enter the WebRCON port (1024 to 65535).");
    if (!pass || pass.length > 128 || /[\u0000-\u001f\u007f]/.test(pass)) throw new KitRconError("Enter the WebRCON password.");

    const recent = (attempts.get(clientIp) ?? []).filter((at) => now() - at < ATTEMPT_WINDOW_MS);
    if (recent.length >= ATTEMPTS_PER_WINDOW) throw new KitRconError("Too many connection attempts. Wait a few minutes and try again.", 429);
    recent.push(now());
    attempts.set(clientIp, recent);
    if ([...sessions.values()].filter((session) => session.ip === clientIp).length >= MAX_PER_IP) {
      throw new KitRconError("You already have two servers connected. Disconnect one first.", 429);
    }
    if (sessions.size >= MAX_TOTAL) throw new KitRconError("The Kit Builder is busy. Try again in a few minutes.", 503);

    let addresses: string[];
    try {
      addresses = isIP(name) ? [name] : (await resolveAll(name)).map((entry) => entry.address);
    } catch {
      throw new KitRconError("That host name could not be found.");
    }
    if (!addresses.length || (!options.allowPrivate && addresses.some((address) => !isPublicAddress(address)))) {
      throw new KitRconError("That address is not a public game server.");
    }
    const ip = addresses[0];
    const hostForUrl = secure ? name : isIP(ip) === 6 ? `[${ip}]` : ip;
    const url = `${secure ? "wss" : "ws"}://${hostForUrl}:${portNumber}/${encodeURIComponent(pass)}`;

    const socket = new WebSocketImpl(url);
    const label = `${name}:${portNumber}`;
    const session: Session = { socket, ip: clientIp, label, createdAt: now(), lastUsed: now(), nextId: 100, pending: new Map(), recent: [] };

    // Not every server sends a Welcome frame, so ask for serverinfo and treat the first answer as the handshake.
    const info = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const done = (error: Error | null, value = "") => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (error) {
          try {
            socket.close();
          } catch {
            /* ignore */
          }
          reject(error);
        } else resolve(value);
      };
      const timeout = setTimeout(() => done(new KitRconError("The server did not answer. Check the address, port and password.", 502)), timeoutMs);
      socket.addEventListener("open", () => socket.send(JSON.stringify({ Identifier: 1, Message: "serverinfo", Name: "WebRcon" })));
      socket.addEventListener("message", (event: any) => {
        let frame: any;
        try {
          frame = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!settled) {
          done(null, String(frame?.Message ?? ""));
          return;
        }
        const id = Number(frame?.Identifier);
        const waiting = session.pending.get(id);
        if (waiting) {
          session.pending.delete(id);
          waiting(String(frame?.Message ?? ""));
        }
      });
      socket.addEventListener("close", () => {
        done(new KitRconError("The server closed the connection. The password may be wrong.", 502));
        for (const [token, entry] of sessions) if (entry === session) close(token);
      });
      socket.addEventListener("error", () => done(new KitRconError("Could not reach the server. Check the address, port and that WebRCON is on.", 502)));
    });

    let hostname = "";
    try {
      hostname = String(JSON.parse(info)?.Hostname ?? "").slice(0, 120);
    } catch {
      hostname = "";
    }
    const token = randomBytes(24).toString("base64url");
    sessions.set(token, session);
    return { token, label, hostname, idleMinutes: Math.round(idleMs / 60_000) };
  }

  async function command(token: unknown, text: unknown, clientIp: string) {
    const session = sessions.get(String(token ?? ""));
    if (!session || session.ip !== clientIp) throw new KitRconError("This server connection has ended. Connect again.", 410);
    const cmd = String(text ?? "").trim();
    if (!isKitCommand(cmd)) throw new KitRconError("Only Rust Console kit commands can be sent from the Kit Builder.");
    const t = now();
    session.recent = session.recent.filter((at) => t - at < 60_000);
    if (session.recent.length >= COMMANDS_PER_MINUTE) throw new KitRconError("Too many commands in a minute. Slow down a little.", 429);
    session.recent.push(t);
    session.lastUsed = t;
    const id = (session.nextId += 1);
    const output = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => {
        session.pending.delete(id);
        reject(new KitRconError("The server did not answer that command.", 504));
      }, timeoutMs);
      session.pending.set(id, (value) => {
        clearTimeout(timeout);
        resolve(value);
      });
      try {
        session.socket.send(JSON.stringify({ Identifier: id, Message: cmd, Name: "WebRcon" }));
      } catch {
        clearTimeout(timeout);
        session.pending.delete(id);
        reject(new KitRconError("This server connection has ended. Connect again.", 410));
      }
    });
    return { output: output.slice(0, 20_000) };
  }

  function disconnect(token: unknown, clientIp: string) {
    const session = sessions.get(String(token ?? ""));
    if (!session || session.ip !== clientIp) return false;
    return close(String(token));
  }

  return { connect, command, disconnect, sessionsForTests: sessions, sweep };
}
