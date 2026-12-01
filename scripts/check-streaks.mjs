#!/usr/bin/env node
/**
 * Daily streak rules (streaks.ts) and streak badges (badges.ts).
 *
 *   npm run streaks:check
 */
import assert from "node:assert/strict";
import { checkIn, streakView } from "../streaks.ts";
import { earnedBadges } from "../badges.ts";
import { kobaScore } from "../achievements.ts";

const DAY = 86_400_000;
const day0 = Date.parse("2026-12-01T09:00:00Z");
let failures = 0;
const check = (label, fn) => {
  try { fn(); console.log(`ok   ${label}`); } catch (err) { console.log(`FAIL ${label} — ${err.message}`); failures += 1; }
};

check("the first check-in starts a 1-day streak", () => {
  const r = checkIn(undefined, day0);
  assert.equal(r.streak.current, 1);
  assert.equal(r.counted, true);
});
check("checking in twice on the same day counts once", () => {
  const a = checkIn(undefined, day0).streak;
  const b = checkIn(a, day0 + 5 * 3600_000);
  assert.equal(b.counted, false);
  assert.equal(b.streak.current, 1);
});
check("the next day grows the streak, and day 3 unlocks the bronze badge", () => {
  let s = checkIn(undefined, day0).streak;
  s = checkIn(s, day0 + DAY).streak;
  const r = checkIn(s, day0 + 2 * DAY);
  assert.equal(r.streak.current, 3);
  assert.equal(r.reached, 3);
});
check("missing one day is forgiven once (the grace day)", () => {
  let s = checkIn(undefined, day0).streak;
  s = checkIn(s, day0 + DAY).streak;
  const r = checkIn(s, day0 + 3 * DAY);
  assert.equal(r.usedGrace, true);
  assert.equal(r.streak.current, 3);
  const again = checkIn(checkIn(r.streak, day0 + 4 * DAY).streak, day0 + 6 * DAY);
  assert.equal(again.streak.current, 1, "a second missed day in the same streak starts over");
});
check("missing two days starts over, but the longest streak is kept", () => {
  let s = undefined;
  for (let i = 0; i < 5; i++) s = checkIn(s, day0 + i * DAY).streak;
  const r = checkIn(s, day0 + 8 * DAY);
  assert.equal(r.streak.current, 1);
  assert.equal(r.streak.longest, 5);
});
check("a broken streak reads as 0 before the next check-in", () => {
  let s = checkIn(undefined, day0).streak;
  s = checkIn(s, day0 + DAY).streak;
  assert.equal(streakView(s, day0 + 5 * DAY).current, 0);
  assert.equal(streakView(s, day0 + 2 * DAY).current, 2, "yesterday's streak is still alive today");
});
check("30 days unlocks all four streak badges, and they stay after the streak breaks", () => {
  let s = undefined;
  for (let i = 0; i < 30; i++) s = checkIn(s, day0 + i * DAY).streak;
  s = checkIn(s, day0 + 40 * DAY).streak;
  const ids = earnedBadges({ id: "a", role: "player", createdAt: day0, streak: s }, { now: day0 + 40 * DAY }).map((b) => b.id);
  for (const id of ["streak-3", "streak-7", "streak-14", "streak-30"]) assert.ok(ids.includes(id), `${id} missing: ${ids}`);
});
check("streak badges add to the KOBA Score (20 + 40 + 80 + 150)", () => {
  assert.equal(kobaScore(undefined, [1, 2, 3, 4]).score, 290);
});

// Days on the player's phone, not UTC.
const CHI = "America/Chicago";
check("a Chicago player who checks in at 8 pm can check in again the next morning", () => {
  const evening = Date.parse("2026-12-01T02:00:00Z"); // Nov 30, 8 pm in Chicago (already Dec 1 in UTC)
  const morning = Date.parse("2026-12-01T15:00:00Z"); // Dec 1, 9 am in Chicago (still Dec 1 in UTC)
  const a = checkIn(undefined, evening, CHI).streak;
  assert.equal(streakView(a, morning, CHI).checkedInToday, false, "the morning after is a new day");
  const b = checkIn(a, morning, CHI);
  assert.equal(b.counted, true);
  assert.equal(b.streak.current, 2);
});
check("same day on the phone counts once", () => {
  const a = checkIn(undefined, Date.parse("2026-12-01T14:00:00Z"), CHI).streak; // 8 am Chicago
  const b = checkIn(a, Date.parse("2026-12-02T04:00:00Z"), CHI); // 10 pm Chicago, same day
  assert.equal(b.counted, false);
});
check("an old UTC streak checked in on a US evening can claim day 2 the next day", () => {
  const old = { current: 1, longest: 1, lastDay: "2026-12-01", milestones: {} }; // saved before time zones
  const now = Date.parse("2026-12-01T21:00:00Z"); // Dec 1, 3 pm in Chicago
  assert.equal(streakView(old, now, CHI).checkedInToday, false);
  const r = checkIn(old, now, CHI);
  assert.equal(r.counted, true);
  assert.equal(r.streak.current, 2);
  assert.equal(r.streak.tz, CHI);
});
check("switching time zones can't squeeze in a second check-in within 6 hours", () => {
  const a = checkIn(undefined, Date.parse("2026-12-01T23:00:00Z"), "Asia/Tokyo").streak; // Dec 2 in Tokyo
  const b = checkIn(a, Date.parse("2026-12-02T01:00:00Z"), "Pacific/Kiritimati"); // Dec 2 15:00 there; then next zone
  const c = checkIn(a, Date.parse("2026-12-02T01:00:00Z"), "America/Los_Angeles");
  assert.equal(b.counted || c.counted, false);
});
check("bad time zones fall back safely", () => {
  const r = checkIn(undefined, day0, "Not/AZone");
  assert.equal(r.counted, true);
  assert.equal(r.streak.tz, "UTC");
});

console.log(failures ? `\n${failures} check(s) failed.` : "\nStreaks: all checks passed.");
process.exit(failures ? 1 : 0);
