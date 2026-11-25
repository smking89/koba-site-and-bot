#!/usr/bin/env node
// Verifies Entity Tools end to end without a server: seed catalogs, the rendered
// panels, and that every action the page emits is handled by server.ts.
// Run with: node --experimental-strip-types scripts/check-entities.mjs
import { existsSync, readFileSync } from "node:fs";
import { createSeed, ENTITY_CATALOG, VEHICLE_CATALOG, BUILD_KINDS } from "../seed.ts";
import * as page from "../public/js/views/entities.js";

const failures = [];
const expect = (ok, message) => {
  if (!ok) failures.push(message);
};
const file = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

expect(page.title === "Entity Tools", `unexpected page title: ${page.title}`);
expect(typeof page.render === "function" && typeof page.mount === "function", "entity page needs render and mount");

const names = ENTITY_CATALOG.map((entry) => entry.name);
expect(names.length >= 30, `entity catalog is thin: ${names.length} entries`);
expect(new Set(names).size === names.length, "entity catalog has duplicate names");
expect(ENTITY_CATALOG.every((entry) => entry.name && entry.group), "every entity needs a name and group");
expect(VEHICLE_CATALOG.length >= 15, `vehicle catalog is thin: ${VEHICLE_CATALOG.length} entries`);

const state = createSeed();
const html = page.render(state, { state, action() {} });

for (const heading of [
  "Spawn Entity",
  "Respawn Groups",
  "Saved Entity Locations",
  "Add Vehicle · Dial-a-Ride",
  "Bridge Builder",
  "House Builder",
  "Apache Helicopter Sculpture",
  "Node Sign Printer",
  "Colosseum PVP Arena",
  "Saved builds",
]) {
  expect(html.includes(heading), `missing panel: ${heading}`);
}

expect((html.match(/data-form="entityBuild"/g) ?? []).length === 5, "expected five builder forms");
const spawnSelect = /<select name="entity" size="7"[^>]*>([\s\S]*?)<\/select>/.exec(html)?.[1] ?? "";
expect(/<option value="[^"]+" selected>/.test(spawnSelect), "sized entity listbox must preselect an option");
expect(html.includes('data-preview'), "spawn form must show the exact command");
expect((html.match(/data-confirm/g) ?? []).length >= 6, "spawn and every builder must require confirmation");
expect(html.includes('data-preset-export') && html.includes('data-preset-import'), "entity presets need export and import");
expect(html.includes('data-spawn-delete') && html.includes('data-cleanup'), "spawned entities need delete and cleanup controls");
expect(html.includes("live · cap 12/player") || html.includes("cap 12"), "the per-player cap should be visible");
expect(html.includes("data-catalog-sync") || !html.includes("Bridge ready"), "live catalog sync control missing when bridge-ready");
expect(page.spawnCommand("X", "Y") === 'spawnentity "X" "Y"', "spawn command format changed");
expect(
  page.buildCommand("bridge", { player: "P", entityType: "Ore Nodes", nodes: ["Stone", "Metal"] }) === 'build.bridge "P" "Ore Nodes" Stone+Metal',
  "bridge command format changed",
);
expect(page.teleportCommand("P", "Dome") === 'teleport "P" "Dome"', "teleport command format changed");
for (const kind of BUILD_KINDS) expect(html.includes(`data-kind="${kind}"`), `missing builder kind: ${kind}`);
for (const group of state.entities.respawnGroups) expect(html.includes(group.name), `respawn group not rendered: ${group.name}`);
for (const place of state.entities.locations) expect(html.includes(place.name), `saved location not rendered: ${place.name}`);

