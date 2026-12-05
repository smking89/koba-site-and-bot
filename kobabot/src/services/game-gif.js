import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { GIFEncoder, applyPalette, quantize } from '../vendor/gifenc.js';

/**
 * Animated GIFs for the instant games: Treasure Slots, Dice, Plinko, Lootbox and the Target Range.
 * Everything is drawn with shapes (no emoji or art files), so it looks the same on every machine.
 * The animation always ends on the real result, and the last frame stays on screen.
 */

const BG = '#12151f';
const PANEL = '#1b2030';
const GOLD = '#ffc21f';
const RED = '#f80801';
const GREEN = '#34c46a';
const MUTED = '#8a93a8';

let fontReady = false;
const font = (size) => {
  if (!fontReady) {
    fontReady = true;
    try { GlobalFonts.registerFromPath(fileURLToPath(new URL('../../assets/fonts/inter-700.woff2', import.meta.url)), 'KobaWheel'); } catch { /* system sans */ }
  }
  return `700 ${size}px KobaWheel, sans-serif`;
};

const easeOut = (t) => 1 - (1 - t) ** 3;
const clamp01 = (t) => Math.min(1, Math.max(0, t));
/** Small repeatable "random" so the same result always draws the same frames. */
const noise = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/**
 * @param {{ width: number, height: number, frames: number, frameMs?: number, holdMs?: number, draw: (g: any, i: number, t: number) => void }} spec
 */
export function encodeGif({ width, height, frames, frameMs = 70, holdMs = 6000, draw }) {
  const canvas = createCanvas(width, height);
  const g = canvas.getContext('2d');
  const all = [];
  for (let i = 0; i < frames; i += 1) {
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = BG;
    g.fillRect(0, 0, width, height);
    draw(g, i, i / (frames - 1));
    all.push(Uint8ClampedArray.from(g.getImageData(0, 0, width, height).data));
  }
  // One palette for every frame (sampled from a handful of them) so colours do not flicker.
  const picks = [0, Math.floor(frames / 3), Math.floor((2 * frames) / 3), frames - 1];
  const sample = new Uint8ClampedArray(all[0].length * picks.length);
  picks.forEach((p, k) => sample.set(all[p], k * all[0].length));
  const palette = quantize(sample, 256);
  const gif = GIFEncoder();
  all.forEach((data, i) => gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: i === frames - 1 ? holdMs : frameMs, repeat: -1 }));
  gif.finish();
  const out = Buffer.from(gif.bytes());
  out.durationMs = (frames - 1) * frameMs; // how long the animation runs, so a message can wait before showing the result
  return out;
}

const roundRect = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };

/* ---------------------------------------------------------------- Treasure Slots */

