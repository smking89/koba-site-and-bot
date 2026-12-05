import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Draws the playing-card deck and the three table felts the bot ships.
 *
 * Runs deterministically: the same script produces byte-identical art every time, so
 * the PNGs can be regenerated instead of hand-edited. Nothing here comes from a third
 * party — the suits, court figures, backs and felts are all shapes and text.
 *
 *   node scripts/generate-card-art.js
 */

const ROOT = fileURLToPath(new URL('../assets/cards/', import.meta.url));
const CARD_W = 417;
const CARD_H = 654;
const BACK_H = 625;
const TABLE_W = 700;
const TABLE_H = 327;

const SUITS = [
  { dir: 'spade', file: 'Spades', colour: '#12151f' },
  { dir: 'heart', file: 'Hearts', colour: '#d0202f' },
  { dir: 'diamond', file: 'Diamonds', colour: '#d0202f' },
  { dir: 'club', file: 'Clubs', colour: '#12151f' },
];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

let fontReady = false;
function font(bold) {
  if (!fontReady) {
    fontReady = true;
    try {
      GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'CardSans');
      GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'CardSansBold');
    } catch { /* system sans */ }
  }
  return bold ? 'CardSansBold, sans-serif' : 'CardSans, sans-serif';
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/** A suit symbol centred on (cx, cy), `size` pixels tall. */
function drawSuit(ctx, suit, cx, cy, size, colour = '#12151f') {
  const s = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = colour;

  if (suit === 'heart' || suit === 'spade') {
    const flip = suit === 'spade' ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.92 * flip);
    ctx.bezierCurveTo(-s * 1.15, s * 0.1 * flip, -s * 0.72, -s * 0.95 * flip, 0, -s * 0.34 * flip);
    ctx.bezierCurveTo(s * 0.72, -s * 0.95 * flip, s * 1.15, s * 0.1 * flip, 0, s * 0.92 * flip);
    ctx.closePath();
    ctx.fill();
    if (suit === 'spade') {
      // Stem and foot.
      ctx.beginPath();
      ctx.moveTo(-s * 0.2, s * 0.56);
      ctx.quadraticCurveTo(0, s * 0.86, s * 0.2, s * 0.56);
      ctx.quadraticCurveTo(s * 0.1, s * 1.02, 0, s * 1.04);
      ctx.quadraticCurveTo(-s * 0.1, s * 1.02, -s * 0.2, s * 0.56);
      ctx.closePath();
      ctx.fill();
    }
  } else if (suit === 'diamond') {
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.72, 0);
    ctx.lineTo(0, s);
    ctx.lineTo(-s * 0.72, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    // Club: three lobes on a stem.
    const r = s * 0.44;
    for (const [ox, oy] of [[0, -0.52], [-0.52, 0.18], [0.52, 0.18]]) {
      ctx.beginPath();
      ctx.arc(ox * s, oy * s, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(-s * 0.16, s * 0.5);
    ctx.quadraticCurveTo(0, s * 0.82, s * 0.16, s * 0.5);
    ctx.quadraticCurveTo(s * 0.08, s * 1.0, 0, s * 1.02);
    ctx.quadraticCurveTo(-s * 0.08, s * 1.0, -s * 0.16, s * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/** Standard pip positions, as fractions of the card, top half only; they are mirrored below. */
const PIPS = {
  2: [[0, 0.24], [0, 0.76, true]],
  3: [[0, 0.22], [0, 0.5], [0, 0.78, true]],
  4: [[-0.18, 0.24], [0.18, 0.24], [-0.18, 0.76, true], [0.18, 0.76, true]],
  5: [[-0.18, 0.22], [0.18, 0.22], [0, 0.5], [-0.18, 0.78, true], [0.18, 0.78, true]],
  6: [[-0.18, 0.2], [0.18, 0.2], [-0.18, 0.5], [0.18, 0.5], [-0.18, 0.8, true], [0.18, 0.8, true]],
  7: [[-0.18, 0.19], [0.18, 0.19], [0, 0.33], [-0.18, 0.52], [0.18, 0.52], [-0.18, 0.8, true], [0.18, 0.8, true]],
  8: [[-0.18, 0.19], [0.18, 0.19], [0, 0.33], [-0.18, 0.5], [0.18, 0.5], [0, 0.66, true], [-0.18, 0.8, true], [0.18, 0.8, true]],
  9: [[-0.18, 0.18], [0.18, 0.18], [-0.18, 0.39], [0.18, 0.39], [0, 0.5], [-0.18, 0.61, true], [0.18, 0.61, true], [-0.18, 0.82, true], [0.18, 0.82, true]],
  10: [[-0.18, 0.16], [0.18, 0.16], [0, 0.28], [-0.18, 0.4], [0.18, 0.4], [-0.18, 0.6, true], [0.18, 0.6, true], [0, 0.72, true], [-0.18, 0.84, true], [0.18, 0.84, true]],
};

/** A stylised court figure: crown (K), tiara (Q) or cap (J) over head, neck and shoulders. */
function drawCourt(ctx, cardWidth, cardHeight, suit, rank, ink) {
  const cx = cardWidth / 2;
  const cy = cardHeight / 2;
  const w = cardWidth * 0.5;
  const h = cardHeight * 0.46;
  const red = suit === 'heart' || suit === 'diamond';

  ctx.save();
  ctx.translate(cx, cy);

  // Panel behind the figure.
  roundRect(ctx, -w / 2 - 10, -h / 2 - 10, w + 20, h + 20, 18);
  ctx.fillStyle = red ? 'rgba(208,32,47,0.07)' : 'rgba(18,21,31,0.05)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = red ? 'rgba(208,32,47,0.32)' : 'rgba(18,21,31,0.25)';
  ctx.stroke();

  // Shoulders: a rounded bust, with a neck and a separate head above it.
  ctx.fillStyle = ink;
  roundRect(ctx, -w * 0.33, h * 0.06, w * 0.66, h * 0.38, w * 0.16);
  ctx.fill();
  ctx.fillRect(-w * 0.09, -h * 0.14, w * 0.18, h * 0.22);
  ctx.beginPath();
  ctx.arc(0, -h * 0.19, w * 0.14, 0, Math.PI * 2);
  ctx.fill();

  // Headwear.
  if (rank === 'K') {
    ctx.beginPath();
    ctx.moveTo(-w * 0.2, -h * 0.28);
    ctx.lineTo(-w * 0.2, -h * 0.4);
    ctx.lineTo(-w * 0.09, -h * 0.33);
    ctx.lineTo(0, -h * 0.44);
    ctx.lineTo(w * 0.09, -h * 0.33);
    ctx.lineTo(w * 0.2, -h * 0.4);
    ctx.lineTo(w * 0.2, -h * 0.28);
    ctx.closePath();
    ctx.fill();
    // Crown band.
    ctx.fillRect(-w * 0.21, -h * 0.29, w * 0.42, h * 0.045);
  } else if (rank === 'Q') {
    // A small three-point tiara sitting on the head.
    ctx.beginPath();
    ctx.moveTo(-w * 0.16, -h * 0.29);
    ctx.lineTo(-w * 0.16, -h * 0.36);
    ctx.lineTo(-w * 0.07, -h * 0.31);
    ctx.lineTo(0, -h * 0.39);
    ctx.lineTo(w * 0.07, -h * 0.31);
    ctx.lineTo(w * 0.16, -h * 0.36);
    ctx.lineTo(w * 0.16, -h * 0.29);
    ctx.closePath();
    ctx.fill();
  } else {
    // A flat cap with a short brim.
    ctx.beginPath();
    ctx.moveTo(-w * 0.17, -h * 0.28);
    ctx.quadraticCurveTo(0, -h * 0.39, w * 0.17, -h * 0.28);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-w * 0.22, -h * 0.29, w * 0.44, h * 0.035);
  }

  // The suit on a pale medallion over the chest.
  ctx.beginPath();
  ctx.arc(0, h * 0.22, w * 0.16, 0, Math.PI * 2);
  ctx.fillStyle = '#fdfdfb';
  ctx.fill();
  drawSuit(ctx, suit, 0, h * 0.22, h * 0.17, ink);
  ctx.restore();
}

/** One card face at CARD_W x CARD_H. */
function renderFace(suit, rank) {
  const canvas = createCanvas(CARD_W, CARD_H);
  const ctx = canvas.getContext('2d');
  const ink = suit.colour;

  // Stock.
  roundRect(ctx, 1, 1, CARD_W - 2, CARD_H - 2, 34);
  ctx.fillStyle = '#fdfdfb';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(18,21,31,0.16)';
  ctx.stroke();

  // Inner keyline.
  roundRect(ctx, 12, 12, CARD_W - 24, CARD_H - 24, 26);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(18,21,31,0.08)';
  ctx.stroke();

  // Centre art.
  if (rank === 'A') {
    drawSuit(ctx, suit.dir, CARD_W / 2, CARD_H / 2, CARD_H * 0.34, ink);
  } else if (rank === 'J' || rank === 'Q' || rank === 'K') {
    drawCourt(ctx, CARD_W, CARD_H, suit.dir, rank, ink);
  } else {
    const size = CARD_H * 0.125;
    for (const [px, py, mirrored] of PIPS[rank] ?? []) {
      ctx.save();
      ctx.translate(CARD_W / 2 + px * CARD_W, py * CARD_H);
      if (mirrored) ctx.rotate(Math.PI);
      drawSuit(ctx, suit.dir, 0, 0, size, ink);
      ctx.restore();
    }
  }

  // Corner indices, mirrored at the bottom.
  const cornerX = 62;
  const cornerY = 98;
  for (const [x, y, angle] of [[cornerX, cornerY, 0], [CARD_W - cornerX, CARD_H - cornerY, Math.PI]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${rank === '10' ? 50 : 58}px ${font(true)}`;
    ctx.fillText(rank, 0, 0);
    drawSuit(ctx, suit.dir, 0, 46, 28, ink);
    ctx.restore();
  }

  return canvas.toBuffer('image/png');
}

/** One card back at CARD_W x BACK_H. */
function renderBack(colour, accent) {
  const canvas = createCanvas(CARD_W, BACK_H);
  const ctx = canvas.getContext('2d');

  const base = ctx.createLinearGradient(0, 0, CARD_W, BACK_H);
  base.addColorStop(0, colour);
  base.addColorStop(1, addDark(colour, 0.45));
  roundRect(ctx, 1, 1, CARD_W - 2, BACK_H - 2, 30);
  ctx.fillStyle = base;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.stroke();

  // Diagonal lattice, clipped to the card.
  ctx.save();
  roundRect(ctx, 12, 12, CARD_W - 24, BACK_H - 24, 22);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 3;
  for (let d = -BACK_H; d < CARD_W + BACK_H; d += 34) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + BACK_H, BACK_H);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(d, BACK_H);
    ctx.lineTo(d + BACK_H, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Gold keyline and the KOBA medallion.
  roundRect(ctx, 26, 26, CARD_W - 52, BACK_H - 52, 18);
  ctx.lineWidth = 4;
  ctx.strokeStyle = accent;
  ctx.stroke();

  const cx = CARD_W / 2;
  const cy = BACK_H / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(8,10,16,0.45)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = accent;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 126px ${font(true)}`;
  ctx.fillText('K', cx, cy + 6);

  drawSuit(ctx, 'diamond', cx, cy + 78, 26, accent);
  return canvas.toBuffer('image/png');
}

/** One table felt at TABLE_W x TABLE_H: plain colour, centre glow, vignette. */
function renderTable(top, bottom) {
  const canvas = createCanvas(TABLE_W, TABLE_H);
  const ctx = canvas.getContext('2d');

  const base = ctx.createLinearGradient(0, 0, 0, TABLE_H);
  base.addColorStop(0, top);
  base.addColorStop(1, bottom);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, TABLE_W, TABLE_H);

  const glow = ctx.createRadialGradient(TABLE_W / 2, TABLE_H * 0.45, 20, TABLE_W / 2, TABLE_H * 0.45, TABLE_W * 0.62);
  glow.addColorStop(0, 'rgba(255,255,255,0.16)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, TABLE_W, TABLE_H);

  const vignette = ctx.createRadialGradient(TABLE_W / 2, TABLE_H / 2, TABLE_H * 0.25, TABLE_W / 2, TABLE_H / 2, TABLE_W * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, TABLE_W, TABLE_H);

  // A faint woven texture so the felt is not a flat fill.
  ctx.strokeStyle = 'rgba(0,0,0,0.05)';
  ctx.lineWidth = 1;
  for (let y = 6; y < TABLE_H; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(TABLE_W, y);
    ctx.stroke();
  }
  return canvas.toBuffer('image/png');
}

function addDark(hex, amount) {
  const n = Number.parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.round(v * (1 - amount))));
  return `rgb(${c.join(',')})`;
}

function main() {
  for (const suit of SUITS) {
    const dir = join(ROOT, 'playing', suit.dir);
    mkdirSync(dir, { recursive: true });
    for (const rank of RANKS) {
      writeFileSync(join(dir, `card${suit.file}_${rank}.png`), renderFace(suit, rank));
    }
  }

  const backDir = join(ROOT, 'playing', 'card back');
  mkdirSync(backDir, { recursive: true });
  writeFileSync(join(backDir, 'cardBackRed.png'), renderBack('#7d1620', '#f2c14e'));
  writeFileSync(join(backDir, 'cardBackBlue.png'), renderBack('#123a63', '#7fd7f0'));
  writeFileSync(join(backDir, 'cardBackGreen.png'), renderBack('#14563c', '#e8d48b'));

  writeFileSync(join(ROOT, 'table_green.png'), renderTable('#176a45', '#0a3524'));
  writeFileSync(join(ROOT, 'table_blue.png'), renderTable('#1a5280', '#082a45'));
  writeFileSync(join(ROOT, 'table_red.png'), renderTable('#7a2630', '#360f16'));

  console.log(`Wrote 52 faces, 3 backs and 3 tables under ${ROOT}`);
}

main();
