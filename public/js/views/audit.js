import { esc, icon, dateTime, timeAgo } from "../ui.js";
import { bridgeGet } from "../api.js";

// Audit log: every settings change and game server change KOBAbot recorded for this Discord, newest first.

export const title = "Audit log";
export const subtitle = "Who changed what, and when, for this Discord server";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const AREA_LABELS = { gameServers: "Game servers", serverProfiles: "Map details", battlePass: "Battle pass", orp: "Raid protection", streak: "Daily rewards", clan: "Teams and clans", games: "Minigames" };
const areaLabel = (key) => AREA_LABELS[key] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">The audit log is part of the Business dashboard.</p></section>`;
  if (!ctx.session?.guildId) {
    return `<section class="card"><div class="card-head"><div><h3>Connect your Discord first</h3><p>The audit log covers one connected Discord server.</p></div></div><p class="hint">Connect your Discord server in <a href="#/owner">Plan &amp; billing</a> first.</p></section>`;
  }
  return `<section class="card" data-audit-page>
    <form class="audit-filters" data-audit-filters role="search">
      <div class="field audit-filters__search"><label for="audit-q">Search</label>
        <div class="audit-search">${icon("search")}<input id="audit-q" name="q" maxlength="80" placeholder="Name, setting or server" autocomplete="off"></div></div>
      <div class="field"><label for="audit-area">Area</label><select id="audit-area" name="area"><option value="">All areas</option></select></div>
      <div class="field"><label for="audit-from">From</label><input id="audit-from" name="from" type="date"></div>
      <div class="field"><label for="audit-to">To</label><input id="audit-to" name="to" type="date"></div>
    </form>
    <div class="audit-summary"><span class="hint" data-audit-count aria-live="polite">Loading…</span></div>
    <div class="audit-list" data-audit-list></div>
    <div class="audit-pager" data-audit-pager hidden>
      <button class="btn btn--ghost btn--sm" type="button" data-audit-prev>Newer</button>
      <span class="hint" data-audit-page></span>
      <button class="btn btn--ghost btn--sm" type="button" data-audit-next>Older</button>
    </div>
  </section>`;
}

function entryRow(entry) {
  return `<article class="audit-row">
    <div class="audit-row__when"><strong>${esc(dateTime(entry.at))}</strong><span>${esc(timeAgo(entry.at))}</span></div>
    <div class="audit-row__main">
      <div class="audit-row__title"><span class="tag">${esc(areaLabel(entry.area))}</span><strong>${esc(entry.action)}</strong></div>
      <p class="audit-row__detail">${esc(entry.detail)}</p>
    </div>
    <div class="audit-row__who">${icon("players")}<span>${esc(entry.actor)}</span></div>
  </article>`;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-audit-page]");
  if (!page) return;
  const guild = encodeURIComponent(ctx.session.guildId);
  const form = page.querySelector("[data-audit-filters]");
  const list = page.querySelector("[data-audit-list]");
  const count = page.querySelector("[data-audit-count]");
  const pager = page.querySelector("[data-audit-pager]");
  const areaSelect = form.querySelector("#audit-area");
  let pageNo = 1;
  let seq = 0;
  let timer = null;

  const load = async () => {
    const mine = ++seq;
    const params = new URLSearchParams({ page: String(pageNo) });
    for (const [key, value] of new FormData(form)) if (String(value).trim()) params.set(key, String(value).trim());
    const res = await bridgeGet(`guilds/${guild}/audit?${params}`);
    if (mine !== seq) return;
    if (!res.ok) {
      count.textContent = "";
      list.innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>KOBAbot did not answer</strong><p class="hint" style="margin-top:4px">${esc(res.error || "Check that KOBAbot is online, then refresh.")}</p></div></div>`;
      pager.hidden = true;
      return;
    }
    const chosen = areaSelect.value;
    areaSelect.innerHTML = `<option value="">All areas</option>${(res.areas ?? []).map((key) => `<option value="${esc(key)}"${key === chosen ? " selected" : ""}>${esc(areaLabel(key))}</option>`).join("")}`;
    const filtering = [...params.keys()].some((key) => key !== "page");
    count.textContent = res.total ? `${res.total} change${res.total === 1 ? "" : "s"}${filtering ? " match" : ""}` : "";
    list.innerHTML = res.entries.length
      ? res.entries.map(entryRow).join("")
      : `<div class="empty">${filtering ? "No changes match these filters." : "No changes recorded yet. Settings you change here or with /config in Discord show up in this list."}</div>`;
    pager.hidden = res.pages <= 1;
    pager.querySelector("[data-audit-page]").textContent = `Page ${res.page} of ${res.pages}`;
    pager.querySelector("[data-audit-prev]").disabled = res.page <= 1;
    pager.querySelector("[data-audit-next]").disabled = res.page >= res.pages;
  };

  const restart = () => {
    pageNo = 1;
    clearTimeout(timer);
    timer = setTimeout(load, 250);
  };
  form.addEventListener("input", restart);
  form.addEventListener("change", restart);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    restart();
  });
  pager.addEventListener("click", (event) => {
    if (event.target.closest("[data-audit-prev]")) pageNo = Math.max(1, pageNo - 1);
    else if (event.target.closest("[data-audit-next]")) pageNo += 1;
    else return;
    load();
    page.scrollIntoView({ block: "start", behavior: "smooth" });
  });
  load();
}
