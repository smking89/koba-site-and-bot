import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { WHEEL_ORDER, discGeometry, drawRouletteDisc, pocketColour } from './wheel.js';
import { encodeGif } from './gif-encoder.js';

/**
 * Spinning wheels as animated GIFs. The wheel turns and slows down until the winning
 * pocket sits under the pointer, then the last frame stays on screen. Both games use
 * the same spin: Roulette (37 pockets) and the Spin Wheel (one slice per multiplier).
 *
 * Trim art is optional: anything an operator drops into assets/roulette is used, and
 * without it the wheel is drawn from plain shapes, so the bot ships no third-party
 * GUI pack.
 */

const ROOT = fileURLToPath(new URL('../../assets/roulette/', import.meta.url));
const SIZE = 360;
const FRAMES = 30;
const FRAME_MS = 60;
const HOLD_MS = 6000;
const BACKGROUND = '#12151f';
const TURNS = 3;
const GOLD = '#ffc21f';

const cache = new Map();
/** Optional art: a missing file resolves to null and is drawn instead. */
const art = (name) => {
  if (!cache.has(name)) cache.set(name, loadImage(`${ROOT}${name}`).catch(() => null));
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

/** Optional art is white or pale blue; draw a colour over its own shape. */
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
  const C = SIZE / 2;
  // The wheel starts a few laps behind and turns clockwise onto its final angle.
  const start = scene.endAngle - (TURNS + 0.37) * Math.PI * 2;
  return encodeGif({
    width: SIZE,
    height: SIZE,
    frames: FRAMES,
    frameMs: FRAME_MS,
    holdMs: HOLD_MS,
    colours: 128,
    draw(g, i, t) {
      g.fillStyle = BACKGROUND;
      g.fillRect(0, 0, SIZE, SIZE);
      scene.still(g);
      g.save();
      g.translate(C, C);
      g.rotate(start + (scene.endAngle - start) * easeOut(t));
      g.drawImage(scene.disc, -C, -C, SIZE, SIZE);
      g.restore();
      g.drawImage(scene.over, 0, 0, SIZE, SIZE);
    },
  });
}

/** The plate and glow behind the wheel (shared by both games). */
async function backdrop(glowColour) {
  const [glow, plate] = await Promise.all([art('Roulette_Back_Glow.png'), art('Roulette_Edge.png')]);
  const C = SIZE / 2;
  return (g) => {
    if (glow) {
      g.globalAlpha = 0.85;
      g.drawImage(tinted(glow, glowColour, SIZE, SIZE), 0, 0, SIZE, SIZE);
      g.globalAlpha = 1;
    } else {
      const grad = g.createRadialGradient(C, C, SIZE * 0.06, C, C, C);
      grad.addColorStop(0, glowColour);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 0.3;
      g.fillStyle = grad;
      g.fillRect(0, 0, SIZE, SIZE);
      g.globalAlpha = 1;
    }
    const p = SIZE * 0.96;
    if (plate) {
      g.drawImage(tinted(plate, '#171a24', Math.round(p), Math.round(p)), (SIZE - p) / 2, (SIZE - p) / 2, p, p);
    } else {
      g.beginPath();
      g.arc(C, C, p / 2, 0, Math.PI * 2);
      g.fillStyle = '#171a24';
      g.fill();
    }
  };
}

/** The pointer frame and the gold hub, fixed on top. The frame points at the pocket under it. */
async function overlay(outer, rim) {
  const [shadow, marker, button] = await Promise.all(['Roulette_Edge_InnerShadow.png', 'Roulette_WinningPocket.png', 'Roulette_Button.png'].map(art));
  const over = createCanvas(SIZE, SIZE);
  const g = over.getContext('2d');
  const C = SIZE / 2;

  if (shadow) {
    g.globalAlpha = 0.9;
    g.drawImage(tinted(shadow, '#0b0d14', Math.round(rim), Math.round(rim)), C - rim / 2, C - rim / 2, rim, rim);
    g.globalAlpha = 1;
  }

  if (marker) {
    const scale = (outer * 1.04) / 470;
    g.drawImage(marker, C - (marker.width * scale) / 2, C - 470 * scale, marker.width * scale, marker.height * scale);
  } else {
    g.fillStyle = GOLD;
    g.beginPath();
    g.moveTo(C, C - outer * 0.82);
    g.lineTo(C - 9, C - outer * 1.02);
    g.lineTo(C + 9, C - outer * 1.02);
    g.closePath();
    g.fill();
  }

  const hub = SIZE * 0.14;
  if (button) {
    g.drawImage(button, C - hub / 2, C - hub / 2, hub, hub);
  } else {
    g.beginPath();
    g.arc(C, C, hub / 2, 0, Math.PI * 2);
    g.fillStyle = GOLD;
    g.fill();
    g.beginPath();
    g.arc(C, C, hub * 0.3, 0, Math.PI * 2);
    g.fillStyle = '#1b1405';
    g.fill();
  }
  return over;
}

