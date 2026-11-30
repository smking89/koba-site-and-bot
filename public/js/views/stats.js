import { esc, fmt, icon, toast } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

// Player stats: totals, top players and every player's numbers for this Discord, plus posting a
// leaderboard picture to a Discord channel. Staff are left out unless the owner says otherwise.

export const title = "Player stats";
export const subtitle = "Kills, deaths, currency, XP and playtime for your players";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const SORTS = [["kills", "Kills"], ["deaths", "Deaths"], ["currency", "Currency"], ["xp", "XP"], ["playtimeHours", "Playtime"], ["pveKills", "PvE kills"]];

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">Player stats are part of the Business dashboard.</p></section>`;
  if (!ctx.session?.guildId) return `<section class="card"><p class="hint">Connect your Discord server in <a href="#/owner">Plan &amp; billing</a> first.</p></section>`;
  return `<div class="stats" data-stats>
    <section class="card stats__options">
      <div class="toggle-row">
        <div class="toggle-row__text"><strong>Hide staff from stats</strong><span>The server owner, admins and staff roles stay off these stats and every leaderboard.</span></div>
        <label class="switch"><input type="checkbox" data-hide-staff aria-label="Hide staff from stats"><span></span></label>
      </div>
      <form class="stats__print" data-print>
        <strong>${icon("broadcast")} Post a leaderboard to Discord</strong>
        <div class="stats__print-row">
          <label><span class="sr-only">Leaderboard</span><select name="metric" data-print-metric></select></label>
          <label><span class="sr-only">Channel</span><select name="channelId" data-print-channel><option value="">Loading channels…</option></select></label>
          <button class="btn btn--primary btn--sm" type="submit">Post leaderboard</button>
        </div>
      </form>
    </section>
    <div class="stats__tiles" data-stats-tiles>${Array.from({ length: 8 }, () => `<div class="card sk" style="height:84px"></div>`).join("")}</div>
    <section class="card">
      <div class="stats__filters">
        <label class="stats__search">${icon("search")}<span class="sr-only">Search players</span><input type="search" data-stats-q maxlength="40" placeholder="Search a player or gamertag"></label>
        <label><span class="sr-only">Sort by</span><select data-stats-sort>${SORTS.map(([id, label]) => `<option value="${id}">Sort: ${label}</option>`).join("")}</select></label>
      </div>
      <div class="stats__list" data-stats-list></div>
      <div class="audit-pager" data-stats-pager hidden>
        <button class="btn btn--ghost btn--sm" type="button" data-stats-prev>Previous</button>
        <span class="hint" data-stats-page></span>
        <button class="btn btn--ghost btn--sm" type="button" data-stats-next>Next</button>
      </div>
    </section>
  </div>`;
}

const tile = (label, value, sub = "") => `<div class="card stat-tile"><span>${esc(label)}</span><strong>${esc(value)}</strong>${sub ? `<small>${esc(sub)}</small>` : ""}</div>`;
const topTile = (label, entry, format) => tile(label, entry ? entry.name : "—", entry ? format(entry.value) : "No data yet");