/** One slot symbol drawn with shapes, centred on (cx, cy), about `s` pixels tall. */
function drawSymbol(g, key, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  const r = s / 2;
  if (key === 'coin') {
    g.fillStyle = '#e0a400'; g.beginPath(); g.arc(0, 0, r * 0.82, 0, Math.PI * 2); g.fill();
    g.fillStyle = GOLD; g.beginPath(); g.arc(0, 0, r * 0.68, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#e0a400'; g.font = font(Math.round(r * 0.9)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('K', 0, 2);
  } else if (key === 'gem') {
    g.fillStyle = '#38bdf8'; g.beginPath(); g.moveTo(-r * 0.7, -r * 0.2); g.lineTo(-r * 0.4, -r * 0.7); g.lineTo(r * 0.4, -r * 0.7); g.lineTo(r * 0.7, -r * 0.2); g.lineTo(0, r * 0.8); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.moveTo(-r * 0.4, -r * 0.7); g.lineTo(0, -r * 0.2); g.lineTo(-r * 0.7, -r * 0.2); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(r * 0.4, -r * 0.7); g.lineTo(0, -r * 0.2); g.lineTo(r * 0.7, -r * 0.2); g.closePath(); g.fillStyle = 'rgba(255,255,255,0.22)'; g.fill();
  } else if (key === 'chest') {
    g.fillStyle = '#8b5a2b'; roundRect(g, -r * 0.8, -r * 0.1, r * 1.6, r * 0.8, 6); g.fill();
    g.fillStyle = '#a6702f'; g.beginPath(); g.arc(0, -r * 0.1, r * 0.8, Math.PI, 0); g.fill();
    g.fillStyle = GOLD; g.fillRect(-r * 0.08, -r * 0.7, r * 0.16, r * 1.4); g.fillRect(-r * 0.16, r * 0.0, r * 0.32, r * 0.28);
  } else if (key === 'rocket') {
    g.rotate(Math.PI / 4);
    g.fillStyle = '#e5e7eb'; g.beginPath(); g.ellipse(0, 0, r * 0.32, r * 0.78, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = RED; g.beginPath(); g.moveTo(-r * 0.32, -r * 0.35); g.quadraticCurveTo(0, -r * 1.05, r * 0.32, -r * 0.35); g.closePath(); g.fill();
    g.fillStyle = '#38bdf8'; g.beginPath(); g.arc(0, -r * 0.05, r * 0.15, 0, Math.PI * 2); g.fill();
    g.fillStyle = RED; g.beginPath(); g.moveTo(-r * 0.32, r * 0.35); g.lineTo(-r * 0.62, r * 0.75); g.lineTo(-r * 0.2, r * 0.6); g.fill(); g.beginPath(); g.moveTo(r * 0.32, r * 0.35); g.lineTo(r * 0.62, r * 0.75); g.lineTo(r * 0.2, r * 0.6); g.fill();
    g.fillStyle = GOLD; g.beginPath(); g.moveTo(-r * 0.16, r * 0.75); g.lineTo(0, r * 1.05); g.lineTo(r * 0.16, r * 0.75); g.fill();
  } else if (key === 'crown') {
    g.fillStyle = GOLD; g.beginPath(); g.moveTo(-r * 0.8, r * 0.55); g.lineTo(-r * 0.8, -r * 0.4); g.lineTo(-r * 0.4, 0); g.lineTo(0, -r * 0.65); g.lineTo(r * 0.4, 0); g.lineTo(r * 0.8, -r * 0.4); g.lineTo(r * 0.8, r * 0.55); g.closePath(); g.fill();
    g.fillStyle = RED; g.beginPath(); g.arc(0, r * 0.2, r * 0.13, 0, Math.PI * 2); g.fill();
  } else { // koba star
    g.fillStyle = RED; g.beginPath();
    for (let i = 0; i < 10; i += 1) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rad = i % 2 ? r * 0.38 : r * 0.9; g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); }
    g.closePath(); g.fill();
    g.fillStyle = '#fff'; g.font = font(Math.round(r * 0.55)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('K', 0, 2);
  }
  g.restore();
}

const SLOT_KEYS = ['coin', 'gem', 'chest', 'rocket', 'crown', 'koba'];

/** @param {{ reels: string[], won: boolean }} result reels are symbol keys, e.g. ['coin', 'gem', 'coin'] */
export function renderSlotsGif({ reels, won }) {
  const W = 360; const H = 230; const cell = 96; const winH = 120; const gap = 14; const x0 = (W - (3 * 96 + 2 * gap)) / 2; const cy = 118;
  const stops = [14, 20, 26];
  const FRAMES = 32;
  const strips = reels.map((final, r) => { const n = 12 + r * 4; return { n, at: (i) => (i === n ? final : SLOT_KEYS[Math.floor(noise(i * 3 + r * 11) * SLOT_KEYS.length)]) }; });
  return encodeGif({
    width: W, height: H, frames: FRAMES, frameMs: 70,
    draw(g, i) {
      g.fillStyle = PANEL; roundRect(g, 8, 20, W - 16, H - 40, 18); g.fill();
      g.fillStyle = MUTED; g.font = font(13); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TREASURE SLOTS', W / 2, 10);
      strips.forEach((strip, r) => {
        const x = x0 + r * (cell + gap);
        const t = clamp01(i / stops[r]);
        const p = strip.n * cell * easeOut(t);
        g.save(); roundRect(g, x, cy - winH / 2, cell, winH, 12); g.clip();
        g.fillStyle = '#0d1019'; g.fillRect(x, cy - winH / 2, cell, winH);
        const first = Math.floor(p / cell) - 1;
        for (let k = first; k <= first + 3; k += 1) {
          if (k < 0 || k > strip.n) continue;
          const y = cy + (p - k * cell);
          drawSymbol(g, strip.at(k), x + cell / 2, y, 58);
        }
        g.restore();
        const done = i >= stops[r];
        g.lineWidth = 3; g.strokeStyle = done && won && i > 28 && Math.floor(i / 2) % 2 ? GOLD : done && won ? GOLD : 'rgba(255,255,255,0.18)';
        roundRect(g, x, cy - winH / 2, cell, winH, 12); g.stroke();
      });
      g.fillStyle = 'rgba(248,8,1,0.7)'; g.fillRect(14, cy - 1, 10, 3); g.fillRect(W - 24, cy - 1, 10, 3);
    },
  });
}

/* ---------------------------------------------------------------- Dice */

/** The pip layout of each face, as offsets in half-steps from the centre. */
const PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};

