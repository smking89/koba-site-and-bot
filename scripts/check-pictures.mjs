// Profile pictures from connected accounts: only safe image hosts, only images, small enough.
import assert from "node:assert/strict";
import { discordPicture, fetchPicture, pictureHostAllowed, pictureOptions } from "../pictures.ts";

assert.ok(pictureHostAllowed("https://cdn.discordapp.com/avatars/1/abc.png"));
assert.ok(pictureHostAllowed("https://avatars.steamstatic.com/x_full.jpg"));
assert.ok(pictureHostAllowed("https://images-eds-ssl.xboxlive.com/image?url=x"));
assert.ok(!pictureHostAllowed("http://cdn.discordapp.com/x.png"), "plain http refused");
assert.ok(!pictureHostAllowed("https://evil.example/steamstatic.com.png"));
assert.ok(!pictureHostAllowed("https://notxboxlive.com/x"));
assert.ok(!pictureHostAllowed("not a url"));

assert.equal(discordPicture("42", "a1b2c3d4e5f60718"), "https://cdn.discordapp.com/avatars/42/a1b2c3d4e5f60718.png?size=512");
assert.equal(discordPicture("42", null), undefined);
assert.equal(discordPicture("42", "../../etc"), undefined);

const options = pictureOptions({
  pictures: { discord: "https://cdn.discordapp.com/avatars/42/a1b2c3d4e5f60718.png" },
  achievements: { links: { xbox: { picture: "https://images-eds-ssl.xboxlive.com/image?url=x" }, steam: { picture: "https://bad.example/x.jpg" } } },
});
assert.deepEqual(options.map((o) => o.source), ["discord", "xbox"], "bad hosts are left out");

const reply = (type, size = 10) => async () => new Response(new Uint8Array(size), { headers: { "content-type": type } });
assert.match(await fetchPicture("https://avatars.steamstatic.com/x.jpg", reply("image/jpeg")), /^data:image\/jpeg;base64,/);
await assert.rejects(fetchPicture("https://avatars.steamstatic.com/x.jpg", reply("text/html")), /isn't an image/);
await assert.rejects(fetchPicture("https://avatars.steamstatic.com/x.jpg", reply("image/png", 2_100_000)), /too large/);
await assert.rejects(fetchPicture("https://evil.example/x.png", reply("image/png")), /can't be used/);
console.log("picture checks passed");
