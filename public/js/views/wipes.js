import { esc, fmt, icon, toast, minutes, openModal, confirmDialog } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

export const title = "Wipes";
export function subtitle() {
  return "Wipe profiles, schedules, map rotation and restart commands from KOBAbot";
}

export function render() {
  return `
  <div data-wipes-head><div class="card sk" style="height:150px"></div></div>
  <div data-wipes-body></div>`;
}

const STATUS = {
  scheduled: ["Scheduled", "tag--green"],
  waiting: ["Awaiting server", "tag--amber"],
  "back-online": ["Back online", "tag--green"],
  "restart-off": ["Restart off", ""],
};

const when = (profile) => {
  const ts = Number(profile.nextWipeAt) || 0;
  if (!ts) return "not scheduled";
  return new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

function header(data) {
  const profiles = data.profiles ?? [];
  const next = profiles.slice().sort((a, b) => (a.nextWipeAt || 0) - (b.nextWipeAt || 0))[0];
  return `
  <section class="card card--accent">
    <div class="row row--between row--wrap" style="gap:12px">
      <div>
        <div class="row row--wrap" style="gap:8px">
          ${icon("refresh")}
          <h3 style="margin:0;font-size:15px">Wipe controller</h3>
          <span class="tag">${profiles.length} profile${profiles.length === 1 ? "" : "s"}</span>
          <span class="tag tag--mono">${esc(data.timezone || "UTC")}</span>
        </div>
        <p class="hint" style="margin-top:5px">Schedules and map settings are the same ones KOBAbot's Discord wipe panel uses. Times are shown in the server's timezone (${esc(data.timezone || "UTC")}).</p>
      </div>
      <div class="row row--wrap">
        <button class="btn btn--sm btn--ghost" type="button" data-refresh>Refresh</button>
        <button class="btn btn--sm btn--primary" type="button" data-new>${icon("plus")} New wipe profile</button>
      </div>
    </div>
    <div class="grid cols-4" style="margin-top:14px">
      <div class="stat"><div class="stat__label">Profiles</div><div class="stat__value">${fmt(profiles.length)}</div><div class="stat__foot">across ${fmt((data.servers ?? []).length)} server${(data.servers ?? []).length === 1 ? "" : "s"}</div></div>
      <div class="stat"><div class="stat__label">Next wipe</div><div class="stat__value" style="font-size:20px">${next ? esc(next.name) : "—"}</div><div class="stat__foot">${next ? `${minutes(next.minutesLeft)} left` : "nothing scheduled"}</div></div>
      <div class="stat"><div class="stat__label">Next wipe time</div><div class="stat__value" style="font-size:18px">${next ? esc(when(next)) : "—"}</div><div class="stat__foot">${esc(data.timezone || "UTC")}</div></div>
      <div class="stat"><div class="stat__label">Auto restart</div><div class="stat__value">${fmt(profiles.filter((p) => p.autoRestart).length)}</div><div class="stat__foot">profiles that restart the server</div></div>
    </div>
  </section>`;
}

function profilesTable(data) {
  const list = data.profiles ?? [];
  return `
  <section class="card card--flush">
    <div class="card-head" style="padding:16px 16px 0">
      <div><h3>Profiles</h3><p>${list.length ? "Wipes KOBAbot will announce and run" : "No wipe profiles yet"}</p></div>
    </div>
    <div class="table-wrap" style="margin-top:10px">
      <table>
        <thead><tr><th>Profile</th><th>Server</th><th>Next wipe</th><th>Interval</th><th>Map</th><th>Status</th><th></th></tr></thead>
        <tbody>
          ${
            list.length
              ? list
                  .map((p) => {
                    const [label, tone] = STATUS[p.status] ?? [p.status, ""];
                    return `<tr>
                    <td><strong>${esc(p.name)}</strong><div class="hint">${esc(p.typeLabel || p.type)} · wipes ${esc(p.restartCommand)} +${fmt(p.restartDelay)}s</div></td>
                    <td>${esc(p.serverLabel)}</td>
                    <td><div>${esc(when(p))}</div><div class="hint">${p.minutesLeft > 0 ? `${minutes(p.minutesLeft)} left` : "due now"}${p.countdowns?.length ? ` · alerts ${p.countdowns.map((c) => `${c}m`).join(", ")}` : ""}</div></td>
                    <td>${fmt(p.intervalHours)}h</td>
                    <td>${p.map?.seed ? `<span class="mono">seed ${esc(p.map.seed)}</span><div class="hint">${p.map.worldsize ? `size ${esc(p.map.worldsize)}` : ""}${p.map.levelurl ? " · custom map" : ""}</div>` : '<span class="dim">default</span>'}</td>
                    <td><span class="tag ${tone}">${esc(label)}</span>${p.autoRestart ? "" : '<div class="hint">auto restart off</div>'}</td>
                    <td>
                      <div class="row" style="justify-content:flex-end;gap:6px;flex-wrap:wrap">
                        <button class="btn btn--sm btn--primary" type="button" data-run="${esc(p.id)}" data-name="${esc(p.name)}">Run now</button>
                        <button class="btn btn--sm btn--ghost" type="button" data-edit="${esc(p.id)}">Edit</button>
                        <button class="btn btn--sm btn--ghost" type="button" data-delete="${esc(p.id)}" data-label="${esc(p.name)}" aria-label="Delete ${esc(p.name)}">${icon("trash")}</button>
                      </div>
                    </td>
                  </tr>`;
                  })
                  .join("")
              : `<tr><td colspan="7"><div class="empty">Create a wipe profile to schedule blueprint or full wipes, with countdown messages and a map rotation.</div></td></tr>`
          }
        </tbody>
      </table>
    </div>
  </section>`;
}

export function mount(root, ctx) {
  const head = root.querySelector("[data-wipes-head]");
  const body = root.querySelector("[data-wipes-body]");
  const guild = ctx.session?.guildId;
  let current = null;

  if (!guild) {
    head.innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>Connect a Discord server first</strong><p class="hint" style="margin-top:4px">Set the server ID on the Business dashboard, then come back to schedule wipes.</p><a class="btn btn--sm btn--primary" style="margin-top:10px" href="#/owner">Open Business dashboard ${icon("arrow")}</a></div></div>`;
    body.innerHTML = "";
    return;
  }

  const fail = (message) => {
    head.innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>Wipe controller unavailable</strong><p class="hint" style="margin-top:4px">${esc(message)}</p><p class="hint" style="margin-top:6px">Start KOBAbot with <span class="mono">BRIDGE_SECRET</span> set and make sure the dashboard uses the same value.</p></div></div>`;
    body.innerHTML = "";
  };

  const load = async () => {
    head.innerHTML = `<div class="card sk" style="height:150px"></div>`;
    body.innerHTML = `<div class="card sk" style="height:220px"></div>`;
    const res = await bridgeGet(`guilds/${guild}/wipes`);
    if (!res.ok) return fail(res.error || "The KOBAbot bridge did not answer.");
    current = res;
    head.innerHTML = header(res);
    body.innerHTML = profilesTable(res);
    bind();
  };

  const bind = () => {
    head.querySelector("[data-refresh]")?.addEventListener("click", load);
    head.querySelector("[data-new]")?.addEventListener("click", () => newModal());
    body.querySelectorAll("[data-edit]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const profile = (current.profiles ?? []).find((p) => String(p.id) === btn.dataset.edit);
        if (profile) editModal(profile);
      }),
    );
    body.querySelectorAll("[data-run]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const profile = (current.profiles ?? []).find((p) => String(p.id) === btn.dataset.run);
        if (!profile) return;
        const ok = await confirmDialog({
          title: `Run ${profile.name} now?`,
          message: `KOBAbot will announce the wipe and run <span class="mono">${esc(profile.restartCommand)}</span> on <strong>${esc(profile.serverLabel)}</strong>${profile.autoRestart ? " with an automatic restart" : ""}. Players online will lose their progress according to the ${esc(profile.typeLabel)}.`,
          confirmLabel: "Run wipe now",
          danger: true,
        });
        if (!ok) return;
        btn.disabled = true;
        const res = await bridgeSend(`guilds/${guild}/wipes/${encodeURIComponent(profile.id)}/run`, "POST", { confirm: true });
        btn.disabled = false;
        if (!res.ok) return toast(res.error || "The wipe could not run.", "error");
        toast(`${res.ran}: ${fmt(res.commands)} command${res.commands === 1 ? "" : "s"} sent${res.errors?.length ? ` · ${res.errors.length} error(s)` : ""}.`, res.errors?.length ? "error" : "ok");
        load();
      }),
    );
    body.querySelectorAll("[data-delete]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const ok = await confirmDialog({
          title: "Delete wipe profile",
          message: `Delete <strong>${esc(btn.dataset.label)}</strong>? The schedule and countdown messages stop; the server itself is untouched.`,
          confirmLabel: "Delete profile",
          danger: true,
        });
        if (!ok) return;
        const res = await bridgeSend(`guilds/${guild}/wipes/${encodeURIComponent(btn.dataset.delete)}`, "DELETE", {});
        if (!res.ok) return toast(res.error || "Could not delete that profile.", "error");
        toast("Wipe profile deleted.", "ok");
        load();
      }),
    );
  };

  const newModal = () => {
    const servers = current.servers ?? [];
    if (!servers.length) return toast("Connect a game server in KOBAbot first so a wipe profile can target it.", "error");
    openModal({
      title: "New wipe profile",
      subtitle: "Interval counts from now; you can set an exact date after creating it",
      body: `
      <form data-wipe-form class="stack">
        <div class="field"><label>Name</label><input name="name" maxlength="60" required></div>
        <div class="field"><label>Game server</label><select name="serverId">${servers.map((s) => `<option value="${esc(s.id)}">${esc(s.label)}</option>`).join("")}</select></div>
        <div class="grid cols-2" style="gap:10px">
          <div class="field"><label>Wipe type</label><select name="type">${(current.types ?? []).map((t) => `<option value="${esc(t.id)}">${esc(t.label)}</option>`).join("")}</select></div>
          <div class="field"><label>Every (hours)</label><input name="intervalHours" type="number" min="1" max="8760" value="720" required></div>
        </div>
      </form>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button>
               <button class="btn btn--primary" data-save type="button">Create profile</button>`,
      onMount: (modal, close) => {
        modal.querySelector("[data-cancel]").addEventListener("click", close);
        modal.querySelector("[data-save]").addEventListener("click", async (e) => {
          const form = modal.querySelector("[data-wipe-form]");
          if (!form.reportValidity()) return;
          const data = Object.fromEntries(new FormData(form));
          const button = e.currentTarget;
          button.disabled = true;
          const res = await bridgeSend(`guilds/${guild}/wipes`, "POST", {
            name: String(data.name).trim(),
            serverId: String(data.serverId),
            type: String(data.type),
            intervalHours: Number(data.intervalHours),
          });
          button.disabled = false;
          if (!res.ok) return toast(res.error || "Could not create that profile.", "error");
          close();
          toast("Wipe profile created.", "ok");
          load();
        });
      },
    });
  };

  const editModal = (profile) => {
    openModal({
      title: `Edit ${profile.name}`,
      subtitle: `Times use ${current.timezone || "UTC"} · changes apply to the next wipe`,
      wide: true,
      body: `
      <form data-wipe-form class="stack">
        <div class="grid cols-2" style="gap:10px">
          <div class="field"><label>Name</label><input name="name" value="${esc(profile.name)}" maxlength="60" required></div>
          <div class="field"><label>Wipe type</label><select name="type">${(current.types ?? []).map((t) => `<option value="${esc(t.id)}" ${t.id === profile.type ? "selected" : ""}>${esc(t.label)}</option>`).join("")}</select></div>
        </div>
        <div class="grid cols-2" style="gap:10px">
          <div class="field"><label>Next wipe (${esc(current.timezone || "UTC")})</label><input name="datetime" type="datetime-local" value="${esc(profile.nextWipeLocal || "")}" required></div>
          <div class="field"><label>Repeat every (hours)</label><input name="intervalHours" type="number" min="1" max="8760" value="${Number(profile.intervalHours) || 720}" required></div>
        </div>
        <div class="field"><label>Countdown alerts (minutes, comma separated)</label><input name="countdowns" value="${esc((profile.countdowns ?? []).join(","))}"></div>
        <div class="grid cols-2" style="gap:10px">
          <div class="toggle-row"><div class="toggle-row__text"><strong>Announce in game</strong><span>RCON messages before the wipe</span></div><label class="switch"><input name="announceInGame" type="checkbox" ${profile.announceInGame ? "checked" : ""} aria-label="Announce in game"><span></span></label></div>
          <div class="toggle-row"><div class="toggle-row__text"><strong>Auto restart</strong><span>Restart the server after the wipe</span></div><label class="switch"><input name="autoRestart" type="checkbox" ${profile.autoRestart ? "checked" : ""} aria-label="Auto restart"><span></span></label></div>
        </div>
        <div class="grid cols-2" style="gap:10px">
          <div class="field"><label>Restart command</label><input name="restartCommand" value="${esc(profile.restartCommand || "restart")}" maxlength="80"></div>
          <div class="field"><label>Restart delay (seconds)</label><input name="restartDelay" type="number" min="0" max="3600" value="${Number(profile.restartDelay) || 0}"></div>
        </div>
        <p class="hint">Map rotation (seed, world size, custom map link) is set in KOBAbot's Discord wipe panel and is not changed here.</p>
      </form>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button>
               <button class="btn btn--primary" data-save type="button">Save changes</button>`,
      onMount: (modal, close) => {
        modal.querySelector("[data-cancel]").addEventListener("click", close);
        modal.querySelector("[data-save]").addEventListener("click", async (e) => {
          const form = modal.querySelector("[data-wipe-form]");
          if (!form.reportValidity()) return;
          const data = Object.fromEntries(new FormData(form));
          const button = e.currentTarget;
          button.disabled = true;
          const res = await bridgeSend(`guilds/${guild}/wipes/${encodeURIComponent(profile.id)}`, "PATCH", {
            name: String(data.name).trim(),
            type: String(data.type),
            intervalHours: Number(data.intervalHours),
            datetime: String(data.datetime),
            countdowns: String(data.countdowns ?? ""),
            announceInGame: form.querySelector('[name="announceInGame"]').checked,
            autoRestart: form.querySelector('[name="autoRestart"]').checked,
            restartCommand: String(data.restartCommand ?? "").trim(),
            restartDelay: Number(data.restartDelay) || 0,
          });
          button.disabled = false;
          if (!res.ok) return toast(res.error || "Could not save that profile.", "error");
          close();
          toast("Wipe profile updated.", "ok");
          load();
        });
      },
    });
  };

  load();
}
