import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';

/**
 * The roulette wheel. The 37 pockets are drawn here; the trim (glow, plate, inner
 * shadow, winning-pocket marker, centre button) is optional art that an operator can
 * drop into assets/roulette. Without it the wheel is drawn from plain shapes, so the
 * bot ships no third-party GUI pack.
 *
 * The wheel is turned so the number that came up sits under the marker at the top.
 */

const SIZE = 640;
const C = SIZE / 2;
const ROOT = fileURLToPath(new URL('../../assets/roulette/', import.meta.url));
/** Single-zero wheel order, clockwise from 0. */
export const WHEEL_ORDER = Object.freeze([0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]);
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const COLOUR = Object.freeze({ red: '#d6342b', black: '#1d1f27', green: '#1f9d55' });
const GOLD = '#ffc21f';

let fontReady = false;
const FONT = () => {
  if (!fontReady) {
    fontReady = true;
    try { GlobalFonts.registerFromPath(fileURLToPath(new URL('../../assets/fonts/inter-700.woff2', import.meta.url)), 'KobaWheel'); } catch { /* falls back to the system sans */ }
  }
  return '700 17px KobaWheel, sans-serif';
};

const images = new Map();
/** Trim art is optional: a missing file resolves to null and the shape is drawn instead. */
const art = (name) => {
  if (!images.has(name)) images.set(name, loadImage(`${ROOT}${name}`).catch(() => null));
  return images.get(name);
};

/** Optional art is white or pale blue, so it is tinted by drawing the colour over its own shape. */
function tinted(img, colour, size) {
  const canvas = createCanvas(size, size);
  const g = canvas.getContext('2d');
  g.drawImage(img, 0, 0, size, size);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = colour;
  g.fillRect(0, 0, size, size);
  return canvas;
}

export const pocketColour = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

/** The winning-pocket pointer, drawn when the operator has no marker art. It points down into the rim. */
function pointer(g, outer) {
  g.fillStyle = GOLD;
  g.beginPath();
  g.moveTo(C, C - outer * 0.8);
  g.lineTo(C - 15, C - outer * 1.03);
  g.lineTo(C + 15, C - outer * 1.03);
  g.closePath();
  g.fill();
}

/** @returns {Promise<Buffer>} a PNG with a transparent background. */
export async function renderRouletteImage({ number }) {
  const [glow, plate, shadow, marker, button] = await Promise.all(
    ['Roulette_Back_Glow.png', 'Roulette_Edge.png', 'Roulette_Edge_InnerShadow.png', 'Roulette_WinningPocket.png', 'Roulette_Button.png'].map(art),
  );
  const canvas = createCanvas(SIZE, SIZE);
  const g = canvas.getContext('2d');
  const win = { red: '#ff5a4a', black: '#8aa0ff', green: '#4cff9a' }[pocketColour(number)];

  // A warm glow behind everything, tinted to the colour that won.
  if (glow) {
    g.globalAlpha = 0.9;
    g.drawImage(tinted(glow, win, SIZE), 0, 0, SIZE, SIZE);
    g.globalAlpha = 1;
  } else {
    const grad = g.createRadialGradient(C, C, SIZE * 0.08, C, C, C);
    grad.addColorStop(0, win);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.3;
    g.fillStyle = grad;
    g.fillRect(0, 0, SIZE, SIZE);
    g.globalAlpha = 1;
  }

  // The plate (the rim), dark so the pockets read.
  const plateSize = SIZE * 0.96;
  if (plate) {
    g.drawImage(tinted(plate, '#171a24', Math.round(plateSize)), C - plateSize / 2, C - plateSize / 2, plateSize, plateSize);
  } else {
    g.beginPath();
    g.arc(C, C, plateSize / 2, 0, Math.PI * 2);
    g.fillStyle = '#171a24';
    g.fill();
  }

  // The pockets, turned so the winning one is centred at the top.
  const count = WHEEL_ORDER.length;
  const step = (Math.PI * 2) / count;
  const turn = -WHEEL_ORDER.indexOf(number) * step;
  const outer = SIZE * 0.4;
  const inner = SIZE * 0.17;
  const textR = SIZE * 0.345;
  g.save();
  g.translate(C, C);
  g.rotate(turn);
  WHEEL_ORDER.forEach((n, i) => {
    const a0 = -Math.PI / 2 + (i - 0.5) * step;
    const a1 = a0 + step;
    g.beginPath();
    g.arc(0, 0, outer, a0, a1);
    g.arc(0, 0, inner, a1, a0, true);
    g.closePath();
    g.fillStyle = COLOUR[pocketColour(n)];
    g.fill();
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.stroke();
    // The number, upright along the pocket.
    const mid = (a0 + a1) / 2;
    g.save();
    g.translate(Math.cos(mid) * textR, Math.sin(mid) * textR);
    g.rotate(mid + Math.PI / 2);
    g.fillStyle = '#ffffff';
    g.font = FONT();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 0, 0);
    g.restore();
  });
  g.restore();

  // The inner rim shadow over the pocket ring, then the winning-pocket frame and hub.
  if (shadow) {
    const rim = SIZE * 0.84;
    g.globalAlpha = 0.9;
    g.drawImage(tinted(shadow, '#0b0d14', Math.round(rim)), C - rim / 2, C - rim / 2, rim, rim);
    g.globalAlpha = 1;
  }

  if (marker) {
    const scale = (outer * 1.04) / 470;
    const mw = marker.width * scale;
    const mh = marker.height * scale;
    g.drawImage(marker, C - mw / 2, C - 470 * scale, mw, mh);
  } else {
    pointer(g, outer);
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

  return canvas.toBuffer('image/png');
}
