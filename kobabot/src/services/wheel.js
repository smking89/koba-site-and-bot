/**
 * The single-zero roulette wheel: pocket order, pocket colours and the shared disc.
 *
 * The still wheel (`roulette-image.js`) and both animated wheels (`spin-gif.js`)
 * draw the same 37 pockets from here, so a layout change happens in one place.
 * Callers translate and rotate the context to the wheel's centre first; this
 * module draws around the origin.
 */

/** Single-zero wheel order, clockwise from 0. */
export const WHEEL_ORDER = Object.freeze([0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]);

const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export const POCKET_COLOUR = Object.freeze({ red: '#d6342b', black: '#1d1f27', green: '#1f9d55' });

export const pocketColour = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

/** Radius, hub radius and number radius for a wheel `size` pixels across. */
export const discGeometry = (size) => ({ outer: size * 0.4, inner: size * 0.17, textR: size * 0.345 });

/**
 * Draws the 37 pockets around the origin.
 * @param {import('@napi-rs/canvas').SKRSContext2D} g
 * @param {{ size: number, font: string, strokeWidth?: number }} spec
 * @returns {{ outer: number, inner: number, textR: number }}
 */
export function drawRouletteDisc(g, { size, font, strokeWidth = 1.5 }) {
  const { outer, inner, textR } = discGeometry(size);
  const step = (Math.PI * 2) / WHEEL_ORDER.length;

  WHEEL_ORDER.forEach((n, i) => {
    const a0 = -Math.PI / 2 + (i - 0.5) * step;
    const a1 = a0 + step;
    g.beginPath();
    g.arc(0, 0, outer, a0, a1);
    g.arc(0, 0, inner, a1, a0, true);
    g.closePath();
    g.fillStyle = POCKET_COLOUR[pocketColour(n)];
    g.fill();
    g.lineWidth = strokeWidth;
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.stroke();

    // The number, upright along its pocket.
    const mid = (a0 + a1) / 2;
    g.save();
    g.translate(Math.cos(mid) * textR, Math.sin(mid) * textR);
    g.rotate(mid + Math.PI / 2);
    g.fillStyle = '#ffffff';
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(n), 0, 0);
    g.restore();
  });

  return { outer, inner, textR };
}