function playerRow(player, rank) {
  const kd = (player.kills / Math.max(1, player.deaths)).toFixed(2);
  return `<article class="stats-row">
    <span class="stats-row__rank">${rank}</span>
    <div class="stats-row__who"><strong>${esc(player.name)}</strong><span>${player.gamertag ? `${esc(player.gamertag)} · ${esc(player.platform === "playstation" ? "PlayStation" : "Xbox")}` : "No console linked"}${player.staff ? " · staff" : ""}</span></div>
    <dl class="stats-row__nums">
      <div><dt>Kills</dt><dd>${fmt(player.kills)}</dd></div>
      <div><dt>Deaths</dt><dd>${fmt(player.deaths)}</dd></div>
      <div><dt>K/D</dt><dd>${kd}</dd></div>
      <div><dt>Currency</dt><dd>${fmt(player.currency)}</dd></div>
      <div><dt>XP</dt><dd>${fmt(player.xp)}</dd></div>
      <div><dt>Playtime</dt><dd>${fmt(player.playtimeHours)}h</dd></div>
    </dl>
  </article>`;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-stats]");
  if (!page) return;
  const guild = encodeURIComponent(ctx.session.guildId);
  const tiles = page.querySelector("[data-stats-tiles]");
  const list = page.querySelector("[data-stats-list]");
  const pager = page.querySelector("[data-stats-pager]");
  const q = page.querySelector("[data-stats-q]");
  const sort = page.querySelector("[data-stats-sort]");
  const hideStaff = page.querySelector("[data-hide-staff]");
  const metric = page.querySelector("[data-print-metric]");
  const channel = page.querySelector("[data-print-channel]");
  let pageNo = 1;
  let timer = null;

  const load = async () => {
    const res = await bridgeGet(`guilds/${guild}/stats?${new URLSearchParams({ q: q.value.trim(), sort: sort.value, page: String(pageNo) })}`);
    if (!res.ok) {
      tiles.innerHTML = "";
      list.innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>KOBAbot did not answer</strong><p class="hint" style="margin-top:4px">${esc(res.error || "Check that it is online.")}</p></div></div>`;
      return;
    }
    hideStaff.checked = res.hideStaff;
    if (!metric.options.length) metric.innerHTML = res.metrics.map((entry) => `<option value="${esc(entry.id)}"${entry.id === "kills" ? " selected" : ""}>${esc(entry.label)}</option>`).join("");
    const t = res.totals;
    tiles.innerHTML = [
      tile("Players", fmt(t.players)),
      tile("PvP kills", fmt(t.kills)),
      tile("Deaths", fmt(t.deaths)),
      tile("Currency held", fmt(t.currency)),
      topTile("Top killer", res.top.killer, (value) => `${fmt(value)} kills`),
      topTile("Top earner", res.top.earner, (value) => `${fmt(value)} currency`),
      topTile("Top grinder", res.top.grinder, (value) => `${fmt(value)} XP`),
      topTile("Most played", res.top.player, (value) => `${fmt(value)} hours`),
    ].join("");
    const offset = (res.page - 1) * 25;
    list.innerHTML = res.players.length
      ? res.players.map((player, index) => playerRow(player, offset + index + 1)).join("")
      : `<div class="empty">${q.value.trim() ? "No players match that search." : "No player stats yet. They appear as linked players play on your servers."}</div>`;
    pager.hidden = res.pages <= 1;
    pager.querySelector("[data-stats-page]").textContent = `Page ${res.page} of ${res.pages}`;
    pager.querySelector("[data-stats-prev]").disabled = res.page <= 1;
    pager.querySelector("[data-stats-next]").disabled = res.page >= res.pages;
  };

  const loadChannels = async () => {
    const res = await bridgeGet(`guilds/${guild}/channels`);
    const channels = Array.isArray(res.channels) ? res.channels : [];
    channel.innerHTML = channels.length
      ? `<option value="">Choose a channel</option>${channels.map((entry) => `<option value="${esc(entry.id)}">#${esc(entry.name)}</option>`).join("")}`
      : `<option value="">No text channels found</option>`;
  };

  q.addEventListener("input", () => {
    pageNo = 1;
    clearTimeout(timer);
    timer = setTimeout(load, 250);
  });
  sort.addEventListener("change", () => {
    pageNo = 1;
    load();
  });
  pager.addEventListener("click", (event) => {
    if (event.target.closest("[data-stats-prev]")) pageNo = Math.max(1, pageNo - 1);
    else if (event.target.closest("[data-stats-next]")) pageNo += 1;
    else return;
    load();
  });
  hideStaff.addEventListener("change", async () => {
    hideStaff.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/stats/settings`, "PUT", { hideStaff: hideStaff.checked });
    hideStaff.disabled = false;
    if (!res.ok) {
      hideStaff.checked = !hideStaff.checked;
      return toast(res.error || "That could not be changed.", "error");
    }
    toast(res.message || "Saved.");
    load();
  });
  page.querySelector("[data-print]").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!channel.value) return toast("Choose a channel to post in.", "error");
    const button = event.target.querySelector("button");
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/stats/print`, "POST", { metric: metric.value, channelId: channel.value });
    button.disabled = false;
    toast(res.ok ? res.message || "Posted." : res.error || "The leaderboard could not be posted.", res.ok ? "ok" : "error");
  });

  load();
  loadChannels();
}
