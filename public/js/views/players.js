import { esc, fmt, minutes, timeAgo, icon } from "../ui.js";
import { managePlayerModal } from "./shared.js";

export const title = "Players";
export const subtitle = "Online state, auth levels, stats and per-player admin actions";

const ui = { q: "", filter: "all" };

const AUTH_LABEL = ["Player", "Mod", "Owner"];

function filtered(state) {
  const q = ui.q.trim().toLowerCase();
  return state.players
    .filter((p) => {
      if (ui.filter === "online" && !p.online) return false;
      if (ui.filter === "offline" && p.online) return false;
      if (ui.filter === "banned" && !p.banned) return false;
      if (ui.filter === "vip" && !p.vip) return false;
      return !q || p.gamertag.toLowerCase().includes(q) || p.team.toLowerCase().includes(q) || p.platform.toLowerCase().includes(q);
    })
    .sort((a, b) => Number(b.online) - Number(a.online) || b.coins - a.coins);
}

function rows(state) {
  const players = filtered(state);
  if (!players.length) {
    return `<tr><td colspan="8"><div class="empty">No players match this filter.</div></td></tr>`;
  }
  return players
    .map(
      (p) => `<tr class="${p.banned ? "is-muted" : ""}">
        <td>
          <div class="cell-player">
            <div class="pfp${p.vip ? " pfp--vip" : ""}">${esc(p.gamertag.slice(0, 2).toUpperCase())}</div>
            <div class="cell-player__text">
              <strong>${esc(p.gamertag)} ${p.vip ? '<span class="tag tag--amber">VIP</span>' : ""}</strong>
              <span>${esc(p.team)} · ${esc(p.platform)}</span>
            </div>
          </div>
        </td>
        <td>${
          p.banned
            ? '<span class="tag tag--red">Banned</span>'
            : p.online
              ? '<span class="tag tag--green"><span class="dot dot--green"></span> Online</span>'
              : `<span class="tag">${timeAgo(p.lastSeen)}</span>`
        }</td>
        <td><span class="tag ${p.auth === 2 ? "tag--accent-text" : p.auth === 1 ? "tag--blue" : ""}">${AUTH_LABEL[p.auth]}</span></td>
        <td class="num">${fmt(p.kills)} <span class="dim">/ ${fmt(p.deaths)}</span></td>
        <td class="num hide-sm">${(p.kills / Math.max(1, p.deaths)).toFixed(2)}</td>
        <td class="num">${fmt(p.coins)}</td>
        <td class="num dim hide-sm">${minutes(p.playtime)}</td>
        <td class="cell-actions"><button class="btn btn--xs" data-manage="${p.id}">Manage</button></td>
      </tr>`,
    )
    .join("");
}

export function render(state) {
  const online = state.players.filter((p) => p.online).length;
  return `
  <div class="grid cols-4">
    <div class="stat"><div class="stat__label">Online now</div><div class="stat__value">${online}<small>/ ${state.server.maxPlayers}</small></div><div class="stat__foot">${state.players.length} tracked accounts</div></div>
    <div class="stat"><div class="stat__label">VIPs</div><div class="stat__value">${state.players.filter((p) => p.vip).length}</div><div class="stat__foot">Discord-role synced</div></div>
    <div class="stat"><div class="stat__label">Banned</div><div class="stat__value">${state.players.filter((p) => p.banned).length}</div><div class="stat__foot">Bans survive wipes</div></div>
    <div class="stat"><div class="stat__label">In prison</div><div class="stat__value">${state.players.filter((p) => p.prisonUntil > Date.now()).length}</div><div class="stat__foot">Configurable sentence + release</div></div>
  </div>

  <section class="card card--flush">
    <div class="row row--wrap" style="padding:14px 16px;border-bottom:1px solid var(--line)">
      <div class="field" style="flex:1;min-width:200px">
        <label>Search</label>
        <input type="search" id="player-search" value="${esc(ui.q)}">
      </div>
      <div class="field" style="width:150px">
        <label>Filter</label>
        <select id="player-filter">
          ${[
            ["all", "Everyone"],
            ["online", "Online"],
            ["offline", "Offline"],
            ["vip", "VIP only"],
            ["banned", "Banned"],
          ]
            .map(([v, l]) => `<option value="${v}" ${ui.filter === v ? "selected" : ""}>${l}</option>`)
            .join("")}
        </select>
      </div>
      <div class="spacer"></div>
      <span class="tag tag--mono" id="player-count">${filtered(state).length} shown</span>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Player</th><th>Status</th><th>Auth</th><th class="num">K / D</th><th class="num hide-sm">K/D</th><th class="num">Coins</th><th class="num hide-sm">Playtime</th><th></th>
          </tr>
        </thead>
        <tbody id="player-rows">${rows(state)}</tbody>
      </table>
    </div>
    <div class="row row--between" style="padding:10px 16px;border-top:1px solid var(--line)">
      <span class="hint">${icon("lock")} Auth levels: player 0 · moderator 1 · owner 2. Actions are written to the audit log.</span>
      <a class="btn btn--xs btn--ghost" href="#/economy">Economy tools</a>
    </div>
  </section>`;
}

export function mount(root, ctx) {
  const search = root.querySelector("#player-search");
  const filter = root.querySelector("#player-filter");
  const tbody = root.querySelector("#player-rows");
  const count = root.querySelector("#player-count");

  const refreshRows = () => {
    tbody.innerHTML = rows(ctx.state);
    count.textContent = `${filtered(ctx.state).length} shown`;
    bindManage();
  };

  const bindManage = () => {
    tbody.querySelectorAll("[data-manage]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const player = ctx.state.players.find((p) => p.id === btn.dataset.manage);
        if (player) managePlayerModal(ctx, player);
      }),
    );
  };

  search.addEventListener("input", (e) => {
    ui.q = e.target.value;
    refreshRows();
  });
  filter.addEventListener("change", (e) => {
    ui.filter = e.target.value;
    refreshRows();
  });

  bindManage();
}
