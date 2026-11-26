import { esc, icon, clock, toast } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

// Live console: every console and chat line KOBAbot hears from your game servers, filterable by type,
// with a command box that sends one console command to one server and shows its reply.

export const title = "Live console";
export const subtitle = "Console and chat from your game servers, live";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const TYPE_LABELS = { chat: "Chat", team: "Team", kill: "Kill", event: "Event", join: "Join", leave: "Leave", server: "Server", command: "Commands", other: "Other" };
const POLL_MS = 2000;
const MAX_LINES = 600;

function notLinked() {
  return `<section class="card"><div class="card-head"><div><h3>Connect your Discord first</h3><p>The live console comes from KOBAbot's connection to your game servers.</p></div></div><p class="hint">Link KOBAbot in <a href="#/owner">Bot setup</a>, then add a game server in <a href="#/servers">Server settings</a>.</p></section>`;
}

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">The live console is part of the Business dashboard.</p></section>`;
  if (!ctx.session?.guildId) return notLinked();
  return `<section class="card live" data-live>
    <div class="live__bar">
      <label class="live__server"><span class="sr-only">Game server</span><select data-live-server><option value="all">All servers</option></select></label>
      <div class="live__chips" role="group" aria-label="Show these line types">${Object.entries(TYPE_LABELS)
        .map(([type, label]) => `<button type="button" class="live-chip live-chip--${type} is-on" data-type="${type}" aria-pressed="true">${label}</button>`)
        .join("")}</div>
      <div class="live__tools">
        <button class="btn btn--ghost btn--xs" type="button" data-live-pause aria-pressed="false">Pause</button>
        <button class="btn btn--ghost btn--xs" type="button" data-live-clear>Clear</button>
      </div>
    </div>
    <div class="live__log" data-live-log role="log" aria-live="polite" aria-label="Live console"><p class="live__empty">Waiting for console lines…</p></div>
    <form class="live__cmd" data-live-cmd autocomplete="off">
      <span class="live__prompt" aria-hidden="true">${icon("terminal")}</span>
      <label class="sr-only" for="live-command">Console command</label>
      <input id="live-command" name="command" maxlength="400" placeholder="Console command, e.g. say Wipe in 1 hour" spellcheck="false" enterkeyhint="send">
      <button class="btn btn--primary btn--sm" type="submit">Send</button>
    </form>
    <p class="hint live__note">Commands go to the server picked above, one at a time, and are written to the <a href="#/audit">audit log</a>. IP addresses are hidden in the feed.</p>
  </section>`;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-live]");
  if (!page) return;
  const guild = encodeURIComponent(ctx.session.guildId);
  const log = page.querySelector("[data-live-log]");
  const serverSelect = page.querySelector("[data-live-server]");
  const form = page.querySelector("[data-live-cmd]");
  const pauseButton = page.querySelector("[data-live-pause]");
  const hidden = new Set();
  let since = 0;
  let paused = false;
  let timer = null;
  let busy = false;
  let serversLoaded = false;
  let names = {};

  const atBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const lineHtml = (entry) =>
    `<div class="live-line live-line--${esc(entry.type)}" data-type="${esc(entry.type)}"${hidden.has(entry.type) ? " hidden" : ""}>
      <time>${esc(clock(entry.at))}</time><span class="live-line__type">${esc(TYPE_LABELS[entry.type] ?? entry.type)}</span>${serverSelect.value === "all" && names[entry.serverId] ? `<span class="live-line__server">${esc(names[entry.serverId])}</span>` : ""}<span class="live-line__text">${esc(entry.text)}</span>
    </div>`;

  const poll = async () => {
    if (busy || !document.body.contains(page)) return;
    busy = true;
    try {
      const params = new URLSearchParams({ since: String(since), server: serverSelect.value });
      const res = await bridgeGet(`guilds/${guild}/live?${params}`);
      if (!res.ok) {
        log.innerHTML = `<p class="live__empty">${esc(res.error || "KOBAbot did not answer. Check that it is online.")}</p>`;
        return;
      }
      if (!serversLoaded) {
        serversLoaded = true;
        names = Object.fromEntries(res.servers.map((server) => [server.id, server.label]));
        serverSelect.insertAdjacentHTML("beforeend", res.servers.map((server) => `<option value="${esc(server.id)}">${esc(server.label)}${server.connected ? "" : " (offline)"}</option>`).join(""));
        if (!res.servers.length) log.innerHTML = `<p class="live__empty">No game servers yet. Add one in <a href="#/servers">Server settings</a>.</p>`;
        else if (!res.servers.some((server) => server.connected)) log.innerHTML = `<p class="live__empty">None of your game servers is connected right now. Lines appear here as soon as KOBAbot connects.</p>`;
      }
      if (res.entries.length && !paused) {
        const stick = atBottom();
        log.querySelector(".live__empty")?.remove();
        log.insertAdjacentHTML("beforeend", res.entries.map(lineHtml).join(""));
        while (log.children.length > MAX_LINES) log.firstElementChild.remove();
        if (stick) log.scrollTop = log.scrollHeight;
      }
      if (!paused) since = Math.max(since, res.lastId ?? 0);
    } finally {
      busy = false;
    }
  };

  const restart = () => {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!document.body.contains(page)) return clearInterval(timer);
      poll();
    }, POLL_MS);
  };

  page.querySelector(".live__chips").addEventListener("click", (event) => {
    const chip = event.target.closest("[data-type]");
    if (!chip) return;
    const type = chip.dataset.type;
    const on = hidden.has(type);
    if (on) hidden.delete(type);
    else hidden.add(type);
    chip.classList.toggle("is-on", on);
    chip.setAttribute("aria-pressed", String(on));
    log.querySelectorAll(`.live-line[data-type="${CSS.escape(type)}"]`).forEach((line) => (line.hidden = !on));
  });
  serverSelect.addEventListener("change", () => {
    since = 0;
    log.innerHTML = `<p class="live__empty">Loading…</p>`;
    poll();
  });
  pauseButton.addEventListener("click", () => {
    paused = !paused;
    pauseButton.textContent = paused ? "Resume" : "Pause";
    pauseButton.setAttribute("aria-pressed", String(paused));
    if (!paused) poll();
  });
  page.querySelector("[data-live-clear]").addEventListener("click", () => {
    log.innerHTML = `<p class="live__empty">Cleared. New lines appear here.</p>`;
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = form.querySelector("input");
    const command = input.value.trim();
    if (!command) return;
    if (serverSelect.value === "all") {
      toast("Pick one game server above to send a command.", "error");
      serverSelect.focus();
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/live/command`, "POST", { serverId: serverSelect.value, command });
    button.disabled = false;
    if (!res.ok) return toast(res.error || "The command could not be sent.", "error");
    input.value = "";
    if (!res.answered) toast("Sent. The server gave no reply.", "info");
    poll();
  });

  poll();
  restart();
}
