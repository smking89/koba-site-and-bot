#!/usr/bin/env node
/**
 * Squads (looking-for-group posts) rules.
 *
 *   npm run squads:check
 */
import assert from "node:assert/strict";
import { squadJoin, squadList, squadPost, squadRemove } from "../squads.ts";
import { cardName } from "../rivals.ts";

const now = Date.parse("2026-12-01T18:00:00Z");
let n = 0;
const newId = () => `id${++n}`;
const card = (gamertag) => ({ gamertag, platform: "xbox", region: "na", country: "", groupSize: "Trio", bio: "", tags: [], socials: {}, discoverable: true, showOnline: true });
const store = () => ({ accounts: [{ id: "a", role: "player", createdAt: 0, name: "A", rivals: card("Alpha") }, { id: "b", role: "player", createdAt: 0, name: "B", rivals: card("Bravo") }, { id: "c", role: "player", createdAt: 0, name: "C", rivals: card("Charlie") }] });
const me = (s, id) => s.accounts.find((a) => a.id === id);
let failures = 0;
const check = (label, fn) => { try { fn(); console.log(`ok   ${label}`); } catch (err) { console.log(`FAIL ${label} — ${err.message}`); failures += 1; } };

check("a player posts what they're looking for", () => {
  const s = store();
  const r = squadPost(s, me(s, "a"), { text: "Need 2 for a Trio, wipe tonight 7pm EST, mic on", slots: 2, game: "Rust Console" }, now, newId);
  assert.equal(r.ok, true);
  const list = squadList(s, me(s, "b"), () => undefined, now);
  assert.equal(list.length, 1);
  assert.equal(list[0].poster.name, "Alpha");
  assert.equal(list[0].mine, false);
});
check("too short, too long and bad slot counts are refused", () => {
  const s = store();
  assert.equal(squadPost(s, me(s, "a"), { text: "hi", slots: 2 }, now, newId).ok, false);
  assert.equal(squadPost(s, me(s, "a"), { text: "x".repeat(141), slots: 2 }, now, newId).ok, false);
  assert.equal(squadPost(s, me(s, "a"), { text: "Need a duo tonight", slots: 0 }, now, newId).ok, false);
});
check("one live post per player: a new post replaces the old one", () => {
  const s = store();
  squadPost(s, me(s, "a"), { text: "First post here", slots: 1 }, now, newId);
  squadPost(s, me(s, "a"), { text: "Second post here", slots: 3 }, now, newId);
  const list = squadList(s, me(s, "b"), () => undefined, now);
  assert.deepEqual(list.map((p) => p.text), ["Second post here"]);
});
check("posts disappear after 4 hours", () => {
  const s = store();
  squadPost(s, me(s, "a"), { text: "Need a duo tonight", slots: 1 }, now, newId);
  assert.equal(squadList(s, me(s, "b"), () => undefined, now + 4 * 3_600_000 + 1).length, 0);
});
check("joining opens a chat with the poster and sends a first message, once", () => {
  const s = store();
  const { post } = squadPost(s, me(s, "a"), { text: "Need a duo tonight", slots: 1 }, now, newId);
  const r = squadJoin(s, me(s, "b"), post.id, now, newId);
  assert.equal(r.ok, true);
  assert.equal(s.rivalsMatches.length, 1);
  assert.match(s.rivalsMessages[0].text, /Need a duo tonight/);
  squadJoin(s, me(s, "b"), post.id, now, newId);
  assert.equal(s.rivalsMessages.length, 1, "joining twice doesn't send twice");
  assert.equal(squadList(s, me(s, "a"), () => undefined, now)[0].interested, 1);
});
check("you can't join your own post", () => {
  const s = store();
  const { post } = squadPost(s, me(s, "a"), { text: "Need a duo tonight", slots: 1 }, now, newId);
  assert.equal(squadJoin(s, me(s, "a"), post.id, now, newId).ok, false);
});
check("blocked players don't see each other's posts and can't join", () => {
  const s = store();
  const { post } = squadPost(s, me(s, "a"), { text: "Need a duo tonight", slots: 1 }, now, newId);
  s.rivalsBlocks = [{ from: "a", to: "c", at: now }];
  assert.equal(squadList(s, me(s, "c"), () => undefined, now).length, 0);
  assert.equal(squadJoin(s, me(s, "c"), post.id, now, newId).ok, false);
});
check("deactivated players' posts are hidden; posters can remove their own", () => {
  const s = store();
  const { post } = squadPost(s, me(s, "a"), { text: "Need a duo tonight", slots: 1 }, now, newId);
  me(s, "a").status = "deactivated";
  assert.equal(squadList(s, me(s, "b"), () => undefined, now).length, 0);
  delete me(s, "a").status;
  assert.equal(squadRemove(s, me(s, "b"), post.id), false, "others can't remove it");
  assert.equal(squadRemove(s, me(s, "a"), post.id), true);
});

check("cards show the KOBA username, never a platform name", () => {
  assert.equal(cardName({ username: "nightowl", rivals: card("PilotOak9385") }), "nightowl");
  assert.equal(cardName({ username: "nightowl_us", rivals: card("NightOwl_US") }), "NightOwl_US", "typed capitals are kept");
  const s = store();
  me(s, "a").username = "alpha_main";
  squadPost(s, me(s, "a"), { text: "Need a duo tonight", slots: 1 }, now, newId);
  assert.equal(squadList(s, me(s, "b"), () => undefined, now)[0].poster.name, "alpha_main");
});

console.log(failures ? `\n${failures} check(s) failed.` : "\nSquads: all checks passed.");
process.exit(failures ? 1 : 0);
