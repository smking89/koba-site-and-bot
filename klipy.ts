// GIFs in KOBA Rivals chat, from KLIPY (klipy.com). The API key sits in KLIPY's URL path, so every call goes through
// koba.games and the key never reaches the app. KLIPY sees a scrambled per-player id (customer_id), never the
// account id. Only pictures on KLIPY's own image hosts can be sent in a chat.
import { createHash } from "node:crypto";

export type GifFile = { url: string; width: number; height: number };
export type Gif = { id: string; title: string; preview: GifFile; full: GifFile };

const key = () => process.env.KLIPY_API_KEY || "";
const base = () => (process.env.KLIPY_API_BASE || "https://api.klipy.com/api/v1").replace(/\/+$/, "");
export const klipyReady = () => Boolean(key());

/** The id KLIPY sees for a player: stable, but can't be turned back into the KOBA account id. */
export const klipyCustomerId = (accountId: string) => createHash("sha256").update(`koba-klipy:${accountId}`).digest("hex").slice(0, 32);

const IMAGE_HOSTS = ["klipy.com", "klipy.co"];
export function klipyImageAllowed(address: unknown) {
  try {
    const url = new URL(String(address));
    return url.protocol === "https:" && IMAGE_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

const SLUG = /^[A-Za-z0-9_-]{1,120}$/;
const size = (value: unknown) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n > 0 && n <= 4000 ? n : 0;
};
const file = (sizes: any, names: string[]): GifFile | null => {
  for (const name of names) {
    const formats = sizes?.[name];
    for (const kind of ["webp", "gif"]) {
      const f = formats?.[kind];
      if (f && klipyImageAllowed(f.url) && size(f.width) && size(f.height)) return { url: String(f.url), width: size(f.width), height: size(f.height) };
    }
  }
  return null;
};

/** One KLIPY item -> a GIF the app can show, or null (ads and anything without a usable picture are left out). */
export function gifFromItem(item: any): Gif | null {
  if (!item || typeof item !== "object" || !SLUG.test(String(item.slug ?? ""))) return null;
  if (item.type && !/gif/i.test(String(item.type))) return null;
  const preview = file(item.file, ["sm", "xs", "md"]);
  const full = file(item.file, ["md", "hd", "sm"]);
  if (!preview || !full) return null;
  return { id: String(item.slug), title: String(item.title ?? "").slice(0, 120), preview, full };
}

/** Trending GIFs, or a search when `q` is given. 24 a page. */
export async function klipyGifs(opts: { q?: string; page?: number; customerId: string; locale?: string }, fetcher: typeof fetch = fetch) {
  if (!klipyReady()) throw new Error("GIFs aren't set up yet.");
  const q = String(opts.q ?? "").trim().slice(0, 60);
  const params = new URLSearchParams({ page: String(Math.max(1, Math.min(50, Math.floor(opts.page ?? 1)))), per_page: "24", customer_id: opts.customerId, locale: opts.locale || "en" });
  if (q) params.set("q", q);
  const res = await fetcher(`${base()}/${encodeURIComponent(key())}/gifs/${q ? "search" : "trending"}?${params}`, { signal: AbortSignal.timeout(10_000) });
  // Never repeat KLIPY's URL or body: the key is in the URL.
  if (!res.ok) throw new Error(res.status === 429 ? "Too many GIF searches right now. Try again in a bit." : "GIFs aren't available right now.");
  const body = (await res.json().catch(() => null)) as any;
  const items: unknown[] = Array.isArray(body?.data?.data) ? body.data.data : [];
  return { gifs: items.map(gifFromItem).filter((g): g is Gif => Boolean(g)), hasNext: Boolean(body?.data?.has_next) };
}

/** Tells KLIPY a GIF was sent (their share count). Best effort: chat never waits on it or fails because of it. */
export async function klipyShared(id: string, customerId: string, fetcher: typeof fetch = fetch) {
  if (!klipyReady() || !SLUG.test(id)) return;
  await fetcher(`${base()}/${encodeURIComponent(key())}/gifs/share/${encodeURIComponent(id)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customer_id: customerId }),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => undefined);
}

/** A GIF a player is sending: only KLIPY pictures, with sane sizes. */
export function cleanSentGif(input: unknown): GifFile & { id: string } | null {
  const g = input as any;
  if (!g || typeof g !== "object" || !SLUG.test(String(g.id ?? "")) || !klipyImageAllowed(g.url)) return null;
  const width = size(g.width), height = size(g.height);
  if (!width || !height) return null;
  return { id: String(g.id), url: String(g.url), width, height };
}

/** At most `max` GIF searches per player per minute (KLIPY test keys allow 100 calls an hour in total). */
export function allowGifSearch(hits: Map<string, number[]>, who: string, now = Date.now(), max = 20) {
  const recent = (hits.get(who) ?? []).filter((at) => now - at < 60_000);
  if (recent.length >= max) return false;
  recent.push(now);
  hits.set(who, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value as string);
  return true;
}
