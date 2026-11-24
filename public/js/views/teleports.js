import { esc, fmt, icon, minutes } from "../ui.js";
import { featureToggle, bindFeatureToggles } from "./shared.js";

export const title = "Teleports";
export const subtitle = "Home, team, Dial-a-Ride and portals — all emote-triggered";

const SYSTEMS = [
  { key: "home", feature: "teleportsHome", label: "Home teleport", emote: "Double Wave", desc: "Set and return home with one emote. Monument blocking and per-role cooldowns." },
  { key: "team", feature: "teleportsTeam", label: "Team teleport", emote: "Salute", desc: "Jump to a teammate's position. Optional VIP gate and separate cooldown." },
  { key: "ride", feature: "dialARide", label: "Dial-a-Ride", emote: "Wave", desc: "Taxi system: players call a car, drivers accept and collect the fare." },
];

export function render(state) {
  const s = state;
  const activeCount = SYSTEMS.filter((x) => s.features[x.feature]).length + (s.features.portals ? 1 : 0);

  return `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("teleports")} Systems live</div><div class="stat__value">${activeCount}<small>/ 4</small></div><div class="stat__foot">home · team · ride · portals</div></div>
    <div class="stat"><div class="stat__label">Home cooldown</div><div class="stat__value">${Math.round(s.teleports.home.cooldown / 60)}<small>min</small></div><div class="stat__foot">${s.teleports.home.vipOnly ? "VIP only" : "all players"}</div></div>
    <div class="stat"><div class="stat__label">Ride fare</div><div class="stat__value">${fmt(s.teleports.ride.fare)}</div><div class="stat__foot">${s.teleports.ride.drivers.length} active drivers</div></div>
    <div class="stat"><div class="stat__label">Open cooldowns</div><div class="stat__value">${s.teleports.cooldowns.length}</div><div class="stat__foot">reset any player from here</div></div>
  </div>

  <div class="grid cols-3">
    ${SYSTEMS.map((sys) => {
      const cfg = s.teleports[sys.key];
      return `<section class="card">
        <div class="card-head">
          <div><h3>${esc(sys.label)}</h3><p>Emote: ${esc(cfg.emote ?? sys.emote)}</p></div>
          <label class="switch"><input type="checkbox" data-feature="${sys.feature}" ${s.features[sys.feature] ? "checked" : ""} aria-label="Toggle ${esc(sys.label)}"><span></span></label>
        </div>
        <p class="hint">${esc(sys.desc)}</p>
        <div class="divider" style="margin:12px 0"></div>
        <div class="row row--wrap" style="align-items:flex-end;gap:8px">
          <div class="field" style="width:130px">
            <label for="cd-${sys.key}">Cooldown (min)</label>
            <input id="cd-${sys.key}" type="number" data-cooldown-input="${sys.key}" value="${Math.round(cfg.cooldown / 60)}" min="1" max="10080">
          </div>
          <span class="hint" style="padding-bottom:12px">Saves automatically</span>
        </div>
        <div class="row row--wrap" style="margin-top:8px">
          ${cfg.monumentBlocked ? '<span class="tag tag--amber">Monument blocked</span>' : '<span class="tag">Anywhere</span>'}
          ${cfg.vipOnly ? '<span class="tag tag--amber">VIP only</span>' : '<span class="tag">Everyone</span>'}
          ${sys.key === "ride" ? `<span class="tag tag--blue">Fare ${fmt(cfg.fare)}</span>` : ""}
        </div>
      </section>`;
    }).join("")}
    <section class="card">
      <div class="card-head">
        <div><h3>Portal system</h3><p>Walk-in persistent portals</p></div>
        <label class="switch"><input type="checkbox" data-feature="portals" ${s.features.portals ? "checked" : ""} aria-label="Toggle portals"><span></span></label>
      </div>
      <p class="hint">Entry and exit pads with configurable emotes, cooldowns and access roles. Portals persist through restarts.</p>
      <div class="divider" style="margin:12px 0"></div>
      <div class="row row--between"><span class="hint">Configured portals</span><span class="mono tiny">${s.teleports.portals.length}</span></div>
      <p class="hint" style="margin-top:10px">${s.features.portals ? "Players can walk through active portals now." : "Enable the system to activate configured portals."}</p>
    </section>
  </div>

  <div class="grid split-2-1">
    <section class="card card--flush">
      <div class="card-head" style="padding:16px 16px 0"><div><h3>Portals</h3><p>Entry → exit pairs</p></div><span class="tag">${s.teleports.portals.filter((p) => p.active).length} active</span></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Entry</th><th>Exit</th><th>Access</th><th class="num">Cooldown</th><th></th></tr></thead>
          <tbody>
            ${s.teleports.portals
              .map(
                (p) => `<tr>
                  <td><strong>${esc(p.name)}</strong></td>
                  <td><span class="tag tag--mono">${esc(p.entry)}</span></td>
                  <td><span class="tag tag--mono">${esc(p.exit)}</span></td>
                  <td><span class="tag ${p.access === "VIP" ? "tag--amber" : ""}">${esc(p.access)}</span></td>
                  <td class="num dim">${minutes(p.cooldown / 60)}</td>
                  <td class="cell-actions"><button class="btn btn--xs ${p.active ? "btn--danger" : ""}" data-portal="${p.id}">${p.active ? "Disable" : "Enable"}</button></td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Cooldown manager</h3><p>Clear a player's teleport lock</p></div></div>
      ${
        s.teleports.cooldowns.length
          ? `<div class="stack">
              ${s.teleports.cooldowns
                .map((c) => {
                  const player = s.players.find((p) => p.id === c.playerId);
                  return `<div class="row row--between" style="padding:7px 0;border-bottom:1px solid var(--line-soft)">
                    <div class="stack" style="gap:1px">
                      <strong style="font-size:12.5px">${esc(player?.gamertag ?? "Unknown")}</strong>
                      <span class="hint">${esc(c.system)} · ${minutes(c.remaining)} left</span>
                    </div>
                    <button class="btn btn--xs btn--ghost" data-reset="${c.playerId}" data-system="${esc(c.system)}">Reset</button>
                  </div>`;
                })
                .join("")}
            </div>`
          : '<div class="empty">No active teleport cooldowns.</div>'
      }
      <p class="hint" style="margin-top:12px">Cooldowns are stored per player, per system, and survive reconnects.</p>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  bindFeatureToggles(root, ctx);

  root.querySelectorAll("[data-cooldown-input]").forEach((input) =>
    input.addEventListener("change", () => {
      const minutes = Math.max(1, Math.min(10080, Math.trunc(Number(input.value) || 1)));
      input.value = String(minutes);
      ctx.action("teleportConfig", { system: input.dataset.cooldownInput, cooldown: minutes * 60 });
    }),
  );

  root.querySelectorAll("[data-portal]").forEach((btn) =>
    btn.addEventListener("click", () => ctx.action("portalToggle", { portalId: btn.dataset.portal })),
  );

  root.querySelectorAll("[data-reset]").forEach((btn) =>
    btn.addEventListener("click", () => ctx.action("resetCooldown", { playerId: btn.dataset.reset, system: btn.dataset.system })),
  );
}
