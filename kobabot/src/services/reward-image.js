import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';

/**
 * Reward pictures drawn from the "Mobile Daily Rewards & Progression UI" pack (assets/rewards, PIKU DIGITAL HQ licence).
 * The pack's art has no words on it, so every label is drawn here.
 */

const ROOT = fileURLToPath(new URL('../../assets/rewards/', import.meta.url));
const cache = new Map();
export const art = (name) => {
  if (!cache.has(name)) cache.set(name, loadImage(`${ROOT}${name}.webp`));
  return cache.get(name);
};

let fontReady = false;
export function font(size, weight = 700) {
  if (!fontReady) {
    fontReady = true;
    try { GlobalFonts.registerFromPath(fileURLToPath(new URL('../../assets/fonts/inter-700.woff2', import.meta.url)), 'KobaReward'); } catch { /* system sans is the fallback */ }
  }
  return `${weight} ${size}px KobaReward, sans-serif`;
}

/** Text with a dark outline so it reads on the pack's bright artwork. */
export function label(g, text, x, y, { size = 20, fill = '#fff8e1', stroke = '#3a2208', align = 'center', width = 0 } = {}) {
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

/** Draws an image scaled to fit a box, centred in it. */
export function fit(g, img, x, y, w, h) {
  const s = Math.min(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  return { x: x + (w - dw) / 2, y: y + (h - dh) / 2, w: dw, h: dh };
}

const short = (n) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n));

/** The streak badge for how long a streak is. */
export const streakBadgeFor = (streak) =>
  streak >= 60 ? 'streak_badge_phoenix' : streak >= 30 ? 'streak_badge_crown' : streak >= 14 ? 'streak_badge_flame_gold' : streak >= 7 ? 'streak_badge_flame_silver' : 'streak_badge_flame_bronze';

/**
 * The seven-day login calendar.
 * @param {{ streak: number, cycleDay: number, nextDay: number, canClaim: boolean, comeback?: boolean, rewards: { coins?: number, kit?: string|null, roleId?: string|null }[] }} state
 */
