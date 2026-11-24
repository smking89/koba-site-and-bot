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
 *   npm run app-icons              draw the PNGs only
 *   npm run app-icons -- --upload  also upload them with DISCORD_TOKEN
 */
const ICONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'icons');
const SIZE = 128;

async function draw(name) {
  const file = ['svg', 'png'].map((ext) => join(ICONS, `${name}.${ext}`)).find((path) => existsSync(path));
  if (!file) throw new Error(`No artwork for ${name} in assets/icons.`);
  const image = await loadImage(file);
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
  return response.json();
}

async function main() {
  mkdirSync(join(ICONS, 'png'), { recursive: true });
  const art = new Map();
  for (const name of APP_ICONS) {
    const png = await draw(name);
    art.set(name, png);
    writeFileSync(join(ICONS, 'png', `${name}.png`), png);
  }
  console.log(`Drew ${art.size} icons in assets/icons/png.`);
  if (!process.argv.includes('--upload')) return;

  const appId = process.env.DISCORD_CLIENT_ID;
  if (!appId || !process.env.DISCORD_TOKEN) throw new Error('Set DISCORD_TOKEN and DISCORD_CLIENT_ID.');
  const { items } = await api(`/applications/${appId}/emojis`);
  for (const [name, png] of art) {
    const found =
      items.find((item) => item.name === appIconName(name)) ??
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
