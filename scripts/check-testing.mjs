#!/usr/bin/env node
// Test tools (testing.ts): only testers can use them; each tool does what it says; KOBA Tester answers in chat.
import assert from "node:assert/strict";
process.env.KOBA_TESTERS = "reaper, Other";
const T = await import("../testing.ts");
const { checkIn } = await import("../streaks.ts");
const { rivalsMatches, rivalsSend, rivalsDeck } = await import("../rivals.ts");
let failures = 0;
const check = (label, fn) => { try { fn(); console.log(`ok   ${label}`); } catch (err) { console.log(`FAIL ${label} — ${err.message}`); failures += 1; } };
const now = Date.parse("2026-12-01T20:00:00Z");
let n = 0; const newId = () => `id-${++n}`;
const player = (id, username) => ({ id, username, role: "player", createdAt: 0, rivals: { gamertag: username, platform: "xbox", region: "na", country: "US", groupSize: "Duo", bio: "", tags: [], socials: {}, discoverable: true, showOnline: true } });
const store = { accounts: [player("a1", "reaper"), player("a2", "someone")] };
const reaper = store.accounts[0], other = store.accounts[1];

check("only usernames in KOBA_TESTERS are testers", () => {
  assert.equal(T.isTester(reaper), true);
  assert.equal(T.isTester({ username: "REAPER" }), true, "case doesn't matter");
  assert.equal(T.isTester(other), false);
  assert.equal(T.isTester({}), false);
});
check("points, spins, boosts and shields are added", () => {
  T.testAction(store, reaper, "points", { amount: 500 }, now, newId);
  T.testAction(store, reaper, "spins", {}, now, newId);
  T.testAction(store, reaper, "boosts", {}, now, newId);
  T.testAction(store, reaper, "shields", { amount: 2 }, now, newId);
  assert.deepEqual([reaper.rewards.points, reaper.rewards.spins, reaper.rewards.boosts, reaper.rewards.shields], [500, 5, 3, 2]);
});
check("unlock every look, then reset", () => {
  T.testAction(store, reaper, "unlock-looks", {}, now, newId);
  assert.ok(reaper.rewards.owned.length >= 18);
  T.testAction(store, reaper, "reset-rewards", {}, now, newId);
  assert.equal(reaper.rewards.points, 0);
  assert.equal(reaper.rewards.owned.length, 0);
});
check("setting the streak to 6 makes the next check-in day 7", () => {
  T.testAction(store, reaper, "streak", { days: 6, tz: "America/Chicago" }, now, newId);
  const r = checkIn(reaper.streak, now, "America/Chicago");
  assert.equal(r.counted, true);
  assert.equal(r.streak.current, 7);
});
check("today's check-in can be claimed again", () => {
  reaper.streak = checkIn(reaper.streak, now, "America/Chicago").streak;
  assert.equal(checkIn(reaper.streak, now + 60_000, "America/Chicago").counted, false, "already claimed");
  T.testAction(store, reaper, "recheckin", {}, now, newId);
  assert.equal(checkIn(reaper.streak, now + 60_000, "America/Chicago").counted, true);
});
check("KOBA Tester matches, answers messages and GIFs, and never shows in decks", () => {
  const r = T.testAction(store, reaper, "buddy", {}, now, newId);
  assert.ok(r.matchId);
  assert.equal(T.testAction(store, reaper, "buddy", {}, now, newId).matchId, r.matchId, "one match, not two");
  assert.ok(rivalsMatches(store, reaper, () => undefined, now).matches.some((m) => m.id === r.matchId));
  rivalsSend(store, reaper, r.matchId, "hello", now, newId);
  T.buddyReply(store, r.matchId, { text: "hello" }, now, newId);
  T.buddyReply(store, r.matchId, { text: "", gif: { id: "g" } }, now, newId);
  const texts = store.rivalsMessages.filter((m) => m.from === T.BUDDY_ID).map((m) => m.text);
  assert.ok(texts.some((t) => t.includes("hello")));
  assert.ok(texts.some((t) => t.includes("GIF")));
  assert.ok(!rivalsDeck(store, other, {}, () => undefined, now).some((p) => p.id === T.BUDDY_ID));
  const buddy = store.accounts.find((a) => a.id === T.BUDDY_ID);
  assert.equal(buddy.email, undefined, "no email");
  assert.equal(buddy.passwordHash, undefined, "no password: nobody can sign in as it");
});
check("unknown tools are refused", () => assert.equal(T.testAction(store, reaper, "nope", {}, now, newId).ok, false));
console.log(failures ? `\n${failures} check(s) failed.` : "\nTest tools: all checks passed.");
process.exit(failures ? 1 : 0);
