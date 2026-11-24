import { esc, fmt, icon, openModal, confirmDialog, timeAgo, countdown } from "../ui.js";

export const title = "Events";
export const subtitle = "Automated CTZ, TDM, KOTR and custom events with prize payouts";

const MODES = { CTZ: "Capture the Zone", TDM: "Team Deathmatch", KOTR: "King of the Ring", CARGO: "Crazy Cargo", CUSTOM: "Custom" };
const STATE_TAG = { live: "tag--green", scheduled: "tag--blue", idle: "tag" };

function eventCard(ev, isOwner) {
  const progress = ev.rounds ? Math.round((ev.round / ev.rounds) * 100) : 0;
  return `<section class="card">
    <div class="card-head">
      <div>
        <div class="row" style="gap:6px">
          <span class="tag tag--accent-text">${esc(ev.mode)}</span>
          <span class="tag ${STATE_TAG[ev.state] ?? "tag"}">${ev.state.toUpperCase()}</span>
        </div>
        <h3 style="margin-top:8px;font-size:15px">${esc(ev.name)}</h3>
        <p class="hint">${ev.state === "scheduled" ? `Starts ${timeAgo(ev.startsAt).replace(" ago", "")} · ${new Date(ev.startsAt).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : `${ev.players}/${ev.maxPlayers} players · ${ev.round}/${ev.rounds} rounds`}</p>
      </div>
      <div class="right">
        <div class="price">${fmt(ev.prize)}</div>
        <span class="hint">coin prize</span>
      </div>
    </div>
    <div class="bar"><i style="width:${progress}%"></i></div>
    <div class="row row--between" style="margin-top:12px">
      <span class="hint">${ev.state === "live" ? "Prize auto-paid to winners + top performers" : "Prize pool reserved on start"}</span>
      ${isOwner ? `<div class="row" style="gap:6px">
        ${
          ev.state === "live"
            ? `<button class="btn btn--xs btn--danger" data-stop="${ev.id}">${icon("stop")} Stop</button>`
            : `<button class="btn btn--xs btn--primary" data-start="${ev.id}">${icon("play")} Start</button>`
        }
        <button class="btn btn--xs btn--ghost" data-del="${ev.id}">Delete</button>
      </div>` : `<span class="hint">Join in game with the event emote</span>`}
    </div>
  </section>`;
}

export function render(state, ctx) {
  const isOwner = ctx?.session?.role === "owner";
  const live = state.events.filter((e) => e.state === "live");
  const scheduled = [...state.events.filter((e) => e.state === "scheduled")].sort((a, b) => a.startsAt - b.startsAt);
  const nextEvent = scheduled[0];
  const competing = live.reduce((n, e) => n + e.players, 0);
  const prizePool = state.events.reduce((n, e) => n + e.prize, 0);
  return `
  <div class="grid cols-4">
    <div class="stat stat--accent">
      <div class="stat__label">${icon("events")} Live now</div>
      <div class="stat__value">${live.length}</div>
      <div class="stat__foot">${live.length ? esc(live[0].name) : "no event running"}</div>
    </div>
    <div class="stat">
      <div class="stat__label">Next scheduled</div>
      <div class="stat__value">${nextEvent ? countdown(nextEvent.startsAt) : "—"}</div>
      <div class="stat__foot">${nextEvent ? esc(nextEvent.name) : "nothing queued"}</div>
    </div>
    <div class="stat">
      <div class="stat__label">Players competing</div>
      <div class="stat__value">${competing}</div>
      <div class="stat__foot">across ${live.length} live event${live.length === 1 ? "" : "s"}</div>
    </div>
    <div class="stat">
      <div class="stat__label">Prize pool</div>
      <div class="stat__value">${fmt(prizePool)}</div>
      <div class="stat__foot">coins reserved · ${state.events.length} events</div>
    </div>
  </div>

  <div class="row row--between">
    <div><h2 style="margin:0;font-size:15px">Event roster</h2><p class="hint">Start, stop or delete an event. Round updates post to Discord.</p></div>
    ${isOwner ? `<button class="btn btn--primary btn--sm" id="event-new">${icon("plus")} Schedule event</button>` : `<span class="hint">Events are free to join · prizes pay automatically</span>`}
  </div>

  <div class="grid cols-2">
    ${state.events.map((event) => eventCard(event, isOwner)).join("")}
  </div>

  <div class="grid cols-3">
    <section class="card">
      <div class="card-head"><div><h3>CTZ</h3><p>Capture the Zone</p></div></div>
      <p class="hint">Emote-based zone capture, team scoring and automatic rounds. Players join by emoting; no chat commands.</p>
    </section>
    <section class="card">
      <div class="card-head"><div><h3>TDM</h3><p>Team Deathmatch</p></div></div>
      <p class="hint">Team-vs-team kills with life counts, team autobalance and automatic prize split for the winning side.</p>
    </section>
    <section class="card">
      <div class="card-head"><div><h3>KOTR / Cargo</h3><p>King of the Ring · Crazy Cargo</p></div></div>
      <p class="hint">Timed hill holds or cargo drops with escalating prizes. Round results post as Discord embeds.</p>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  root.querySelector("#event-new")?.addEventListener("click", () => {
    openModal({
      title: "Schedule event",
      subtitle: "Runs automatically at the chosen time",
      body: `
        <div class="field"><label>Event name</label><input type="text" id="ev-name"></div>
        <div class="grid cols-2">
          <div class="field"><label>Mode</label><select id="ev-mode">${Object.keys(MODES).map((m) => `<option value="${m}">${m} · ${MODES[m]}</option>`).join("")}</select></div>
          <div class="field"><label>Max players</label><input type="number" id="ev-max" value="20" min="2" max="60"></div>
        </div>
        <div class="grid cols-3">
          <div class="field"><label>Rounds</label><input type="number" id="ev-rounds" value="3" min="1" max="10"></div>
          <div class="field"><label>Prize (coins)</label><input type="number" id="ev-prize" value="5000" step="500" min="0"></div>
          <div class="field"><label>Starts in (min)</label><input type="number" id="ev-in" value="60" min="1"></div>
        </div>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button><button class="btn btn--primary" data-ok type="button">Schedule</button>`,
      onMount(modal, close) {
        modal.querySelector("[data-cancel]").addEventListener("click", close);
        modal.querySelector("[data-ok]").addEventListener("click", async () => {
          const name = modal.querySelector("#ev-name").value.trim();
          if (!name) return;
          const res = await ctx.action("eventCreate", {
            name,
            mode: modal.querySelector("#ev-mode").value,
            maxPlayers: Number(modal.querySelector("#ev-max").value),
            rounds: Number(modal.querySelector("#ev-rounds").value),
            prize: Number(modal.querySelector("#ev-prize").value),
            inMinutes: Number(modal.querySelector("#ev-in").value),
          });
          if (res.ok) close();
        });
      },
    });
  });

  root.querySelectorAll("[data-start]").forEach((btn) => btn.addEventListener("click", () => ctx.action("eventStart", { eventId: btn.dataset.start })));
  root.querySelectorAll("[data-stop]").forEach((btn) => btn.addEventListener("click", () => ctx.action("eventStop", { eventId: btn.dataset.stop })));
  root.querySelectorAll("[data-del]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const ev = ctx.state.events.find((e) => e.id === btn.dataset.del);
      if (!ev) return;
      const yes = await confirmDialog({ title: `Delete ${ev.name}?`, message: "The prize pool is released and the event is removed.", confirmLabel: "Delete", danger: true });
      if (yes) ctx.action("eventDelete", { eventId: ev.id });
    }),
  );
}
