import { esc, fmt, icon, minutes, timeAgo } from "../ui.js";

export const title = "Leaderboards";
export function subtitle(state) {
  return state ? `${state.derived.tracked} tracked players · kills, coins, XP and playtime` : "Server leaderboards";
}

const BOARDS = [
  ["kills", "PvP kills", "kills"],
  ["coins", "Coins", "coins"],
  ["xp", "XP", "xp"],
  ["playtime", "Playtime", "playtime"],
];

export function render(state, ctx) {
  const players = state.leaderboard ?? state.players ?? [];
  const meId = ctx?.session?.playerId;
  const me = meId ? players.find((player) => player.id === meId) : null;

  return `
  <section class="card card--accent">
    <div class="card-head">
      <div><h3>Server leaderboard</h3><p>The same standings players see in KOBAbot · click a column to sort</p></div>
      <span class="tag tag--mono">${players.length} players</span>
    </div>
    <div class="grid cols-4">
      ${BOARDS.map(([key, label, field]) => {
        const sorted = [...players].sort((a, b) => Number(b[field]) - Number(a[field]));
        return `<div class="stack" style="gap:2px">
          <span class="hint">${label}</span>
          <strong style="font-size:15px">${esc(sorted[0]?.gamertag ?? "—")}</strong>
          <span class="mono tiny dim">${key === "playtime" ? minutes(sorted[0]?.playtime ?? 0) : fmt(sorted[0]?.[field] ?? 0)}</span>
        </div>`;
      }).join("")}
    </div>
    ${me ? `<div class="note" style="margin-top:14px">${icon("players")} <span>Your rank: <strong>#${[...players].sort((a, b) => b.kills - a.kills).findIndex((player) => player.id === me.id) + 1}</strong> by kills · ${fmt(me.kills)} kills · ${fmt(me.coins)} coins</span></div>` : ""}
  </section>

  <section class="card card--flush">
    <div class="table-wrap">
      <table id="leaderboard-table">
        <thead><tr>
          <th>#</th><th>Player</th><th class="num" data-sort="kills">Kills ${icon("arrow")}</th><th class="num hide-sm" data-sort="deaths">Deaths</th><th class="num hide-sm" data-sort="kd">K/D</th><th class="num" data-sort="coins">Coins</th><th class="num hide-sm" data-sort="xp">XP</th><th class="num hide-sm" data-sort="playtime">Playtime</th><th class="num hide-sm" data-sort="scientistKills">Scientists</th>
        </tr></thead>
        <tbody>
          ${players
            .map(
              (player, index) => `<tr class="${player.id === meId ? "is-muted" : ""}" data-kills="${player.kills}" data-deaths="${player.deaths}" data-kd="${(player.kills / Math.max(1, player.deaths)).toFixed(2)}" data-coins="${player.coins}" data-xp="${player.xp}" data-playtime="${player.playtime}" data-scientistkills="${player.scientistKills}">
                <td class="mono dim">${index + 1}</td>
                <td><div class="cell-player"><div class="pfp${player.vip ? " pfp--vip" : ""}">${esc(player.gamertag.slice(0, 2).toUpperCase())}</div><div class="cell-player__text"><strong>${esc(player.gamertag)} ${player.id === meId ? '<span class="tag tag--accent-text">you</span>' : ""}</strong><span>${esc(player.team)} · ${esc(player.platform)}${player.online ? " · online" : ` · ${timeAgo(player.lastSeen)}`}</span></div></div></td>
                <td class="num">${fmt(player.kills)}</td>
                <td class="num hide-sm">${fmt(player.deaths)}</td>
                <td class="num hide-sm">${(player.kills / Math.max(1, player.deaths)).toFixed(2)}</td>
                <td class="num">${fmt(player.coins)}</td>
                <td class="num hide-sm">${fmt(player.xp)}</td>
                <td class="num hide-sm dim">${minutes(player.playtime)}</td>
                <td class="num hide-sm">${fmt(player.scientistKills)}</td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table>
    </div>
  </section>`;
}

export function mount(root) {
  const table = root.querySelector("#leaderboard-table");
  if (!table) return;
  const tbody = table.querySelector("tbody");
  let direction = {};
  table.querySelectorAll("[data-sort]").forEach((header) =>
    header.addEventListener("click", () => {
      const key = header.dataset.sort;
      direction[key] = !direction[key];
      const rows = [...tbody.querySelectorAll("tr")];
      rows.sort((a, b) => {
        const av = key === "kd" ? Number(a.dataset.kd) : Number(a.dataset[key] ?? 0);
        const bv = key === "kd" ? Number(b.dataset.kd) : Number(b.dataset[key] ?? 0);
        return direction[key] ? av - bv : bv - av;
      });
      rows.forEach((row, index) => {
        row.querySelector("td").textContent = String(index + 1);
        tbody.appendChild(row);
      });
    }),
  );
}