export async function renderDailyCalendar({ streak, cycleDay, nextDay, canClaim, comeback = false, rewards }) {
  const W = 1400;
  const H = 400;
  const canvas = createCanvas(W, H);
  const g = canvas.getContext('2d');

  const names = ['login_tile_locked', 'login_tile_available', 'login_tile_claimed', 'login_tile_current', 'login_tile_final_bonus', 'login_tile_comeback'];
  const [locked, available, claimed, current, finalBonus, comebackTile] = await Promise.all(names.map(art));
  const badge = await art(streakBadgeFor(streak));

  // A dark rounded panel behind the tiles.
  g.fillStyle = '#12151f';
  g.beginPath();
  g.roundRect(0, 0, W, H, 28);
  g.fill();

  label(g, canClaim ? `Day ${nextDay} of 7 is ready` : `Day ${cycleDay} of 7 claimed`, 40, 44, { size: 30, align: 'left' });
  fit(g, badge, W - 250, 8, 64, 64);
  label(g, `${streak}-day streak`, W - 176, 42, { size: 24, align: 'left', fill: '#ffd34d' });

  const gap = 12;
  const tileW = (W - 80 - gap * 6) / 7;
  const top = 86;
  const tileH = H - top - 20;

  for (let i = 0; i < 7; i += 1) {
    const day = i + 1;
    const x = 40 + i * (tileW + gap);
    const isClaimed = cycleDay > 0 && day <= cycleDay;
    const isNext = canClaim && day === nextDay;
    let tile = day === 7 ? finalBonus : locked;
    if (isClaimed) tile = claimed;
    else if (isNext) tile = comeback && day === 1 ? comebackTile : current;
    else if (day !== 7) tile = day === nextDay ? available : locked;

    const box = fit(g, tile, x, top, tileW, tileH);
    const reward = rewards[i] ?? {};
    const coins = Number(reward.coins) || 0;
    const extra = reward.kit ? 'Kit' : reward.roleId ? 'Role' : '';

    // The label goes on the tile's own plate, near the bottom.
    const cx = box.x + box.w / 2;
    const plateY = box.y + box.h * (isClaimed || (!isNext && day !== 7) ? 0.8 : 0.86);
    label(g, `Day ${day}`, x + tileW / 2, top - 12, { size: 18, width: tileW - 20, fill: '#ffffff' });
    if (!isClaimed) {
      const text = coins ? `${short(coins)}${extra ? ` + ${extra}` : ''}` : extra || 'Bonus';
      label(g, text, cx, plateY, { size: 18, width: box.w - 36, fill: '#5a3a08', stroke: 'rgba(255,255,255,0.65)' });
    } else {
      label(g, 'Claimed', cx, plateY, { size: 17, width: box.w - 36, fill: '#e8fbff', stroke: '#0b3a5c' });
    }
  }

  return canvas.toBuffer('image/png');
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
  const [completed, currentNode, locked, chest, grand, trackBase, fillBlue, fillOrange, sheen, startCap, endCap] = await Promise.all(
    ['milestone_completed', 'milestone_current', 'milestone_locked', 'milestone_chest', 'milestone_grand', 'progress_track_base', 'progress_fill_blue', 'progress_fill_orange', 'progress_sheen', 'progress_start_cap', 'progress_end_cap'].map(art),
  );

  g.fillStyle = '#12151f';
  g.beginPath();
  g.roundRect(0, 0, W, H, 28);
  g.fill();

  const next = Math.min(tiers, tier + 1);
  const count = Math.min(7, tiers);
  const first = Math.max(1, Math.min(next - 2, tiers - count + 1));
  label(g, title, 40, 40, { size: 28, align: 'left' });
  label(g, tier >= tiers ? 'Track complete' : `${noun} ${tier} of ${tiers}`, W - 40, 40, { size: 24, align: 'right', fill: premium ? '#ffd34d' : '#bfe6ff' });

  const slot = (W - 80) / count;
  for (let i = 0; i < count; i += 1) {
    const n = first + i;
    let node = n <= tier ? completed : n === next ? currentNode : locked;
    if (n > tier && n === tiers) node = grand;
    else if (n > tier && n !== next && n % 5 === 0) node = chest;
    const x = 40 + i * slot;
    fit(g, node, x + 8, 70, slot - 16, 120);
    label(g, `${noun} ${n}`, x + slot / 2, 204, { size: 18, fill: n <= tier ? '#9ff0b8' : '#ffffff' });
  }

  // The bar to the next tier: the pack's track drawn in three slices (end caps kept, middle stretched) with its fill cut to the share earned.
  const barW = W - 80;
  const barH = 62;
  const barY = 240;
  const share = tier >= tiers ? 1 : Math.max(0, Math.min(1, xpPerTier > 0 ? xp / xpPerTier : 0));
  const slice = (img, x, y, w, h) => {
    const cap = Math.round(img.width * 0.14);
    const capW = Math.round((cap / img.height) * h);
    g.drawImage(img, 0, 0, cap, img.height, x, y, capW, h);
    g.drawImage(img, cap, 0, img.width - cap * 2, img.height, x + capW, y, w - capW * 2, h);
    g.drawImage(img, img.width - cap, 0, cap, img.height, x + w - capW, y, capW, h);
  };
  slice(trackBase, 40, barY, barW, barH);
  if (share > 0) {
    g.save();
    g.beginPath();
    g.rect(40, barY, barW * share, barH);
    g.clip();
    slice(premium ? fillOrange : fillBlue, 40, barY, barW, barH);
    slice(sheen, 40, barY, barW, barH);
    g.restore();
  }
  void startCap; void endCap;
  label(g, tier >= tiers ? `All ${noun.toLowerCase()}s unlocked` : `${Math.round(xp).toLocaleString('en-US')} / ${Math.round(xpPerTier).toLocaleString('en-US')} ${unit} to ${noun.toLowerCase()} ${next}`, 40 + barW / 2, barY + barH / 2, { size: 20, width: barW - 40 });
  return canvas.toBuffer('image/png');
}
