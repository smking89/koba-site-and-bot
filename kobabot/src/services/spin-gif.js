import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { GIFEncoder, applyPalette, quantize } from '../vendor/gifenc.js';
import { WHEEL_ORDER, pocketColour } from './roulette-image.js';

/**
 * Spinning wheels as animated GIFs, drawn from the "Super Casual Roulette" GUI pack (assets/roulette).
 * The wheel turns and slows down until the winning pocket sits under the pointer, then the last frame stays on screen.
 * Both games use the same spin: Roulette (37 pockets) and the Spin Wheel (8 pockets, the pack's own 8-slice art).
 */

const ROOT = fileURLToPath(new URL('../../assets/roulette/', import.meta.url));
const SIZE = 360;
const FRAMES = 30;
const FRAME_MS = 60;
const HOLD_MS = 6000;
const BACKGROUND = '#12151f';
const TURNS = 3;

const cache = new Map();
const art = (name) => {
  if (!cache.has(name)) cache.set(name, loadImage(`${ROOT}${name}`));
  return cache.get(name);
};

let fontReady = false;
const font = (size) => {
  if (!fontReady) {
    fontReady = true;
    try { GlobalFonts.registerFromPath(fileURLToPath(new URL('../../assets/fonts/inter-700.woff2', import.meta.url)), 'KobaWheel'); } catch { /* system sans */ }
  }
  return `700 ${size}px KobaWheel, sans-serif`;
};

/** The pack's art is white or pale blue; draw a colour over its own shape. */
function tinted(img, colour, w, h) {
  const canvas = createCanvas(w, h);
  const g = canvas.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = colour;
  g.fillRect(0, 0, w, h);
  return canvas;
}

/** Slows down towards the end: 0 -> 1. */
const easeOut = (t) => 1 - (1 - t) ** 3;

/**
 * @param {{ still: (g) => void, disc: import('@napi-rs/canvas').Canvas, over: import('@napi-rs/canvas').Canvas, endAngle: number }} scene
 *   still: draws what does not move (background and plate); disc: the part that turns; over: what stays on top (rim, pointer, hub).
 */
function encode(scene) {
  const canvas = createCanvas(SIZE, SIZE);
  const g = canvas.getContext('2d');
  const C = SIZE / 2;
  const draw = (angle) => {
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = BACKGROUND;
    g.fillRect(0, 0, SIZE, SIZE);
    scene.still(g);
    g.save();
    g.translate(C, C);
    g.rotate(angle);
    g.drawImage(scene.disc, -C, -C, SIZE, SIZE);
    g.restore();
    g.drawImage(scene.over, 0, 0, SIZE, SIZE);
    return g.getImageData(0, 0, SIZE, SIZE).data;
  };

  // The wheel starts a few laps behind and turns clockwise onto its final angle.
  const start = scene.endAngle - (TURNS + 0.37) * Math.PI * 2;
  const frames = [];
  for (let i = 0; i < FRAMES; i += 1) {
    const t = i / (FRAMES - 1);
    frames.push(draw(start + (scene.endAngle - start) * easeOut(t)));
  }

  // One palette for every frame, taken from the first, the middle and the last, so colours do not flicker.
  const sample = new Uint8ClampedArray(frames[0].length * 3);
  sample.set(frames[0], 0); sample.set(frames[Math.floor(FRAMES / 2)], frames[0].length); sample.set(frames[FRAMES - 1], frames[0].length * 2);
  const palette = quantize(sample, 128);

  const gif = GIFEncoder();
  frames.forEach((data, i) => {
    gif.writeFrame(applyPalette(data, palette), SIZE, SIZE, { palette, delay: i === FRAMES - 1 ? HOLD_MS : FRAME_MS, repeat: -1 });
  });
  gif.finish();
  const out = Buffer.from(gif.bytes());
  out.durationMs = (FRAMES - 1) * FRAME_MS;
  return out;
}

/** The plate and glow behind the wheel (shared by both games). */
async function backdrop(glowColour) {
  const [glow, plate] = await Promise.all([art('Roulette_Back_Glow.png'), art('Roulette_Edge.png')]);
  return (g) => {
    g.globalAlpha = 0.85;
    g.drawImage(tinted(glow, glowColour, SIZE, SIZE), 0, 0, SIZE, SIZE);
    g.globalAlpha = 1;
    const p = SIZE * 0.96;
    g.drawImage(tinted(plate, '#171a24', Math.round(p), Math.round(p)), (SIZE - p) / 2, (SIZE - p) / 2, p, p);
  };
}

