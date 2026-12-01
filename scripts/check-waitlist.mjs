// "Get notified at launch": valid emails only, no duplicates, limited per visitor, nothing revealed about who's on it.
import assert from "node:assert/strict";
import { addToWaitlist, allowWaitlistRequest, cleanWaitlistEmail } from "../waitlist.ts";

assert.deepEqual(cleanWaitlistEmail("  Player@Example.COM "), { ok: true, email: "player@example.com" });
for (const bad of ["", "nope", "a@b", "a b@c.com", "x".repeat(250) + "@a.com", null]) assert.equal(cleanWaitlistEmail(bad).ok, false, String(bad));

const list = [];
assert.equal(addToWaitlist(list, "player@example.com", "phone", 1), true);
assert.equal(addToWaitlist(list, "player@example.com", "desktop", 2), false, "no duplicates");
assert.deepEqual(list, [{ email: "player@example.com", at: 1, source: "phone" }]);
assert.equal(addToWaitlist(list, "two@example.com", "<script>", 3), true);
assert.equal(list[1].source, "desktop", "unknown sources are stored as desktop");

const hits = new Map();
for (let i = 0; i < 8; i += 1) assert.equal(allowWaitlistRequest(hits, "1.2.3.4", 1000 + i), true);
assert.equal(allowWaitlistRequest(hits, "1.2.3.4", 2000), false, "ninth try in an hour is refused");
assert.equal(allowWaitlistRequest(hits, "5.6.7.8", 2000), true, "other visitors are not affected");
assert.equal(allowWaitlistRequest(hits, "1.2.3.4", 1000 + 3_600_001), true, "allowed again after an hour");
console.log("waitlist checks passed");
