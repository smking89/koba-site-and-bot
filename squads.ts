/**
 * Squads: looking-for-group posts in KOBA Rivals. A player posts a short note ("Need 2 for a Trio, Rust Console,
 * wipe tonight 7pm EST, mic on"); others tap Join, which opens a chat with the poster (the same chats as matches)
 * and sends a first message. Posts expire after 4 hours; each player has at most one live post.
 */

import { publicCard, rivalsTables } from "./rivals.ts";

export const SQUAD_HOURS = 4;
export const SQUAD_TEXT_MAX = 140;

export type SquadPost = { id: string; accountId: string; text: string; slots: number; game: string; at: number; expiresAt: number; joinedBy: string[] };

type Store = any;
type AccountLike = { id: string; status?: string; rivals?: any; rivalsSeenAt?: number; [key: string]: unknown };

const squads = (store: Store): SquadPost[] => (store.rivalsSquads ??= []);
const blockedEither = (store: Store, a: string, b: string) => (store.rivalsBlocks ?? []).some((x: any) => (x.from === a && x.to === b) || (x.from === b && x.to === a));

/** Live posts, newest first, without posters who are hidden, closed or blocked either way. */
export function squadList(store: Store, me: AccountLike, avatarOf: (id: string) => string | undefined, now: number) {
  const db = rivalsTables(store);
  store.rivalsSquads = squads(store).filter((p) => p.expiresAt > now);
  return squads(store)
    .map((post) => ({ post, poster: db.accounts.find((a: any) => a.id === post.accountId) as AccountLike | undefined }))
    .filter(({ poster }) => poster?.rivals && !poster.status && (poster.id === me.id || !blockedEither(store, me.id, poster.id)))
    .sort((a, b) => b.post.at - a.post.at)
    .map(({ post, poster }) => ({
      id: post.id,
      text: post.text,
      slots: post.slots,
      game: post.game,
      at: post.at,
      expiresAt: post.expiresAt,
      mine: post.accountId === me.id,
      joined: post.joinedBy.includes(me.id),
      interested: post.accountId === me.id ? post.joinedBy.length : undefined,
      poster: publicCard(poster as any, avatarOf(poster!.id), now),
    }));
}

/** Posts (or replaces) the player's one live post. */
export function squadPost(store: Store, me: AccountLike, body: Record<string, unknown>, now: number, newId: () => string): { ok: true; post: SquadPost } | { ok: false; error: string } {
  const text = String(body.text ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 5) return { ok: false, error: "Say what you're looking for (at least a few words)." };
  if (text.length > SQUAD_TEXT_MAX) return { ok: false, error: `Keep it to ${SQUAD_TEXT_MAX} characters.` };
  const slots = Math.round(Number(body.slots));
  if (!(slots >= 1 && slots <= 10)) return { ok: false, error: "Choose how many players you need (1 to 10)." };
  const game = String(body.game ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  store.rivalsSquads = squads(store).filter((p) => p.accountId !== me.id);
  const post: SquadPost = { id: newId(), accountId: me.id, text, slots, game, at: now, expiresAt: now + SQUAD_HOURS * 3_600_000, joinedBy: [] };
  squads(store).push(post);
  return { ok: true, post };
}

export function squadRemove(store: Store, me: AccountLike, id: string) {
  const before = squads(store).length;
  store.rivalsSquads = squads(store).filter((p) => !(p.id === id && p.accountId === me.id));
  return before !== squads(store).length;
}

/** Joining opens (or reuses) a chat with the poster and sends a first message about the post. */
export function squadJoin(store: Store, me: AccountLike, id: string, now: number, newId: () => string): { ok: true; matchId: string } | { ok: false; error: string } {
  const db = rivalsTables(store);
  const post = squads(store).find((p) => p.id === id && p.expiresAt > now);
  if (!post) return { ok: false, error: "That squad post has ended." };
  if (post.accountId === me.id) return { ok: false, error: "That's your own post." };
  const poster = db.accounts.find((a: any) => a.id === post.accountId) as AccountLike | undefined;
  if (!poster?.rivals || poster.status || blockedEither(store, me.id, poster.id)) return { ok: false, error: "That squad post has ended." };
  let match = db.rivalsMatches.find((m: any) => !m.closedAt && ((m.a === me.id && m.b === poster.id) || (m.a === poster.id && m.b === me.id)));
  if (!match) {
    match = { id: newId(), a: poster.id, b: me.id, at: now, readAt: {} };
    db.rivalsMatches.push(match);
  }
  if (!post.joinedBy.includes(me.id)) {
    post.joinedBy.push(me.id);
    db.rivalsMessages.push({ id: newId(), matchId: match.id, from: me.id, text: `I'd like to join your squad: "${post.text}"`, at: now });
  }
  return { ok: true, matchId: match.id };
}
