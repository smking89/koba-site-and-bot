#!/usr/bin/env node
/**
 * Skin store check (skins.ts, the staff Skins section, GET /api/skins). Checks the field rules and the CSV/JSON import
 * directly, then runs the staff flow: add with an uploaded picture, edit, import (all or nothing), mark as in the shop,
 * hide, delete with a reason; only admins may change skins; the public list hides hidden skins; pictures are served
 * on the staff site without exposing anything else.
 *
 *   npm run skins:check
 */
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { adminCall, adminSignIn, startFakeDiscord } from "./admin-test-helpers.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const { normalizeSkin, parseSkinImport, storeCategory, SkinError } = await import(join(ROOT, "skins.ts"));
const { KIT_CATALOG } = await import(join(ROOT, "catalog.ts"));
const catalog = new Map(KIT_CATALOG.map((item) => [item.shortname, item]));

let failures = 0;
let checks = 0;
const check = (label, ok, detail = "") => {
  checks += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${!ok && detail ? ` — ${detail}` : ""}`);
  if (!ok) failures += 1;
};
const throws = (fn, pattern) => {
  try {
    fn();
    return false;
  } catch (err) {
    return err instanceof SkinError && pattern.test(err.message);
  }
};

// ── rules ───────────────────────────────────────────────────────────────────
const good = normalizeSkin({ name: " Neon Ak ", item: "RIFLE.AK", skinId: "102428", generation: "New-Gen", releasedAt: "2026-11-20", tags: "#Neon, glow; neon" }, catalog, "Ada");
check("a skin is tidied: trimmed name, lower-case item, generation and tags", good.name === "Neon Ak" && good.item === "rifle.ak" && good.generation === "new" && JSON.stringify(good.tags) === '["neon","glow"]', JSON.stringify(good));
check("an unknown item is refused", throws(() => normalizeSkin({ name: "x", item: "not.an.item" }, catalog, "Ada"), /not an item/));
check("a skin ID must be numbers", throws(() => normalizeSkin({ name: "x", item: "rifle.ak", skinId: "12a" }, catalog, "Ada"), /numbers/));
check("dates must be real dates", throws(() => normalizeSkin({ name: "x", item: "rifle.ak", releasedAt: "26/11/2026" }, catalog, "Ada"), /date/));
check("a picture must be https or an upload", throws(() => normalizeSkin({ name: "x", item: "rifle.ak", image: "javascript:alert(1)" }, catalog, "Ada"), /https/) && throws(() => normalizeSkin({ name: "x", item: "rifle.ak", image: "http://example.com/a.png" }, catalog, "Ada"), /https/));
check("store categories group the catalogue", storeCategory("weapons") === "weapons" && storeCategory("armor") === "clothing" && storeCategory("tools") === "tools" && storeCategory("deployables") === "items");
const csv = parseSkinImport('name,item,skin_id,tags\n"Skull, Bones",hoodie,5,"a,b"\nPlain,tshirt,,');
check("CSV import reads quoted values with commas", csv.length === 2 && csv[0].name === "Skull, Bones" && csv[0].tags === "a,b", JSON.stringify(csv));
check("JSON import accepts a list or { skins }", parseSkinImport('[{"name":"a"}]').length === 1 && parseSkinImport('{"skins":[{"name":"a"},{"name":"b"}]}').length === 2);

// ── staff flow ──────────────────────────────────────────────────────────────
const discord = await startFakeDiscord();
const temp = mkdtempSync(join(tmpdir(), "koba-skins-"));
for (const file of ["server.ts", "seed.ts", "catalog.ts", "catalog.json", "email-routing.mjs", "admin.ts", "kit-rcon.ts", "skins.ts", "badges.ts", "rivals.ts", "account-lifecycle.ts", "usernames.ts", "session-store.ts", "playfab.ts", "achievements.ts", "steam.ts", "xboxlive.ts", "secret-box.ts", "streaks.ts", "squads.ts", "pictures.ts", "waitlist.ts", "klipy.ts", "clans.ts", "rewards.ts", "testing.ts", "account-lifecycle.ts"]) cpSync(join(ROOT, file), join(temp, file));
symlinkSync(join(ROOT, "public"), join(temp, "public"), "dir");
symlinkSync(join(ROOT, "admin-ui"), join(temp, "admin-ui"), "dir");
const port = 9750 + Math.floor(Math.random() * 40);
const ADMIN = "700000000000000003";
const MOD_ROLE = "600000000000000002";
const MOD = "700000000000000002";
const child = spawn(process.execPath, ["--experimental-strip-types", "server.ts"], {
  cwd: temp,
  stdio: ["ignore", "ignore", "pipe"],
  env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", APP_ORIGIN: `http://127.0.0.1:${port}`, ...discord.env, ADMIN_SUPERADMIN_IDS: ADMIN, ADMIN_ROLE_MOD: MOD_ROLE, ADMIN_GUILD_ID: "500000000000000001" },
});
child.stderr.on("data", (chunk) => process.stderr.write(`  ${chunk}`));
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

