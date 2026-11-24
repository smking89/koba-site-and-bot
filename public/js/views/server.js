import { esc, fmt, icon, toast, timeAgo, confirmDialog } from "../ui.js";
import { bindFeedFilters, consoleLinesMarkup, feedFilterMarkup, visibleConsoleLines } from "../feed.js";

export const title = "Server management";
export function subtitle(state) {
  return state ? `${state.server.name} · ${state.server.map} · direct RCON controls` : "Direct server controls";
}

const QUICK = [
  ["call_heli", "Patrol Helicopter", "bolt", "var(--amber)"],
  ["call_chinook", "Chinook", "events", "var(--amber)"],
  ["call_airdrop", "Airdrop", "gift", "var(--blue)"],
  ["call_cargoship", "Cargoship", "store", "var(--blue)"],
  ["delete_crates", "Code-locked crates", "lock", "var(--violet)"],
  ["reset_monuments", "Monuments + scientists", "refresh", "var(--green)"],
  ["puzzle_reset", "Puzzle reset", "refresh", "var(--violet)"],
  ["kill_scientists", "Kill scientists", "fire", "var(--red)"],
  ["kill_animals", "Kill animals", "fire", "var(--green)"],
  ["delete_cars", "Delete cars", "trash", "var(--red)"],
  ["delete_motorbikes", "Delete motorbikes", "trash", "var(--red)"],
  ["delete_pedalcars", "Delete pedal cars", "trash", "var(--red)"],
  ["kill_junkpiles", "Kill junkpiles", "trash", "var(--amber)"],
  ["purge_entities", "Purge entities", "trash", "var(--red)"],
];

const MOD_NUMBERS = [
  ["cargoLimit", "Cargo plane limit", "max simultaneous planes", 0, 20],
  ["bradleyRespawn", "Bradley respawn", "minutes between APCs", 0, 240],
  ["codeLock", "Code lock countdown", "seconds to hack a crate", 0, 3600],
  ["turretRadius", "Turret radius", "auto-turret interference zone", 0, 120],
  ["turretLimit", "Turret limit", "max turrets per interference zone", 0, 60],
  ["maxSleepingBags", "Sleeping bags", "max bags per player", 0, 50],
];

const GATHER = [
  ["gatherScale", "Gather scale", "nodes and trees", 0.1, 10],
  ["smeltScale", "Smelt scale", "smelting and cooking", 0.1, 10],
  ["yieldScale", "Yield scale", "furnace output", 0.1, 10],
  ["toolScale", "Tool multiplier", "hatchet, pickaxe and chainsaw", 0.1, 10],
  ["otherScale", "Other modifiers", "low grade, refinery, charcoal, quarry", 0.1, 10],
  ["farmTick", "Plant tick scale", "crop growth", 0.1, 10],
  ["ceilingLight", "Ceiling light range", "planter light radius", 0.1, 10],
  ["sprinklerRadius", "Sprinkler radius", "irrigation coverage", 0.1, 10],
  ["decayScale", "Decay scale", "item and corpse despawn", 0, 10],
];

const np = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const t = (value) => String(value ?? "");