/** Draws one die face (1-6) centred on (cx, cy), `size` pixels wide. */
function drawDie(g, face, cx, cy, size, angle, glow) {
  g.save(); g.translate(cx, cy); g.rotate(angle);
  if (glow) { g.shadowColor = glow; g.shadowBlur = 24; }
  const r = size * 0.16;
  g.fillStyle = '#f4f1e8';
  roundRect(g, -size / 2, -size / 2, size, size, r); g.fill();
  g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,0.35)';
  roundRect(g, -size / 2, -size / 2, size, size, r); g.stroke();
  g.fillStyle = '#1b2030';
  const step = size * 0.22;
  const pip = Math.max(3, size * 0.075);
  for (const [ox, oy] of PIPS[face] ?? PIPS[1]) {
    g.beginPath(); g.arc(ox * step, oy * step, pip, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

/** @param {{ dice: number[], total: number, won: boolean }} result */
export function renderDiceGif({ dice, total, won }) {
  const W = 360; const H = 220; const FRAMES = 26; const SETTLE = 19;
  return encodeGif({
    width: W, height: H, frames: FRAMES, frameMs: 70,
    draw(g, i) {
      g.fillStyle = PANEL; roundRect(g, 8, 8, W - 16, H - 16, 18); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(16, 168, W - 32, 3);
      const rolling = i < SETTLE;
      [0, 1].forEach((d) => {
        const homeX = W / 2 + (d ? 62 : -62);
        const t = clamp01(i / SETTLE);
        const bounce = rolling ? Math.abs(Math.sin(t * Math.PI * 3)) * 56 * (1 - t) : 0;
        const x = homeX + (rolling ? (noise(i * 5 + d) - 0.5) * 40 * (1 - t) : 0);
        // It tumbles through random faces, then eases onto a flat face before the real number lands.
        const face = rolling && t < 0.8 ? 1 + Math.floor(noise(i * 7 + d * 13) * 6) : dice[d];
        const angle = rolling && t < 0.8 ? (noise(i + d * 9) - 0.5) * 1.2 * (1 - t) : 0;
        drawDie(g, face, x, 108 - bounce, 92, angle, !rolling && won ? GREEN : null);
      });
      if (!rolling) { g.fillStyle = won ? GREEN : '#fff'; g.font = font(26); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`Total ${total}`, W / 2, 192); }
    },
  });
}

/* ---------------------------------------------------------------- Plinko */

/** @param {{ path: number[], bucket: number, multipliers: number[] }} result path is 0 (left) or 1 (right) per row */
export function renderPlinkoGif({ path, bucket, multipliers }) {
  const W = 360; const H = 330; const rows = path.length; const dx = 34; const top = 34; const dy = 24; const cx = W / 2;
  const posAfter = (row, sum) => ({ x: cx + (2 * sum - row) * (dx / 2), y: top + row * dy });
  const keys = [{ x: cx, y: 12 }];
  let sum = 0;
  for (let r = 0; r < rows; r += 1) { sum += path[r]; keys.push(posAfter(r + 1, sum)); }
  keys.push({ x: keys[keys.length - 1].x, y: top + rows * dy + 26 });
  const PER = 3; const FRAMES = (keys.length - 1) * PER + 6;
  return encodeGif({
    width: W, height: H, frames: FRAMES, frameMs: 60,
    draw(g, i) {
      g.fillStyle = PANEL; roundRect(g, 6, 6, W - 12, H - 12, 18); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.55)';
      for (let r = 1; r <= rows; r += 1) for (let k = 0; k <= r; k += 1) { const p = posAfter(r, k); g.beginPath(); g.arc(p.x - dx / 2 + dx / 2, p.y - dy / 2 + 4, 3, 0, Math.PI * 2); g.fill(); }
      const by = top + rows * dy + 34;
      multipliers.forEach((m, k) => {
        const bx = cx + (k - (multipliers.length - 1) / 2) * dx;
        const hit = i >= FRAMES - 6 && k === bucket;
        g.fillStyle = hit ? GOLD : m >= 4 ? '#ff5a4a' : m >= 1 ? '#3d7de0' : '#4b5266';
        roundRect(g, bx - dx / 2 + 2, by, dx - 4, 34, 6); g.fill();
        g.fillStyle = hit ? '#1b1405' : '#fff'; g.font = font(m >= 10 ? 11 : 12); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`${m}x`, bx, by + 17);
      });
      const f = Math.min(i / PER, keys.length - 1);
      const a = keys[Math.floor(f)]; const b = keys[Math.min(Math.floor(f) + 1, keys.length - 1)];
      const u = easeOut(f - Math.floor(f));
      const arc = Math.sin((f - Math.floor(f)) * Math.PI) * 5;
      g.fillStyle = RED; g.shadowColor = RED; g.shadowBlur = 12;
      g.beginPath(); g.arc(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u - arc, 8, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
    },
  });
}