/** Roulette: 37 pockets, the winning number ends up under the pointer. */
export async function renderRouletteGif({ number }) {
  const C = SIZE / 2;
  const step = (Math.PI * 2) / WHEEL_ORDER.length;
  const { outer } = discGeometry(SIZE);

  const disc = createCanvas(SIZE, SIZE);
  const g = disc.getContext('2d');
  g.translate(C, C);
  drawRouletteDisc(g, { size: SIZE, font: font(10), strokeWidth: 1 });

  const glowColour = { red: '#ff5a4a', black: '#8aa0ff', green: '#4cff9a' }[pocketColour(number)];
  return encode({ still: await backdrop(glowColour), disc, over: await overlay(outer, SIZE * 0.84), endAngle: -WHEEL_ORDER.indexOf(number) * step });
}

/** The Spin Wheel scene: the fixed backdrop, the turning disc and the fixed overlay. */
async function wheelScene({ segments, index, fontSize = 24 }) {
  const C = SIZE / 2;
  const count = segments.length;
  const step = (Math.PI * 2) / count;
  const endAngle = -index * step;
  const [wedge, border] = await Promise.all([art('Roulette_Pocket_Bg.png'), art('Roulette_Pocket_Border.png')]);
  const outer = SIZE * 0.4;
  const tone = (m) => (m >= 10 ? '#ff3b6b' : m >= 5 ? '#ff8a1f' : m >= 3 ? '#ffc21f' : m >= 2 ? '#34c46a' : m >= 1.5 ? '#25b2a5' : m >= 1 ? '#3d7de0' : m > 0 ? '#5c6b88' : '#2a2f3d');

  const disc = createCanvas(SIZE, SIZE);
  const g = disc.getContext('2d');
  g.translate(C, C);
  segments.forEach((seg, i) => {
    g.save();
    g.rotate(i * step);
    if (wedge) {
      // Wedge art: its tip at the centre, widening upwards (an eighth of a circle).
      const s = outer / wedge.height;
      g.drawImage(tinted(wedge, tone(seg.multiplier), wedge.width, wedge.height), (-wedge.width * s) / 2, -wedge.height * s, wedge.width * s, wedge.height * s);
    } else {
      // Drawn slice: a pie from the centre, centred on "up" like the art.
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, outer, -Math.PI / 2 - step / 2, -Math.PI / 2 + step / 2);
      g.closePath();
      g.fillStyle = tone(seg.multiplier);
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = 'rgba(255,255,255,0.3)';
      g.stroke();
    }
    g.fillStyle = seg.multiplier > 0 && seg.multiplier < 3 ? '#ffffff' : seg.multiplier >= 3 ? '#1b1405' : '#cfd6e6';
    g.font = font(fontSize); g.textAlign = 'center'; g.textBaseline = 'middle';
    // Upright once the wheel has stopped, matching the pointer frame it lands under.
    g.save();
    g.translate(0, -outer * 0.68);
    g.rotate(-(i * step + endAngle));
    g.fillText(seg.label, 0, 0);
    g.restore();
    g.restore();
  });
  if (border) g.drawImage(border, -outer, -outer, outer * 2, outer * 2);
  else { g.beginPath(); g.arc(0, 0, outer, 0, Math.PI * 2); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.35)'; g.stroke(); }

  const win = segments[index].multiplier;
  return {
    still: await backdrop(win > 1 ? '#5affb0' : '#ff7a6a'),
    disc,
    over: await overlay(outer, SIZE * 0.84),
    endAngle,
  };
}

/** One frame of a wheel scene, drawn at `angle`. */
function drawWheelFrame(g, scene, angle) {
  const C = SIZE / 2;
  g.fillStyle = BACKGROUND;
  g.fillRect(0, 0, SIZE, SIZE);
  scene.still(g);
  g.save();
  g.translate(C, C);
  g.rotate(angle);
  g.drawImage(scene.disc, -C, -C, SIZE, SIZE);
  g.restore();
  g.drawImage(scene.over, 0, 0, SIZE, SIZE);
}

/** Spin Wheel: one slice per multiplier, animated onto the winning one. */
export async function renderWheelGif({ segments, index, fontSize = 24 }) {
  return encode(await wheelScene({ segments, index, fontSize }));
}

/** The settled Spin Wheel as a PNG, for screens that show the wheel at rest. */
export async function renderWheelPng({ segments, index, fontSize = 24 }) {
  const scene = await wheelScene({ segments, index, fontSize });
  const canvas = createCanvas(SIZE, SIZE);
  drawWheelFrame(canvas.getContext('2d'), scene, scene.endAngle);
  return canvas.toBuffer('image/png');
}
