// Badge rules: who earns what, ordering, pins and rarity.
import assert from "node:assert/strict";
import { badgeView, cleanPins, earnedBadges, orderBadges, rarities } from "../badges.ts";

const DAY = 86_400_000;
const now = Date.UTC(2026, 10, 29);
const base = { id: "a", role: "player", createdAt: now - 10 * DAY };
const ids = (account, opts = {}) => earnedBadges(account, { now, ...opts }).map((b) => b.id);

// A brand-new player is a Seed.
assert.deepEqual(ids(base), ["loyal-0"]);
// Console link + 40 days: verified and the first loyalty step.
assert.deepEqual(ids({ ...base, createdAt: now - 40 * DAY, consoles: { xbox: { linkedAt: now - 5 * DAY } } }), ["console-verified", "loyal-1"]);
// Only the highest loyalty step.
assert.deepEqual(ids({ ...base, createdAt: now - 400 * DAY }), ["loyal-12"]);
// Business owner on a paid Pro plan; trials and unpaid plans earn nothing.
const owner = { ...base, id: "o", role: "owner", plan: "pro", planStatus: "active" };
assert.deepEqual(ids(owner), ["business", "pro", "loyal-0"]);
assert.deepEqual(ids({ ...owner, planTrial: true }), ["business", "loyal-0"]);
assert.deepEqual(ids({ ...owner, planStatus: "past_due" }), ["business", "loyal-0"]);
// Founder lifetime: founder + lifetime badge instead of the subscription badge; a chargeback hides both.
const founder = { ...owner, founder: true, founderAt: now - DAY, planLifetime: "max", plan: "max" };
assert.deepEqual(ids(founder), ["business", "founder", "lifetime-max", "loyal-0"]);
assert.deepEqual(ids({ ...founder, chargebackDisputes: ["dp_1"] }), ["business", "loyal-0"]);
// Staff by Discord id, and staff grants.
assert.ok(ids({ ...base, discordId: "42" }, { staffDiscordIds: new Set(["42"]) }).includes("staff"));
assert.ok(ids(base, { grants: [{ accountId: "a", badgeId: "bug-hunter", at: now, by: "x" }] }).includes("bug-hunter"));
assert.ok(!ids(base, { grants: [{ accountId: "a", badgeId: "bug-hunter", at: now, by: "x", revokedAt: now }] }).includes("bug-hunter"));

// Ordering: role first, then pins in order, then by family.
const earned = earnedBadges({ ...founder, createdAt: now - 100 * DAY, consoles: { xbox: { linkedAt: now } } }, { now });
assert.deepEqual(orderBadges(earned, ["loyal-3", "console-verified"]).map((b) => b.id), ["business", "loyal-3", "console-verified", "founder", "lifetime-max"]);
// Every catalog badge has its flat art file.
import { existsSync } from "node:fs";
import { catalogView } from "../badges.ts";
for (const b of catalogView()) assert.ok(existsSync(new URL(`../public${b.art}`, import.meta.url)), `missing art ${b.art}`);

// Pins: only held badges, role badges skipped, at most six.
assert.equal(cleanPins(["founder", "business", "loyal-3"], earned).pins.join(), "founder,loyal-3");
assert.equal(cleanPins(["staff"], earned).ok, false);
assert.equal(cleanPins("x", earned).ok, false);

// Rarity and the view.
const r = rarities([owner, base, founder, { ...base, id: "b" }], { now });
assert.equal(r.get("business"), 0.5);
const view = badgeView({ ...founder, badgePins: ["lifetime-max", "nope"] }, { now, rarity: r });
assert.deepEqual(view.pins, ["lifetime-max"]);
assert.equal(view.badges[0].id, "business");
assert.equal(view.badges[0].fixed, true);
assert.equal(view.badges[1].id, "lifetime-max");
assert.equal(view.badges[1].art, "/assets/badges/ranks/lifetime-max.svg");
console.log("badge checks passed");
