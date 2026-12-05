import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { canPlay } from './games/uno.js';

/**
 * Renders a Colour Clash table.
 *
 * Every face, symbol and the card back is drawn here with shapes and text, so the bot
 * ships no third-party card sheet. (The previous pack printed the UNO wordmark on
 * every card.) Admin uploads can still replace the card back and the table.
 */

const WIDTH = 1200;
const HEIGHT = 730;
const DEFAULT_TABLE_PATH = fileURLToPath(new URL('../../assets/cards/table_green.png', import.meta.url));

const CARD_COLOURS = Object.freeze({
  red: '#e53b44',
  yellow: '#f4c542',
  green: '#35b56a',
  blue: '#2378c9',
  wild: '#191a22',
});
const WILD_COLOURS = Object.freeze(['#e53b44', '#f4c542', '#35b56a', '#2378c9']);

let fontsReady = false;
function prepareFonts() {
  if (fontsReady) return;
  fontsReady = true;
  try {
    GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'ClashSans');
    GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'ClashSansBold');
  } catch {
    // Fall back to the system font when the optional font is missing.
  }
}

const fontFamily = (bold) => {
  const wanted = bold ? 'ClashSansBold' : 'ClashSans';
  return GlobalFonts.families?.some((entry) => entry.family === wanted) ? wanted : 'sans-serif';
};

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function cardLabel(card) {
  if (card.value === 'wild') return 'WILD';
  if (card.value === 'draw4') return '+4';
  if (card.value === 'draw2') return '+2';
  if (card.value === 'skip') return '⊘';
  if (card.value === 'reverse') return '↺';
  return String(card.value);
}

/** The skip symbol: a ring with a bar through it. */
function drawSkip(ctx, cx, cy, radius, colour) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.lineWidth = radius * 0.26;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.7, cy + radius * 0.7);
  ctx.lineTo(cx + radius * 0.7, cy - radius * 0.7);
  ctx.stroke();
  ctx.restore();
}

/** The reverse symbol: a circular arrow. */
function drawReverse(ctx, cx, cy, radius, colour) {
  ctx.save();
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = radius * 0.26;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI * 0.2, Math.PI * 1.3);
  ctx.stroke();
  const angle = Math.PI * 1.3;
  const tipX = cx + Math.cos(angle) * radius;
  const tipY = cy + Math.sin(angle) * radius;
  const head = radius * 0.62;
  ctx.beginPath();
  ctx.moveTo(tipX + Math.cos(angle) * head * 0.8, tipY + Math.sin(angle) * head * 0.8);
  ctx.lineTo(tipX + Math.cos(angle + 2.3) * head, tipY + Math.sin(angle + 2.3) * head);
  ctx.lineTo(tipX + Math.cos(angle - 2.3) * head, tipY + Math.sin(angle - 2.3) * head);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Four diamonds in the four card colours, used on the wild faces and the back. */
