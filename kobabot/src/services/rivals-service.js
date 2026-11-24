import { ValidationError } from '../core/errors.js';
import { createLogger } from '../core/logger.js';
import { uniqueId } from '../utils/random.js';
import { getLink } from '../db/repositories/links.js';
import { addPlayerStat, addProgress, getAccount } from '../db/repositories/players.js';
import {
  activeMatchBetween, activeMatchOf, calloutsFrom, expiredMatches, getCallout, getCard, getMatch, incomingCallouts, insertMatch, listCards, saveCard, setCallout, updateMatch,
} from '../db/repositories/rivals.js';

const log = createLogger('rivals');

/**
 * Rivals, inside the bot: set a card, browse players who fit you, call one out, and race to 3, 5 or 10 kills.
 * Kills come from the game server's own feed, so the result is verified without anyone typing it in.
 */
export const KILL_TARGETS = Object.freeze([3, 5, 10]);
export const MATCH_HOURS = 48;
export const REGIONS = Object.freeze(['NA', 'EU', 'AS', 'OC', 'SA']);
export const WINDOWS = Object.freeze([
  { id: 'weekday-evening', label: 'Weekday evenings' },
  { id: 'weekday-late', label: 'Weekday late nights' },
  { id: 'weekend-day', label: 'Weekend days' },
  { id: 'weekend-night', label: 'Weekend nights' },
]);
const WIN_SCORE = 25;
const WIN_XP = 50;
const LOSS_SCORE = -5;
const PASS_DAYS = 3;

export const windowLabels = (windows) => parseStoredWindows(windows).map((id) => WINDOWS.find((entry) => entry.id === id)?.label).filter(Boolean);
export const parseStoredWindows = (text) => String(text ?? '').split(',').map((entry) => entry.trim()).filter((id) => WINDOWS.some((entry) => entry.id === id));

/** "weekday evenings, weekend nights" or "anytime" into window ids. */
export function parseWindows(text) {
  const raw = String(text ?? '').toLowerCase();
  if (/any|always|all/.test(raw)) return WINDOWS.map((entry) => entry.id);
  const found = new Set();
  for (const part of raw.split(/[,;/\n]+/)) {
    const word = part.trim();
    if (!word) continue;
    const weekend = /weekend|sat|sun/.test(word);
    const weekday = /weekday|week day|mon|tue|wed|thu|fri/.test(word);
    const evening = /eve/.test(word);
    const late = /late|overnight/.test(word);
    const night = /night/.test(word);
    const day = /day|morning|afternoon/.test(word.replace(/weekday|week day|weekend/g, ''));
    if (weekend) {
      if (late || night) found.add('weekend-night');
      if (day || evening || (!late && !night)) found.add('weekend-day');
      if (evening || (!late && !night && !day)) found.add('weekend-night');
    } else if (evening) found.add('weekday-evening');
    else if (late || night) found.add('weekday-late');
    else if (weekday) { found.add('weekday-evening'); found.add('weekday-late'); }
    else if (day) found.add('weekend-day');
  }
  return [...found];
}

export const regionOf = (text) => {
  const value = String(text ?? '').trim().toUpperCase();
  return REGIONS.includes(value) ? value : null;
};

/** A card needs a linked gamertag, because kills are counted by gamertag. */
export function requireLinked(guildId, userId) {
  const link = getLink(guildId, userId);
  if (!link?.gamertag) throw new ValidationError('Link your gamertag with `/link` first. Rival kills are counted by gamertag.');
  return link;
}

export function updateCard({ guildId, userId, region, windowsText, looking = true }) {
  requireLinked(guildId, userId);
  const windows = parseWindows(windowsText);
  if (windows.length === 0) throw new ValidationError('Say when you play: weekday evenings, weekday late nights, weekend days, weekend nights, or anytime.');
  const reg = regionOf(region);
  if (!reg) throw new ValidationError(`Region must be one of ${REGIONS.join(', ')}.`);
  return saveCard({ guildId, userId, region: reg, windows: windows.join(','), looking });
}

const levelOf = (guildId, userId) => Number(getAccount(guildId, userId)?.level ?? 1);

