import { esc, icon, toast, timeAgo, dateTime } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

// Schedules & skip night: timed in-game messages, Discord posts and console command groups, plus the skip-night vote.

export const title = "Schedules & skip night";
export const subtitle = "Timed messages, command groups and the night vote";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const KINDS = { say: "In-game message", command: "Command group", broadcast: "Discord post" };

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">Schedules are set up from the Business dashboard.</p></section>`;
  if (!ctx.session?.guildId) return `<section class="card"><p class="hint">Link KOBAbot in <a href="#/owner">Bot setup</a> first.</p></section>`;
  return `<div class="auto" data-auto>
    <div data-auto-status></div>
    <section class="card">
      <div class="card-head"><div><h3>Scheduled tasks</h3><p>In-game messages and Discord posts on a timer, and console command groups you run on a timer or with one button.</p></div>
        <button class="btn btn--primary btn--sm" type="button" data-new>${icon("plus")} New task</button></div>
      <div class="auto__editor" data-editor hidden></div>
      <div class="auto__list" data-list><div class="card sk" style="height:80px"></div></div>
    </section>
    <form class="card auto__night" data-night novalidate>
      <div class="card-head"><div><h3>Skip night</h3><p>Players type the vote word (or the quick-chat phrase) in game. When enough of the players online vote, KOBAbot moves the clock forward and says so in chat.</p></div>
        <label class="switch"><input type="checkbox" name="enabled" aria-label="Skip night on or off"><span></span></label></div>
      <div class="auto__grid">
        <div class="field"><label for="sn-trigger">Vote word</label><input id="sn-trigger" name="trigger" maxlength="40" spellcheck="false"></div>
        <div class="field"><label for="sn-quick">Or quick-chat phrase</label><input id="sn-quick" name="quickChat" maxlength="80" spellcheck="false" placeholder="d11_quick_chat_…"></div>
        <div class="field"><label for="sn-pct">Votes needed (% of players online)</label><input id="sn-pct" name="percent" type="number" min="1" max="100"></div>
        <div class="field"><label for="sn-min">At least this many votes</label><input id="sn-min" name="minVotes" type="number" min="1" max="50"></div>
        <div class="field"><label for="sn-hours">Hours to skip</label><input id="sn-hours" name="hours" type="number" min="1" max="23"></div>
        <div class="field"><label for="sn-window">Votes count for (minutes)</label><input id="sn-window" name="voteWindowMinutes" type="number" min="1" max="30"></div>
        <div class="field"><label for="sn-cd">Cooldown after a skip (minutes)</label><input id="sn-cd" name="cooldownMinutes" type="number" min="0" max="720"></div>
      </div>
      <p class="hint">KOBAbot uses <span class="mono">env.addtime</span> to move the clock forward. The game server does not tell KOBAbot whether it is night, so set the hours to fit your day and night lengths.</p>
      <div class="auto__foot"><button class="btn btn--primary" type="submit">Save skip night</button></div>
    </form>
  </div>`;
}

