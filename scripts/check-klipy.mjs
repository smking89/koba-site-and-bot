// KLIPY GIFs: the key stays in the server's request, ads and bad pictures are dropped, only KLIPY images can be sent.
import assert from "node:assert/strict";
process.env.KLIPY_API_KEY = "test-key-123";
process.env.KLIPY_API_BASE = "https://api.klipy.test/api/v1";
const { allowGifSearch, cleanSentGif, gifFromItem, klipyCustomerId, klipyGifs, klipyImageAllowed } = await import("../klipy.ts");

const pic = (n, w = 200, h = 150) => ({ webp: { url: `https://static.klipy.com/ii/abc/${n}.webp`, width: w, height: h }, gif: { url: `https://static.klipy.com/ii/abc/${n}.gif`, width: w, height: h } });
const item = (slug, extra = {}) => ({ slug, title: `GIF ${slug}`, type: "gif", file: { sm: pic(`${slug}-sm`), md: pic(`${slug}-md`, 400, 300) }, ...extra });

// Items: a normal GIF, an ad, one with a picture off KLIPY's hosts, one with a bad slug.
const body = { result: true, data: { data: [item("rust-raid"), { type: "ad", content: "<iframe>", width: 300, height: 100 }, item("evil", { file: { sm: { gif: { url: "https://evil.example/x.gif", width: 1, height: 1 } } } }), item("../bad")], has_next: true } };
let called = "";
const fake = async (url) => { called = String(url); return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }); };

const trending = await klipyGifs({ customerId: "c1" }, fake);
assert.match(called, /^https:\/\/api\.klipy\.test\/api\/v1\/test-key-123\/gifs\/trending\?/);
assert.match(called, /customer_id=c1/);
assert.deepEqual(trending.gifs.map((g) => g.id), ["rust-raid"], "ads, off-host pictures and bad slugs are left out");
assert.equal(trending.gifs[0].preview.url, "https://static.klipy.com/ii/abc/rust-raid-sm.webp");
assert.equal(trending.gifs[0].full.width, 400);
assert.equal(trending.hasNext, true);

await klipyGifs({ q: "  raid night ", page: 2, customerId: "c1" }, fake);
assert.match(called, /\/gifs\/search\?/);
assert.match(called, /q=raid\+night/);
assert.match(called, /page=2/);

// KLIPY errors never echo the URL (it holds the key).
const broken = async () => new Response("key test-key-123 invalid", { status: 401 });
await assert.rejects(klipyGifs({ customerId: "c1" }, broken), (err) => !String(err.message).includes("test-key-123"));

assert.equal(klipyCustomerId("acc-1"), klipyCustomerId("acc-1"));
assert.notEqual(klipyCustomerId("acc-1"), klipyCustomerId("acc-2"));
assert.doesNotMatch(klipyCustomerId("acc-1"), /acc-1/);

assert.ok(klipyImageAllowed("https://static.klipy.com/a.gif"));
assert.ok(!klipyImageAllowed("http://static.klipy.com/a.gif"));
assert.ok(!klipyImageAllowed("https://klipy.com.evil.example/a.gif"));
assert.deepEqual(cleanSentGif({ id: "rust-raid", url: "https://static.klipy.com/a.webp", width: "400", height: 300 }), { id: "rust-raid", url: "https://static.klipy.com/a.webp", width: 400, height: 300 });
assert.equal(cleanSentGif({ id: "x", url: "https://evil.example/a.gif", width: 1, height: 1 }), null);
assert.equal(cleanSentGif({ id: "x", url: "https://static.klipy.com/a.gif", width: 0, height: 1 }), null);
assert.equal(gifFromItem(null), null);

const hits = new Map();
for (let i = 0; i < 20; i += 1) assert.ok(allowGifSearch(hits, "p", 1000 + i));
assert.equal(allowGifSearch(hits, "p", 2000), false);
assert.ok(allowGifSearch(hits, "p", 62_000));
console.log("KLIPY checks passed");