/* ---------------------------------------------------------------- Lucky Boxes */

const BOX_DIR = fileURLToPath(new URL('../../assets/lootbox/', import.meta.url));
const BOX_ART = {};
await Promise.all(['green', 'aqua', 'gold', 'red', 'rose', 'royal', 'mystery', 'angel'].map(async (id) => {
  try { BOX_ART[id] = await loadImage(`${BOX_DIR}${id}.png`); } catch { /* drawn without art */ }
}));
const BOX_COLOUR = { green: '#34c46a', aqua: '#22c7d6', gold: '#ffc21f', red: '#f80801', rose: '#e08a8a', royal: '#7a5cff', mystery: '#cfcfd8', angel: '#5aa0ff' };

/** Draws a box's art centred on (cx, cy), `size` pixels on its long side. */
function drawBox(g, box, cx, cy, size, angle = 0) {
  const img = BOX_ART[box];
  g.save(); g.translate(cx, cy); g.rotate(angle);
  if (img) { const k = size / Math.max(img.width, img.height); g.drawImage(img, (-img.width * k) / 2, (-img.height * k) / 2, img.width * k, img.height * k); }
  else { g.fillStyle = BOX_COLOUR[box] ?? GOLD; roundRect(g, -size / 2, -size / 2, size, size, 12); g.fill(); }
  g.restore();
}

/** @param {{ label: string, rich: boolean, box: string, multiplier?: number }} spec */
export function renderLootboxGif({ label, rich, box = 'gold', multiplier = null }) {
  const W = 360; const H = 250; const FRAMES = 30; const OPEN = 15;
  const colour = BOX_COLOUR[box] ?? GOLD;
  return encodeGif({
    width: W, height: H, frames: FRAMES, frameMs: 80,
    draw(g, i) {
      g.fillStyle = PANEL; roundRect(g, 8, 8, W - 16, H - 16, 18); g.fill();
      const opened = i >= OPEN; const t = clamp01((i - OPEN) / 9);
      if (opened) {
        const grad = g.createRadialGradient(W / 2, 118, 5, W / 2, 118, 30 + t * 130);
        grad.addColorStop(0, rich ? 'rgba(255,194,31,0.8)' : 'rgba(255,255,255,0.4)'); grad.addColorStop(1, 'rgba(255,194,31,0)');
        g.fillStyle = grad; g.fillRect(8, 8, W - 16, H - 16);
        g.strokeStyle = colour; g.lineWidth = 3; g.globalAlpha = 1 - t;
        for (let r = 0; r < 12; r += 1) { const a = (r / 12) * Math.PI * 2; g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * (40 + t * 20), 118 + Math.sin(a) * (40 + t * 20)); g.lineTo(W / 2 + Math.cos(a) * (60 + t * 90), 118 + Math.sin(a) * (60 + t * 90)); g.stroke(); }
        g.globalAlpha = 1;
      }
      const shake = !opened ? Math.sin(i * 2.1) * (2 + i * 0.7) : 0;
      if (!opened) drawBox(g, box, W / 2 + shake, 116, 130, shake * 0.012);
      else { g.globalAlpha = 1 - t; drawBox(g, box, W / 2, 116 - t * 20, 130 + t * 70); g.globalAlpha = 1; }
      if (opened) {
        g.globalAlpha = clamp01((t - 0.45) * 2.2); g.fillStyle = rich ? GOLD : '#fff'; g.font = font(26); g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(label).slice(0, 22), W / 2, 112);
        if (multiplier !== null) { g.fillStyle = multiplier > 1 ? GREEN : MUTED; g.font = font(20); g.fillText(multiplier > 0 ? `${multiplier}x` : 'No payout', W / 2, 146); }
        g.globalAlpha = 1;
      }
    },
  });
}