function editor(task, servers, channels) {
  const t = task ?? { kind: "say", everyMinutes: 30, serverId: "all", enabled: true, manual: false, commands: [], message: "" };
  const serverOptions = `<option value="all"${t.serverId === "all" || !t.serverId ? " selected" : ""}>All servers</option>${servers.map((s) => `<option value="${esc(s.id)}"${t.serverId === s.id ? " selected" : ""}>${esc(s.label)}</option>`).join("")}`;
  return `<form class="auto-edit" data-edit="${esc(t.id ?? "")}" novalidate>
    <div class="auto__grid">
      <div class="field"><label for="ae-name">Name</label><input id="ae-name" name="name" maxlength="60" value="${esc(t.name ?? "")}" placeholder="Wipe reminder"></div>
      <div class="field"><label for="ae-kind">What it does</label><select id="ae-kind" name="kind">${Object.entries(KINDS).map(([value, label]) => `<option value="${value}"${t.kind === value ? " selected" : ""}>${label}</option>`).join("")}</select></div>
      <div class="field" data-show="say command"><label for="ae-server">Game server</label><select id="ae-server" name="serverId">${serverOptions}</select></div>
      <div class="field" data-show="broadcast"><label for="ae-channel">Discord channel</label><select id="ae-channel" name="channelId"><option value="">Choose a channel</option>${channels.map((c) => `<option value="${esc(c.id)}"${t.channelId === c.id ? " selected" : ""}>#${esc(c.name)}</option>`).join("")}</select></div>
      <div class="field" data-hide-manual><label for="ae-every">Every (minutes)</label><input id="ae-every" name="everyMinutes" type="number" min="1" max="10080" value="${esc(t.everyMinutes ?? 30)}"></div>
      <label class="toggle-row auto__toggle" data-show="command"><span class="toggle-row__text"><strong>Run only when I press Run now</strong><span>A command group with no timer</span></span><span class="switch"><input type="checkbox" name="manual" ${t.manual ? "checked" : ""}><span></span></span></label>
    </div>
    <div class="field" data-show="say broadcast"><label for="ae-message">Message</label><textarea id="ae-message" name="message" rows="2" maxlength="2000">${esc(t.message ?? "")}</textarea></div>
    <div class="field" data-show="command"><label for="ae-commands">Console commands, one per line</label><textarea id="ae-commands" name="commands" rows="4" class="mono" spellcheck="false" placeholder="say Event starting in 5 minutes&#10;events.remainingtime">${esc((t.commands ?? []).join("\n"))}</textarea></div>
    <div class="auto__foot"><button class="btn btn--ghost btn--sm" type="button" data-cancel>Cancel</button><button class="btn btn--primary btn--sm" type="submit">Save task</button></div>
  </form>`;
}

function row(task) {
  const when = task.manual ? "Run now only" : `Every ${task.everyMinutes} min`;
  const next = task.nextRunAt ? `next ${dateTime(task.nextRunAt)}` : task.manual ? "" : "paused";
  return `<article class="auto-row${task.enabled || task.manual ? "" : " is-off"}" data-task="${esc(task.id)}">
    <div class="auto-row__main">
      <div class="auto-row__title"><span class="tag">${esc(KINDS[task.kind] ?? task.kind)}</span><strong>${esc(task.name)}</strong></div>
      <p class="auto-row__body">${esc(task.kind === "command" ? task.commands.join(" · ") : task.message)}</p>
      <span class="hint">${esc(when)}${task.kind !== "broadcast" ? ` · ${esc(task.server)}` : ""}${next ? ` · ${esc(next)}` : ""}${task.lastRunAt ? ` · last ran ${esc(timeAgo(task.lastRunAt))}` : ""}</span>
    </div>
    <div class="auto-row__actions">
      ${task.manual ? "" : `<label class="switch" title="On or off"><input type="checkbox" data-toggle ${task.enabled ? "checked" : ""} aria-label="${esc(task.name)} on or off"><span></span></label>`}
      <button class="btn btn--ghost btn--xs" type="button" data-run>Run now</button>
      <button class="btn btn--ghost btn--xs" type="button" data-editbtn>Edit</button>
      <button class="btn btn--ghost btn--xs srv-danger" type="button" data-delete>Delete</button>
    </div>
  </article>`;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-auto]");
  if (!page) return;
  const guild = encodeURIComponent(ctx.session.guildId);
  const list = page.querySelector("[data-list]");
  const editorEl = page.querySelector("[data-editor]");
  const night = page.querySelector("[data-night]");
  let tasks = [];
  let servers = [];
  let channels = [];

  const renderList = () => {
    list.innerHTML = tasks.length ? tasks.map(row).join("") : `<div class="empty">No scheduled tasks yet. Press New task to add one.</div>`;
  };
  const apply = (res) => {
    tasks = res.tasks ?? tasks;
    servers = res.servers ?? servers;
    renderList();
  };
  const syncKind = (form) => {
    const kind = form.elements.kind.value;
    const manual = kind === "command" && form.elements.manual.checked;
    form.querySelectorAll("[data-show]").forEach((el) => (el.hidden = !el.dataset.show.split(" ").includes(kind)));
    form.querySelector("[data-hide-manual]").hidden = manual;
  };
  const openEditor = (task = null) => {
    editorEl.innerHTML = editor(task, servers, channels);
    editorEl.hidden = false;
    const form = editorEl.querySelector("form");
    syncKind(form);
    form.addEventListener("change", () => syncKind(form));
    form.elements.name.focus();
  };

  const load = async () => {
    const [res, chans, sn] = await Promise.all([bridgeGet(`guilds/${guild}/schedules`), bridgeGet(`guilds/${guild}/channels`), bridgeGet(`guilds/${guild}/skip-night`)]);
    if (!res.ok) {
      list.innerHTML = "";
      page.querySelector("[data-auto-status]").innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>KOBAbot did not answer</strong><p class="hint" style="margin-top:4px">${esc(res.error || "Check that it is online.")}</p></div></div>`;
      return;
    }
    channels = Array.isArray(chans.channels) ? chans.channels : [];
    apply(res);
    if (sn.ok) for (const [name, value] of Object.entries(sn.settings)) {
      const input = night.elements[name];
      if (input) input.type === "checkbox" ? (input.checked = Boolean(value)) : (input.value = value ?? "");
    }
  };

  page.querySelector("[data-new]").addEventListener("click", () => openEditor());
  editorEl.addEventListener("click", (event) => {
    if (event.target.closest("[data-cancel]")) {
      editorEl.hidden = true;
      editorEl.innerHTML = "";
    }
  });
  editorEl.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const kind = form.elements.kind.value;
    const body = {
      id: form.dataset.edit || undefined,
      name: form.elements.name.value,
      kind,
      serverId: form.elements.serverId.value,
      channelId: form.elements.channelId.value,
      everyMinutes: Number(form.elements.everyMinutes.value),
      manual: kind === "command" && form.elements.manual.checked,
      message: form.elements.message.value,
      commands: form.elements.commands.value,
      enabled: true,
    };
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/schedules`, "POST", body);
    button.disabled = false;
    if (!res.ok) return toast(res.error || "The task could not be saved.", "error");
    editorEl.hidden = true;
    editorEl.innerHTML = "";
    apply(res);
    toast(res.message || "Saved.");
  });
  list.addEventListener("click", async (event) => {
    const card = event.target.closest("[data-task]");
    const task = card && tasks.find((entry) => entry.id === card.dataset.task);
    if (!task) return;
    const id = encodeURIComponent(task.id);
    if (event.target.closest("[data-editbtn]")) return openEditor(task);
    const button = event.target.closest("[data-run], [data-delete]");
    if (!button) return;
    if (button.matches("[data-delete]") && !confirm(`Delete "${task.name}"?`)) return;
    button.disabled = true;
    const res = button.matches("[data-run]")
      ? await bridgeSend(`guilds/${guild}/schedules/${id}`, "POST", { action: "run" })
      : await bridgeSend(`guilds/${guild}/schedules/${id}`, "DELETE", {});
    button.disabled = false;
    if (!res.ok) return toast(res.error || "That did not work.", "error");
    apply(res);
    toast(res.message || "Done.");
  });
  list.addEventListener("change", async (event) => {
    const toggle = event.target.closest("[data-toggle]");
    if (!toggle) return;
    const card = toggle.closest("[data-task]");
    toggle.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/schedules/${encodeURIComponent(card.dataset.task)}`, "POST", { action: "toggle", enabled: toggle.checked });
    toggle.disabled = false;
    if (!res.ok) {
      toggle.checked = !toggle.checked;
      return toast(res.error || "That did not work.", "error");
    }
    apply(res);
  });
  night.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = {};
    for (const input of night.elements) if (input.name) body[input.name] = input.type === "checkbox" ? input.checked : input.type === "number" ? Number(input.value) : input.value.trim();
    const button = night.querySelector('[type="submit"]');
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/skip-night`, "PUT", body);
    button.disabled = false;
    toast(res.ok ? res.message || "Saved." : res.error || "Skip night could not be saved.", res.ok ? "ok" : "error");
  });

  load();
}