/** The pointer frame and the gold hub, fixed on top. The frame points at the pocket under it. */
async function overlay(outer, rim) {
  const [shadow, marker, button] = await Promise.all(['Roulette_Edge_InnerShadow.png', 'Roulette_WinningPocket.png', 'Roulette_Button.png'].map(art));
  const over = createCanvas(SIZE, SIZE);
  const g = over.getContext('2d');
  const C = SIZE / 2;
  g.globalAlpha = 0.9;
  g.drawImage(tinted(shadow, '#0b0d14', Math.round(rim), Math.round(rim)), C - rim / 2, C - rim / 2, rim, rim);
  g.globalAlpha = 1;
  const scale = (outer * 1.04) / 470;
  g.drawImage(marker, C - (marker.width * scale) / 2, C - 470 * scale, marker.width * scale, marker.height * scale);
  const hub = SIZE * 0.14;
  g.drawImage(button, C - hub / 2, C - hub / 2, hub, hub);
  return over;
}

/** Roulette: 37 pockets, the winning number ends up under the pointer. */
export async function renderRouletteGif({ number }) {
  const C = SIZE / 2;
  const count = WHEEL_ORDER.length;
  const step = (Math.PI * 2) / count;
  const outer = SIZE * 0.4; const inner = SIZE * 0.17; const textR = SIZE * 0.345;
  const COLOUR = { red: '#d6342b', black: '#1d1f27', green: '#1f9d55' };

  const disc = createCanvas(SIZE, SIZE);
  const g = disc.getContext('2d');
  g.translate(C, C);
  WHEEL_ORDER.forEach((n, i) => {
    const a0 = -Math.PI / 2 + (i - 0.5) * step; const a1 = a0 + step;
    g.beginPath(); g.arc(0, 0, outer, a0, a1); g.arc(0, 0, inner, a1, a0, true); g.closePath();
    g.fillStyle = COLOUR[pocketColour(n)]; g.fill();
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke();
    const mid = (a0 + a1) / 2;
    g.save(); g.translate(Math.cos(mid) * textR, Math.sin(mid) * textR); g.rotate(mid + Math.PI / 2);
    g.fillStyle = '#fff'; g.font = font(10); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n), 0, 0); g.restore();
  });

  const glowColour = { red: '#ff5a4a', black: '#8aa0ff', green: '#4cff9a' }[pocketColour(number)];
  return encode({ still: await backdrop(glowColour), disc, over: await overlay(outer, SIZE * 0.84), endAngle: -WHEEL_ORDER.indexOf(number) * step });
}

/** Spin Wheel: the pack's 8-slice wheel, one slice per multiplier. */
export async function renderWheelGif({ segments, index }) {
  const C = SIZE / 2;
  const count = segments.length;
  const step = (Math.PI * 2) / count;
  const [wedge, border] = await Promise.all([art('Roulette_Pocket_Bg.png'), art('Roulette_Pocket_Border.png')]);
  const outer = SIZE * 0.4;
  const s = outer / wedge.height;
  const tone = (m) => (m >= 10 ? '#ff3b6b' : m >= 5 ? '#ff8a1f' : m >= 3 ? '#ffc21f' : m >= 2 ? '#34c46a' : m >= 1.5 ? '#25b2a5' : m >= 1 ? '#3d7de0' : m > 0 ? '#5c6b88' : '#2a2f3d');

  const disc = createCanvas(SIZE, SIZE);
  const g = disc.getContext('2d');
  g.translate(C, C);
  segments.forEach((seg, i) => {
    g.save();
    g.rotate(i * step);
    // The pack's wedge: its tip at the centre, widening upwards. (326 x 425 is an eighth of a circle.)
    g.drawImage(tinted(wedge, tone(seg.multiplier), wedge.width, wedge.height), (-wedge.width * s) / 2, -wedge.height * s, wedge.width * s, wedge.height * s);
    g.fillStyle = seg.multiplier > 0 && seg.multiplier < 3 ? '#ffffff' : seg.multiplier >= 3 ? '#1b1405' : '#cfd6e6';
    g.font = font(24); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(seg.label, 0, -outer * 0.68);
    g.restore();
  });
  g.drawImage(border, -outer, -outer, outer * 2, outer * 2);

  const win = segments[index].multiplier;
  return encode({ still: await backdrop(win > 1 ? '#5affb0' : '#ff7a6a'), disc, over: await overlay(outer, SIZE * 0.84), endAngle: -index * step });
}