function drawColourMarks(ctx, cx, cy, radius, { row = false } = {}) {
  const step = radius * (row ? 1.35 : 1.5);
  WILD_COLOURS.forEach((colour, index) => {
    const x = row ? cx + (index - 1.5) * step : cx + (index % 2 ? step / 2 : -step / 2);
    const y = row ? cy : cy + (index < 2 ? -step / 2 : step / 2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = colour;
    roundRect(ctx, -radius * 0.42, -radius * 0.42, radius * 0.84, radius * 0.84, radius * 0.16);
    ctx.fill();
    ctx.restore();
  });
}

/** The big centered mark of a face: a number, +2/+4, a drawn symbol or the wild colours. */
function drawFaceMark(ctx, card, cx, cy, cardWidth, cardHeight, colour) {
  if (card.wild) {
    if (card.value === 'draw4') {
      drawColourMarks(ctx, cx, cy - cardHeight * 0.09, cardWidth * 0.15, { row: true });
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(cardWidth * 0.3)}px ${fontFamily(true)}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+4', cx, cy + cardHeight * 0.15);
    } else {
      drawColourMarks(ctx, cx, cy - cardHeight * 0.06, cardWidth * 0.2);
      ctx.fillStyle = '#f4c542';
      ctx.font = `900 ${Math.round(cardWidth * 0.17)}px ${fontFamily(true)}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('WILD', cx, cy + cardHeight * 0.24);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    return;
  }

  const radius = Math.min(cardWidth, cardHeight) * 0.2;
  if (card.value === 'skip') {
    drawSkip(ctx, cx, cy, radius, colour);
    return;
  }
  if (card.value === 'reverse') {
    drawReverse(ctx, cx, cy, radius, colour);
    return;
  }

  const label = cardLabel(card);
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(cardWidth * (label.length > 1 ? 0.3 : 0.4))}px ${fontFamily(true)}`;
  ctx.fillText(label, cx, cy + cardWidth * 0.01);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}

/** One face-up card, drawn from its colour and value. */
function drawFaceCard(ctx, card, x, y, width, height) {
  const colour = CARD_COLOURS[card.color] ?? CARD_COLOURS.wild;
  const radius = width * 0.1;

  ctx.save();
  roundRect(ctx, x, y, width, height, radius);
  ctx.clip();

  // Card stock, then the colour panel inset from the white edge.
  ctx.fillStyle = '#f7f7f5';
  ctx.fillRect(x, y, width, height);
  const inset = Math.max(3, width * 0.045);
  roundRect(ctx, x + inset, y + inset, width - inset * 2, height - inset * 2, radius * 0.78);
  ctx.fillStyle = colour;
  ctx.fill();

  // The white window the mark sits in, kept clear of the corners.
  if (!card.wild) {
    const panelX = x + width * 0.14;
    const panelY = y + height * 0.16;
    const panelW = width * 0.72;
    const panelH = height * 0.68;
    roundRect(ctx, panelX, panelY, panelW, panelH, width * 0.09);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    drawFaceMark(ctx, card, x + width / 2, y + height / 2, width, height, colour);
  } else {
    drawFaceMark(ctx, card, x + width / 2, y + height / 2, width, height, colour);
  }

  // The same mark small in two corners, one of them upside down.
  const label = cardLabel(card);
  const corner = card.wild ? (card.value === 'draw4' ? '+4' : 'W') : label;
  const cornerSize = Math.round(width * (corner.length > 1 ? 0.1 : 0.13));
  ctx.fillStyle = card.wild ? '#f4c542' : '#ffffff';
  ctx.font = `900 ${cornerSize}px ${fontFamily(true)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(corner, x + width * 0.19, y + height * 0.115);
  ctx.save();
  ctx.translate(x + width * 0.79, y + height * 0.875);
  ctx.rotate(Math.PI);
  ctx.fillText(corner, 0, 0);
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.restore();

  ctx.lineWidth = Math.max(2, Math.round(width * 0.025));
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  roundRect(ctx, x, y, width, height, radius);
  ctx.stroke();
}

/** The card back: deep navy stock, a gold frame and KOBA's CC monogram. */
function drawCardBack(ctx, x, y, width, height, backImage) {
  ctx.save();
  roundRect(ctx, x, y, width, height, width * 0.1);
  ctx.clip();

  if (backImage) {
    ctx.drawImage(backImage, x, y, width, height);
  } else {
    const base = ctx.createLinearGradient(x, y, x + width, y + height);
    base.addColorStop(0, '#1b2340');
    base.addColorStop(1, '#0b1020');
    ctx.fillStyle = base;
    ctx.fillRect(x, y, width, height);

    ctx.strokeStyle = 'rgba(246, 196, 83, 0.85)';
    ctx.lineWidth = Math.max(2, width * 0.028);
    roundRect(ctx, x + width * 0.08, y + height * 0.06, width * 0.84, height * 0.88, width * 0.06);
    ctx.stroke();

    drawColourMarks(ctx, x + width / 2, y + height * 0.7, width * 0.09, { row: true });

    ctx.fillStyle = '#f6c453';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.round(width * 0.34)}px ${fontFamily(true)}`;
    ctx.fillText('CC', x + width / 2, y + height * 0.44);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = Math.max(2, Math.round(width * 0.025));
  roundRect(ctx, x, y, width, height, width * 0.1);
  ctx.stroke();
}

function drawStatus(ctx, state, top, playableCount) {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  roundRect(ctx, 42, 664, WIDTH - 84, 36, 10);
  ctx.fill();

  ctx.fillStyle = CARD_COLOURS[state.activeColor] ?? CARD_COLOURS.wild;
  ctx.beginPath();
  ctx.arc(66, 682, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#d7e5f6';
  ctx.font = `600 15px ${fontFamily(false)}`;
  const message = state.status === 'ended'
    ? state.winner === 'player' ? 'You won the hand.' : 'The house won the hand.'
    : state.pendingWildIndex != null
      ? 'Choose a color for your wild card.'
      : state.turn === 'player'
        ? `${playableCount} playable card${playableCount === 1 ? '' : 's'} · your turn`
        : 'House turn';
  ctx.fillText(message, 84, 688);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 14px ${fontFamily(true)}`;
  ctx.fillText(`Pile: ${top.wild ? 'WILD' : `${top.color} ${cardLabel(top)}`}`, WIDTH - 60, 688);
  ctx.textAlign = 'left';
}

function drawBackground(ctx, table) {
  if (table) {
    const scale = Math.max(WIDTH / table.width, HEIGHT / table.height);
    const drawWidth = table.width * scale;
    const drawHeight = table.height * scale;
    ctx.drawImage(table, (WIDTH - drawWidth) / 2, (HEIGHT - drawHeight) / 2, drawWidth, drawHeight);
  }
  ctx.fillStyle = 'rgba(4, 15, 24, 0.72)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const glow = ctx.createRadialGradient(WIDTH * 0.45, HEIGHT * 0.45, 30, WIDTH * 0.45, HEIGHT * 0.45, WIDTH * 0.72);
  glow.addColorStop(0, 'rgba(35, 120, 201, 0.24)');
  glow.addColorStop(1, 'rgba(5, 20, 28, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

export async function renderUnoImage(state, { cardBackPath = null, tablePath = null } = {}) {
  prepareFonts();

  let table = null;
  try {
    table = await loadImage(tablePath || DEFAULT_TABLE_PATH);
  } catch {
    table = null;
  }

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');
  drawBackground(ctx, table);

  ctx.fillStyle = '#f6fbff';
  ctx.font = `900 31px ${fontFamily(true)}`;
  ctx.fillText('COLOUR CLASH', 44, 50);
  ctx.fillStyle = '#7f9bbd';
  ctx.font = `600 14px ${fontFamily(false)}`;
  ctx.fillText('KOBA CASINO', 340, 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = `700 14px ${fontFamily(true)}`;
  ctx.fillText('HOUSE HAND', 44, 88);
  ctx.fillText(`YOUR HAND · ${state.player.length} CARDS`, 44, 452);

  let backImage = null;
  if (cardBackPath) {
    try {
      backImage = await loadImage(cardBackPath);
    } catch {
      backImage = null;
    }
  }

  const botVisible = state.bot.slice(0, 10);
  const botWidth = Math.min(64, Math.floor(560 / Math.max(1, botVisible.length)));
  const botHeight = Math.round(botWidth * 1.45);
  botVisible.forEach((_, index) => {
    drawCardBack(ctx, 44 + index * (botWidth + 8), 104, botWidth, botHeight, backImage);
  });
  if (state.bot.length > botVisible.length) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 17px ${fontFamily(true)}`;
    ctx.fillText(`+${state.bot.length - botVisible.length}`, 44 + botVisible.length * (botWidth + 8) + 4, 150);
  }

  const pileWidth = 116;
  const pileHeight = 168;
  drawCardBack(ctx, 44, 230, pileWidth, pileHeight, backImage);
  ctx.fillStyle = '#b7c9de';
  ctx.font = `600 13px ${fontFamily(false)}`;
  ctx.fillText(`${state.deck.length} left`, 60, 424);

  const top = state.discard.at(-1);
  if (top) drawFaceCard(ctx, top, 205, 206, 140, 202);

  const hand = state.player.slice(0, 10);
  const gap = 10;
  const maxWidth = WIDTH - 88;
  const cardWidth = Math.min(124, Math.floor((maxWidth - gap * (hand.length - 1)) / Math.max(1, hand.length)));
  const cardHeight = Math.round(cardWidth * 1.45);
  const handY = 470;
  const playableIndexes = new Set(
    state.player
      .map((card, index) => (state.turn === 'player' && state.status === 'playing' && canPlay(card, state) ? index : -1))
      .filter((index) => index >= 0),
  );

  hand.forEach((card, index) => {
    const x = 44 + index * (cardWidth + gap);
    if (playableIndexes.has(index) || index === state.pendingWildIndex) {
      ctx.save();
      ctx.shadowColor = index === state.pendingWildIndex ? 'rgba(229, 59, 68, 0.98)' : 'rgba(246, 196, 83, 0.9)';
      ctx.shadowBlur = 18;
      roundRect(ctx, x - 2, handY - 2, cardWidth + 4, cardHeight + 4, cardWidth * 0.11);
      ctx.fillStyle = index === state.pendingWildIndex ? 'rgba(229, 59, 68, 0.22)' : 'rgba(246, 196, 83, 0.16)';
      ctx.fill();
      ctx.restore();
    }
    drawFaceCard(ctx, card, x, handY, cardWidth, cardHeight);
  });

  if (state.player.length > hand.length) {
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 18px ${fontFamily(true)}`;
    ctx.fillText(`+${state.player.length - hand.length}`, 44 + hand.length * (cardWidth + gap) + 4, handY + 54);
  }

  drawStatus(ctx, state, top ?? { wild: true, value: 'wild' }, playableIndexes.size);
  return canvas.toBuffer('image/png');
}
