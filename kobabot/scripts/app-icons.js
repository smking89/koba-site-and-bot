import 'dotenv/config';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { APP_ICONS, appIconName } from '../src/ui/icons.js';

/**
 * Turns assets/icons into 128px PNGs (Discord does not accept SVG) in
 * assets/icons/png. With --upload it also creates any missing application
 * emojis and prints the APP_ICON_* lines to put in .env.
 *
 * An APP_ICON_* value in .env that is an https image link is used as that
 * icon's artwork instead of the file in assets/icons.
 *
 *   npm run app-icons                        draw the PNGs only
 *   npm run app-icons -- --upload            also upload the missing ones with DISCORD_TOKEN
 *   npm run app-icons -- --upload --replace  also delete and re-upload linked icons that already exist
 */
const ICONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'icons');
const SIZE = 128;

const MAX_BYTES = 10 * 1024 * 1024;

const envKey = (name) => `APP_ICON_${name.toUpperCase()}`;

/** The image link in .env for this icon, or ''. Ids and empty values use the bundled artwork. */
function linkFor(name) {
  const value = (process.env[envKey(name)] ?? '').trim();
  return /^https?:\/\//i.test(value) ? value : '';
}

async function download(name, link) {
  const fail = (why) => new Error(`${envKey(name)}: ${why}`);
  if (!/^https:/i.test(link)) throw fail('the link must start with https://');
  const response = await fetch(link, { signal: AbortSignal.timeout(20_000) }).catch((error) => {
    throw fail(`the link could not be opened (${error.message}).`);
  });
  const type = response.headers.get('content-type') ?? '';
  if (!response.ok) throw fail(`the link answered ${response.status}.`);
  if (!type.startsWith('image/')) {
    throw fail(`the link is not a direct image (${type || 'unknown type'}). Use the address that ends in .png.`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw fail('the image is larger than 10 MB.');
  return loadImage(bytes).catch(() => {
    throw fail('the image could not be read.');
  });
}

async function bundled(name) {
  const file = ['svg', 'png'].map((ext) => join(ICONS, `${name}.${ext}`)).find((path) => existsSync(path));
  if (!file) throw new Error(`No artwork for ${name} in assets/icons.`);
  return loadImage(file);
}

/** Linked art often has a wide transparent border, which makes a tiny emoji. Returns the visible part. */
function trim(image) {
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const { data, width, height } = context.getImageData(0, 0, image.width, image.height);
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] <= 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return image;
  const out = createCanvas(right - left + 1, bottom - top + 1);
  out.getContext('2d').drawImage(canvas, -left, -top);
  return out;
}

async function draw(name) {
  const link = linkFor(name);
  const image = link ? trim(await download(name, link)) : await bundled(name);
  const canvas = createCanvas(SIZE, SIZE);
  const inner = SIZE - 8;
  const scale = inner / Math.max(image.width, image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  canvas.getContext('2d').drawImage(image, (SIZE - width) / 2, (SIZE - height) / 2, width, height);
  return canvas.toBuffer('image/png');
}

async function api(path, options = {}) {
  const response = await fetch(`https://discord.com/api/v10${path}`, {
    ...options,
    headers: { Authorization: `Bot ${process.env.DISCORD_TOKEN}`, 'Content-Type': 'application/json' },
  });
  if (!response.ok) throw new Error(`Discord ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.status === 204 ? null : response.json();
}

async function main() {
  mkdirSync(join(ICONS, 'png'), { recursive: true });
  const art = new Map();
  for (const name of APP_ICONS) {
    const png = await draw(name);
    art.set(name, png);
    writeFileSync(join(ICONS, 'png', `${name}.png`), png);
  }
  const linked = APP_ICONS.filter(linkFor);
  console.log(`Drew ${art.size} icons in assets/icons/png (${linked.length} from links in .env).`);
  if (!process.argv.includes('--upload')) return;

  const appId = process.env.DISCORD_CLIENT_ID;
  if (!appId || !process.env.DISCORD_TOKEN) throw new Error('Set DISCORD_TOKEN and DISCORD_CLIENT_ID.');
  const { items } = await api(`/applications/${appId}/emojis`);
  for (const [name, png] of art) {
    let existing = items.find((item) => item.name === appIconName(name));
    // Discord cannot change an emoji's picture, so new artwork means a new emoji and a new id.
    if (existing && linkFor(name) && process.argv.includes('--replace')) {
      await api(`/applications/${appId}/emojis/${existing.id}`, { method: 'DELETE' });
      existing = null;
    } else if (existing && linkFor(name)) {
      console.error(`${appIconName(name)} is already on Discord, so its picture was kept. Add --replace to use your link.`);
    }
    const found =
      existing ??
      (await api(`/applications/${appId}/emojis`, {
        method: 'POST',
        body: JSON.stringify({ name: appIconName(name), image: `data:image/png;base64,${png.toString('base64')}` }),
      }));
    console.log(`APP_ICON_${name.toUpperCase()}=${found.id}`);
  }
}

main().catch((error) => {
  console.error(`App icons failed: ${error.message}`);
  process.exitCode = 1;
});
