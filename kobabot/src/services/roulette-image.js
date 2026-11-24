import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';

/**
 * The roulette wheel, drawn from the "Super Casual Roulette" GUI pack (assets/roulette).
 * The pack supplies the glow, the plate, the rim shadow, the winning-pocket marker and the centre button;
 * the 37 pockets are drawn here because the pack's pockets are for an 8-slice wheel.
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

let fontReady = false;
const FONT = () => {
  if (!fontReady) {
    fontReady = true;
    try { GlobalFonts.registerFromPath(fileURLToPath(new URL('../../assets/fonts/inter-700.woff2', import.meta.url)), 'KobaWheel'); } catch { /* falls back to the system sans */ }
  }
  return '700 17px KobaWheel, sans-serif';
};

const images = new Map();
const art = (name) => {
  if (!images.has(name)) images.set(name, loadImage(`${ROOT}${name}`));
  return images.get(name);
};

/** The pack's artwork is white or pale blue, so it is tinted by drawing the colour over its own shape. */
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

/** @returns {Promise<Buffer>} a PNG with a transparent background. */
export async function renderRouletteImage({ number }) {
  const [glow, plate, shadow, marker, button] = await Promise.all(
    ['Roulette_Back_Glow.png', 'Roulette_Edge.png', 'Roulette_Edge_InnerShadow.png', 'Roulette_WinningPocket.png', 'Roulette_Button.png'].map(art),
  );
  const canvas = createCanvas(SIZE, SIZE);
  const g = canvas.getContext('2d');

  // A warm glow behind everything, tinted to the colour that won.
  g.globalAlpha = 0.9;
  g.drawImage(tinted(glow, { red: '#ff5a4a', black: '#8aa0ff', green: '#4cff9a' }[pocketColour(number)], SIZE), 0, 0, SIZE, SIZE);
  g.globalAlpha = 1;

  // The plate (the pack's rim), dark so the pockets read.
  const plateSize = SIZE * 0.96;
  g.drawImage(tinted(plate, '#171a24', Math.round(plateSize)), C - plateSize / 2, C - plateSize / 2, plateSize, plateSize);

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

  // The pack's inner rim shadow over the pocket ring, then the centre button.
  const rim = SIZE * 0.84;
  g.globalAlpha = 0.9;
  g.drawImage(tinted(shadow, '#0b0d14', Math.round(rim)), C - rim / 2, C - rim / 2, rim, rim);
  g.globalAlpha = 1;
  // The pack's winning-pocket frame: a V from the rim to a gold hub, fixed at the top and pointing at the number that came up.
  const scale = (outer * 1.04) / 470;
  const mw = marker.width * scale;
  const mh = marker.height * scale;
  g.drawImage(marker, C - mw / 2, C - 470 * scale, mw, mh);
  const hub = SIZE * 0.14;
  g.drawImage(button, C - hub / 2, C - hub / 2, hub, hub);

  return canvas.toBuffer('image/png');
}