export function render(state) {
  const s = state.server;
  const m = s.modifiers ?? {};
  const online = state.derived.online;
  const broadcasts = s.broadcasts ?? [];
  const schedules = s.schedules ?? [];
  const groups = s.commandGroups ?? [];
  const banned = s.bannedItems ?? [];
  const statusOn = s.status === "online";
  const consoleLines = state.console.slice(-44);
  const consoleShown = visibleConsoleLines(consoleLines).length;

  return `
  <div class="grid cols-4">
    <div class="stat ${statusOn ? "stat--accent" : ""}">
      <div class="stat__label">${icon("server")} Server state</div>
      <div class="stat__value" style="font-size:19px">${statusOn ? "Online" : "Offline"}</div>
      <div class="stat__foot">${statusOn ? "RCON connected" : "players disconnected"} · tick ${fmt(s.tick)}</div>
    </div>
    <div class="stat">
      <div class="stat__label">${icon("players")} Population</div>
      <div class="stat__value">${online}<small>/ ${s.maxPlayers}</small></div>
      <div class="stat__foot">${state.derived.tracked} tracked accounts</div>
    </div>
    <div class="stat">
      <div class="stat__label">${icon("clock")} World time</div>
      <div class="stat__value">${String(np(s.time, 12)).padStart(2, "0")}:00</div>
      <div class="stat__foot">${esc(s.weather ?? "Clear")} · ${s.skipNight ? "night skipped" : "normal cycle"}</div>
    </div>
    <div class="stat">
      <div class="stat__label">${icon("broadcast")} Automation</div>
      <div class="stat__value">${schedules.filter((task) => task.enabled).length}</div>
      <div class="stat__foot">active schedules · ${groups.length} command groups</div>
    </div>
  </div>

  <section class="card">
    <div class="card-head">
      <div><h3>Server controls</h3><p>Save, restart or stop the server without leaving the dashboard</p></div>
      <span class="tag ${statusOn ? "tag--green" : "tag--red"}">${statusOn ? "ONLINE" : "OFFLINE"}</span>
    </div>
    <div class="row row--wrap" style="gap:8px">
      <button class="btn btn--sm btn--primary" type="button" data-power="save">${icon("check")} Save world</button>
      <button class="btn btn--sm" type="button" data-power="restart" ${statusOn ? "" : "disabled"}>${icon("refresh")} Restart</button>
      ${statusOn
        ? `<button class="btn btn--sm btn--danger" type="button" data-power="stop">${icon("stop")} Stop server</button>`
        : `<button class="btn btn--sm btn--primary" type="button" data-power="start">${icon("play")} Start server</button>`}
      <span class="spacer"></span>
      <span class="hint">Started ${timeAgo(s.uptimeStart)} · last wipe ${timeAgo(s.wipedAt)}</span>
    </div>
    <div class="divider" style="margin:14px 0"></div>
    <div class="row row--wrap" style="gap:14px">
      <div class="field" style="flex:1 1 360px">
        <label>World time · <span class="mono" id="time-readout">${String(np(s.time, 12)).padStart(2, "0")}:00</span></label>
        <input type="range" id="world-time" min="0" max="23" step="1" value="${np(s.time, 12)}" style="padding:0">
        <div class="row row--between tiny dim" style="margin-top:2px"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
      </div>
      <div class="field" style="width:150px">
        <label>Weather</label>
        <select data-modifier="weather">
          ${["Clear", "Fog", "Rain", "Storm"].map((weather) => `<option value="${weather}" ${t(s.weather) === weather ? "selected" : ""}>${weather}</option>`).join("")}
        </select>
      </div>
      <div class="field" style="justify-content:flex-end">
        <label>&nbsp;</label>
        <button class="btn btn--sm btn--primary" type="button" data-set-time>${icon("clock")} Set world time</button>
      </div>
      <div class="field" style="justify-content:flex-end;min-width:130px">
        <label>Skip night</label>
        <label class="switch"><input type="checkbox" data-modifier="skipNight" ${s.skipNight ? "checked" : ""} aria-label="Skip night"><span></span></label>
      </div>
      <div class="field" style="justify-content:flex-end;min-width:150px">
        <label>Auto skip night</label>
        <label class="switch"><input type="checkbox" data-modifier="autoSkipNight" ${s.autoSkipNight ? "checked" : ""} aria-label="Auto skip night"><span></span></label>
      </div>
    </div>
  </section>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head">
        <div><h3>Quick actions</h3><p>One-click RCON actions available on the live server</p></div>
        <span class="tag">${QUICK.length} actions</span>
      </div>
      <div class="quick-grid">
        ${QUICK.map(
          ([id, label, ico, color]) => `<button class="quick-action" type="button" data-quick="${id}">
            <span class="quick-action__icon" style="color:${color}">${icon(ico)}</span>
            <span>${esc(label)}</span>
          </button>`,
        ).join("")}
      </div>
      <div class="note note--warn" style="margin-top:12px">${icon("bolt")} <span>These controls call the same RCON commands as the console. This build is still a simulated source, so actions are recorded in the console and audit log until a live Nitrado/GPortal socket is connected.</span></div>
    </section>

    <section class="card card--flush">
      <div class="card-head" style="padding:16px 16px 0">
        <div><h3>Live RCON console</h3><p>Direct command input and output</p></div>
        <span class="tag tag--green"><span class="dot dot--green"></span> connected</span>
      </div>
      <div class="console" style="margin:12px 16px 0">
        ${feedFilterMarkup(consoleLines)}
        <div class="console__body" id="console-body">
          ${consoleLinesMarkup(consoleLines)}
        </div>
        <form class="console__input" id="console-form" autocomplete="off">
          <span class="prompt">rcon ›</span>
          <input name="command" spellcheck="false" aria-label="RCON command" placeholder="say Wipe is in 24 hours">
          <button class="btn btn--xs btn--ghost" type="submit">Run</button>
        </form>
      </div>
      <div class="row row--wrap" style="padding:10px 16px 14px;gap:5px">
        ${["playerlist", "server.save", "server.info", "time", "help"].map((command) => `<button class="btn btn--xs btn--ghost" data-command="${command}">${command}</button>`).join("")}
        <span class="spacer"></span>
        <span class="hint"><span data-feed-visible>${consoleShown}</span> shown</span>
      </div>
    </section>
  </div>

  <div class="grid cols-2">
    <section class="card">
      <div class="card-head"><div><h3>World rules</h3><p>Host-level PvP and entity controls</p></div></div>
      <div class="stack">
        <div class="field">
          <label>Player vs player</label>
          <div class="segmented">
            ${[["disabled", "Disabled"], ["pve", "PvE mode"], ["pvp", "PvP mode"]].map(([value, label]) => `<button class="${t(m.pvp) === value ? "is-active" : ""}" type="button" data-enum="pvp" data-value="${value}">${label}</button>`).join("")}
          </div>
        </div>
        <div class="field">
          <label>Player vs building</label>
          <div class="segmented">
            ${[["disabled", "Disabled"], ["noBaseDmg", "No base dmg"], ["fullBaseDmg", "Full base dmg"]].map(([value, label]) => `<button class="${t(m.pvpBuildings) === value ? "is-active" : ""}" type="button" data-enum="pvpBuildings" data-value="${value}">${label}</button>`).join("")}
          </div>
        </div>
        <div class="toggle-row"><div class="toggle-row__text"><strong>Demolish hammer</strong><span>Allow players to instantly demolish their own builds</span></div><label class="switch"><input type="checkbox" data-modifier="demolishHammer" ${m.demolishHammer ? "checked" : ""}><span></span></label></div>
        <div class="toggle-row"><div class="toggle-row__text"><strong>Sleeping bag reuse</strong><span>Reuse a bag after respawning instead of destroying it</span></div><label class="switch"><input type="checkbox" data-modifier="sleepBagReuse" ${m.sleepBagReuse ? "checked" : ""}><span></span></label></div>
      </div>
      <div class="divider" style="margin:14px 0"></div>
      <div class="grid cols-2">
        ${MOD_NUMBERS.map(
          ([key, label, hint, min, max]) => `<div class="field">
            <label>${label}</label>
            <input type="number" min="${min}" max="${max}" value="${np(m[key])}" data-modifier="${key}">
            <span class="hint">${hint}</span>
          </div>`,
        ).join("")}
      </div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Gathering & decay</h3><p>Multipliers apply to the next resource action</p></div><span class="tag">Server modifiers</span></div>
      <div class="grid cols-2">
        ${GATHER.map(
          ([key, label, hint, min, max]) => `<div class="field">
            <label>${label}</label>
            <input type="number" min="${min}" max="${max}" step="0.1" value="${np(m[key], 1)}" data-modifier="${key}">
            <span class="hint">${hint} · current ${np(m[key], 1)}x</span>
          </div>`,
        ).join("")}
      </div>
      <div class="note note--warn" style="margin-top:12px">${icon("bolt")} <span>Changing a PvP or building rule enforces the saved state on the next server restart. Keep host settings aligned if you restart outside KOBA.</span></div>
    </section>
  </div>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head"><div><h3>Item bans</h3><p>Block crafting, looting and deployment of specific items</p></div><span class="tag">${banned.length} banned</span></div>
      <form class="row row--wrap" data-ban-form style="margin-bottom:12px">
        <div class="field" style="flex:1;min-width:210px">
          <label>Item shortname or name</label>
          <input name="item" list="item-options" placeholder="e.g. explosive.timed" autocomplete="off" required>
          <datalist id="item-options"></datalist>
        </div>
        <div class="field" style="justify-content:flex-end"><label>&nbsp;</label><button class="btn btn--sm btn--danger" type="submit">Ban item</button></div>
      </form>
      <div class="row row--wrap" style="gap:6px">
        ${banned.length
          ? banned.map((item) => `<span class="tag tag--red">${esc(item)} <button type="button" data-unban="${esc(item)}" style="background:none;border:0;color:inherit;cursor:pointer;padding:0 0 0 3px" aria-label="Unban ${esc(item)}">×</button></span>`).join("")
          : '<span class="hint">No items are banned on this server.</span>'}
      </div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Broadcasts</h3><p>Send a message to the game, Discord or both</p></div><span class="tag">${broadcasts.length} sent</span></div>
      <form class="stack" data-broadcast-form>
        <div class="field"><label>Message</label><textarea name="message" rows="3" maxlength="240" placeholder="Wipe is in 24 hours — save your loot" required></textarea></div>
        <div class="field"><label>Audience</label><select name="audience"><option value="game">In-game chat</option><option value="discord">Discord</option><option value="both">Game + Discord</option></select></div>
        <button class="btn btn--sm btn--primary" type="submit">${icon("broadcast")} Send broadcast</button>
      </form>
      <div class="divider" style="margin:12px 0"></div>
      <div class="stack" style="gap:7px">
        ${broadcasts.slice(0, 5).map((item) => `<div class="row row--between" style="gap:10px"><span class="tiny" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(item.message)}</span><span class="hint nowrap">${esc(item.audience)} · ${timeAgo(item.ts)}</span></div>`).join("") || '<span class="hint">No broadcasts sent yet.</span>'}
      </div>
    </section>
  </div>

  <div class="grid cols-2">
    <section class="card">
      <div class="card-head"><div><h3>Scheduled broadcasts & commands</h3><p>Recurring RCON tasks on a timetable</p></div><span class="tag">${schedules.filter((task) => task.enabled).length} active</span></div>
      <form class="grid cols-3" data-schedule-form style="align-items:end;margin-bottom:12px">
        <div class="field"><label>Name</label><input name="name" maxlength="50" placeholder="Wipe reminder" required></div>
        <div class="field"><label>Command</label><input name="command" maxlength="200" placeholder="say Wipe in 24h" required></div>
        <div class="field"><label>Every (minutes)</label><input name="every" type="number" min="5" max="10080" value="60" required></div>
        <div class="row" style="grid-column:1/-1"><button class="btn btn--sm btn--primary" type="submit">${icon("plus")} Add schedule</button></div>
      </form>
      <div class="stack" style="gap:8px">
        ${schedules.length
          ? schedules.map((task) => `<div class="schedule-row">
              <div style="min-width:0"><strong style="font-size:12.5px">${esc(task.name)}</strong><p class="hint mono">${esc(task.command)} · every ${fmt(task.every)}m${task.lastRun ? ` · last ${timeAgo(task.lastRun)}` : ""}</p></div>
              <div class="row" style="gap:3px">
                <button class="btn btn--xs ${task.enabled ? "btn--ghost" : ""}" type="button" data-schedule-toggle="${esc(task.id)}">${task.enabled ? "Pause" : "Enable"}</button>
                <button class="btn btn--xs btn--ghost" type="button" data-schedule-run="${esc(task.id)}">Run</button>
                <button class="btn btn--xs btn--ghost" type="button" data-schedule-remove="${esc(task.id)}">×</button>
              </div>
            </div>`).join("")
          : '<div class="empty">No scheduled tasks yet.</div>'}
      </div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Command groups</h3><p>Run several console commands with one click</p></div><span class="tag">${groups.length} groups</span></div>
      <form class="stack" data-group-form style="margin-bottom:12px">
        <div class="field"><label>Group name</label><input name="name" maxlength="50" placeholder="Raid ready" required></div>
        <div class="field"><label>Commands · one per line</label><textarea name="commands" rows="3" placeholder="say Raid starts in 10 minutes&#10;server.save&#10;callheli" required></textarea></div>
        <button class="btn btn--sm btn--primary" type="submit">${icon("plus")} Create group</button>
      </form>
      <div class="stack" style="gap:7px">
        ${groups.length
          ? groups.map((group) => `<div class="row row--between" style="gap:8px"><div style="min-width:0"><strong style="font-size:12.5px">${esc(group.name)}</strong><p class="hint mono">${group.commands.length} commands · ${esc(group.commands.slice(0, 2).join(" · "))}${group.commands.length > 2 ? " …" : ""}</p></div><div class="row" style="gap:3px"><button class="btn btn--xs btn--primary" type="button" data-group-run="${esc(group.id)}">Run</button><button class="btn btn--xs btn--ghost" type="button" data-group-remove="${esc(group.id)}">×</button></div></div>`).join("")
          : '<div class="empty">No command groups yet.</div>'}
      </div>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  bindFeedFilters(root);
  const body = root.querySelector("#console-body");
  if (body) body.scrollTop = body.scrollHeight;

  root.querySelector("#console-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = event.target.elements.command;
    const command = input.value.trim();
    if (!command) return;
    input.value = "";
    ctx.action("console", { command });
  });

  root.querySelectorAll("[data-command]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("console", { command: button.dataset.command })),
  );

  root.querySelectorAll("[data-quick]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("serverQuickAction", { action: button.dataset.quick })),
  );

  root.querySelectorAll("[data-power]").forEach((button) =>
    button.addEventListener("click", async () => {
      const action = button.dataset.power;
      if (action === "stop" || action === "restart") {
        const yes = await confirmDialog({
          title: action === "restart" ? "Restart the server?" : "Stop the server?",
          message: action === "restart" ? "A 5 minute restart countdown is sent to the live server." : "Everything is disconnected until you start it again.",
          confirmLabel: action === "restart" ? "Restart" : "Stop server",
          danger: action === "stop",
        });
        if (!yes) return;
      }
      ctx.action("serverControl", { action });
    }),
  );

  const time = root.querySelector("#world-time");
  time?.addEventListener("input", () => {
    const readout = root.querySelector("#time-readout");
    if (readout) readout.textContent = `${String(time.value).padStart(2, "0")}:00`;
  });
  root.querySelector("[data-set-time]")?.addEventListener("click", () => {
    ctx.action("serverTime", { time: Number(time?.value ?? 12) });
  });

  root.querySelectorAll("[data-modifier]").forEach((input) =>
    input.addEventListener("change", () => {
      const value = input.type === "checkbox" ? input.checked : input.value;
      ctx.action("serverModifier", { key: input.dataset.modifier, value });
    }),
  );

  root.querySelectorAll("[data-enum]").forEach((button) =>
    button.addEventListener("click", () => {
      ctx.action("serverModifier", { key: button.dataset.enum, value: button.dataset.value });
    }),
  );

  fetch("/api/items")
    .then((response) => response.json())
    .then((data) => {
      const list = root.querySelector("#item-options");
      if (!list) return;
      list.innerHTML = (data.items ?? [])
        .slice(0, 900)
        .map((item) => `<option value="${esc(item)}"></option>`)
        .join("");
    })
    .catch(() => {});

  root.querySelector("[data-ban-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const item = String(new FormData(event.target).get("item") ?? "").trim();
    if (!item) return;
    ctx.action("itemBan", { item, banned: true });
  });

  root.querySelectorAll("[data-unban]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("itemBan", { item: button.dataset.unban, banned: false })),
  );

  root.querySelector("[data-broadcast-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(event.target);
    const message = String(values.get("message") ?? "").trim();
    if (!message) return toast("Write a broadcast message first.", "error");
    ctx.action("broadcast", { message, audience: values.get("audience") });
  });

  root.querySelector("[data-schedule-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(event.target);
    ctx.action("schedule", {
      op: "add",
      name: values.get("name"),
      command: values.get("command"),
      every: Number(values.get("every")),
    });
  });

  root.querySelectorAll("[data-schedule-toggle]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("schedule", { op: "toggle", scheduleId: button.dataset.scheduleToggle })),
  );
  root.querySelectorAll("[data-schedule-run]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("schedule", { op: "run", scheduleId: button.dataset.scheduleRun })),
  );
  root.querySelectorAll("[data-schedule-remove]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("schedule", { op: "remove", scheduleId: button.dataset.scheduleRemove })),
  );

  root.querySelector("[data-group-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(event.target);
    ctx.action("commandGroup", {
      op: "add",
      name: values.get("name"),
      commands: String(values.get("commands") ?? "").split("\n").map((line) => line.trim()).filter(Boolean),
    });
  });
  root.querySelectorAll("[data-group-run]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("commandGroup", { op: "run", groupId: button.dataset.groupRun })),
  );
  root.querySelectorAll("[data-group-remove]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("commandGroup", { op: "remove", groupId: button.dataset.groupRemove })),
  );
}
