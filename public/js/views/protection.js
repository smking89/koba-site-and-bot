import { esc, timeAgo, icon } from "../ui.js";
import { featureToggle, bindFeatureToggles } from "./shared.js";

export const title = "ORP & SRP";
export const subtitle = "Offline Raid Protection zones + scheduled server-wide raid protection";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function render(state) {
  const s = state;
  const protectedHours = s.srp.timetable.flat().filter(Boolean).length;

  return `
  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head">
        <div>
          <h3>Offline Raid Protection</h3>
          <p>Zones activate automatically when a whole clan logs off</p>
        </div>
        <label class="switch"><input type="checkbox" data-feature="orp" ${s.features.orp ? "checked" : ""} aria-label="Toggle ORP"><span></span></label>
      </div>
      <div class="grid cols-3" style="margin-bottom:14px">
        <div class="stack" style="gap:1px"><span class="hint">Zone size</span><strong class="mono" style="font-size:18px">${s.orp.zoneSize}</strong><span class="hint">foundations radius</span></div>
        <div class="stack" style="gap:1px"><span class="hint">Shape</span><strong style="font-size:13px">${esc(s.orp.shape)}</strong><span class="hint">circle or square</span></div>
        <div class="stack" style="gap:1px"><span class="hint">Activation emote</span><strong style="font-size:13px">${esc(s.orp.emote)}</strong><span class="hint">placed by players</span></div>
      </div>
      <form class="row row--wrap" id="orp-form">
        <div class="field" style="width:170px"><label>Zone size</label><input type="number" name="size" value="${s.orp.zoneSize}" min="1" max="20"></div>
        <div class="field" style="width:150px"><label>&nbsp;</label><button class="btn btn--sm" type="submit">Update zone</button></div>
        <div class="spacer"></div>
        <span class="tag tag--green">Audit logging on</span>
        <span class="tag">Discord alerts</span>
      </form>
      <div class="divider" style="margin:16px 0"></div>
      <div class="card-head" style="margin-bottom:6px"><div><h3 style="font-size:12px">ORP audit log</h3></div><span class="hint">last ${s.orp.audit.length} events</span></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>When</th><th>Player</th><th>Action</th><th>Detail</th></tr></thead>
          <tbody>
            ${s.orp.audit
              .map(
                (a) => `<tr>
                  <td class="mono dim nowrap">${timeAgo(a.ts)}</td>
                  <td>${esc(a.gamertag)}</td>
                  <td><span class="tag ${a.action.includes("blocked") ? "tag--amber" : a.action.includes("deactivated") ? "tag--red" : "tag--green"}">${esc(a.action)}</span></td>
                  <td class="dim tiny">${esc(a.detail)}</td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>

    <div class="stack">
      <section class="card card--accent">
        <div class="card-head">
          <div><h3>Schedule Raid Protection</h3><p>Whole-map protection on a timetable</p></div>
          <label class="switch"><input type="checkbox" data-feature="srp" ${s.features.srp ? "checked" : ""} aria-label="Toggle SRP"><span></span></label>
        </div>
        <div class="row row--between">
          <span class="tag ${s.features.srp ? "tag--green" : "tag--red"}">${s.features.srp ? "ENABLED" : "DISABLED"}</span>
          <span class="mono tiny dim">${protectedHours} protected hours / week</span>
        </div>
        <div class="divider"></div>
        <dl class="kv">
          <dt>Next window</dt><dd>Sat 20:00 – 02:00</dd>
          <dt>Notifications</dt><dd>Discord + in-game</dd>
          <dt>Zones</dt><dd>not required</dd>
        </dl>
        <p class="hint" style="margin-top:10px">SRP complements ORP: when a scheduled window opens, raiding is disabled map-wide even if both clans are online.</p>
      </section>

      <section class="card">
        <div class="card-head"><div><h3>Protected hours</h3><p>Click any cell to toggle</p></div>
          <button class="btn btn--xs btn--ghost" id="srp-clear">Clear all</button>
        </div>
        <div class="srp-scroll">
          <div class="srp-grid">
            <div></div>
            ${Array.from({ length: 24 }, (_, h) => `<div class="srp-hour">${String(h).padStart(2, "0")}</div>`).join("")}
            ${s.srp.timetable
              .map(
                (row, d) => `<div class="srp-day">${DAYS[d]}</div>
                ${row
                  .map(
                    (on, h) => `<button class="srp-cell ${on ? "is-on" : ""}" data-cell data-day="${d}" data-hour="${h}" aria-label="${DAYS[d]} ${h}:00 ${on ? "protected" : "unprotected"}" title="${DAYS[d]} ${String(h).padStart(2, "0")}:00 ${on ? "· protected" : "· unprotected"}"></button>`,
                  )
                  .join("")}`,
              )
              .join("")}
          </div>
        </div>
        <div class="row row--between" style="margin-top:10px">
          <span class="hint"><span class="tag tag--accent-text" style="padding:0 5px">on</span> protected · <span class="tag" style="padding:0 5px">off</span> unprotected</span>
          <span class="hint">${protectedHours} slots</span>
        </div>
      </section>
    </div>
  </div>

  <div class="grid cols-3">
    <section class="card">
      <div class="card-head"><div><h3>Custom zones</h3><p>Emote-placed PvP / PvE areas</p></div></div>
      ${featureToggle({ key: "customZones", label: "Custom zones", desc: "Players place admin-defined zones", on: s.features.customZones })}
      <p class="hint" style="margin-top:10px">Zone properties: size, shape, PvP state, enter/exit Discord notifications.</p>
    </section>
    <section class="card">
      <div class="card-head"><div><h3>Server alerts</h3><p>Sent to players who opt in</p></div></div>
      ${featureToggle({ key: "alerts", label: "Raid & intruder alerts", desc: "Tool cupboard + vending activity", on: s.features.alerts })}
      <p class="hint" style="margin-top:10px">Players choose their own alert channels in the player dashboard.</p>
    </section>
    <section class="card">
      <div class="card-head"><div><h3>Grace period</h3><p>After a wipe</p></div></div>
      <div class="row row--between"><span class="hint">Raid protection</span><span class="tag tag--green">24 hours</span></div>
      <div class="row row--between" style="margin-top:8px"><span class="hint">Explosives blocked</span><span class="tag tag--green">on</span></div>
      <div class="row row--between" style="margin-top:8px"><span class="hint">Applies to</span><span class="mono tiny">all bases</span></div>
      <p class="hint" style="margin-top:10px">Grace windows survive server restarts and are announced in Discord.</p>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  bindFeatureToggles(root, ctx);

  root.querySelector("#orp-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    ctx.action("orpZone", { size: Number(e.target.elements.size.value) });
  });

  root.querySelectorAll("[data-cell]").forEach((cell) =>
    cell.addEventListener("click", () => {
      ctx.action("srpCell", { day: Number(cell.dataset.day), hour: Number(cell.dataset.hour) });
    }),
  );

  root.querySelector("#srp-clear")?.addEventListener("click", () => ctx.action("srpClear"));
}
