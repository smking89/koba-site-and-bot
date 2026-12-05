#!/usr/bin/env node
// Build the item icon set for the public Kit Builder.
//
// Sources are local only:
//   1. Icons already present in public/assets/items/
//   2. Icons bundled with KOBAbot in kobabot/assets/items/
//
// Anything the two folders cannot cover is reported and left without an image,
// so the catalogue never carries a third-party image URL. Item names and artwork
// belong to Facepunch Studios and Double Eleven; the icons are used to identify
// items and KOBA is not affiliated with them.
//
// Usage:
//   node scripts/import-item-icons.mjs
//   node scripts/import-item-icons.mjs --dry-run --limit 10
//   node scripts/import-item-icons.mjs --force   # re-copy bundled icons over existing ones

import { access, copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IMAGE_EXTS = ["png", "jpg", "jpeg", "webp", "gif", "avif"];

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith("--") ? value : true;
}

const dryRun = Boolean(arg("dry-run", false));
const force = Boolean(arg("force", false));
const limit = Math.max(0, Number(arg("limit", 0)) || 0);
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

async function findImage(dir, shortname) {
  const base = safeName(shortname);
  for (const ext of IMAGE_EXTS) {
    const file = path.join(dir, `${base}.${ext}`);
    if (await exists(file)) return file;
  }
  return null;
}

const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const allItems = Array.isArray(catalog.items) ? catalog.items : [];
const items = limit ? allItems.slice(0, limit) : allItems;
if (!dryRun) await mkdir(outputDir, { recursive: true });

const stats = { copied: 0, already: 0, missing: 0, droppedRemote: 0 };

for (const item of items) {
  // Older catalogues stored the original third-party URL; nothing reads it, so it goes.
  if ("imageRemote" in item) {
    delete item.imageRemote;
    stats.droppedRemote += 1;
  }

  const shortname = String(item.shortname || "").trim();
  if (!shortname) {
    item.image = "";
    stats.missing += 1;
    continue;
  }

  const existing = await findImage(outputDir, shortname);
  if (existing && !force) {
    item.image = localUrl(path.basename(existing));
    stats.already += 1;
    continue;
  }

  const bundled = await findImage(sourceDir, shortname);
  if (!bundled) {
    // Nothing to copy from: keep the icon already published rather than blanking the row.
    if (existing) {
      item.image = localUrl(path.basename(existing));
      stats.already += 1;
    } else {
      item.image = "";
      stats.missing += 1;
    }
    continue;
  }

  const target = path.join(outputDir, `${safeName(shortname)}${path.extname(bundled).toLowerCase()}`);
  if (!dryRun) await copyFile(bundled, target);
  item.image = localUrl(path.basename(target));
  stats.copied += 1;
}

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
      withoutImage: allItems.filter((item) => !item.image).length,
      remoteImages: allItems.filter((item) => /^https?:\/\//i.test(String(item.image || ""))).length,
    },
    null,
    2,
  ),
);
