import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';

/**
 * Reward and progression pictures, drawn with shapes.
 *
 * No third-party UI pack is shipped: the calendar tiles, reward icons, milestone
 * nodes, streak badge and progress bar are all project artwork, so they look the
 * same on every machine and carry no licensing strings.
 */

const PANEL = '#12151f';
const GOLD = '#ffc21f';
const GREEN = '#34c46a';
const BLUE = '#3d7de0';
const PURPLE = '#a855f7';
const MUTED = '#8a93a8';
const INK = '#0d1019';

let fontReady = false;
export function font(size, weight = 700) {
  if (!fontReady) {
    fontReady = true;
    try { GlobalFonts.registerFromPath(fileURLToPath(new URL('../../assets/fonts/inter-700.woff2', import.meta.url)), 'KobaReward'); } catch { /* system sans is the fallback */ }
  }
  return `${weight} ${size}px KobaReward, sans-serif`;
}

/** Text with a dark outline so it reads on bright tiles. */
export function label(g, text, x, y, { size = 20, fill = '#fff8e1', stroke = '#0b0d14', align = 'center', width = 0 } = {}) {
  g.font = font(size);
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(3, size / 5);
  g.strokeStyle = stroke;
  g.strokeText(text, x, y, width || undefined);
  g.fillStyle = fill;
  g.fillText(text, x, y, width || undefined);
}

const short = (n) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

const roundRect = (g, x, y, w, h, r) => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

