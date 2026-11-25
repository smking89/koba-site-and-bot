// Entity Tools: spawning, respawn groups, saved locations and structure builders.
// Every control records the RCON command the simulator would send; nothing is
// sent to a game server until the KOBABot bridge/RCON manager is connected.

import { esc, icon, minutes, timeAgo } from "../ui.js";
import { playerOptions } from "./shared.js";

export const title = "Entity Tools";
export const subtitle = "Spawn entities, schedule respawns, save locations and build structures";

const TONES = { gold: "#b45309", green: "#0b8a4b", blue: "#2563eb", violet: "#7c3aed", cyan: "#0e7490", pink: "#be123c" };
const NODES = ["Stone", "Metal", "Sulfur"];
const BOXES = ["Ore Nodes", "Wood Box", "Icy Box", "Lockdown Box", "Love Box"];
const SIGN_MATERIALS = ["Stone", "Metal", "Sulfur", "Wood", "Icy Box", "Lockdown Box", "Love Box"];
const BUILD_LABELS = { bridge: "Bridge", house: "House", apache: "Apache sculpture", nodeSign: "Node sign", colosseum: "Colosseum" };

/** The exact line the bridge receives for a spawn. */
export function spawnCommand(entity, player) {
  return `spawnentity "${entity}" "${player}"`;
}

/** The exact line the bridge receives for a builder run. */
export function buildCommand(kind, { player, entityType, nodes = [], line1, line2, material, camouflage } = {}) {
  const joined = (nodes.length ? nodes : ["Stone"]).join("+");
  switch (kind) {
    case "nodeSign":
      return `nodesign "${player}" "${line1 ?? ""}" "${line2 ?? ""}" "${material || "Stone"}"`;
    case "bridge":
      return `build.bridge "${player}" "${entityType || "Ore Nodes"}" ${joined}`;
    case "house":
      return `build.house "${player}" "${entityType || "Ore Nodes"}" ${joined}`;
    case "apache":
      return `build.apache "${player}" ${joined}${camouflage ? " camouflage" : ""}`;
    default:
      return `build.colosseum "${player}"`;
  }
}

export function teleportCommand(player, location) {
  return `teleport "${player}" "${location}"`;
}

function panel(tone, iconName, heading, body, { badge = "", hint = "", className = "" } = {}) {
  return `<section class="card entity-panel ${className}" style="--tone:${TONES[tone]}">
    <div class="card-head">
      <div class="entity-panel__title">${icon(iconName)}<h3>${esc(heading)}</h3></div>
      ${badge ? `<span class="tag">${esc(badge)}</span>` : ""}
    </div>
    ${hint ? `<p class="hint">${esc(hint)}</p>` : ""}
    ${body}
  </section>`;
}

function entityOptions(catalog, selected = "", query = "") {
  const matches = catalog.filter((item) => !query || item.name.toLowerCase().includes(query));
  if (!matches.length) return `<option value="" disabled>No entities match that search</option>`;
  // A sized listbox does not select anything by default in Chromium, so the form
  // would submit an empty entity. Always mark one option as selected.
  const chosen = matches.some((item) => item.name === selected) ? selected : matches[0].name;
  const groups = new Map();
  for (const item of matches) {
    if (!groups.has(item.group)) groups.set(item.group, []);
    groups.get(item.group).push(item.name);
  }
  return [...groups]
    .map(([group, names]) => `<optgroup label="${esc(group)}">${names.map((name) => `<option value="${esc(name)}"${name === chosen ? " selected" : ""}>${esc(name)}</option>`).join("")}</optgroup>`)
    .join("");
}

function playerPicker(players, name = "playerId") {
  const online = players.find((player) => player.online) ?? players[0];
  return `<select name="${name}"><option value="">Choose a player…</option>${playerOptions(players, online?.id ?? "")}</select>`;
}

function coordFields(prefix = "") {
  return `<div class="grid cols-3">
    <div class="field"><label for="${prefix}x">X</label><input id="${prefix}x" name="x" type="number" value="0" step="1"></div>
    <div class="field"><label for="${prefix}y">Y</label><input id="${prefix}y" name="y" type="number" value="0" step="1"></div>
    <div class="field"><label for="${prefix}z">Z</label><input id="${prefix}z" name="z" type="number" value="0" step="1"></div>
  </div>`;
}

