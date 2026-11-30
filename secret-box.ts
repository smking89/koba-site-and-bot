/**
 * Encrypts small secrets KOBA must keep to work in the background (an Xbox refresh token, say) before they go in the
 * database. AES-256-GCM with a key from KOBA_DATA_KEY, or else a random key generated once in data/secret.key
 * (readable only by the site), so a copy of db.json alone doesn't reveal them.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

let key: Buffer | null = null;

function dataKey(file: string) {
  if (key) return key;
  const fromEnv = process.env.KOBA_DATA_KEY;
  if (fromEnv && /^[0-9a-f]{64}$/i.test(fromEnv)) return (key = Buffer.from(fromEnv, "hex"));
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return (key = Buffer.from(readFileSync(file, "utf8").trim(), "hex"));
}

export function seal(plain: string, keyFile: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", dataKey(keyFile), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}

export function open(sealed: string, keyFile: string): string | null {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", dataKey(keyFile), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