/** A coin, centred on (x, y). */
function coin(g, x, y, r) {
  g.fillStyle = '#b07a00';
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = GOLD;
  g.beginPath(); g.arc(x, y, r * 0.82, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#b07a00';
  g.font = font(Math.round(r * 1.05));
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('K', x, y + r * 0.06);
}

/** A supply chest, centred on (x, y), about `s` tall. */
function chest(g, x, y, s) {
  const w = s * 0.9;
  g.fillStyle = '#8b5a2b';
  roundRect(g, x - w / 2, y - s * 0.05, w, s * 0.5, s * 0.07); g.fill();
  g.fillStyle = '#a6702f';
  g.beginPath(); g.arc(x, y - s * 0.05, w / 2, Math.PI, 0); g.fill();
  g.fillStyle = GOLD;
  g.fillRect(x - s * 0.05, y - s * 0.42, s * 0.1, s * 0.82);
  roundRect(g, x - s * 0.12, y + s * 0.02, s * 0.24, s * 0.18, s * 0.03); g.fill();
}

/** A wrapped gift, centred on (x, y), about `s` tall. */
function gift(g, x, y, s) {
  g.fillStyle = '#b23a48';
  roundRect(g, x - s * 0.42, y - s * 0.18, s * 0.84, s * 0.62, s * 0.08); g.fill();
  g.fillStyle = '#d95566';
  roundRect(g, x - s * 0.42, y - s * 0.38, s * 0.84, s * 0.24, s * 0.06); g.fill();
  g.fillStyle = GOLD;
  g.fillRect(x - s * 0.06, y - s * 0.38, s * 0.12, s * 0.82);
  g.beginPath(); g.arc(x - s * 0.14, y - s * 0.42, s * 0.11, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(x + s * 0.14, y - s * 0.42, s * 0.11, 0, Math.PI * 2); g.fill();
}

/** A role shield, centred on (x, y), about `s` tall. */
function shield(g, x, y, s, colour = BLUE) {
  g.fillStyle = colour;
  g.beginPath();
  g.moveTo(x, y - s / 2);
  g.lineTo(x + s * 0.4, y - s * 0.3);
  g.lineTo(x + s * 0.36, y + s * 0.12);
  g.quadraticCurveTo(x, y + s * 0.52, x, y + s * 0.52);
  g.quadraticCurveTo(x, y + s * 0.52, x - s * 0.36, y + s * 0.12);
  g.lineTo(x - s * 0.4, y - s * 0.3);
  g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.moveTo(x, y - s / 2);
  g.lineTo(x + s * 0.4, y - s * 0.3);
  g.lineTo(x, y - s * 0.16);
  g.closePath(); g.fill();
}

/** The streak badge: a flame in the tier's colour with the streak length inside. */
function streakBadge(g, x, y, s, streak) {
  const tier = streak >= 60 ? ['#ff4d9d', '#7a1046'] : streak >= 30 ? [GOLD, '#7a4a00'] : streak >= 14 ? ['#e6e9f2', '#5a6273'] : ['#d08a4a', '#6b3a12'];
  g.fillStyle = tier[1];
  g.beginPath();
  g.moveTo(x, y + s * 0.5);
  g.quadraticCurveTo(x - s * 0.55, y + s * 0.1, x - s * 0.3, y - s * 0.2);
  g.quadraticCurveTo(x - s * 0.2, y - s * 0.05, x - s * 0.1, y - s * 0.12);
  g.quadraticCurveTo(x - s * 0.12, y - s * 0.45, x + s * 0.02, y - s * 0.5);
  g.quadraticCurveTo(x + s * 0.02, y - s * 0.2, x + s * 0.16, y - s * 0.14);
  g.quadraticCurveTo(x + s * 0.3, y - s * 0.2, x + s * 0.3, y - s * 0.05);
  g.quadraticCurveTo(x + s * 0.55, y + s * 0.05, x, y + s * 0.5);
  g.closePath(); g.fill();
  g.fillStyle = tier[0];
  g.beginPath();
  g.moveTo(x, y + s * 0.38);
  g.quadraticCurveTo(x - s * 0.36, y + s * 0.06, x - s * 0.16, y - s * 0.18);
  g.quadraticCurveTo(x - s * 0.04, y + s * 0.02, x + s * 0.04, y - s * 0.24);
  g.quadraticCurveTo(x + s * 0.24, y - s * 0.05, x + s * 0.16, y + s * 0.1);
  g.quadraticCurveTo(x + s * 0.3, y + s * 0.12, x, y + s * 0.38);
  g.closePath(); g.fill();
  g.fillStyle = '#20160a';
  g.font = font(Math.round(s * 0.34));
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(streak), x, y + s * 0.15);
}

/** The reward icon for a single day: a coin stack, a gift, a shield or a chest. */
function rewardIcon(g, reward, x, y, s) {
  if (reward.kit) gift(g, x, y, s);
  else if (reward.roleId) shield(g, x, y, s);
  else if (Number(reward.coins) > 0) {
    coin(g, x - s * 0.16, y + s * 0.12, s * 0.26);
    coin(g, x + s * 0.16, y + s * 0.02, s * 0.24);
  } else chest(g, x, y, s);
}

/**
 * The seven-day login calendar.
 * @param {{ streak: number, cycleDay: number, nextDay: number, canClaim: boolean, comeback?: boolean, rewards: { coins?: number, kit?: string|null, roleId?: string|null }[] }} state
 */
export async function renderDailyCalendar({ streak, cycleDay, nextDay, canClaim, comeback = false, rewards }) {
  const W = 1400;
  const H = 400;
  const canvas = createCanvas(W, H);
  const g = canvas.getContext('2d');

  g.fillStyle = PANEL;
  roundRect(g, 0, 0, W, H, 28);
  g.fill();

  label(g, canClaim ? `Day ${nextDay} of 7 is ready` : `Day ${cycleDay} of 7 claimed`, 40, 44, { size: 30, align: 'left' });
  streakBadge(g, W - 218, 44, 64, Math.min(streak, 99));
  label(g, `${streak}-day streak`, W - 176, 44, { size: 24, align: 'left', fill: '#ffd34d' });

  const gap = 12;
  const tileW = (W - 80 - gap * 6) / 7;
  const top = 86;
  const tileH = H - top - 20;

  const states = {
    locked: { face: '#1b2030', rim: 'rgba(255,255,255,0.14)', title: '#ffffff' },
    current: { face: '#3a2a05', rim: GOLD, title: GOLD },
    available: { face: '#22304a', rim: BLUE, title: '#bfe6ff' },
    claimed: { face: '#12301f', rim: GREEN, title: '#9ff0b8' },
    final: { face: '#2a1240', rim: PURPLE, title: '#e6c8ff' },
    comeback: { face: '#0e2a33', rim: '#22c7d6', title: '#a8f1f8' },
  };

  for (let i = 0; i < 7; i += 1) {
    const day = i + 1;
    const x = 40 + i * (tileW + gap);
    const isClaimed = cycleDay > 0 && day <= cycleDay;
    const isNext = canClaim && day === nextDay;
    let key = 'locked';
    if (isClaimed) key = 'claimed';
    else if (isNext) key = comeback && day === 1 ? 'comeback' : 'current';
    else if (day === 7) key = 'final';
    else if (day === nextDay) key = 'available';
    const tone = states[key];

    g.fillStyle = tone.face;
    roundRect(g, x, top, tileW, tileH, 18);
    g.fill();
    g.lineWidth = isNext ? 4 : 2;
    g.strokeStyle = tone.rim;
    roundRect(g, x, top, tileW, tileH, 18);
    g.stroke();

    // A soft top highlight so the tile reads as a card rather than a block.
    const gloss = g.createLinearGradient(0, top, 0, top + tileH * 0.45);
    gloss.addColorStop(0, 'rgba(255,255,255,0.10)');
    gloss.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gloss;
    roundRect(g, x + 2, top + 2, tileW - 4, tileH * 0.45, 16);
    g.fill();

    label(g, `Day ${day}`, x + tileW / 2, top - 14, { size: 18, fill: tone.title });

    const reward = rewards[i] ?? {};
    const coins = Number(reward.coins) || 0;
    const extra = reward.kit ? 'Kit' : reward.roleId ? 'Role' : '';
    if (!isClaimed) rewardIcon(g, reward, x + tileW / 2, top + tileH * 0.4, Math.min(96, tileW * 0.5));

    const text = isClaimed ? 'Claimed' : coins ? `${short(coins)}${extra ? ` + ${extra}` : ''}` : extra || 'Bonus';
    label(g, text, x + tileW / 2, top + tileH - 30, { size: 18, width: tileW - 26, fill: isClaimed ? '#9ff0b8' : '#ffffff' });
  }

  return canvas.toBuffer('image/png');
}

/** One tier node: a rounded diamond in the state's colour with its number. */
function tierNode(g, x, y, size, { tone, text, kind }) {
  g.save();
  g.translate(x, y);
  g.fillStyle = tone.fill;
  roundRect(g, -size / 2, -size / 2, size, size, size * 0.22);
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = tone.rim;
  roundRect(g, -size / 2, -size / 2, size, size, size * 0.22);
  g.stroke();
  if (kind === 'chest') chest(g, 0, 0, size * 0.62);
  else if (kind === 'grand') {
    g.fillStyle = GOLD;
    g.beginPath();
    g.moveTo(-size * 0.3, size * 0.18); g.lineTo(-size * 0.3, -size * 0.16); g.lineTo(-size * 0.12, size * 0.02);
    g.lineTo(0, -size * 0.26); g.lineTo(size * 0.12, size * 0.02); g.lineTo(size * 0.3, -size * 0.16); g.lineTo(size * 0.3, size * 0.18);
    g.closePath(); g.fill();
  } else {
    g.fillStyle = '#ffffff';
    g.font = font(Math.round(size * 0.42));
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(text), 0, 2);
  }
  g.restore();
}