function nodeChecks(checked = NODES) {
  return `<div class="row row--wrap">${NODES.map(
    (node) => `<label class="check-row" style="border:0;padding:0;gap:6px"><input type="checkbox" name="nodes" value="${node}" ${checked.includes(node) ? "checked" : ""}> ${node}</label>`,
  ).join("")}</div>`;
}

/** Preview + explicit confirmation, required before a command leaves the site. */
function commandPreview(label, command) {
  return `<div class="entity-preview">
    <span>${esc(label)}</span>
    <code data-preview>${esc(command)}</code>
  </div>
  <label class="check-row entity-confirm"><input type="checkbox" name="confirm" value="1" data-confirm> I checked the exact command above</label>`;
}

function builderForm(kind, players, fields, label) {
  return `<form class="stack entity-builder" data-form="entityBuild" data-kind="${kind}">
    <div class="field"><label>Centre player</label>${playerPicker(players)}</div>
    ${fields}
    <div class="grid cols-2">
      <div class="field"><label>Auto-respawn (min)</label><input name="intervalMin" type="number" value="60" min="5" max="1440"></div>
      <label class="check-row" style="border:0;align-items:center"><input type="checkbox" name="autoRespawn" value="1"> Enable auto-respawn</label>
    </div>
    ${commandPreview("Exact command", buildCommand(kind, { player: "Player" }))}
    <button class="btn btn--primary" type="submit" disabled>${esc(label)}</button>
  </form>`;
}

