#!/usr/bin/env node
/**
 * Kit Builder server connections (kit-rcon.ts). Checks the command and address rules directly, then runs the
 * temporary WebRCON flow against a fake Rust Console server: connect, wrong password, kit commands only, the
 * connection belongs to the visitor's address, per-address limits, and that disconnecting really closes it.
 *
 *   npm run kitrcon:check
 */
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const { WebSocketServer } = createRequire(join(ROOT, "kobabot", "package.json"))("ws");
const { isKitCommand, isPublicAddress, visitorKey } = await import(join(ROOT, "kit-rcon.ts"));

let failures = 0;
let checks = 0;
const check = (label, ok, detail = "") => {
  checks += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};

// ── rules ───────────────────────────────────────────────────────────────────
for (const command of ['kit list', 'kit info "Starter"', 'kit delete "VIP Kit"', 'kit add "Starter" "rifle.ak" "1" "1" "Belt"', 'kit add "Starter" "stone.pickaxe" 1 1 Main', 'kit remove "Starter" "3"', 'kit edit "Starter" changename "Starter 2"']) {
  check(`allowed: ${command}`, isKitCommand(command));
}
for (const command of ['say hi', 'kit list; quit', 'kit info "a"\nquit', 'kit add "a" "rifle.ak" "1" "1" "Main"; ban x', 'inventory.giveto "x" "rifle.ak" 1', 'kit info "a" ; quit', 'kit info "a";quit', 'kit delete "a" extra', 'kit add "a\\" b" "rifle.ak"']) {
  check(`refused: ${JSON.stringify(command)}`, !isKitCommand(command));
}
for (const ip of ["8.8.8.8", "203.0.114.5", "2606:4700::1111"]) check(`public: ${ip}`, isPublicAddress(ip));
for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1", "2002:7f00:1::1", "not-an-ip",
  "::7f00:1", "::127.0.0.1", "::ffff:0:7f00:1", "0:0:0:0:0:ffff:7f00:1", "0::ffff:a00:1", "2001:0:5ef5:79fd::1", "2001:db8::1", "fd12:3456::1", "FE80::1"]) {
  check(`not public: ${ip}`, !isPublicAddress(ip));
}

check("IPv6 visitors are grouped by /64", visitorKey("2606:4700:10:20::1") === visitorKey("2606:4700:10:20:ffff::9") && visitorKey("2606:4700:10:21::1") !== visitorKey("2606:4700:10:20::1") && visitorKey("8.8.8.8") === "8.8.8.8", `${visitorKey("2606:4700:10:20::1")} ${visitorKey("2606:4700:10:20:ffff::9")}`);
check("IPv4 written as IPv6 is that IPv4 visitor, not one shared group", visitorKey("::ffff:203.0.113.5") === "203.0.113.5" && visitorKey("::ffff:203.0.113.6") !== visitorKey("::ffff:203.0.113.5"), `${visitorKey("::ffff:203.0.113.5")}`);
check("compressed IPv6 is expanded before grouping", visitorKey("2001::1:2:3:4:5:6") === "2001:0:1:2::/64" && visitorKey("2001:0:1:2::9") === visitorKey("2001::1:2:3:4:5:6") && visitorKey("2001:db8::1") === "2001:db8:0:0::/64", `${visitorKey("2001::1:2:3:4:5:6")}`);

