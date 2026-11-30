/**
 * KOBA usernames: one per account, shared by every KOBA app, and the address of the player's public page
 * (koba.games/@username). Stored lower case on account.username.
 */

import { publicCard, rivalsGame } from "./rivals.ts";
import { gameName, playerGames } from "./playfab.ts";

export const USERNAME_RULE = "3 to 20 letters, numbers or underscores.";
const PATTERN = /^[a-z0-9_]{3,20}$/;

/** Names people could mistake for KOBA itself, or for pages on the site. */
const RESERVED = new Set([
  "koba", "kobagames", "koba_games", "kobarivals", "kobaplay", "kobaads", "rivals", "play", "ads", "admin", "administrator",
  "staff", "mod", "moderator", "support", "help", "official", "system", "root", "api", "app", "business", "developers",
  "settings", "login", "register", "signup", "signin", "logout", "terms", "privacy", "coc", "about", "contact", "null", "undefined",
]);

type AccountLike = { id: string; username?: string; status?: string; rivals?: any; rivalsSeenAt?: number; [key: string]: unknown };

export function cleanUsername(raw: unknown): { ok: true; username: string } | { ok: false; error: string } {
  const username = String(raw ?? "").trim().replace(/^@/, "").toLowerCase();
  if (!PATTERN.test(username)) return { ok: false, error: `Usernames are ${USERNAME_RULE}` };
  if (/^\d+$/.test(username)) return { ok: false, error: "Usernames need at least one letter." };
  if (RESERVED.has(username) || username.startsWith("koba")) return { ok: false, error: "That username is reserved. Try another." };
  return { ok: true, username };
}

export const findByUsername = <T extends AccountLike>(accounts: T[], username: string) =>
  accounts.find((a) => a.username === username.toLowerCase());

/**
 * What anyone can see at koba.games/@username: the player card without private details, and their scores in every
 * game they play (from PlayFab; the card's game first). Before any scores exist, the card's game shows zeros.
 */
export function publicPlayer(account: AccountLike, avatar: string | undefined, now: number) {
  if (account.status || !account.username || !account.rivals) return null;
  const card = publicCard(account as any, avatar, now);
  const main = rivalsGame(account.rivals.platform);
  const { id: _id, ...shown } = card;
  const games = playerGames(account as any, main);
  return {
    username: account.username,
    ...shown,
    games: games.length ? games : [{ id: main, name: gameName(main), stats: {} }],
  };
}