const source = file("../public/js/views/entities.js");
const actions = new Set([...source.matchAll(/ctx\.action\("([A-Za-z]+)"/g)].map((match) => match[1]));
expect(actions.size >= 10, `expected the page to call several actions, found ${actions.size}`);
const server = file("../server.ts");
// Retry needs awaited delivery, so it is handled by handleAction rather than
// performAction's synchronous switch.
const asyncActions = new Set(["entityDeleteRetry"]);
for (const action of actions)
  expect(
    asyncActions.has(action) ? server.includes(`a.type === "${action}"`) : server.includes(`case "${action}":`),
    `server.ts has no handler for action ${action}`,
  );

for (const seedField of ["spawned", "respawnGroups", "locations", "builds", "fleet", "catalog"]) {
  expect(seedField in state.entities, `seed entities is missing ${seedField}`);
}
expect(state.entities.spawned.every((row) => row.entityId && row.status), "seeded spawns need tracked ids and status");
expect(state.entityCatalog?.length === ENTITY_CATALOG.length, "state must expose the entity catalog to the page");
expect(state.vehicleCatalog?.length === VEHICLE_CATALOG.length, "state must expose the vehicle catalog to the page");

const app = file("../public/js/app.js");
expect(app.includes('"./views/entities.js"'), "app.js does not import the entity page");
expect(app.includes('["entities", "Entity Tools"]'), "Entity Tools is missing from the owner navigation");

// Bridge wiring: actions must be collectable and the bot must expose a narrow
// console endpoint that only accepts entity commands.
expect(server.includes("async function handleAction"), "handleAction must be async to await bridge delivery");
expect(server.includes("deliverEntityCommands"), "server.ts has no entity bridge dispatcher");
expect((server.match(/entityCommand\(/g) ?? []).length >= 7, "entity actions do not queue bridge commands");
expect(server.includes("bridgeReady"), "state must report whether the bridge is ready");
expect(server.includes("deliverGuildCommands"), "auto-respawn must dispatch through the bridge");
expect(server.includes("/v1/guilds/${guildId}/console"), "scheduled commands must use the guild console route");
expect(server.includes("entitySpawnedDelete") && server.includes("case \"entityCleanup\""), "ownership cleanup actions are missing");
expect(server.includes("ENTITY_PLAYER_CAP"), "per-player spawn cap is missing");
expect(server.includes("/api/entities/export") && server.includes("/api/entities/import"), "preset routes are missing");
expect(server.includes("/api/entities/catalog-sync"), "catalog sync route is missing");
expect(server.includes('callBridge("/v1/health"'), "bot status must include the bridge health check");
expect(server.includes("MODERATOR_ENTITY_ACTIONS"), "moderator entity permissions are missing");
expect(server.includes("requireOwnRecord(group.player)") && server.includes("requireOwnRecord(build.player)"), "moderators could respawn another player's group or build");
expect(server.includes("buildFingerprint") && server.includes("seenBuilds"), "preset imports must dedupe builds");
expect(server.includes("a.confirm !== true"), "build and teleport commands must require confirmation server-side");
expect(server.includes("pendingSpawnRemovals.push({ row, command })"), "deletes must wait for bridge delivery before the row is hidden");
expect((server.match(/spawnRemovalsInFlight\.add\(row\.id\)/g) ?? []).length >= 2, "single deletes and cleanup must reserve rows before delivery");
expect(!/case "entitySpawnedDelete"[\s\S]{0,500}row\.status = "removed"/.test(server), "a delete must not mark the row removed before delivery");
expect(server.includes("Delete not delivered") && server.includes("still tracked as live"), "failed deletes must report that the entity stayed live");
expect(server.includes('mode: "local"') && server.includes('dispatch.mode === "local"'), "local simulator deletes must not be treated as delivery failures");
expect(server.includes("spawnRemovalsInFlight") && server.includes("already in progress"), "deletes must reserve rows before awaiting delivery");
expect(server.includes("deletes delivered;") && server.includes("still tracked as live"), "partial delivery must report the delivered split");
expect(source.includes("result.ok === false") && source.includes("ctx.refresh()"), "cleanup must refresh and re-enable itself after a failed delivery");
expect(server.includes("retryPendingDeletes") && server.includes("DELETE_RETRY_AUTO_LIMIT"), "pending deletes need automatic and manual retries");
expect(server.includes("deletePending") && server.includes("deleteGuildId"), "failed deletes must be persisted with their guild");
expect(source.includes("data-spawn-retry") && source.includes("data-retry-deletes"), "the entity page has no retry controls");
expect(server.includes("DELETE_RETRY_BATCH_LIMIT") && server.includes("KOBA_DELETE_RETRY_BATCH"), "retry batches must be capped");
expect(server.includes("deleteAutoAttempts") && server.includes("deleteManualAttempts"), "automatic and manual attempt counts must be separate");
expect(server.includes("retryPendingDeletesInBackground") && server.includes("bridge recovered"), "pending deletes must retry after bridge recovery");
expect(server.includes("pendingDeletes") && file("../public/js/views/owner.js").includes("pendingDeletes"), "the owner bridge card needs a pending-delete badge");
const bridgeHtml = page.render({ ...state, derived: { ...(state.derived ?? {}), bridgeReady: true } }, { state, action() {} });
expect(html.includes("Local simulator") && bridgeHtml.includes("Bridge ready"), "entity page has no bridge status badge");

// KOBA-Site.zip ships without kobabot/, so the bot-side check only runs in the repo.
const botFile = new URL("../kobabot/src/services/bridge-server.js", import.meta.url);
if (existsSync(botFile)) {
  const bot = readFileSync(botFile, "utf8");
  expect(bot.includes("area === 'console'"), "KOBABot bridge has no console route");
  expect(bot.includes("SITE_CONSOLE_PREFIXES"), "bridge console route is not allowlisted");
  expect(bot.includes("entity-catalog"), "bridge has no plugin catalog route");
  expect(bot.includes("kind === 'health'"), "bridge has no health route");
  for (const prefix of ["spawnentity ", "build.bridge ", "nodesign ", "teleport ", "entity.delete "]) {
    expect(bot.includes(prefix), `bridge allowlist is missing ${prefix.trim()}`);
  }
}

expect(file("../package.json").includes("package:zips"), "package.json has no package:zips script");
expect(file("../scripts/package-zips.sh").includes("KOBA-Site.zip"), "packaging script does not build KOBA-Site.zip");

if (failures.length) {
  console.error("Entity tools check failed:\n");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(`Entity check passed: ${names.length} entities, ${actions.size} actions, 5 builders and the owner page are wired.`);
