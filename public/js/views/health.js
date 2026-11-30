import { esc, fmt, dateTime } from "../ui.js";
import { bridgeGet } from "../api.js";

// Server health: players, frame rate, entities and memory from KOBAbot's 5-minute samples.

export const title = "Server health";
export const subtitle = "Players, frame rate, entities and memory over time";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const RANGES = [["6h", "6 hours"], ["24h", "24 hours"], ["7d", "7 days"], ["30d", "30 days"]];
const CHARTS = [
  { key: "players", label: "Players", unit: "", max: "max_players" },
  { key: "fps", label: "Frame rate", unit: " fps" },
  { key: "entities", label: "Entities", unit: "" },
  { key: "memory", label: "Memory", unit: " MB" },
];

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">Server health is part of the Business dashboard.</p></section>`;
  if (!ctx.session?.guildId) return `<section class="card"><p class="hint">Connect your Discord server in <a href="#/owner">Plan &amp; billing</a> first.</p></section>`;
  return `<div class="health" data-health>
    <section class="card health__bar">
      <label><span class="sr-only">Game server</span><select data-health-server></select></label>
      <div class="segmented" role="group" aria-label="Time range">${RANGES.map(([id, label]) => `<button type="button" data-range="${id}" aria-pressed="${id === "24h"}" class="${id === "24h" ? "is-active" : ""}">${label}</button>`).join("")}</div>
    </section>
    <div class="health__grid" data-health-grid>${CHARTS.map(() => `<section class="card sk" style="height:220px"></section>`).join("")}</div>
    <p class="hint">KOBAbot takes a sample every 5 minutes while a server is connected and keeps 30 days. Some console servers do not report frame rate, entities or memory; those graphs stay empty.</p>
  </div>`;
}

function chart(samples, { key, label, unit, max }, latest) {
  const points = samples.filter((sample) => sample[key] !== null && sample[key] !== undefined);
  const now = latest?.[key === "players" ? "players" : key];
  const head = `<div class="health-card__head"><h3>${esc(label)}</h3><strong>${now === null || now === undefined ? "—" : `${fmt(Math.round(now))}${unit}`}</strong></div>`;
  if (points.length < 2) return `<section class="card health-card">${head}<p class="health-card__empty">No data yet. Collecting every 5 minutes.</p></section>`;
  const W = 600;
  const H = 160;
  const values = points.map((sample) => Number(sample[key]));
  const ceiling = Math.max(1, ...values, ...(max ? points.map((sample) => Number(sample[max]) || 0) : []));
  const t0 = points[0].at;
  const t1 = points[points.length - 1].at;
  const x = (at) => ((at - t0) / Math.max(1, t1 - t0)) * W;
  const y = (value) => H - (value / ceiling) * (H - 10) - 4;
  const line = points.map((sample, index) => `${index ? "L" : "M"}${x(sample.at).toFixed(1)},${y(Number(sample[key])).toFixed(1)}`).join(" ");
  const area = `${line} L${W},${H} L0,${H} Z`;
  const low = Math.min(...values);
  const high = Math.max(...values);
  return `<section class="card health-card">${head}
    <svg class="health-card__chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}: low ${fmt(Math.round(low))}, high ${fmt(Math.round(high))}">
      <line x1="0" x2="${W}" y1="${y(ceiling)}" y2="${y(ceiling)}" class="health-card__grid"/>
      <line x1="0" x2="${W}" y1="${y(ceiling / 2)}" y2="${y(ceiling / 2)}" class="health-card__grid"/>
      <path d="${area}" class="health-card__area"/><path d="${line}" class="health-card__line" vector-effect="non-scaling-stroke"/>
    </svg>
    <div class="health-card__foot"><span>${esc(dateTime(t0))}</span><span>low ${fmt(Math.round(low))} · high ${fmt(Math.round(high))}</span><span>${esc(dateTime(t1))}</span></div>
  </section>`;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-health]");
  if (!page) return;
  const guild = encodeURIComponent(ctx.session.guildId);
  const select = page.querySelector("[data-health-server]");
  const grid = page.querySelector("[data-health-grid]");
  let range = "24h";

  const load = async () => {
    const params = new URLSearchParams({ range, ...(select.value ? { server: select.value } : {}) });
    const res = await bridgeGet(`guilds/${guild}/sensor?${params}`);
    if (!res.ok) {
      grid.innerHTML = `<section class="card"><p class="hint">${esc(res.error || "KOBAbot did not answer.")}</p></section>`;
      return;
    }
    if (!select.options.length) {
      select.innerHTML = res.servers.length
        ? res.servers.map((server) => `<option value="${esc(server.id)}"${server.id === res.serverId ? " selected" : ""}>${esc(server.label)}${server.connected ? "" : " (offline)"}</option>`).join("")
        : `<option value="">No game servers</option>`;
    }
    if (!res.servers.length) {
      grid.innerHTML = `<section class="card"><p class="hint">Add a game server in <a href="#/servers">Server settings</a> to start collecting health data.</p></section>`;
      return;
    }
    grid.innerHTML = CHARTS.map((entry) => chart(res.samples, entry, res.latest)).join("");
  };

  select.addEventListener("change", load);
  page.querySelector(".segmented").addEventListener("click", (event) => {
    const button = event.target.closest("[data-range]");
    if (!button) return;
    range = button.dataset.range;
    page.querySelectorAll("[data-range]").forEach((entry) => {
      entry.classList.toggle("is-active", entry === button);
      entry.setAttribute("aria-pressed", String(entry === button));
    });
    load();
  });
  load();
}