/** How well two cards fit: same region, shared play windows, close level, a proven record. 0 to 100. */
export function matchScore(guildId, mine, theirs) {
  const shared = parseStoredWindows(mine.windows).filter((id) => parseStoredWindows(theirs.windows).includes(id)).length;
  if (shared === 0) return 0;
  const region = mine.region && mine.region === theirs.region ? 25 : 0;
  const schedule = Math.min(4, shared) * 10;
  const gap = Math.abs(levelOf(guildId, mine.user_id) - levelOf(guildId, theirs.user_id));
  const rank = Math.max(0, 30 - gap * 3);
  const record = Math.min(5, Number(getAccount(guildId, theirs.user_id)?.rival_wins ?? 0));
  return Math.min(100, region + schedule + rank + record);
}

/** Players who fit you, best first. Skips yourself, anyone in a match, anyone you passed lately or already called out. */
export function deckFor(guildId, userId, limit = 15) {
  expireMatches();
  const mine = getCard(guildId, userId);
  if (!mine) return [];
  const skip = new Set([userId]);
  for (const entry of calloutsFrom(guildId, userId)) {
    if (entry.status === 'pending' || entry.status === 'accepted' || (entry.status === 'passed' && Date.now() - entry.created_at < PASS_DAYS * 86_400_000)) skip.add(entry.to_id);
  }
  return listCards(guildId)
    .filter((card) => !skip.has(card.user_id) && getLink(guildId, card.user_id)?.gamertag && !activeMatchOf(guildId, card.user_id))
    .map((card) => ({ card, score: matchScore(guildId, mine, card) }))
    .filter((entry) => entry.score > 0)
    .sort((one, two) => two.score - one.score)
    .slice(0, limit);
}

export function passOn({ guildId, fromId, toId, target = 5 }) {
  setCallout({ guildId, fromId, toId, target, status: 'passed' });
}

/**
 * Calls a player out. If they already called you out, it is a mutual match and starts at once.
 * @returns {{ match: object|null, pending: boolean }}
 */
export function callOut({ guildId, fromId, toId, target }) {
  if (fromId === toId) throw new ValidationError('You cannot call yourself out.');
  if (!KILL_TARGETS.includes(target)) throw new ValidationError(`Pick ${KILL_TARGETS.join(', ')} kills.`);
  requireLinked(guildId, fromId);
  if (!getCard(guildId, fromId)) throw new ValidationError('Set up your rival card first.');
  expireMatches();
  if (activeMatchOf(guildId, fromId)) throw new ValidationError('You already have a rival match running. Finish it first.');
  if (activeMatchOf(guildId, toId)) throw new ValidationError('That player is already in a rival match.');
  if (!getLink(guildId, toId)?.gamertag) throw new ValidationError('That player has not linked a gamertag.');
  const back = getCallout(guildId, toId, fromId);
  if (back?.status === 'pending') {
    setCallout({ guildId, fromId: toId, toId: fromId, target: back.target, status: 'accepted' });
    return { match: startMatch({ guildId, aId: toId, bId: fromId, target: back.target }), pending: false };
  }
  setCallout({ guildId, fromId, toId, target, status: 'pending' });
  return { match: null, pending: true };
}

/** The called-out player says yes. */
export function acceptCallout({ guildId, fromId, toId }) {
  const entry = getCallout(guildId, fromId, toId);
  if (!entry || entry.status !== 'pending') throw new ValidationError('That callout is no longer open.');
  expireMatches();
  if (activeMatchOf(guildId, toId)) throw new ValidationError('You already have a rival match running.');
  if (activeMatchOf(guildId, fromId)) throw new ValidationError('That player is already in a rival match.');
  setCallout({ guildId, fromId, toId, target: entry.target, status: 'accepted' });
  return startMatch({ guildId, aId: fromId, bId: toId, target: entry.target });
}

export const declineCallout = ({ guildId, fromId, toId }) => {
  const entry = getCallout(guildId, fromId, toId);
  if (entry?.status === 'pending') setCallout({ guildId, fromId, toId, target: entry.target, status: 'passed' });
};

function startMatch({ guildId, aId, bId, target }) {
  const now = Date.now();
  return insertMatch({ id: uniqueId('rival'), guildId, aId, bId, target, createdAt: now, expiresAt: now + MATCH_HOURS * 3_600_000 });
}

