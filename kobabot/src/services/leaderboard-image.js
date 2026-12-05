import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';

/**
 * Helios-style leaderboard renderer.
 *
 * One wide card: dark navy rows, solid gold/silver/bronze rows for the podium,
 * a "TOP N" header and a rounded footer. Prize chests sit on the podium rows.
 */

let fontsReady = false;
let artPromise = null;

const asset = (path) => fileURLToPath(new URL(`../../assets/${path}`, import.meta.url));

function prepareFonts() {
  if (fontsReady) return;
  fontsReady = true;
  for (const [file, name] of [['inter-500.woff2', 'KobaInter'], ['inter-700.woff2', 'KobaInterBold']]) {
    try { GlobalFonts.registerFromPath(asset(`fonts/${file}`), name); } catch { /* the system font is used instead */ }
  }
  try {
    GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'KobaSans');
    GlobalFonts.registerFromPath('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 'KobaSansBold');
  } catch { /* system fonts are fine */ }
}

const family = (bold) => {
  const families = GlobalFonts.families?.map((entry) => entry.family) ?? [];
  const wanted = bold ? ['KobaInterBold', 'KobaSansBold'] : ['KobaInter', 'KobaSans'];
  return wanted.find((name) => families.includes(name)) ?? 'sans-serif';
};

/** The KOBA wordmark and the three prize chests (gold, silver, wood) used for 1st, 2nd and 3rd place. */
function prepareArt() {
  if (!artPromise) {
    artPromise = Promise.all([
      loadImage(asset('koba-wordmark.png')).catch(() => null),
      ...[1, 2, 3].map((place) => loadImage(asset(`chests/${place}.png`)).catch(() => null)),
    ]).then(([logo, ...chests]) => ({ logo, chests }));
  }
  return artPromise;
}