// ── fake Rust Console server ────────────────────────────────────────────────
const PASSWORD = "s3cret pass";
const received = [];
let openSockets = 0;
const game = new WebSocketServer({ host: "127.0.0.1", port: 0 });
game.on("connection", (socket, req) => {
  if (decodeURIComponent(req.url.slice(1)) !== PASSWORD) return socket.close(1008, "bad password");
  openSockets += 1;
  socket.on("close", () => (openSockets -= 1));
  socket.on("message", (raw) => {
    const frame = JSON.parse(String(raw));
    received.push(frame.Message);
    const reply = (Message) => socket.send(JSON.stringify({ Identifier: frame.Identifier, Message, Type: "Generic" }));
    if (frame.Message === "serverinfo") return reply(JSON.stringify({ Hostname: "Fake Console Server", Players: 3 }));
    if (frame.Message === "kit list") return reply('Kits:\n"Starter"\n"VIP Kit"');
    if (frame.Message === 'kit info "Starter"') return reply("Kit Starter\n[1] rifle.ak x1 Belt\n[2] hoodie x1 Wear\n[3] bandage x5 Main");
    return reply(`ok: ${frame.Message}`);
  });
});
await new Promise((resolve) => game.once("listening", resolve));
const gamePort = game.address().port;

const temp = mkdtempSync(join(tmpdir(), "koba-kitrcon-"));
for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) cpSync(join(ROOT, file), join(temp, file));
symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");
const children = [];
async function boot(port, env) {
  const child = spawn(process.execPath, ["--experimental-strip-types", "server.ts"], { cwd: temp, stdio: ["ignore", "ignore", "pipe"], env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", ...env } });
  child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
  children.push(child);
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).status < 500) return;
    } catch {
      /* starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("the dashboard did not start");
}
const post = async (port, path, body, headers = {}) => {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { status: res.status, ...(await res.json().catch(() => ({}))) };
};

try {
  const open = 9700 + Math.floor(Math.random() * 40);
  await boot(open, { KIT_RCON_ALLOW_PRIVATE: "true" });
  const target = { host: "127.0.0.1", port: gamePort };

  const wrong = await post(open, "/api/kit-rcon/connect", { ...target, password: "nope" });
  check("a wrong password is refused", !wrong.ok && /closed|password|answer/i.test(wrong.error), JSON.stringify(wrong));
  const lowPort = await post(open, "/api/kit-rcon/connect", { host: "127.0.0.1", port: 22, password: PASSWORD });
  check("ports below 1024 are refused", lowPort.status === 400, JSON.stringify(lowPort));
  const conn = await post(open, "/api/kit-rcon/connect", { ...target, password: PASSWORD });
  check("connects and reads the server name", conn.ok && conn.hostname === "Fake Console Server" && typeof conn.token === "string" && conn.token.length >= 24, JSON.stringify(conn));
  check("the password is not sent back", !JSON.stringify(conn).includes(PASSWORD));
  const list = await post(open, "/api/kit-rcon/command", { token: conn.token, command: "kit list" });
  check("kit list returns the server's answer", list.ok && list.output.includes('"VIP Kit"'), JSON.stringify(list));
  const other = await post(open, "/api/kit-rcon/command", { token: conn.token, command: "say hello" });
  check("a non-kit command is refused before reaching the server", other.status === 400 && !received.includes("say hello"), JSON.stringify(other));
  const sneaky = await post(open, "/api/kit-rcon/command", { token: conn.token, command: 'kit info "a"; quit' });
  check("a chained command is refused", sneaky.status === 400 && !received.some((m) => m.includes("quit")), JSON.stringify(sneaky));
  const elsewhere = await post(open, "/api/kit-rcon/command", { token: conn.token, command: "kit list" }, { "x-forwarded-for": "198.51.100.7" });
  check("the connection only works for the visitor who opened it", elsewhere.status === 410, JSON.stringify(elsewhere));
  // A visitor can write anything at the start of X-Forwarded-For; the proxy's own entry is the last one.
  const spoofed = await post(open, "/api/kit-rcon/command", { token: conn.token, command: "kit list" }, { "x-forwarded-for": "198.51.100.7, 127.0.0.1" });
  check("a faked first X-Forwarded-For entry does not change who the visitor is", spoofed.ok === true, JSON.stringify(spoofed));
  const wss = await post(open, "/api/kit-rcon/connect", { ...target, password: PASSWORD, secure: true });
  check("wss is refused (it would connect by name, not the checked address)", wss.status === 400 && /wss/i.test(wss.error), JSON.stringify(wss));
  const second = await post(open, "/api/kit-rcon/connect", { ...target, password: PASSWORD });
  const third = await post(open, "/api/kit-rcon/connect", { ...target, password: PASSWORD });
  check("a visitor can hold two connections, not three", second.ok && third.status === 429, `${second.ok} ${third.status}`);
  await post(open, "/api/kit-rcon/disconnect", { token: second.token });
  await new Promise((resolve) => setTimeout(resolve, 300));
  const before = openSockets;
  const closed = await post(open, "/api/kit-rcon/disconnect", { token: conn.token });
  await new Promise((resolve) => setTimeout(resolve, 300));
  check("disconnecting closes the game connection", closed.ok && closed.closed === true && openSockets === before - 1, `${JSON.stringify(closed)} open ${before}→${openSockets}`);
  const after = await post(open, "/api/kit-rcon/command", { token: conn.token, command: "kit list" });
  check("a closed connection cannot be used again", after.status === 410, JSON.stringify(after));
  // Five wrong passwords lock that visitor out of that server, but not the real owner on another address.
  for (let index = 0; index < 5; index += 1) await post(open, "/api/kit-rcon/connect", { ...target, password: `guess-${index}` }, { "x-forwarded-for": "203.0.114.9" });
  const lockedOut = await post(open, "/api/kit-rcon/connect", { ...target, password: PASSWORD }, { "x-forwarded-for": "203.0.114.9" });
  check("five wrong passwords lock that visitor out of that server", lockedOut.status === 429 && /failed attempts/i.test(lockedOut.error), JSON.stringify(lockedOut));
  const owner = await post(open, "/api/kit-rcon/connect", { ...target, password: PASSWORD }, { "x-forwarded-for": "203.0.114.77" });
  check("a stranger's wrong guesses do not lock the owner out", owner.ok === true, JSON.stringify(owner));
  if (owner.token) await post(open, "/api/kit-rcon/disconnect", { token: owner.token }, { "x-forwarded-for": "203.0.114.77" });
  // IPv6 visitors share a /64, so rotating addresses inside it does not reset the count.
  for (let index = 0; index < 5; index += 1) await post(open, "/api/kit-rcon/connect", { ...target, password: `v6-${index}` }, { "x-forwarded-for": `2606:4700:10:20::${index + 1}` });
  const rotated = await post(open, "/api/kit-rcon/connect", { ...target, password: PASSWORD }, { "x-forwarded-for": "2606:4700:10:20::abcd" });
  check("rotating IPv6 addresses inside one /64 does not dodge the lock", rotated.status === 429, JSON.stringify(rotated));
  const targets = await fetch(`http://127.0.0.1:${open}/api/kit-builder/targets`).then((res) => res.json());
  check("signed-out visitors get no business servers", targets.ok && targets.business === false, JSON.stringify(targets));
  const business = await post(open, "/api/kit-builder/command", { guildId: "1", serverId: "all", command: "kit list" });
  check("server commands through KOBAbot need a Business account", business.status === 403, JSON.stringify(business));

  const strict = open + 40;
  await boot(strict, {});
  const local = await post(strict, "/api/kit-rcon/connect", { ...target, password: PASSWORD });
  check("by default, private addresses are refused", local.status === 400 && /public/i.test(local.error), JSON.stringify(local));
  const named = await post(strict, "/api/kit-rcon/connect", { host: "localhost.", port: gamePort, password: PASSWORD });
  check("an invalid or local host name is refused", named.status === 400, JSON.stringify(named));
} catch (error) {
  console.error(`\nkit rcon check failed: ${error?.stack ?? error}`);
  failures += 1;
} finally {
  for (const child of children) child.kill("SIGTERM");
  game.close();
  rmSync(temp, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} of ${checks} kit connection checks failed` : `\nAll ${checks} kit connection checks passed.`);
process.exit(failures ? 1 : 0);
