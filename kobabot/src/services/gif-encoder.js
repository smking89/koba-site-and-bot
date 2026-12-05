import { createCanvas } from '@napi-rs/canvas';
import { GIFEncoder, applyPalette, quantize } from '../vendor/gifenc.js';

/**
 * The one animated-GIF writer for the bot.
 *
 * Every caller hands over a `draw(g, i, t)` that paints a whole frame; this module
 * runs it for each frame, builds a single palette shared by all frames (so colours do
 * not flicker) and writes the GIF with the last frame holding on screen.
 */

/**
 * @param {{
 *   width: number,
 *   height: number,
 *   frames: number,
 *   frameMs?: number,
 *   holdMs?: number,
 *   colours?: number,
 *   draw: (g: any, i: number, t: number) => void,
 * }} spec
 * @returns {Buffer & { durationMs: number }}
 */
export function encodeGif({ width, height, frames, frameMs = 70, holdMs = 6000, colours = 256, draw }) {
  const canvas = createCanvas(width, height);
  const g = canvas.getContext('2d');
  const all = [];

  for (let i = 0; i < frames; i += 1) {
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    draw(g, i, frames === 1 ? 1 : i / (frames - 1));
    all.push(Uint8ClampedArray.from(g.getImageData(0, 0, width, height).data));
  }

  // One palette for every frame (sampled from several of them) so colours do not flicker.
  const picks = [...new Set([0, Math.floor(frames / 3), Math.floor((2 * frames) / 3), frames - 1])];
  const sample = new Uint8ClampedArray(all[0].length * picks.length);
  picks.forEach((p, k) => sample.set(all[p], k * all[0].length));
  const palette = quantize(sample, colours);

  const gif = GIFEncoder();
  all.forEach((data, i) => {
    gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: i === frames - 1 ? holdMs : frameMs, repeat: -1 });
  });
  gif.finish();

  const out = Buffer.from(gif.bytes());
  out.durationMs = (frames - 1) * frameMs; // how long the animation runs, so a message can wait before showing the result
  return out;
}