/** A picture of all the boxes, for choosing one. `tops` maps a box id to its top payout. */
export function renderLootboxPicker({ boxes }) {
  const cols = 4; const cell = 150; const W = cols * cell + 20; const rows = Math.ceil(boxes.length / cols); const H = rows * 170 + 20;
  const canvas = createCanvas(W, H); const g = canvas.getContext('2d');
  g.fillStyle = PANEL; g.fillRect(0, 0, W, H);
  boxes.forEach((b, i) => {
    const x = 10 + (i % cols) * cell + cell / 2; const y = 10 + Math.floor(i / cols) * 170;
    drawBox(g, b.id, x, y + 62, 96);
    g.fillStyle = '#fff'; g.font = font(14); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.label, x, y + 128);
    g.fillStyle = BOX_COLOUR[b.id] ?? GOLD; g.font = font(12); g.fillText(`up to ${b.top}x`, x, y + 148);
  });
  return canvas.toBuffer('image/png');
}

/* ---------------------------------------------------------------- Target Range */

/** @param {{ shots: boolean[], impacts: number[] }} result impacts are the cells (0-24) of the hits, in order */
export function renderRangeGif({ shots, impacts }) {
  const W = 360; const H = 300; const cell = 48; const gx = (W - cell * 5) / 2; const gy = 26;
  const PER = 5; const FRAMES = shots.length * PER + 6;
  const cellAt = (c) => ({ x: gx + (c % 5) * cell + cell / 2, y: gy + Math.floor(c / 5) * cell + cell / 2 });
  return encodeGif({
    width: W, height: H, frames: FRAMES, frameMs: 90,
    draw(g, i) {
      g.fillStyle = PANEL; roundRect(g, 8, 8, W - 16, H - 16, 18); g.fill();
      g.fillStyle = '#0d1019'; g.fillRect(gx, gy, cell * 5, cell * 5);
      g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1;
      for (let k = 0; k <= 5; k += 1) { g.beginPath(); g.moveTo(gx + k * cell, gy); g.lineTo(gx + k * cell, gy + cell * 5); g.stroke(); g.beginPath(); g.moveTo(gx, gy + k * cell); g.lineTo(gx + cell * 5, gy + k * cell); g.stroke(); }
      for (let r = 1; r <= 3; r += 1) { g.beginPath(); g.arc(W / 2, gy + cell * 2.5, r * cell * 0.75, 0, Math.PI * 2); g.strokeStyle = 'rgba(248,8,1,0.35)'; g.stroke(); }
      let hitIdx = 0; let line = 'Firing…';
      shots.forEach((hit, s) => {
        const start = s * PER; const mine = hit ? impacts[hitIdx] : null; if (hit) hitIdx += 1;
        if (i < start) return;
        const at = hit ? cellAt(mine) : { x: gx + (noise(s * 5) > 0.5 ? cell * 5 + 14 : -14), y: gy + noise(s * 3 + 1) * cell * 5 };
        const flash = i - start < 2;
        if (hit && i - start >= 1) { g.fillStyle = RED; g.beginPath(); g.arc(at.x, at.y, 11, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(at.x, at.y, 4, 0, Math.PI * 2); g.fill(); }
        if (flash) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(at.x, at.y, 20, 0, Math.PI * 2); g.fill(); }
        if (!hit && i - start >= 1 && i - start < 4) { g.fillStyle = MUTED; g.font = font(14); g.textAlign = 'center'; g.fillText('miss', Math.min(W - 26, Math.max(26, at.x)), at.y); }
        if (i - start < PER) line = hit ? 'Hit!' : 'Miss';
      });
      const total = shots.filter(Boolean).length;
      const done = i >= shots.length * PER;
      g.fillStyle = done ? (total ? GREEN : '#fff') : MUTED; g.font = font(18); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(done ? `${total} / ${shots.length} hits` : line, W / 2, gy + cell * 5 + 22);
    },
  });
}

/* ---------------------------------------------------------------- Item Spin */

const TIER_COLOUR = { common: '#9aa4b8', uncommon: '#34c46a', rare: '#3d7de0', epic: '#a855f7', legendary: '#ffc21f' };

