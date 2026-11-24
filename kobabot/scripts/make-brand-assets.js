import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';

/**
 * Generates the dashboard brand assets from the source marks in assets/.
 * Run with: node scripts/make-brand-assets.js
 */

const BRAND_DIR = 'dashboard/public/brand';
mkdirSync(BRAND_DIR, { recursive: true });

function writeSized(source, size, path) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, size, size);
  writeFileSync(path, canvas.toBuffer('image/png'));
}

const favicon = await loadImage('assets/koba-favicon.png');
for (const size of [16, 32, 48, 180, 512]) {
  const name = size === 180 ? 'apple-touch-icon.png' : `favicon-${size}.png`;
  writeSized(favicon, size, `${BRAND_DIR}/${name}`);
  console.log(name, `${size}px`);
}
writeSized(favicon, 512, `${BRAND_DIR}/mark.png`);
writeSized(favicon, 512, `${BRAND_DIR}/koba-icon.png`);
writeSized(favicon, 512, 'dashboard/public/koba-icon.png');

// Embedded PNG so the SVG favicon needs no second request.
const icon64 = createCanvas(64, 64);
icon64.getContext('2d').drawImage(favicon, 0, 0, 64, 64);
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="KOBAbot">' +
  `<image width="64" height="64" href="data:image/png;base64,${icon64.toBuffer('image/png').toString('base64')}"/></svg>\n`;
writeFileSync(`${BRAND_DIR}/favicon.svg`, svg);
writeFileSync(`${BRAND_DIR}/mark-white.svg`, svg);
writeFileSync('dashboard/public/koba-logo.svg', svg);
console.log('favicon.svg, mark-white.svg, koba-logo.svg');

/** White silhouette of the mask for dark leaderboard cards. */
const mark = createCanvas(favicon.width, favicon.height);
const markCtx = mark.getContext('2d');
markCtx.drawImage(favicon, 0, 0);
const markData = markCtx.getImageData(0, 0, mark.width, mark.height);
for (let i = 0; i < markData.data.length; i += 4) {
  const ink = 255 - Math.min(markData.data[i], markData.data[i + 1], markData.data[i + 2]);
  const sourceAlpha = markData.data[i + 3];
  markData.data[i] = 255;
  markData.data[i + 1] = 255;
  markData.data[i + 2] = 255;
  markData.data[i + 3] = Math.min(255, Math.round(ink * 1.25 * (sourceAlpha / 255)));
}
markCtx.putImageData(markData, 0, 0);
writeFileSync(`${BRAND_DIR}/koba-mark-white.png`, mark.toBuffer('image/png'));
console.log('koba-mark-white.png');

/** The supplied official wordmark already has white KOBA lettering and a red mask. */
const wordmark = await loadImage('assets/koba-wordmark.png');
const word = createCanvas(wordmark.width, wordmark.height);
const wordCtx = word.getContext('2d');
wordCtx.drawImage(wordmark, 0, 0);
const wordData = wordCtx.getImageData(0, 0, word.width, word.height);
let minX = word.width;
let minY = word.height;
let maxX = -1;
let maxY = -1;
for (let y = 0; y < word.height; y += 1) {
  for (let x = 0; x < word.width; x += 1) {
    const alpha = wordData.data[(y * word.width + x) * 4 + 3];
    if (alpha > 8) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
}
const width = maxX - minX + 1;
const height = maxY - minY + 1;
const trimmed = createCanvas(width, height);
trimmed.getContext('2d').drawImage(word, minX, minY, width, height, 0, 0, width, height);
const scaled = createCanvas(600, Math.round((height * 600) / width));
scaled.getContext('2d').drawImage(trimmed, 0, 0, scaled.width, scaled.height);
writeFileSync(`${BRAND_DIR}/koba-wordmark-white.png`, scaled.toBuffer('image/png'));
console.log('koba-wordmark-white.png');