const truncate = (text, max) => {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

const formatPrize = (value) =>
  new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(Number(value) || 0);

function roundRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, height / 2, width / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

// The same clean, light look as the KOBA site: soft raised cards with big rounded corners.
const PALETTE = Object.freeze({
  background: '#eef1f7',
  card: '#eef1f7',
  shadowDark: 'rgba(163, 177, 198, 0.65)',
  shadowLight: 'rgba(255, 255, 255, 0.95)',
  text: '#151a23',
  muted: '#6b7487',
  accent: '#f80801',
  gold: '#e9a400',
  silver: '#8f9bb0',
  bronze: '#b86f3d',
  sunk: '#e3e8f1',
});

/** A soft raised card: a dark shadow down and to the right, a light one up and to the left. */
function raised(ctx, x, y, width, height, radius, { depth = 8, fill = PALETTE.card } = {}) {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.shadowColor = PALETTE.shadowDark; ctx.shadowBlur = depth * 2; ctx.shadowOffsetX = depth; ctx.shadowOffsetY = depth;
  roundRect(ctx, x, y, width, height, radius); ctx.fill();
  ctx.shadowColor = PALETTE.shadowLight; ctx.shadowOffsetX = -depth; ctx.shadowOffsetY = -depth;
  roundRect(ctx, x, y, width, height, radius); ctx.fill();
  ctx.restore();
}

/** A soft pressed-in tile. */
function sunk(ctx, x, y, width, height, radius) {
  ctx.save();
  roundRect(ctx, x, y, width, height, radius); ctx.fillStyle = PALETTE.sunk; ctx.fill();
  ctx.clip();
  ctx.strokeStyle = 'rgba(163, 177, 198, 0.55)'; ctx.lineWidth = 3;
  roundRect(ctx, x + 1.5, y + 1.5, width - 3, height - 3, radius); ctx.stroke();
  ctx.restore();
}

export async function renderLeaderboardImage({
  title = 'Leaderboard',
  subtitle = '',
  eyebrow = 'KOBABOT',
  rows = [],
  footer = '',
  prizes = [],
  prizeLabel = '',
} = {}) {
  prepareFonts();

  const width = 1000;
  const pad = 36;
  const headerTop = 30;
  const headerHeight = 132;
  const rowHeight = 68;
  const rowGap = 16;
  const startY = headerTop + headerHeight + 34;
  const rowCount = Math.max(rows.length, 1);
  const footerY = startY + rowCount * (rowHeight + rowGap) + 6;
  const height = footerY + 50 + pad + 8;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = PALETTE.background;
  ctx.fillRect(0, 0, width, height);

  const { logo, chests } = await prepareArt();
  const rankBadges = await Promise.all(
    rows.map((row) => (row.badge ? loadImage(row.badge).catch(() => null) : Promise.resolve(null))),
  );

  // Header card
  raised(ctx, pad, headerTop, width - pad * 2, headerHeight, 30, { depth: 10 });
  let textX = pad + 32;
  if (logo) {
    const logoHeight = 40;
    const logoWidth = Math.round((logo.width / logo.height) * logoHeight);
    ctx.drawImage(logo, textX, headerTop + 22, logoWidth, logoHeight);
  }
  ctx.textBaseline = 'alphabetic';
  const displayTitle = /leaderboard|leaders/i.test(title) ? title : `${title} Leaderboard`;
  ctx.fillStyle = PALETTE.text;
  ctx.font = `700 36px ${family(true)}`;
  ctx.fillText(truncate(displayTitle, 30), textX, headerTop + 100);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `500 15px ${family(false)}`;
  ctx.fillText(truncate(subtitle || eyebrow || 'Server rankings', 48), textX + (logo ? Math.round((logo.width / logo.height) * 40) + 18 : 0), headerTop + 52);

  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.accent;
  ctx.font = `700 24px ${family(true)}`;
  ctx.fillText('TOP 15', width - pad - 32, headerTop + 56);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `500 13px ${family(false)}`;
  ctx.fillText('refreshes every 5 min', width - pad - 32, headerTop + 80);
  const prizeSet = prizes.map((amount) => Math.max(0, Math.trunc(Number(amount) || 0)));
  if (prizeSet.some(Boolean) && prizeLabel) {
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 13px ${family(true)}`;
    ctx.fillText(prizeLabel.slice(0, 34), width - pad - 32, headerTop + 104);
  }
  ctx.textAlign = 'left';

  if (rows.length === 0) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `500 22px ${family(false)}`;
    ctx.fillText('No players on the board yet.', pad + 24, startY + 44);
  }

  const podiumColour = [PALETTE.gold, PALETTE.silver, PALETTE.bronze];

  rows.forEach((row, index) => {
    const y = startY + index * (rowHeight + rowGap);
    const isPodium = index < 3;
    raised(ctx, pad, y, width - pad * 2, rowHeight, 24, { depth: isPodium ? 8 : 6 });

    // Places 1 to 3 show their prize chest, the rest show a number.
    const slotX = pad + 20;
    if (isPodium) {
      const chest = chests[index];
      if (!chest) {
        // No chest art: a medal disc in the podium colour keeps the rank readable.
        const box = 44;
        ctx.fillStyle = podiumColour[index];
        ctx.beginPath();
        ctx.arc(slotX + 26, y + rowHeight / 2, box / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#12151f';
        ctx.font = `700 22px ${family(true)}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(index + 1), slotX + 26, y + rowHeight / 2 + 1);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      }
      if (chest) {
        const box = 52;
        const scale = Math.min(box / chest.width, box / chest.height);
        const w = chest.width * scale; const h = chest.height * scale;
        ctx.drawImage(chest, slotX + (box - w) / 2, y + (rowHeight - h) / 2, w, h);
      }
    } else {
      sunk(ctx, slotX + 4, y + (rowHeight - 44) / 2, 44, 44, 22);
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `700 19px ${family(true)}`;
      ctx.textAlign = 'center';
      ctx.fillText(String(index + 1), slotX + 26, y + rowHeight / 2 + 7);
      ctx.textAlign = 'left';
    }

    let nameX = pad + 94;
    const badge = rankBadges[index];
    if (badge) {
      const box = 36;
      const scale = Math.min(box / badge.width, box / badge.height);
      const w = badge.width * scale;
      const h = badge.height * scale;
      ctx.drawImage(badge, pad + 76 + (box - w) / 2, y + (rowHeight - h) / 2, w, h);
      nameX = pad + 126;
    }

    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 23px ${family(true)}`;
    ctx.fillText(truncate(row.name, badge ? 23 : 28), nameX, y + rowHeight / 2 + 8);

    let valueRight = width - pad - 28;
    const prize = isPodium ? prizeSet[index] ?? 0 : 0;
    if (prize > 0) {
      const label = `${formatPrize(prize)}`;
      ctx.font = `700 16px ${family(true)}`;
      const pillWidth = Math.ceil(ctx.measureText(label).width) + 30;
      sunk(ctx, valueRight - pillWidth, y + (rowHeight - 34) / 2, pillWidth, 34, 17);
      ctx.fillStyle = podiumColour[index];
      ctx.textAlign = 'center';
      ctx.fillText(label, valueRight - pillWidth / 2, y + rowHeight / 2 + 6);
      ctx.textAlign = 'left';
      valueRight -= pillWidth + 18;
    }
    ctx.textAlign = 'right';
    ctx.fillStyle = isPodium ? podiumColour[index] : PALETTE.accent;
    ctx.font = `700 23px ${family(true)}`;
    ctx.fillText(truncate(row.value, 22), valueRight, y + rowHeight / 2 + 8);
    ctx.textAlign = 'left';
  });

  // Footer
  raised(ctx, pad, footerY, width - pad * 2, 50, 25, { depth: 6 });
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `500 14px ${family(false)}`;
  ctx.textAlign = 'center';
  ctx.fillText(truncate(`${footer} · KOBAbot Leaderboard`, 110), width / 2, footerY + 31);
  ctx.textAlign = 'left';

  return canvas.toBuffer('image/png');
}