/**
 * A strip of tiers around the player's place on a track (battle pass or level), with the progress bar to the next one.
 * @param {{ tier: number, tiers: number, xp: number, xpPerTier: number, premium?: boolean, unit?: string, title?: string, noun?: string }} state
 */
export async function renderTrack({ tier, tiers, xp, xpPerTier, premium = false, unit = 'XP', title = 'Tier track', noun = 'Tier' }) {
  const W = 1400;
  const H = 330;
  const canvas = createCanvas(W, H);
  const g = canvas.getContext('2d');

  g.fillStyle = PANEL;
  roundRect(g, 0, 0, W, H, 28);
  g.fill();

  const next = Math.min(tiers, tier + 1);
  const count = Math.min(7, tiers);
  const first = Math.max(1, Math.min(next - 2, tiers - count + 1));
  label(g, title, 40, 40, { size: 28, align: 'left' });
  label(g, tier >= tiers ? 'Track complete' : `${noun} ${tier} of ${tiers}`, W - 40, 40, { size: 24, align: 'right', fill: premium ? '#ffd34d' : '#bfe6ff' });

  const done = { fill: '#12301f', rim: GREEN };
  const current = { fill: '#3a2a05', rim: GOLD };
  const locked = { fill: '#1b2030', rim: 'rgba(255,255,255,0.18)' };

  const slot = (W - 80) / count;
  for (let i = 0; i < count; i += 1) {
    const n = first + i;
    const isDone = n <= tier;
    const isNext = n === next && n <= tiers;
    const tone = isDone ? done : isNext ? current : locked;
    const kind = n === tiers && !isDone ? 'grand' : n > tier && n % 5 === 0 ? 'chest' : 'number';
    const x = 40 + i * slot + slot / 2;
    tierNode(g, x, 154, 96, { tone, text: n, kind });
    label(g, `${noun} ${n}`, x, 224, { size: 18, fill: isDone ? '#9ff0b8' : '#ffffff' });
  }

  // The bar to the next tier: a dark track, the fill cut to the share earned, and a sheen over it.
  const barW = W - 80;
  const barH = 54;
  const barY = 244;
  const share = tier >= tiers ? 1 : Math.max(0, Math.min(1, xpPerTier > 0 ? xp / xpPerTier : 0));

  g.fillStyle = '#0d1019';
  roundRect(g, 40, barY, barW, barH, barH / 2);
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = 'rgba(255,255,255,0.14)';
  roundRect(g, 40, barY, barW, barH, barH / 2);
  g.stroke();

  if (share > 0) {
    const fillW = Math.max(barH, barW * share);
    g.save();
    roundRect(g, 40, barY, barW, barH, barH / 2);
    g.clip();
    const grad = g.createLinearGradient(40, 0, 40 + fillW, 0);
    const from = premium ? '#ff8a1f' : '#22a7ff';
    const to = premium ? '#ffd34d' : BLUE;
    grad.addColorStop(0, from);
    grad.addColorStop(1, to);
    g.fillStyle = grad;
    g.fillRect(40, barY, fillW, barH);
    g.fillStyle = 'rgba(255,255,255,0.22)';
    g.fillRect(40, barY + 6, fillW, barH * 0.28);
    g.restore();
  }

  label(g,
    tier >= tiers ? `All ${noun.toLowerCase()}s unlocked` : `${Math.round(xp).toLocaleString('en-US')} / ${Math.round(xpPerTier).toLocaleString('en-US')} ${unit} to ${noun.toLowerCase()} ${next}`,
    40 + barW / 2, barY + barH / 2, { size: 20, width: barW - 40 });

  return canvas.toBuffer('image/png');
}

/** The name of the streak art a given streak has earned (kept for callers that label it). */
export const streakBadgeFor = (streak) =>
  streak >= 60 ? 'streak_badge_phoenix' : streak >= 30 ? 'streak_badge_crown' : streak >= 14 ? 'streak_badge_flame_gold' : streak >= 7 ? 'streak_badge_flame_silver' : 'streak_badge_flame_bronze';