export function render(state, ctx) {
  const s = state;
  const tools = s.entities;
  const players = s.players;
  const catalog = s.entityCatalog ?? [];
  const vehicles = s.vehicleCatalog ?? [];
  const access = s.derived?.entityAccess ?? "owner";
  const canManage = access !== "moderator";
  const selfPlayer = ctx?.session?.playerId ? players.find((player) => player.id === ctx.session.playerId) : null;
  const activeGroups = tools.respawnGroups.filter((group) => group.enabled).length;
  const liveSpawns = tools.spawned.filter((row) => row.status !== "removed");
  const pendingDeletes = liveSpawns.filter((row) => row.deletePending).length;
  const cap = s.derived?.entityCap ?? 12;
  const catalogSource = s.derived?.catalogSource ?? "bundled";

  const spawn = panel(
    "gold",
    "bolt",
    "Spawn Entity",
    `<form class="stack" data-form="entitySpawn">
      <div class="field">
        <label for="entity-search">Entity type</label>
        <input id="entity-search" type="search" placeholder="Search entities…" data-entity-search="spawn" autocomplete="off">
        <select name="entity" size="7" class="entity-select" data-entity-select="spawn" aria-label="Entity type">${entityOptions(catalog)}</select>
      </div>
      <div class="grid cols-2">
        <div class="field"><label>Player</label>${canManage ? playerPicker(players) : `<input value="${esc(selfPlayer?.gamertag ?? "Your linked console")}" readonly><input type="hidden" name="playerId" value="${esc(selfPlayer?.id ?? "")}">`}</div>
        <div class="field"><label>Location override</label><input name="location" placeholder="Player position"></div>
      </div>
      <div class="row row--between">
        <label class="check-row" style="border:0;padding:0"><input type="checkbox" name="remember" value="1"> Remember location</label>
      </div>
      ${commandPreview("Exact command", spawnCommand(catalog[0]?.name ?? "Entity", canManage ? "Player" : selfPlayer?.gamertag ?? "You"))}
      <button class="btn btn--primary btn--sm" type="submit" disabled>Spawn entity</button>
    </form>`,
    { badge: `${catalog.length} in catalog · ${catalogSource}`, hint: `Player should be standing on flat, open ground. ${cap} live spawned entities per player.` },
  );

  const createGroup = canManage
    ? `<form class="stack" data-form="entityRespawnCreate">
      <div class="grid cols-2">
        <div class="field"><label>Group name</label><input name="name" placeholder="Dome palm grove" required></div>
        <div class="field"><label>Interval (min)</label><input name="intervalMin" type="number" value="60" min="5" max="1440"></div>
      </div>
      <div class="grid cols-2">
        <div class="field"><label>Entity</label><select name="entity" aria-label="Respawn entity">${entityOptions(catalog, "Medium Palm Tree")}</select></div>
        <div class="field"><label>Player</label>${playerPicker(players)}</div>
      </div>
      <button class="btn btn--sm" type="submit">New group</button>
    </form>
    <div class="divider" style="margin:12px 0"></div>`
    : "";

  const groups = panel(
    "green",
    "refresh",
    "Respawn Groups",
    `${createGroup}
    ${
      tools.respawnGroups.length
        ? `<div class="stack" style="gap:0">${tools.respawnGroups
            .map(
              (group) => `<div class="entity-row">
                <div class="entity-row__main">
                  <strong>${esc(group.name)}</strong>
                  <span class="hint">${esc(group.entity)} · every ${esc(minutes(group.intervalMin))} · ${esc(group.player)} · ${group.spawns} spawns</span>
                </div>
                <div class="row row--wrap" style="gap:6px">
                  <span class="tag ${group.enabled ? "tag--green" : ""}">${group.enabled ? "on" : "paused"}</span>
                  ${
                    canManage
                      ? `<button class="btn btn--xs" data-group-toggle="${esc(group.id)}">${group.enabled ? "Pause" : "Enable"}</button>
                         <button class="btn btn--xs btn--danger" data-group-delete="${esc(group.id)}">Delete</button>`
                      : ""
                  }
                  <button class="btn btn--xs btn--ghost" data-group-respawn="${esc(group.id)}">Respawn now</button>
                </div>
              </div>`,
            )
            .join("")}</div>`
        : '<div class="empty">No respawn groups created yet.</div>'
    }`,
    { badge: `${activeGroups} active` },
  );

  const addLocation = canManage
    ? `<div class="divider" style="margin:12px 0"></div>
    <form class="grid cols-4" data-form="entityLocation">
      <div class="field"><label>New location name</label><input name="name" placeholder="Outpost trader pad"></div>
      <div class="field"><label>Player</label>${playerPicker(players)}</div>
      <div class="field"><label>Entity</label><select name="entity" aria-label="Saved location entity">${entityOptions(catalog, "40mm Smoke Screen (Deployed)")}</select></div>
      <div class="field"><label>&nbsp;</label><button class="btn btn--sm" type="submit">Save location</button></div>
    </form>`
    : "";

  const locations = `<section class="card entity-panel" style="--tone:${TONES.blue}">
    <div class="card-head">
      <div class="entity-panel__title">${icon("teleports")}<h3>Saved Entity Locations (${tools.locations.length})</h3></div>
      <div class="field" style="min-width:180px"><label for="warp-player">Warp player</label><select id="warp-player" data-warp-player>${playerOptions(players, canManage ? players.find((p) => p.online)?.id ?? "" : selfPlayer?.id ?? "")}</select></div>
    </div>
    ${
      tools.locations.length
        ? `<div class="table-wrap"><table>
            <thead><tr><th>Name</th><th>Entity</th><th>Grid</th><th>Saved</th><th></th></tr></thead>
            <tbody>${tools.locations
              .map(
                (place) => `<tr>
                  <td><strong>${esc(place.name)}</strong></td>
                  <td><span class="tag tag--mono">${esc(place.entity)}</span></td>
                  <td><span class="tag">${esc(place.grid)}</span></td>
                  <td class="dim">${esc(timeAgo(place.at))}</td>
                  <td class="cell-actions">
                    <button class="btn btn--xs" data-location-warp="${esc(place.id)}" data-location-name="${esc(place.name)}">Warp</button>
                    ${canManage ? `<button class="btn btn--xs btn--danger" data-location-delete="${esc(place.id)}">Delete</button>` : ""}
                  </td>
                </tr>`,
              )
              .join("")}</tbody>
          </table></div>`
        : '<div class="empty">No saved entity locations. Enable "Remember location" when spawning to save positions.</div>'
    }
    ${addLocation}
  </section>`;

  const fleet = panel(
    "blue",
    "gamepad",
    "Add Vehicle · Dial-a-Ride",
    `<form class="stack" data-form="fleet">
      <div class="grid cols-2">
        <div class="field"><label>Vehicle</label><select name="vehicle" aria-label="Dial-a-Ride vehicle">${vehicles
          .map((vehicle) => `<option value="${esc(vehicle)}"${vehicle === tools.fleet.vehicle ? " selected" : ""}>${esc(vehicle)}</option>`)
          .join("")}</select></div>
        <div class="field"><label>Required Battle Pass level</label><input name="minBattlepass" type="number" value="${tools.fleet.minBattlepass}" min="0" max="100"></div>
      </div>
      <div class="grid cols-2">
        <div class="field"><label>Cooldown (min)</label><input name="cooldownMin" type="number" value="${tools.fleet.cooldownMin}" min="1" max="1440"></div>
        <label class="check-row" style="border:0;align-items:center"><input type="checkbox" name="vipBypass" value="1" ${tools.fleet.vipBypass ? "checked" : ""}> Allow VIP Battle Pass bypass</label>
      </div>
      <div class="field"><label>Custom prompt</label><textarea name="prompt" rows="2">${esc(tools.fleet.prompt)}</textarea></div>
      <p class="hint">Placeholders: <span class="mono">{player}</span> <span class="mono">{vehicle}</span> <span class="mono">{cooldown}</span>. Level 0 means no requirement.</p>
      <button class="btn btn--sm" type="submit">Save vehicle</button>
    </form>`,
  );

  const bridge = panel(
    "blue",
    "server",
    "Bridge Builder",
    builderForm(
      "bridge",
      players,
      `<div class="field"><label>Entity type</label><select name="entityType">${BOXES.map((box) => `<option>${box}</option>`).join("")}</select></div>
       <div class="field"><label>Node types</label>${nodeChecks()}</div>
       ${coordFields("bridge-")}`,
      "Build bridge",
    ),
    { hint: "Spans a walkable bridge from the centre player's position." },
  );

  const house = panel(
    "violet",
    "kits",
    "House Builder",
    builderForm(
      "house",
      players,
      `<div class="field"><label>Entity type</label><select name="entityType">${BOXES.map((box) => `<option>${box}</option>`).join("")}</select></div>
       <div class="field"><label>Node types</label>${nodeChecks()}</div>
       ${coordFields("house-")}`,
      "Build house",
    ),
    { hint: "Builds a four-wall house shell with a doorway." },
  );

  const apache = panel(
    "cyan",
    "bolt",
    "Apache Helicopter Sculpture",
    builderForm(
      "apache",
      players,
      `<div class="field"><label>Node type</label>${nodeChecks(["Stone"])}</div>
       <label class="check-row" style="border:0"><input type="checkbox" name="camouflage" value="1"> Add camouflage — spawns the hull using all node types mixed randomly</label>
       ${coordFields("apache-")}`,
      "Spawn Apache",
    ),
    { hint: "Sculpts a helicopter silhouette from ore nodes." },
  );

  const sign = panel(
    "gold",
    "broadcast",
    "Node Sign Printer",
    `<form class="stack" data-form="entityBuild" data-kind="nodeSign">
      <div class="field"><label>Centre player</label>${playerPicker(players)}</div>
      ${coordFields("sign-")}
      <div class="field"><label>Line 1</label><input name="line1" placeholder="First line of text…" required maxlength="60"></div>
      <div class="field"><label>Line 2 (optional)</label><input name="line2" placeholder="Second line of text…" maxlength="60"></div>
      <div class="grid cols-2">
        <div class="field"><label>Node material</label><select name="material">${SIGN_MATERIALS.map((material) => `<option>${material}</option>`).join("")}</select></div>
        <div class="field"><label>Auto-respawn (min)</label><input name="intervalMin" type="number" value="60" min="5" max="1440"></div>
      </div>
      <label class="check-row" style="border:0"><input type="checkbox" name="autoRespawn" value="1"> Enable auto-respawn</label>
      ${commandPreview("Exact command", buildCommand("nodeSign", { player: "Player", line1: "", line2: "", material: "Stone" }))}
      <button class="btn btn--primary" type="submit" disabled>Print sign</button>
    </form>`,
    { hint: "Spawns nodes in the shape of your text. Player should be on flat, open ground." },
  );

  const colosseum = panel(
    "pink",
    "protection",
    "Colosseum PVP Arena",
    `<form class="stack" data-form="entityBuild" data-kind="colosseum">
      <div class="field"><label>Centre player</label>${playerPicker(players)}</div>
      ${coordFields("colosseum-")}
      <div class="grid cols-2">
        <div class="field"><label>Auto-respawn (min)</label><input name="intervalMin" type="number" value="60" min="5" max="1440"></div>
        <label class="check-row" style="border:0;align-items:center"><input type="checkbox" name="autoRespawn" value="1"> Enable auto-respawn</label>
      </div>
      ${commandPreview("Exact command", buildCommand("colosseum", { player: "Player" }))}
      <button class="btn btn--primary" type="submit" disabled>Build colosseum</button>
    </form>`,
    { hint: "Arena walls, gates and a central spawn pad. Best on flat ground." },
  );

  const bridgeReady = Boolean(s.derived?.bridgeReady);
  const synced = s.derived?.catalogSyncedAt ? timeAgo(s.derived.catalogSyncedAt) : "";

  const presets = canManage
    ? `<section class="card entity-panel" style="--tone:${TONES.violet}">
        <div class="card-head">
          <div class="entity-panel__title">${icon("kits")}<h3>Entity presets</h3></div>
          <span class="tag">portable JSON</span>
        </div>
        <p class="hint">Move respawn groups, saved locations, builds and the Dial-a-Ride setup between servers.</p>
        <div class="row row--wrap" style="gap:8px">
          <button class="btn btn--sm" type="button" data-preset-export>Export preset</button>
          <label class="btn btn--sm btn--ghost" style="cursor:pointer;margin:0">Import preset<input type="file" accept="application/json,.json" data-preset-import hidden></label>
        </div>
        <p class="hint" data-preset-status role="status" aria-live="polite"></p>
      </section>`
    : "";

  return `
  <div class="row row--between" style="margin-bottom:10px">
    <span class="hint">Commands go through the KOBABot bridge when a Discord server and RCON are connected; otherwise they stay in the local RCON log.${access === "moderator" ? " You are signed in as a moderator: spawn, build and teleport for your own account." : ""}</span>
    <div class="row" style="gap:6px;align-items:center">
      <span class="tag ${catalogSource === "live" ? "tag--green" : ""}" title="${esc(synced ? `Synced ${synced}` : "")}">${catalogSource === "live" ? `Live catalog · ${catalog.length}` : `Bundled catalog · ${catalog.length}`}</span>
      ${canManage && bridgeReady ? `<button class="btn btn--xs" type="button" data-catalog-sync>Sync catalog</button>` : ""}
      <span class="tag ${bridgeReady ? "tag--green" : ""}">${bridgeReady ? "Bridge ready" : "Local simulator"}</span>
    </div>
  </div>

  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("bolt")} Entities spawned</div><div class="stat__value">${tools.spawned.length}</div><div class="stat__foot">${liveSpawns.length} live · cap ${cap}/player</div></div>
    <div class="stat"><div class="stat__label">Respawn groups</div><div class="stat__value">${tools.respawnGroups.length}</div><div class="stat__foot">${activeGroups} scheduled</div></div>
    <div class="stat"><div class="stat__label">Saved locations</div><div class="stat__value">${tools.locations.length}</div><div class="stat__foot">per entity and grid</div></div>
    <div class="stat"><div class="stat__label">Builders run</div><div class="stat__value">${tools.builds.reduce((total, build) => total + build.count, 0)}</div><div class="stat__foot">${tools.builds.length} saved builds</div></div>
  </div>

  <div class="entity-grid">
    ${spawn}
    ${groups}
  </div>

  ${locations}

  <div class="entity-grid entity-grid--fleet">
    ${fleet}
    <section class="card">
      <div class="card-head"><div><h3>Recent spawns</h3><p>${liveSpawns.length} live${pendingDeletes ? ` · ${pendingDeletes} delete pending` : ""} · last ${Math.min(tools.spawned.length, 8)} commands</p></div><span class="tag tag--mono">RCON log</span></div>
      ${
        canManage && liveSpawns.length
          ? `<div class="row row--wrap" style="gap:8px;margin-bottom:8px">
               <select data-cleanup-player aria-label="Clean up a player's spawned entities"><option value="">All players…</option>${playerOptions(players, "")}</select>
               <button class="btn btn--xs btn--danger" type="button" data-cleanup>Delete spawned</button>
               ${pendingDeletes ? `<button class="btn btn--xs" type="button" data-retry-deletes>Retry pending (${pendingDeletes})</button>` : ""}
             </div>`
          : ""
      }
      ${
        tools.spawned.length
          ? `<div class="stack" style="gap:0">${tools.spawned
              .slice(0, 8)
              .map((spawned) => {
                const status = spawned.status === "removed" ? "removed" : spawned.deletePending ? "delete pending" : "live";
                const statusClass = spawned.status === "removed" ? "" : spawned.deletePending ? "tag--amber" : "tag--green";
                const autoAttempts = (spawned.deleteAutoAttempts ?? 0) + (spawned.deleteAttempts ?? 0);
                const manualAttempts = spawned.deleteManualAttempts ?? 0;
                const attempts =
                  spawned.deletePending && (autoAttempts || manualAttempts)
                    ? ` · ${autoAttempts} auto / ${manualAttempts} manual attempt${autoAttempts + manualAttempts === 1 ? "" : "s"}`
                    : "";
                return `<div class="entity-row">
                  <div class="entity-row__main"><strong>${esc(spawned.entity)}</strong><span class="hint">${esc(spawned.player)} · ${esc(spawned.location)} · ${esc(spawned.source)}${spawned.by ? ` · ${esc(spawned.by)}` : ""}${attempts}</span></div>
                  <div class="row" style="gap:6px;align-items:center">
                    <span class="tag ${statusClass}">${status}</span>
                    <span class="dim tiny mono">${esc(timeAgo(spawned.at))}</span>
                    ${canManage && spawned.deletePending ? `<button class="btn btn--xs" data-spawn-retry="${esc(spawned.id)}">Retry</button>` : ""}
                    ${canManage && spawned.status !== "removed" ? `<button class="btn btn--xs btn--danger" data-spawn-delete="${esc(spawned.id)}">Delete</button>` : ""}
                  </div>
                </div>`;
              })
              .join("")}</div>`
          : '<div class="empty">No entities spawned yet.</div>'
      }
    </section>
  </div>

  <div class="builder-grid">
    ${bridge}
    ${house}
    ${apache}
    ${sign}
    ${colosseum}
  </div>

  ${presets}

  <section class="card card--flush">
    <div class="card-head" style="padding:16px 16px 0"><div><h3>Saved builds</h3><p>Auto-respawn and rebuild every structure</p></div><span class="tag">${tools.builds.length} saved</span></div>
    ${
      tools.builds.length
        ? `<div class="table-wrap"><table>
            <thead><tr><th>Build</th><th>Player</th><th>Nodes / material</th><th>Auto-respawn</th><th>Last built</th><th></th></tr></thead>
            <tbody>${tools.builds
              .map(
                (build) => `<tr>
                  <td><strong>${esc(BUILD_LABELS[build.kind] ?? build.kind)}</strong><div class="hint">${esc(build.grid)} · ${build.count} run${build.count === 1 ? "" : "s"}</div></td>
                  <td>${esc(build.player)}</td>
                  <td>${build.nodes.length ? build.nodes.map((node) => `<span class="tag tag--mono">${esc(node)}</span>`).join(" ") : `<span class="tag tag--mono">${esc(build.material ?? "—")}</span>`}${build.line1 ? `<div class="hint">“${esc(build.line1)}”</div>` : ""}</td>
                  <td>
                    <div class="row" style="gap:6px;align-items:center">
                      <input type="number" min="5" max="1440" value="${build.intervalMin}" data-build-interval="${esc(build.id)}" aria-label="Interval minutes" style="width:78px">
                      <label class="switch"><input type="checkbox" data-build-auto="${esc(build.id)}" ${build.autoRespawn ? "checked" : ""} aria-label="Auto-respawn"><span></span></label>
                      <button class="btn btn--xs btn--ghost" data-build-save="${esc(build.id)}">Save</button>
                    </div>
                  </td>
                  <td class="dim">${esc(timeAgo(build.lastBuilt))}</td>
                  <td class="cell-actions">
                    <button class="btn btn--xs" data-build-respawn="${esc(build.id)}">Respawn now</button>
                    ${canManage ? `<button class="btn btn--xs btn--danger" data-build-delete="${esc(build.id)}">Delete</button>` : ""}
                  </td>
                </tr>`,
              )
              .join("")}</tbody>
          </table></div>`
        : '<div class="empty">No builds saved yet. Use a builder above.</div>'
    }
  </section>`;
}