try {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).status < 500) break;
    } catch {
      /* starting */
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const empty = await fetch(`http://127.0.0.1:${port}/api/skins`).then((res) => res.json());
  check("the public store starts empty, with its four categories", empty.ok && empty.skins.length === 0 && empty.categories.length === 4, JSON.stringify(empty));

  const staff = await adminSignIn(port, discord, { id: ADMIN, name: "Ada Admin" });
  const cookie = staff.cookie;
  check("an admin signs in", staff.ok, staff.error);
  const added = await adminCall(port, "/api/admin/skins", { method: "POST", cookie, body: { name: "Neon Ak", item: "rifle.ak", skinId: "102428", generation: "new", releasedAt: "2026-11-20", tags: "neon", imageData: PNG } });
  const neon = added.data.skins?.find((skin) => skin.name === "Neon Ak");
  check("an admin adds a skin with an uploaded picture", added.status === 200 && /^\/uploads\/[a-f0-9]{40}\.png$/.test(neon?.image ?? "") && neon.ownImage === true, JSON.stringify(added.data).slice(0, 300));
  check("the staff list carries the item catalogue for the form", added.data.items?.length > 1000, `${added.data.items?.length}`);
  const dupe = await adminCall(port, "/api/admin/skins", { method: "POST", cookie, body: { name: "Other", item: "rifle.ak", skinId: "102428" } });
  check("the same skin ID cannot be added twice", dupe.status === 400 && /already in the store/.test(dupe.data.error), JSON.stringify(dupe.data));
  const edited = await adminCall(port, "/api/admin/skins", { method: "POST", cookie, body: { id: neon.id, name: "Neon AK-47", item: "rifle.ak", skinId: "102428", generation: "new" } });
  const after = edited.data.skins?.find((skin) => skin.id === neon.id);
  check("editing keeps the picture when no new one is given", after?.name === "Neon AK-47" && after.image === neon.image, JSON.stringify(after));

  const picture = await adminCall(port, neon.image);
  check("the staff site shows uploaded pictures", picture.status === 200 && String(picture.headers["content-type"]).startsWith("image/png"), `${picture.status} ${picture.headers["content-type"]}`);
  for (const path of ["/uploads/../db.json", "/uploads/%2e%2e/db.json", "/assets/items/../../server.ts", "/uploads/notes.txt"]) {
    const res = await adminCall(port, path);
    check(`the staff site serves nothing else: ${path}`, res.status === 404 || (res.status === 200 && String(res.headers["content-type"]).startsWith("text/html")), `${res.status} ${res.headers["content-type"]}`);
  }

  const bad = await adminCall(port, "/api/admin/skins/import", { method: "POST", cookie, body: { text: "name,item,skin_id\nGood One,hoodie,7001\nBroken,not.an.item,7002\nAlso Good,tshirt,7003" } });
  check("an import with a bad row imports nothing and names the row", bad.status === 400 && bad.data.problems?.[0]?.startsWith("Row 3:") && !JSON.stringify(bad.data).includes('"Good One"'), JSON.stringify(bad.data));
  const imported = await adminCall(port, "/api/admin/skins/import", { method: "POST", cookie, body: { text: "name,item,skin_id,generation,last_seen_date\nGood One,hoodie,7001,old,2026-11-19\nAlso Good,tshirt,7003,both,\nNeon AK-47,rifle.ak,102428,new," } });
  check("a clean import adds new skins and updates matching ones", imported.status === 200 && imported.data.added === 2 && imported.data.updated === 1 && imported.data.skins.length === 3, JSON.stringify(imported.data).slice(0, 200));
  const ids = imported.data.skins.filter((skin) => skin.name !== "Also Good").map((skin) => skin.id);
  const seen = await adminCall(port, "/api/admin/skins/seen", { method: "POST", cookie, body: { ids, date: "2026-11-26" } });
  check("ticked skins are marked as in this week's shop", seen.data.marked === 2 && seen.data.skins.filter((skin) => skin.lastSeenAt === "2026-11-26").length === 2, JSON.stringify(seen.data).slice(0, 200));

  const also = imported.data.skins.find((skin) => skin.name === "Also Good");
  await adminCall(port, "/api/admin/skins", { method: "POST", cookie, body: { id: also.id, name: "Also Good", item: "tshirt", skinId: "7003", hidden: true } });
  const pub = await fetch(`http://127.0.0.1:${port}/api/skins`).then((res) => res.json());
  check("hidden skins stay off the public store", pub.skins.length === 2 && !pub.skins.some((skin) => skin.name === "Also Good"), JSON.stringify(pub.skins.map((s) => s.name)));
  const publicNeon = pub.skins.find((skin) => skin.skinId === "102428");
  check("public skins carry item name and store category, not staff details", publicNeon?.itemName && publicNeon.category === "weapons" && !("updatedBy" in publicNeon) && !("hidden" in publicNeon), JSON.stringify(publicNeon));
  const fallback = pub.skins.find((skin) => skin.skinId === "7001");
  check("a skin without its own picture shows the base item's", fallback?.ownImage === false && /^\/assets\/items\//.test(fallback.image), JSON.stringify(fallback));

  const noReason = await adminCall(port, `/api/admin/skins/${also.id}`, { method: "DELETE", cookie, body: {} });
  const deleted = await adminCall(port, `/api/admin/skins/${also.id}`, { method: "DELETE", cookie, body: { reason: "duplicate entry" } });
  check("deleting a skin needs a reason", noReason.status === 400 && deleted.status === 200 && !deleted.data.skins.some((skin) => skin.id === also.id), `${noReason.status} ${deleted.status}`);

  const audit = await adminCall(port, "/api/admin/audit?q=skin", { cookie });
  const actions = (audit.data.entries ?? []).map((entry) => entry.action);
  check("skin changes are in the audit log", ["added a skin", "edited a skin", "imported skins", "deleted a skin"].every((action) => actions.includes(action)) && actions.some((a) => /marked 2 skin/.test(a)), actions.join(" | "));

  // A mod (or anything below admin) cannot change the store.
  const bridgeless = await adminSignIn(port, discord, { id: MOD });
  check("without a confirmed admin role there is no way in", !bridgeless.ok, bridgeless.error);
  const outsider = await adminCall(port, "/api/admin/skins", { method: "POST", body: { name: "x", item: "rifle.ak" } });
  check("signed-out writes are refused", outsider.status === 401, `${outsider.status}`);
} catch (error) {
  console.error(`\nskins check failed: ${error?.stack ?? error}`);
  failures += 1;
} finally {
  child.kill("SIGTERM");
  await discord.close();
  rmSync(temp, { recursive: true, force: true });
}

console.log(failures ? `\n${failures} of ${checks} skin store checks failed` : `\nAll ${checks} skin store checks passed.`);
process.exit(failures ? 1 : 0);
