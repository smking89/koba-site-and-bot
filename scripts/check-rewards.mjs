#!/usr/bin/env node
// KOBA Rivals rewards (rewards.ts): check-in points, free spins, the wheel, card looks, boosts and streak shields.
import assert from "node:assert/strict";
const R = await import("../rewards.ts");
const { checkIn, streakView } = await import("../streaks.ts");

let failures = 0;
const check = (label, fn) => {
  try { fn(); console.log(`ok   ${label}`); } catch (err) { console.log(`FAIL ${label} — ${err.message}`); failures += 1; }
};
const now = Date.parse("2026-12-01T15:00:00Z");
const DAY = 86_400_000;

check("the wheel's chances add up to 100%", () => {
  assert.equal(R.WHEEL.reduce((s, p) => s + p.weight, 0), 100);
  assert.equal(R.WHEEL.length, 8, "eight pockets, like the wheel art");
});
check("check-in points climb across the week and grow each full week, up to double", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(R.checkInPoints), [10, 15, 20, 25, 30, 40, 50]);
  assert.equal(R.checkInPoints(8), 13);
  assert.equal(R.checkInPoints(14), 63);
  assert.equal(R.checkInPoints(70), 100, "never more than double");
});
check("a free spin on every 7th day and on day 30", () => {
  assert.deepEqual([1, 6, 7, 13, 14, 21, 28, 29, 30, 35].filter(R.earnsSpin), [7, 14, 21, 28, 30, 35]);
});
check("a check-in pays points, the milestone bonus and the spin", () => {
  const a = {};
  const r = R.rewardCheckIn(a, 7, 7, now);
  assert.deepEqual(r, { points: 50, bonus: 150, spin: true });
  assert.equal(a.rewards.points, 200);
  assert.equal(a.rewards.spins, 1);
});
check("spinning needs a spin and pays what the pocket says", () => {
  const a = {};
  assert.equal(R.spin(a, now).ok, false, "no spins yet");
  a.rewards.spins = 4;
  const pts = R.spin(a, now, () => 7);
  assert.equal(pts.won.amount, 250);
  assert.equal(a.rewards.points, 250);
  assert.equal(R.spin(a, now, () => 1).won.type, "boost");
  assert.equal(a.rewards.boosts, 1);
  assert.equal(R.spin(a, now, () => 5).won.type, "shield");
  assert.equal(a.rewards.shields, 1);
  const look = R.spin(a, now, () => 3);
  assert.equal(look.won.type, "look");
  assert.ok(a.rewards.owned.includes(look.won.look.id));
  assert.equal(a.rewards.spins, 0);
});
check("a look prize never repeats; with every look owned it pays points instead", () => {
  const a = { rewards: { spins: 1, owned: R.LOOKS.map((l) => l.id) } };
  const r = R.spin(a, now, () => 3);
  assert.equal(r.won.type, "points");
  assert.equal(a.rewards.points, 150);
});
check("you can only wear looks you own, in the right slot, and they show on the card", () => {
  const a = { rewards: { owned: ["frame-gold", "name-ice"] } };
  assert.equal(R.equip(a, "frame", "frame-ice").ok, false, "not owned");
  assert.equal(R.equip(a, "ring", "frame-gold").ok, false, "wrong slot");
  assert.equal(R.equip(a, "frame", "frame-gold").ok, true);
  assert.equal(R.equip(a, "name", "name-ice").ok, true);
  const look = R.cardLook(a);
  assert.equal(look.frame[1], "#ffc531");
  assert.equal(look.name, "#8fe3ff");
  assert.equal(R.equip(a, "name", null).ok, true, "take it off");
  assert.equal(R.cardLook(a).name, undefined);
  assert.equal(R.cardLook({}), undefined, "no looks, nothing on the card");
});
check("a boost lasts an hour and stacks", () => {
  const a = { rewards: { boosts: 2 } };
  assert.equal(R.useBoost(a, now).ok, true);
  assert.equal(R.isBoosted(a, now + 30 * 60_000), true);
  R.useBoost(a, now);
  assert.equal(a.rewards.boostUntil, now + 2 * R.BOOST_MS);
  assert.equal(R.useBoost(a, now).ok, false, "none left");
  assert.equal(R.isBoosted(a, now + 3 * R.BOOST_MS), false);
});
check("points can't be bought: there is no purchase path, and nothing here takes money", () => {
  assert.ok(!Object.keys(R).some((k) => /buy|purchase|price|checkout/i.test(k)));
});
check("a shield saves a streak after the grace day is gone", () => {
  let s = checkIn(undefined, now, "UTC").streak;
  s = checkIn(s, now + 2 * DAY, "UTC").streak; // missed a day: grace used
  assert.equal(s.current, 2);
  assert.equal(s.graceUsed, true);
  assert.equal(streakView(s, now + 4 * DAY, "UTC", 0).current, 0, "without a shield the streak is gone");
  assert.equal(streakView(s, now + 4 * DAY, "UTC", 1).current, 2, "a shield keeps it alive");
  const r = checkIn(s, now + 4 * DAY, "UTC", 1);
  assert.equal(r.streak.current, 3);
  assert.equal(r.usedShields, 1);
  const two = checkIn(s, now + 5 * DAY, "UTC", 1);
  assert.equal(two.streak.current, 1, "two missed days need two shields");
});

console.log(failures ? `\n${failures} check(s) failed.` : "\nRewards: all checks passed.");
process.exit(failures ? 1 : 0);