export function mount(root, ctx) {
  const catalog = ctx.state?.entityCatalog ?? [];
  const players = ctx.state?.players ?? [];
  const locations = ctx.state?.entities?.locations ?? [];
  const playerName = (id) => players.find((player) => player.id === id)?.gamertag ?? "";

  root.querySelectorAll("[data-entity-search]").forEach((input) => {
    const select = root.querySelector(`[data-entity-select="${input.dataset.entitySearch}"]`);
    if (!select) return;
    input.addEventListener("input", () => {
      select.innerHTML = entityOptions(catalog, select.value, input.value.trim().toLowerCase());
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
  });

  // Keep the exact command in view and block submit until it is acknowledged.
  root.querySelectorAll("form[data-preview], form:has([data-preview])").forEach((form) => {
    const confirm = form.querySelector("[data-confirm]");
    const submit = form.querySelector('button[type="submit"]');
    const preview = form.querySelector("[data-preview]");
    const update = () => {
      const data = new FormData(form);
      const player = playerName(String(data.get("playerId") ?? "")) || "Player";
      const kind = form.dataset.kind;
      const text =
        form.dataset.form === "entitySpawn"
          ? spawnCommand(String(data.get("entity") ?? ""), player)
          : buildCommand(kind, {
              player,
              entityType: String(data.get("entityType") ?? ""),
              nodes: data.getAll("nodes").map(String),
              line1: String(data.get("line1") ?? ""),
              line2: String(data.get("line2") ?? ""),
              material: String(data.get("material") ?? ""),
              camouflage: data.get("camouflage") === "1",
            });
      if (preview) preview.textContent = text;
      if (submit && confirm) submit.disabled = !(confirm instanceof HTMLInputElement && confirm.checked);
    };
    form.addEventListener("input", update);
    form.addEventListener("change", update);
    if (preview) update();
  });

  const onSubmit = (name, handler) => {
    root.querySelectorAll(`[data-form="${name}"]`).forEach((form) => {
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        handler(new FormData(form), form);
      });
    });
  };

  const num = (value) => Math.trunc(Number(value) || 0);

  onSubmit("entitySpawn", (data) => {
    ctx.action("entitySpawn", {
      entity: String(data.get("entity") ?? ""),
      playerId: String(data.get("playerId") ?? ""),
      location: String(data.get("location") ?? ""),
      remember: data.get("remember") === "1",
      confirm: data.get("confirm") === "1",
    });
  });

  onSubmit("entityRespawnCreate", (data) => {
    ctx.action("entityRespawnCreate", {
      name: String(data.get("name") ?? ""),
      entity: String(data.get("entity") ?? ""),
      playerId: String(data.get("playerId") ?? ""),
      intervalMin: num(data.get("intervalMin")),
    });
  });

  onSubmit("entityLocation", (data) => {
    ctx.action("entityLocationSave", {
      name: String(data.get("name") ?? ""),
      playerId: String(data.get("playerId") ?? ""),
      entity: String(data.get("entity") ?? ""),
    });
  });

  onSubmit("fleet", (data) => {
    ctx.action("fleetConfig", {
      vehicle: String(data.get("vehicle") ?? ""),
      minBattlepass: num(data.get("minBattlepass")),
      cooldownMin: num(data.get("cooldownMin")),
      vipBypass: data.get("vipBypass") === "1",
      prompt: String(data.get("prompt") ?? ""),
    });
  });

  onSubmit("entityBuild", (data, form) => {
    ctx.action("entityBuildCreate", {
      kind: form.dataset.kind,
      playerId: String(data.get("playerId") ?? ""),
      x: num(data.get("x")),
      y: num(data.get("y")),
      z: num(data.get("z")),
      entityType: String(data.get("entityType") ?? ""),
      nodes: data.getAll("nodes").map(String),
      material: String(data.get("material") ?? ""),
      line1: String(data.get("line1") ?? ""),
      line2: String(data.get("line2") ?? ""),
      camouflage: data.get("camouflage") === "1",
      autoRespawn: data.get("autoRespawn") === "1",
      intervalMin: num(data.get("intervalMin")),
      confirm: data.get("confirm") === "1",
    });
  });

  const clickAll = (selector, action, payload) => {
    root.querySelectorAll(selector).forEach((button) =>
      button.addEventListener("click", () => action(button.dataset[payload], button)),
    );
  };

  clickAll("[data-group-toggle]", (id) => ctx.action("entityRespawnToggle", { groupId: id }), "groupToggle");
  clickAll("[data-group-respawn]", (id) => ctx.action("entityRespawnNow", { groupId: id }), "groupRespawn");
  clickAll("[data-group-delete]", (id) => ctx.action("entityRespawnDelete", { groupId: id }), "groupDelete");
  clickAll("[data-location-delete]", (id) => ctx.action("entityLocationDelete", { locationId: id }), "locationDelete");
  clickAll("[data-build-respawn]", (id) => ctx.action("entityBuildRespawn", { buildId: id }), "buildRespawn");
  clickAll("[data-build-delete]", (id) => ctx.action("entityBuildDelete", { buildId: id }), "buildDelete");

  clickAll("[data-spawn-delete]", (id) => {
    if (!window.confirm("Send entity.delete for this spawned entity?")) return;
    ctx.action("entitySpawnedDelete", { spawnId: id });
  }, "spawnDelete");

  const retryDeletes = async (button, payload) => {
    button.disabled = true;
    try {
      const result = await ctx.action("entityDeleteRetry", payload);
      if (result && result.ok === false) await ctx.refresh();
    } finally {
      button.disabled = false;
    }
  };

  root.querySelector("[data-retry-deletes]")?.addEventListener("click", (event) => {
    retryDeletes(event.currentTarget, {});
  });
  root.querySelectorAll("[data-spawn-retry]").forEach((button) => {
    button.addEventListener("click", () => retryDeletes(button, { spawnId: button.dataset.spawnRetry }));
  });

  root.querySelector("[data-cleanup]")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const playerId = root.querySelector("[data-cleanup-player]")?.value ?? "";
    const label = playerId ? playerName(playerId) : "every player";
    if (!window.confirm(`Send entity.delete for live spawned entities belonging to ${label}?`)) return;
    button.disabled = true;
    try {
      const result = await ctx.action("entityCleanup", { playerId });
      // A partial or failed delivery leaves rows live; refresh so the table
      // matches what the bridge actually accepted.
      if (result && result.ok === false) await ctx.refresh();
    } finally {
      button.disabled = false;
    }
  });

  clickAll("[data-location-warp]", (id, button) => {
    const playerId = root.querySelector("[data-warp-player]")?.value ?? "";
    const place = locations.find((location) => location.id === id);
    const command = teleportCommand(playerName(playerId) || "Player", button.dataset.locationName ?? place?.name ?? "");
    if (!window.confirm(`Send this teleport?\n\n${command}`)) return;
    ctx.action("entityLocationWarp", { locationId: id, playerId, confirm: true });
  }, "locationWarp");

  root.querySelectorAll("[data-build-save]").forEach((button) => {
    const id = button.dataset.buildSave;
    button.addEventListener("click", () => {
      const interval = root.querySelector(`[data-build-interval="${id}"]`);
      const auto = root.querySelector(`[data-build-auto="${id}"]`);
      ctx.action("entityBuildSave", {
        buildId: id,
        intervalMin: num(interval?.value),
        autoRespawn: Boolean(auto?.checked),
      });
    });
  });

  const status = root.querySelector("[data-preset-status]");
  const say = (text) => {
    if (status) status.textContent = text;
  };

  root.querySelector("[data-preset-export]")?.addEventListener("click", async () => {
    say("Preparing preset…");
    try {
      const res = await fetch("/api/entities/export", { credentials: "same-origin" });
      const data = await res.json();
      if (!res.ok) return say(data.error ?? "Export failed.");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `koba-entities-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      say(`Exported ${data.respawnGroups.length} groups, ${data.locations.length} locations and ${data.builds.length} builds.`);
    } catch (error) {
      say(`Export failed: ${error instanceof Error ? error.message : "network error"}`);
    }
  });

  root.querySelector("[data-preset-import]")?.addEventListener("change", async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      const preset = JSON.parse(await file.text());
      if (!window.confirm("Merge this preset into the current server? Existing names are kept.")) return;
      say("Importing…");
      const res = await fetch("/api/entities/import", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(preset),
      });
      const data = await res.json();
      if (!res.ok) return say(data.error ?? "Import failed.");
      const { respawnGroups, locations: places, builds, fleet } = data.imported ?? {};
      say(`Imported ${respawnGroups ?? 0} groups, ${places ?? 0} locations, ${builds ?? 0} builds${fleet ? " and the Dial-a-Ride setup" : ""}.`);
      ctx.refresh();
    } catch (error) {
      say(`Import failed: ${error instanceof Error ? error.message : "invalid file"}`);
    } finally {
      input.value = "";
    }
  });

  root.querySelector("[data-catalog-sync]")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const res = await fetch("/api/entities/catalog-sync", { method: "POST", credentials: "same-origin" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Catalog sync failed.");
      ctx.refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Catalog sync failed.");
    } finally {
      button.disabled = false;
    }
  });
}