/** Item pictures come from the item list's image links. They are fetched once and kept; a slow or missing one just shows its name. */
const ICON_DIR = fileURLToPath(new URL('../../assets/items/', import.meta.url));
const iconCache = new Map();
/** The picture for an item id (assets/items/<id>.png), kept after the first load. Null when there is none. */
export function loadIcon(id, url = null) {
  if (!id || !/^[a-z0-9.]+$/.test(id)) return Promise.resolve(null);
  if (!iconCache.has(id)) {
    // The saved copy of the catalog picture first; if it is missing, the catalog's own image link.
    iconCache.set(id, loadImage(`${ICON_DIR}${id}.png`).catch(async () => {
      if (!url || !/^https:\/\//.test(url)) return null;
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(3500) });
        return response.ok ? await loadImage(Buffer.from(await response.arrayBuffer())) : null;
      } catch { return null; }
    }));
  }
  return iconCache.get(id);
}

/** Splits a name over at most two lines that fit `max` pixels. */
function wrapName(g, name, max) {
  const words = String(name).split(' '); const lines = [''];
  for (const word of words) {
    const test = lines[lines.length - 1] ? `${lines[lines.length - 1]} ${word}` : word;
    if (g.measureText(test).width <= max || !lines[lines.length - 1]) lines[lines.length - 1] = test;
    else if (lines.length < 2) lines.push(word);
    else lines[1] = `${lines[1]} ${word}`;
  }
  return lines.map((l) => (g.measureText(l).width > max ? `${l.slice(0, 12)}…` : l));
}

/**
 * A row of item pictures scrolls past a marker and slows onto the winner, on a gradient in the winner's tier colour.
 * @param {{ reel: { name: string, tier: string, id?: string, image?: string }[], item: { id?: string, image?: string, name: string, tier: string, quantity: number } }} spec
 */
export async function renderItemSpinGif({ reel, item }) {
  const W = 420; const H = 200; const cw = 104; const gap = 10; const step = cw + gap; const cy = 100;
  const win = reel.length - 2;
  const cards = [...reel.slice(0, win), { name: item.name, tier: item.tier, quantity: item.quantity, id: item.id, image: item.image }, ...reel.slice(win, win + 2)];
  const icons = await Promise.all(cards.map((card) => loadIcon(card.id, card.image)));
  const tint = TIER_COLOUR[item.tier] ?? GOLD;
  const FRAMES = 40; const SETTLE = 32;
  return encodeGif({
    width: W, height: H, frames: FRAMES, frameMs: 70,
    draw(g, i) {
      const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1b2030'); bg.addColorStop(1, tint);
      g.fillStyle = bg; roundRect(g, 0, 0, W, H, 16); g.fill();
      g.fillStyle = 'rgba(11,13,20,0.55)'; g.fillRect(0, 34, W, 132);
      const t = clamp01(i / SETTLE);
      const p = win * step * easeOut(t);
      cards.forEach((card, k) => {
        const x = W / 2 + k * step - p - cw / 2;
        if (x > W || x + cw < 0) return;
        const colour = TIER_COLOUR[card.tier] ?? MUTED;
        const chosen = i >= SETTLE && k === win;
        g.fillStyle = 'rgba(255,255,255,0.1)'; roundRect(g, x, cy - 52, cw, 104, 12); g.fill();
        g.fillStyle = colour; g.fillRect(x + 10, cy + 46, cw - 20, 4);
        const icon = icons[k];
        if (icon) { const s = 76 / Math.max(icon.width, icon.height); g.drawImage(icon, x + cw / 2 - (icon.width * s) / 2, cy - 4 - (icon.height * s) / 2, icon.width * s, icon.height * s); }
        else { g.fillStyle = '#fff'; g.font = font(13); g.textAlign = 'center'; g.textBaseline = 'middle'; const lines = wrapName(g, card.name, cw - 14); lines.forEach((line, n) => g.fillText(line, x + cw / 2, cy - 4 + (n - (lines.length - 1) / 2) * 16)); }
        if (chosen) { g.lineWidth = 4; g.strokeStyle = '#fff'; roundRect(g, x, cy - 52, cw, 104, 12); g.stroke(); }
      });
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(W / 2 - 9, 28); g.lineTo(W / 2 + 9, 28); g.lineTo(W / 2, 42); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(W / 2 - 9, 172); g.lineTo(W / 2 + 9, 172); g.lineTo(W / 2, 158); g.closePath(); g.fill();
      if (i >= SETTLE) { g.fillStyle = '#fff'; g.font = font(17); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(`${item.name}${item.quantity > 1 ? ` x${item.quantity}` : ''}`.slice(0, 34), W / 2, 186); }
    },
  });
}
