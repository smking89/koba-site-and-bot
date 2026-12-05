#!/usr/bin/env node
// Draws the four streak badges the site shows on profiles and in the badge list.
//
// The art is generated here rather than shipped from an asset pack, so the badges
// are project artwork and can be regenerated at any size. Run from kobabot/:
//   node scripts/generate-streak-badges.js

import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SIZE = 256;
const OUT = fileURLToPath(new URL('../../public/assets/streaks/', import.meta.url));

try {
  GlobalFonts.registerFromPath(fileURLToPath(new URL('../assets/fonts/inter-700.woff2', import.meta.url)), 'KobaStreak');
} catch { /* system sans */ }

const BADGES = [
  { days: 3, inner: '#d08a4a', outer: '#6b3a12', label: 'Bronze' },
  { days: 7, inner: '#cfd6e6', outer: '#5a6273', label: 'Silver' },
  { days: 14, inner: '#ffc21f', outer: '#7a4a00', label: 'Gold' },
  { days: 30, inner: '#ff4d9d', outer: '#7a1046', label: 'Phoenix' },
];

function badge({ days, inner, outer }) {
  const canvas = createCanvas(SIZE, SIZE);
  const g = canvas.getContext('2d');
  const c = SIZE / 2;

  // A soft rim glow, then the flame silhouette.
  const glow = g.createRadialGradient(c, c, SIZE * 0.12, c, c, c);
  glow.addColorStop(0, `${inner}88`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, SIZE, SIZE);

  const s = SIZE * 0.86;
  g.fillStyle = outer;
  g.beginPath();
  g.moveTo(c, c + s * 0.5);
  g.quadraticCurveTo(c - s * 0.55, c + s * 0.1, c - s * 0.3, c - s * 0.2);
  g.quadraticCurveTo(c - s * 0.2, c - s * 0.05, c - s * 0.1, c - s * 0.12);
  g.quadraticCurveTo(c - s * 0.12, c - s * 0.45, c + s * 0.02, c - s * 0.5);
  g.quadraticCurveTo(c + s * 0.02, c - s * 0.2, c + s * 0.16, c - s * 0.14);
  g.quadraticCurveTo(c + s * 0.3, c - s * 0.2, c + s * 0.3, c - s * 0.05);
  g.quadraticCurveTo(c + s * 0.55, c + s * 0.05, c, c + s * 0.5);
  g.closePath();
  g.fill();

  g.fillStyle = inner;
  g.beginPath();
  g.moveTo(c, c + s * 0.38);
  g.quadraticCurveTo(c - s * 0.36, c + s * 0.06, c - s * 0.16, c - s * 0.18);
  g.quadraticCurveTo(c - s * 0.04, c + s * 0.02, c + s * 0.04, c - s * 0.24);
  g.quadraticCurveTo(c + s * 0.24, c - s * 0.05, c + s * 0.16, c + s * 0.1);
  g.quadraticCurveTo(c + s * 0.3, c + s * 0.12, c, c + s * 0.38);
  g.closePath();
  g.fill();

  // The streak length sits in the flame.
  g.fillStyle = '#20160a';
  g.font = '700 84px KobaStreak, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(days), c, c + SIZE * 0.1);

  return canvas.toBuffer('image/png');
}

mkdirSync(OUT, { recursive: true });
for (const spec of BADGES) {
  const file = `${OUT}streak-${spec.days}.png`;
  writeFileSync(file, badge(spec));
  console.log(`${spec.label.padEnd(8)} -> public/assets/streaks/streak-${spec.days}.png`);
}
