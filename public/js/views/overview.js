import { esc, fmt, compact, countdown, timeAgo, dateTime, timezoneLabel, icon, sparkline, barChart, toast } from "../ui.js";
import { bindFeedFilters, consoleLinesMarkup, feedFilterMarkup, visibleConsoleLines } from "../feed.js";
import { featureToggle, bindFeatureToggles } from "./shared.js";

export const title = "Overview";

export function subtitle(state) {
  if (!state) return "Connecting to the server…";
  return `${state.server.map} · ${state.server.platform} · tick ${state.server.tick} · uptime ${Math.floor(state.derived.uptimeMin / 60 / 24)}d`;
}

export function render(state, ctx) {
  const s = state;
  const liveEvents = s.events.filter((e) => e.state === "live");
  const top = [...s.players].sort((a, b) => b.kills - a.kills).slice(0, 5);
  const coins = s.derived.coinsInPlay;
  const online = Number(s.server.previewOnline) || s.derived.online;
  const todayStart = new Date().setHours(0, 0, 0, 0);
  const ordersToday = (s.orders ?? []).filter((order) => Number(order.at) >= todayStart).length;
  const consoleLines = s.console.slice(-60);
  const consoleShown = visibleConsoleLines(consoleLines).length;

  return `
  <div class="grid cols-4">
    <div class="stat stat--accent">
      <div class="stat__label">${icon("players")} Players online</div>
      <div class="stat__value">${online}<small>/ ${s.server.maxPlayers}</small></div>
      <div class="stat__foot">84 in game · 14 queued · ${s.derived.tracked} tracked</div>
      ${sparkline(s.activity.slice(-12), { width: 150, height: 30 })}
    </div>
    <div class="stat">
      <div class="stat__label">${icon("coins")} Coins in play</div>
      <div class="stat__value">${compact(coins)}</div>
      <div class="stat__foot">${compact(s.derived.banked)} banked · boost ×${s.economy.boost}</div>
      ${sparkline([12, 18, 15, 22, 26, 24, 30, 34, 31, 38, 42, 47], { width: 150, height: 30, color: "#f5b544" })}
    </div>
    <div class="stat">
      <div class="stat__label">${icon("events")} Active events</div>
      <div class="stat__value">${liveEvents.length}<small>${liveEvents.length === 1 ? "running" : "running"}</small></div>
      <div class="stat__foot">${liveEvents.length ? esc(liveEvents[0].name) : "No event live"} · ${s.events.length} scheduled</div>
    </div>
    <div class="stat">
      <div class="stat__label">${icon("cart")} Shop orders today</div>
      <div class="stat__value">${fmt(ordersToday)}</div>
      <div class="stat__foot">${fmt((s.orders ?? []).filter((order) => order.status === "queued").length)} queued · wipe ${countdown(s.server.wipeAt)}</div>
    </div>
  </div>

  <div class="grid split-3-2">
    <section class="card card--flush">
      <div style="padding:16px 16px 0" class="card-head">
        <div>
          <h3>Live server console</h3>
          <p>Simulated RCON feed · commands run against the dashboard's server state</p>
        </div>
        <div class="row" style="gap:6px"><a class="tag" href="#/account" title="Change timezone">${esc(timezoneLabel())}</a><span class="tag tag--green"><span class="dot dot--green"></span> connected</span></div>
      </div>
      <div class="console" style="margin:14px 16px 0">
        ${feedFilterMarkup(consoleLines)}
        <button class="console-jump" type="button" data-console-jump hidden>Jump to latest ↓</button>
        <div class="console__body" id="console-body">
          ${consoleLinesMarkup(consoleLines)}
        </div>
        <form class="console__input" id="console-form" autocomplete="off">
          <span class="prompt">rcon ›</span>
          <input name="command" spellcheck="false" aria-label="RCON command">
          <button class="btn btn--xs btn--ghost" type="submit">Run</button>
        </form>
      </div>
      <div class="row row--wrap" style="padding:12px 16px 16px;gap:6px">
        ${["playerlist", "server.save", "time", "say Wipe is in 9 days"]
          .map((c) => `<button class="btn btn--xs btn--ghost" data-cmd="${esc(c)}">${esc(c)}</button>`)
          .join("")}
        <span class="spacer"></span>
        <span class="hint">${s.console.length} lines buffered · <span data-feed-visible>${consoleShown}</span> shown</span>
      </div>
    </section>

    <div class="stack">
      <section class="card">
        <div class="card-head">
          <div><h3>Kill feed</h3><p>Live PvP · pushed to Discord when enabled</p></div>
          <span class="tag tag--red">REC</span>
        </div>
        <div class="feed">
          ${s.kills
            .slice(0, 6)
            .map(
              (k) => `<div class="feed-row">
                <div class="feed-row__main">
                  <strong>${esc(k.killer)}</strong> <span class="dim">→</span> ${esc(k.victim)}
                  ${k.headshot ? '<span class="hs">HS</span>' : ""}
                  <div class="feed-row__weapon">${esc(k.weapon)} · ${k.distance}m</div>
                </div>
                <span class="feed-row__time" data-copy="${esc(dateTime(k.ts))}" title="Copy timestamp">${timeAgo(k.ts)}</span>
              </div>`,
            )
            .join("")}
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <div><h3>Systems</h3><p>Toggle any system independently</p></div>
          <a class="btn btn--xs btn--ghost" href="#/settings">All</a>
        </div>
        ${featureToggle({ key: "economy", label: "Economy", on: s.features.economy })}
        ${featureToggle({ key: "store", label: "Store", on: s.features.store })}
        ${featureToggle({ key: "orp", label: "ORP", on: s.features.orp })}
        ${featureToggle({ key: "events", label: "Events", on: s.features.events })}
        ${featureToggle({ key: "killfeed", label: "Kill feed", on: s.features.killfeed })}
        ${featureToggle({ key: "bounties", label: "Bounties", on: s.features.bounties })}
      </section>
    </div>
  </div>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head">
        <div><h3>Top players</h3><p>Ranked by PvP kills this wipe</p></div>
        <a class="btn btn--xs btn--ghost" href="#/players">All players ${icon("arrow")}</a>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Player</th><th class="num">Kills</th><th class="num hide-sm">K/D</th><th class="num">Coins</th><th class="num hide-sm">Playtime</th></tr></thead>
          <tbody>
            ${top
              .map(
                (p, i) => `<tr>
                  <td class="mono dim">${i + 1}</td>
                  <td>
                    <div class="cell-player">
                      <div class="pfp${p.vip ? " pfp--vip" : ""}">${esc(p.gamertag.slice(0, 2).toUpperCase())}</div>
                      <div class="cell-player__text"><strong>${esc(p.gamertag)}</strong><span>${esc(p.team)}${p.online ? " · online" : ""}</span></div>
                    </div>
                  </td>
                  <td class="num">${fmt(p.kills)}</td>
                  <td class="num hide-sm">${(p.kills / Math.max(1, p.deaths)).toFixed(2)}</td>
                  <td class="num">${fmt(p.coins)}</td>
                  <td class="num dim hide-sm">${Math.floor(p.playtime / 60)}h</td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <div><h3>Player activity</h3><p>Average concurrent players · last 24h</p></div>
        <span class="tag tag--mono">${Math.max(...s.activity)} peak</span>
      </div>
      ${barChart(s.activity, { height: 128 })}
      <div class="row row--between tiny dim" style="margin-top:6px">
        <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>now</span>
      </div>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  bindFeedFilters(root);
  const body = root.querySelector("#console-body");
  const jump = root.querySelector("[data-console-jump]");
  if (body) {
    body.scrollTop = body.scrollHeight;
    body.addEventListener("scroll", () => {
      if (!jump) return;
      const away = body.scrollHeight - body.scrollTop - body.clientHeight;
      jump.hidden = away < 36;
    });
  }
  jump?.addEventListener("click", () => {
    if (!body) return;
    body.scrollTop = body.scrollHeight;
    jump.hidden = true;
  });

  root.querySelectorAll("[data-copy]").forEach((el) =>
    el.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(el.dataset.copy || "");
        toast("Copied.", "ok");
      } catch {
        toast("Could not copy.", "error");
      }
    }),
  );

  root.querySelector("#console-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = e.target.elements.command;
    const command = input.value.trim();
    if (!command) return;
    input.value = "";
    ctx.action("console", { command });
  });

  root.querySelectorAll("[data-cmd]").forEach((btn) =>
    btn.addEventListener("click", () => ctx.action("console", { command: btn.dataset.cmd })),
  );

  bindFeatureToggles(root, ctx);
}
