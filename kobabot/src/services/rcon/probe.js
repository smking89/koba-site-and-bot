import dns from 'node:dns/promises';
import net from 'node:net';
import WebSocket from 'ws';
import { env } from '../../config/env.js';
import { ValidationError } from '../../core/errors.js';

/**
 * Tests game-server connection details before they are saved, and turns the raw failure into a
 * sentence an owner can act on. Used by /setup, /doctor and "Add server".
 */

const HOST = /^(?:wss?:\/\/)?([A-Za-z0-9](?:[A-Za-z0-9.-]{0,118}[A-Za-z0-9])?)$/;

/** Addresses inside the bot's own machine or network. A server owner must not be able to reach those through the bot. */
const internal = new net.BlockList();
for (const [address, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) internal.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [['::', 127], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96]]) internal.addSubnet(address, prefix, 'ipv6');
export const isInternalAddress = (address) => {
  const family = net.isIP(address);
  // An IPv4 address written as IPv6. (A BlockList range for these would match every IPv4 address.)
  const mapped = /^::ffff:/i.test(String(address));
  return family === 0 || mapped || internal.check(address, family === 6 ? 'ipv6' : 'ipv4');
};

const INTERNAL_MESSAGE = 'That address is inside a private network. Use the public IP or host name from your game server provider.';

/** The plain host name from what the owner typed, checked and resolved. Throws a message they can act on. */
export async function resolveGameHost(value, { lookup = dns.lookup, allowPrivate = env.rcon.allowPrivate } = {}) {
  const match = HOST.exec(String(value ?? '').trim());
  if (!match) throw new ValidationError('Enter only the host name or IP, for example `123.45.67.89`. Leave out the port, spaces and any `http://`.');
  const name = match[1];
  let addresses;
  if (net.isIP(name)) addresses = [{ address: name, family: net.isIP(name) }];
  else {
    try {
      addresses = await lookup(name, { all: true });
    } catch {
      throw new ValidationError(`I could not find **${name}**. Check the spelling of the host name or IP.`);
    }
  }
  if (!allowPrivate && (addresses.length === 0 || addresses.some((entry) => isInternalAddress(entry.address)))) throw new ValidationError(INTERNAL_MESSAGE);
  return { name, address: addresses[0].address, family: addresses[0].family };
}

/** What a failed connection means and what to do about it. Never includes the password or the address with it. */
export function describeRconProblem({ code = '', message = '', closeCode = null, greeted = false } = {}) {
  const text = `${code} ${message}`;
  if (/ENOTFOUND|EAI_AGAIN/.test(text)) return { reason: 'host', text: 'The host name could not be found. Check the host or IP.' };
  if (/ECONNREFUSED/.test(text)) return { reason: 'refused', text: 'The server refused the connection. Check the RCON port, and that the game server is running.' };
  if (/ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|timed out|handshake has timed out/i.test(text)) return { reason: 'timeout', text: 'The server did not answer. Check the host and RCON port, and that a firewall is not blocking them.' };
  if (/Unexpected server response: 40[13]/.test(text)) return { reason: 'password', text: 'The server rejected the RCON password.' };
  if (/Unexpected server response|Parse Error|WRONG_VERSION|invalid|socket hang up|ECONNRESET/i.test(text)) return { reason: 'port', text: 'Something answered on that port, but it is not WebRCON. Check that you used the RCON port, not the game port.' };
  if (closeCode !== null && !greeted) return { reason: 'password', text: 'The server closed the connection straight away. That is nearly always a wrong RCON password.' };
  if (greeted === false && !text.trim()) return { reason: 'silent', text: 'The server accepted the connection but did not answer a command.' };
  return { reason: 'unknown', text: 'The connection failed. Check the host, RCON port and password.' };
}

/** Connects once, asks for server info, and disconnects. Resolves with the result; only bad input throws. */
export async function probeRcon({ host, port, password, timeoutMs = 8000, lookup, allowPrivate } = {}) {
  const target = await resolveGameHost(host, { ...(lookup ? { lookup } : {}), ...(allowPrivate === undefined ? {} : { allowPrivate }) });
  const secure = String(host).trim().startsWith('wss://');
  const literal = target.family === 6 ? `[${target.address}]` : target.address;
  return new Promise((resolve) => {
    let opened = false;
    let greeted = false;
    let done = false;
    // Connect to the address that was checked, so the name cannot point somewhere else a moment later.
    const socket = new WebSocket(`${secure ? 'wss' : 'ws'}://${secure ? target.name : literal}:${port}/${encodeURIComponent(password)}`, {
      handshakeTimeout: timeoutMs,
      followRedirects: false,
      maxPayload: 1024 * 1024,
      ...(secure ? { lookup: (_name, options, callback) => (options?.all ? callback(null, [{ address: target.address, family: target.family }]) : callback(null, target.address, target.family)) } : {}),
    });
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.on('error', () => undefined);
      socket.terminate();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: false, opened, ...(opened ? describeRconProblem({ greeted }) : describeRconProblem({ code: 'ETIMEDOUT' })) }), timeoutMs);
    socket.on('open', () => {
      opened = true;
      socket.send(JSON.stringify({ Identifier: 7001, Message: 'serverinfo', Name: 'WebRcon' }));
    });
    socket.on('message', (raw) => {
      let frame = null;
      try { frame = JSON.parse(raw.toString()); } catch { return; }
      if (frame?.Type === 'Welcome') { greeted = true; return; }
      if (Number(frame?.Identifier) !== 7001) return;
      let info = null;
      try { info = JSON.parse(String(frame.Message ?? '')); } catch { info = null; }
      finish({ ok: true, greeted, hostname: String(info?.Hostname ?? '').slice(0, 80), players: Number.isFinite(Number(info?.Players)) && info ? Number(info.Players) : null, maxPlayers: Number.isFinite(Number(info?.MaxPlayers)) && info ? Number(info.MaxPlayers) : null });
    });
    socket.on('error', (error) => finish({ ok: false, opened, ...describeRconProblem({ code: error?.code, message: error?.message }) }));
    socket.on('close', (closeCode) => finish({ ok: false, opened, ...describeRconProblem({ closeCode, greeted }) }));
  });
}
