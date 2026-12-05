import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { renderWheelGif, renderWheelPng } from '../src/services/spin-gif.js';

/**
 * Renders the Rivals spin wheel as one GIF per landing pocket, using the same
 * renderer the Discord bot uses, so the app shows exactly the bot's wheel.
 *
 * The segments mirror WHEEL in `rewards.ts` (clock-wise from the top). `multiplier`
 * only picks the wedge colour in the renderer; the labels are what players see.
 *
 * Run after changing the wheel: `node scripts/generate-rivals-wheel-gifs.mjs`
 * Output: mobile/rivals/assets/wheel/spin-<index>.gif and spin-<index>.png
 * (the animation, and its settled last frame for showing the wheel at rest).
 */

const SEGMENTS = [
  { multiplier: 1, label: '25 pts' },
  { multiplier: 3, label: 'Boost' },
  { multiplier: 1.5, label: '50 pts' },
  { multiplier: 5, label: 'Look' },
  { multiplier: 2, label: '100 pts' },
  { multiplier: 2.5, label: 'Shield' },
  { multiplier: 1, label: '25 pts' },
  { multiplier: 10, label: '250 pts' },
];

const OUT = fileURLToPath(new URL('../../mobile/rivals/assets/wheel/', import.meta.url));
mkdirSync(OUT, { recursive: true });

for (let index = 0; index < SEGMENTS.length; index += 1) {
  const gif = await renderWheelGif({ segments: SEGMENTS, index, fontSize: 20 });
  const still = await renderWheelPng({ segments: SEGMENTS, index, fontSize: 20 });
  writeFileSync(`${OUT}spin-${index}.gif`, gif);
  writeFileSync(`${OUT}spin-${index}.png`, still);
  console.log(`spin-${index}`, `${Math.round(gif.length / 1024)} KB gif`, `${Math.round(still.length / 1024)} KB png`, `${gif.durationMs} ms`);
}