export const incomingFor = (guildId, userId) => incomingCallouts(guildId, userId);
export const matchOf = (guildId, userId) => { expireMatches(); return activeMatchOf(guildId, userId); };
export const opponentOf = (match, userId) => (match.a_id === userId ? match.b_id : match.a_id);
export const killsOf = (match, userId) => (match.a_id === userId ? match.a_kills : match.b_kills);

function settle(match, winnerId, how) {
  const loserId = opponentOf(match, winnerId);
  const settled = updateMatch(match.id, { status: 'settled', winner_id: winnerId, how, settled_at: Date.now() });
  addPlayerStat(match.guild_id, winnerId, 'rival_wins', 1);
  addProgress(match.guild_id, winnerId, { xp: WIN_XP, kobaScore: WIN_SCORE });
  addProgress(match.guild_id, loserId, { kobaScore: LOSS_SCORE });
  return settled;
}

/** A PvP kill happened. If the killer and victim are in a match, count it, and settle when someone reaches the target. */
export function recordRivalKill({ guildId, killerId, victimId }) {
  if (!killerId || !victimId || killerId === victimId) return null;
  const match = activeMatchBetween(guildId, killerId, victimId);
  if (!match) return null;
  const field = match.a_id === killerId ? 'a_kills' : 'b_kills';
  const updated = updateMatch(match.id, { [field]: Number(match[field]) + 1 });
  if (Number(updated[field]) >= updated.target) return { match: settle(updated, killerId, 'kills'), settled: true };
  return { match: updated, settled: false };
}

export function concede({ matchId, userId }) {
  const match = getMatch(matchId);
  if (!match || match.status !== 'active') throw new ValidationError('That match is already over.');
  if (userId !== match.a_id && userId !== match.b_id) throw new ValidationError('That is not your match.');
  return settle(match, opponentOf(match, userId), 'concede');
}

/** Either player can cancel while nobody has a kill yet. */
export function cancelMatch({ matchId, userId }) {
  const match = getMatch(matchId);
  if (!match || match.status !== 'active') throw new ValidationError('That match is already over.');
  if (userId !== match.a_id && userId !== match.b_id) throw new ValidationError('That is not your match.');
  if (Number(match.a_kills) + Number(match.b_kills) > 0) throw new ValidationError('Kills are already on the board. Finish the match or concede.');
  return updateMatch(match.id, { status: 'cancelled', settled_at: Date.now() });
}

/** A match nobody finished ends after the time limit: the player ahead wins, a tie is cancelled. */
export function expireMatches(now = Date.now()) {
  const ended = [];
  for (const match of expiredMatches(now)) {
    if (match.a_kills === match.b_kills) { ended.push(updateMatch(match.id, { status: 'cancelled', how: 'expired', settled_at: now })); continue; }
    ended.push(settle(match, match.a_kills > match.b_kills ? match.a_id : match.b_id, 'time'));
  }
  if (ended.length) log.info(`Closed ${ended.length} rival match(es) that ran out of time.`);
  return ended;
}

/** The text posted when a match ends. */
export function resultText(match) {
  const how = { kills: `first to ${match.target} kills`, concede: 'by concession', time: 'ahead when time ran out' }[match.how] ?? 'finished';
  const winner = match.winner_id;
  const loser = opponentOf(match, winner);
  return `**Rival match settled**: <@${winner}> beat <@${loser}> (${how}). Score **${killsOf(match, winner)}–${killsOf(match, loser)}**. +${WIN_SCORE} KOBA Score for the winner.`;
}

/** Posts a settled match where the server keeps its rival results, if it has such a channel. */
export async function announceResult(client, match) {
  try {
    const guild = client.guilds.cache.get(match.guild_id);
    if (!guild) return;
    const channel = [...guild.channels.cache.values()].find((entry) => entry?.isTextBased?.() && !entry.isThread?.() && /challenge.?results|rivals?(-|$|・)|rival.?results/i.test(entry.name ?? ''));
    await channel?.send?.({ content: resultText(match), allowedMentions: { users: [match.winner_id, opponentOf(match, match.winner_id)] } });
  } catch (error) {
    log.warn(`Could not announce rival result ${match.id}: ${error.message}`);
  }
}
