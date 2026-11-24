#!/usr/bin/env node
// Import Rust item artwork into the public Kit Builder.
//
// Source order:
//   1. Icons already bundled in kobabot/assets/items/<shortname>.<ext>
//   2. Remote catalogue image URLs (usually the Corrosion Hour Rust item DB)
//
// Successful images are written to public/assets/items/ and catalog.json is
// rewritten to use those local paths. Failed downloads keep their original URL
// so the Kit Builder can still try to display them at runtime.
//
// Usage:
//   node scripts/import-item-icons.mjs
//   node scripts/import-item-icons.mjs --dry-run --limit 10
//   node scripts/import-item-icons.mjs --force --concurrency 6

import { access, copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};
const IMAGE_EXTS = [...new Set(Object.values(IMAGE_TYPES))];
const MAX_BYTES = 3 * 1024 * 1024;

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : true;
}

const dryRun = Boolean(arg("dry-run", false));
const force = Boolean(arg("force", false));
const limit = Math.max(0, Number(arg("limit", 0)) || 0);
const concurrency = Math.max(1, Math.min(16, Number(arg("concurrency", 6)) || 6));
const catalogPath = path.resolve(ROOT, String(arg("catalog", "catalog.json")));
const outputDir = path.resolve(ROOT, String(arg("out", "public/assets/items")));
const sourceDir = path.resolve(ROOT, String(arg("source", "kobabot/assets/items")));

const safeName = (shortname) => String(shortname).replace(/[^a-z0-9._-]+/gi, "_").toLowerCase();
const localUrl = (file) => `/assets/items/${file}`;

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function findOutput(shortname) {
  const base = safeName(shortname);
  for (const ext of IMAGE_EXTS) {
    const file = path.join(outputDir, `${base}.${ext}`);
    if (await exists(file)) return file;
  }
  return null;
}

async function findSource(shortname) {
  const base = safeName(shortname);
  for (const ext of IMAGE_EXTS) {
    const file = path.join(sourceDir, `${base}.${ext}`);
    if (await exists(file)) return file;
  }
  return null;
}

function looksLikeImage(buffer) {
  if (!buffer || buffer.length < 12) return false;
  const hex = buffer.subarray(0, 12).toString("hex");
  return (
    hex.startsWith("89504e47") || // PNG
    hex.startsWith("ffd8ff") || // JPEG
    hex.startsWith("47494638") || // GIF
    (hex.startsWith("52494646") && buffer.subarray(8, 12).toString("ascii") === "WEBP") || // WebP
    buffer.subarray(4, 12).toString("ascii").includes("ftypavif") // AVIF
  );
}

function extensionFor(response, url, buffer) {
  const type = String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (IMAGE_TYPES[type]) return IMAGE_TYPES[type];
  const urlExt = path.extname(new URL(url).pathname).slice(1).toLowerCase();
  if (urlExt === "jpeg") return "jpg";
  if (IMAGE_EXTS.includes(urlExt)) return urlExt;
  const hex = buffer.subarray(0, 12).toString("hex");
  if (hex.startsWith("89504e47")) return "png";
  if (hex.startsWith("ffd8ff")) return "jpg";
  if (hex.startsWith("47494638")) return "gif";
  if (hex.startsWith("52494646")) return "webp";
  return null;
}

async function download(url) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(25_000),
        headers: {
          accept: "image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.5",
          "user-agent": "KOBA-item-icon-importer/1.0 (+https://koba.games)",
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const length = Number(response.headers.get("content-length") || 0);
      if (length > MAX_BYTES) throw new Error(`image is larger than ${MAX_BYTES} bytes`);
      const buffer = Buffer.from(await response.arrayBuffer());
      if (!buffer.length) throw new Error("empty response");
      if (buffer.length > MAX_BYTES) throw new Error(`image is larger than ${MAX_BYTES} bytes`);
      if (!looksLikeImage(buffer)) throw new Error("response is not a supported image");
      const ext = extensionFor(response, url, buffer);
      if (!ext) throw new Error("unknown image format");
      return { buffer, ext };
    } catch (error) {
      lastError = error;
      if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw lastError ?? new Error("download failed");
}

async function mapLimit(list, max, worker) {
  let cursor = 0;
  const results = new Array(list.length);
  async function run() {
    while (cursor < list.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(list[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(max, list.length) }, run));
  return results;
}

const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const allItems = Array.isArray(catalog.items) ? catalog.items : [];
const items = limit ? allItems.slice(0, limit) : allItems;
if (!dryRun) await mkdir(outputDir, { recursive: true });

const stats = { copied: 0, downloaded: 0, already: 0, failed: 0, missing: 0 };
let done = 0;

await mapLimit(items, concurrency, async (item) => {
  const shortname = String(item.shortname || "").trim();
  const remoteCandidate = String(item.imageRemote || item.image || "");
  const remote = /^https?:\/\//i.test(remoteCandidate) ? remoteCandidate : "";

  if (shortname) {
    if (!force) {
      const existing = await findOutput(shortname);
      if (existing) {
        item.image = localUrl(path.basename(existing));
        if (remote) item.imageRemote = remote;
        stats.already += 1;
        done += 1;
        return;
      }
    }

    const source = await findSource(shortname);
    if (source) {
      const target = path.join(outputDir, `${safeName(shortname)}${path.extname(source).toLowerCase()}`);
      if (!dryRun) await copyFile(source, target);
      item.image = localUrl(path.basename(target));
      if (remote) item.imageRemote = remote;
      stats.copied += 1;
      done += 1;
      return;
    }
  }

  if (!remote) {
    stats.missing += 1;
    done += 1;
    return;
  }

  try {
    const { buffer, ext } = await download(remote);
    const file = `${safeName(shortname || path.basename(new URL(remote).pathname, path.extname(new URL(remote).pathname)))}.${ext}`;
    const target = path.join(outputDir, file);
    if (!dryRun) await writeFile(target, buffer);
    item.image = localUrl(file);
    item.imageRemote = remote;
    stats.downloaded += 1;
  } catch (error) {
    stats.failed += 1;
    console.warn(`  ! ${shortname || item.name}: ${error instanceof Error ? error.message : error}`);
  } finally {
    done += 1;
    if (done % 50 === 0 || done === items.length) {
      console.log(`  ${done}/${items.length} processed · ${stats.downloaded} downloaded · ${stats.copied} copied · ${stats.already} already present · ${stats.failed} failed`);
    }
  }
});

if (!dryRun) {
  const temp = `${catalogPath}.tmp`;
  await writeFile(temp, `${JSON.stringify(catalog, null, 2)}\n`);
  await rename(temp, catalogPath);
}

console.log(
  JSON.stringify(
    {
      dryRun,
      catalog: path.relative(ROOT, catalogPath),
      output: path.relative(ROOT, outputDir),
      items: items.length,
      ...stats,
      localImages: allItems.filter((item) => String(item.image || "").startsWith("/assets/items/")).length,
      remoteImages: allItems.filter((item) => /^https?:\/\//i.test(String(item.image || ""))).length,
      withoutImage: allItems.filter((item) => !item.image).length,
    },
    null,
    2,
  ),
);
