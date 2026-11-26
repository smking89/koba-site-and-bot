import { esc, icon, toast, typedConfirm } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

// Server settings: the game servers KOBAbot runs for this Discord (add, test, edit, switch off, remove),
// each server's map details, and the on/off switch for every KOBAbot system. Everything here is saved in the bot.

export const title = "Server settings";
export const subtitle = "Game servers, RCON connections, map details and system switches";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const enc = encodeURIComponent;

function notLinked() {
  return `<section class="card">
    <div class="card-head"><div><h3>Connect your Discord first</h3><p>Server settings are saved in KOBAbot for one Discord server.</p></div></div>
    <p class="hint">Open <a href="#/owner">Bot setup</a>, add KOBAbot to your Discord and link it here. Then come back to connect your game servers.</p>
  </section>`;
}

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">Server settings are part of the Business dashboard.</p></section>`;
  if (!ctx.session?.guildId) return notLinked();
  return `<div class="srv-page" data-servers-page>
    <div data-srv-status></div>
    <section class="card">
      <div class="card-head">
        <div><h3>Game servers</h3><p>KOBAbot connects to each server over WebRCON. Every server is tested before it is saved.</p></div>
        <span class="tag" data-srv-count>…</span>
      </div>
      <div class="srv-list" data-srv-list><div class="card sk" style="height:92px"></div></div>
      <div class="srv-add" data-srv-add></div>
    </section>
    <section class="card">
      <div class="card-head">
        <div><h3>System switches</h3><p>Turn KOBAbot systems on or off for this Discord. These are the same switches as /config in Discord, and the sidebar switches.</p></div>
      </div>
      <div class="srv-switches" data-srv-switches><div class="card sk" style="height:60px"></div></div>
    </section>
  </div>`;
}

function serverForm({ server = null, submitLabel }) {
  return `<form class="srv-form" data-srv-form="${server ? esc(server.id) : "new"}" novalidate>
    <div class="srv-form__grid">
      <div class="field"><label for="srv-label-${server?.id ?? "new"}">Server name</label>
        <input id="srv-label-${server?.id ?? "new"}" name="label" maxlength="60" required value="${esc(server?.label ?? "")}" placeholder="Main EU" autocomplete="off"></div>
      <div class="field"><label for="srv-host-${server?.id ?? "new"}">IP address or host</label>
        <input id="srv-host-${server?.id ?? "new"}" name="host" maxlength="253" required value="${esc(server?.host ?? "")}" placeholder="203.0.113.10" autocomplete="off" spellcheck="false" inputmode="url"></div>
      <div class="field"><label for="srv-port-${server?.id ?? "new"}">RCON port</label>
        <input id="srv-port-${server?.id ?? "new"}" name="port" type="number" min="1" max="65535" required value="${esc(server?.port ?? "")}" placeholder="28016" inputmode="numeric"></div>
      <div class="field"><label for="srv-pass-${server?.id ?? "new"}">RCON password</label>
        <input id="srv-pass-${server?.id ?? "new"}" name="password" type="password" maxlength="128" ${server ? "" : "required"} placeholder="${server ? "Blank keeps it, if the IP and port stay the same" : "RCON password"}" autocomplete="new-password"></div>
    </div>
    <div class="srv-form__foot">
      <p class="hint" data-srv-result aria-live="polite"></p>
      <div class="row" style="gap:8px">
        ${server ? `<button class="btn btn--ghost btn--sm" type="button" data-srv-cancel>Cancel</button>` : ""}
        <button class="btn btn--primary btn--sm" type="submit">${esc(submitLabel)}</button>
      </div>
    </div>
  </form>`;
}

function profileForm(server) {
  return `<form class="srv-form srv-form--profile" data-srv-profile="${esc(server.id)}" novalidate>
    <div class="srv-form__grid">
      <div class="field"><label for="srv-size-${esc(server.id)}">Map size</label>
        <input id="srv-size-${esc(server.id)}" name="mapSize" type="number" min="1000" max="6000" step="1" value="${esc(server.mapSize ?? "")}" placeholder="3500" inputmode="numeric"></div>
      <div class="field"><label for="srv-seed-${esc(server.id)}">Map seed</label>
        <input id="srv-seed-${esc(server.id)}" name="mapSeed" maxlength="10" value="${esc(server.mapSeed ?? "")}" placeholder="123456" inputmode="numeric" spellcheck="false"></div>
      <div class="field srv-form__wide"><label for="srv-icon-${esc(server.id)}">Server icon (https link)</label>
        <input id="srv-icon-${esc(server.id)}" name="iconUrl" maxlength="500" value="${esc(server.iconUrl ?? "")}" placeholder="https://…" inputmode="url" spellcheck="false"></div>
    </div>
    <div class="srv-form__foot">
      <p class="hint">Map tools such as zones and builders use these.</p>
      <div class="row" style="gap:8px">
        <button class="btn btn--ghost btn--sm" type="button" data-srv-cancel>Cancel</button>
        <button class="btn btn--primary btn--sm" type="submit">Save map details</button>
      </div>
    </div>
  </form>`;
}

function serverCard(server) {
  const state = !server.enabled ? ["Off", ""] : server.connected ? ["Connected", "tag--green"] : ["Not connected", "tag--amber"];
  const players = server.connected && server.players !== null ? `${server.players}${server.maxPlayers ? `/${server.maxPlayers}` : ""} online` : "";
  const map = [server.mapSize ? `map ${server.mapSize}` : "", server.mapSeed ? `seed ${server.mapSeed}` : ""].filter(Boolean).join(" · ");
  return `<article class="srv-card${server.enabled ? "" : " is-off"}" data-srv="${esc(server.id)}">
    <div class="srv-card__head">
      <div class="srv-card__icon">${server.iconUrl ? `<img src="${esc(server.iconUrl)}" alt="" referrerpolicy="no-referrer">` : icon("server")}</div>
      <div class="srv-card__text">
        <strong>${esc(server.label)}</strong>
        <span class="mono">${esc(server.host)}:${esc(server.port)}</span>
        <span class="srv-card__meta"><span class="tag ${state[1]}">${state[0]}</span>${players ? `<span>${esc(players)}</span>` : ""}${map ? `<span>${esc(map)}</span>` : ""}</span>
      </div>
      <label class="switch" title="${server.enabled ? "Switch this server off" : "Switch this server on"}">
        <input type="checkbox" data-srv-toggle ${server.enabled ? "checked" : ""} aria-label="${esc(server.label)} on or off"><span></span>
      </label>
    </div>
    <div class="srv-card__actions">
      <button class="btn btn--ghost btn--sm" type="button" data-srv-test>Test connection</button>
      <button class="btn btn--ghost btn--sm" type="button" data-srv-edit>Edit connection</button>
      <button class="btn btn--ghost btn--sm" type="button" data-srv-map>Map details</button>
      <button class="btn btn--ghost btn--sm srv-danger" type="button" data-srv-remove>Remove</button>
    </div>
    <p class="hint srv-card__result" data-srv-result aria-live="polite"></p>
    <div data-srv-editor></div>
  </article>`;
}

function switchRow(tool) {
  return `<div class="toggle-row">
    <div class="toggle-row__text"><strong>${esc(tool.label)}</strong><span class="mono">${esc(tool.path)}</span></div>
    <label class="switch"><input type="checkbox" data-tool-switch="${esc(tool.id)}" ${tool.enabled ? "checked" : ""} aria-label="${esc(tool.label)} on or off"><span></span></label>
  </div>`;
}

const testText = (test) =>
  test?.ok
    ? `Connected${test.hostname ? ` to ${test.hostname}` : ""}${test.players !== null && test.players !== undefined ? ` · ${test.players}${test.maxPlayers ? `/${test.maxPlayers}` : ""} online` : ""}.`
    : test?.error || "The connection failed.";

export function mount(root, ctx) {
  const page = root.querySelector("[data-servers-page]");
  if (!page) return;
  const guild = ctx.session.guildId;
  const els = {
    status: page.querySelector("[data-srv-status]"),
    list: page.querySelector("[data-srv-list]"),
    add: page.querySelector("[data-srv-add]"),
    count: page.querySelector("[data-srv-count]"),
    switches: page.querySelector("[data-srv-switches]"),
  };
  let data = { servers: [], limit: null };

  const setResult = (el, text, ok) => {
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("is-ok", ok === true);
    el.classList.toggle("is-bad", ok === false);
  };

  const renderServers = () => {
    const used = data.servers.length;
    const full = data.limit !== null && used >= data.limit;
    els.count.textContent = data.limit === null ? `${used} server${used === 1 ? "" : "s"}` : `${used} of ${data.limit} used`;
    els.list.innerHTML = used ? data.servers.map(serverCard).join("") : `<div class="empty">No game servers yet. Add your first one below.</div>`;
    els.add.innerHTML = full
      ? `<div class="note"><span>${icon("lock")}</span><div><strong>Your plan's server slots are full</strong><p class="hint" style="margin-top:4px">Remove a server, or add a server slot in <a href="#/owner">Bot setup</a>.</p></div></div>`
      : `<details class="srv-add__box"${used ? "" : " open"}><summary>${icon("plus")} Add a game server</summary>${serverForm({ submitLabel: "Test and save" })}</details>`;
  };

  const apply = (res) => {
    if (Array.isArray(res.servers)) data = { servers: res.servers, limit: res.limit ?? null };
    renderServers();
  };

  const load = async () => {
    const [servers, tools] = await Promise.all([bridgeGet(`guilds/${enc(guild)}/game-servers`), bridgeGet(`guilds/${enc(guild)}/tools`)]);
    if (!servers.ok) {
      els.list.innerHTML = "";
      els.count.textContent = "Offline";
      els.status.innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>KOBAbot did not answer</strong><p class="hint" style="margin-top:4px">${esc(servers.error || "Check that KOBAbot is online, then refresh.")}</p></div></div>`;
    } else {
      els.status.innerHTML = "";
      apply(servers);
    }
    if (tools.ok) {
      els.switches.innerHTML = tools.tools.map(switchRow).join("");
      ctx.setTools?.(tools.tools);
    } else els.switches.innerHTML = `<p class="hint">${esc(tools.error || "Switches could not be loaded.")}</p>`;
  };

  const busy = (button, on, label) => {
    if (!button) return;
    if (on) {
      button.dataset.label = button.textContent;
      button.textContent = label;
    } else if (button.dataset.label) button.textContent = button.dataset.label;
    button.disabled = on;
  };

  page.addEventListener("submit", async (event) => {
    const form = event.target.closest("form");
    if (!form) return;
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    const result = form.querySelector("[data-srv-result]") ?? form.closest("[data-srv]")?.querySelector("[data-srv-result]");
    const values = Object.fromEntries(new FormData(form));
    if (form.dataset.srvForm) {
      const id = form.dataset.srvForm;
      if (!values.label.trim() || !values.host.trim() || !values.port || (id === "new" && !values.password)) {
        setResult(result, "Fill in every field.", false);
        form.querySelector("input:invalid, input[required]:placeholder-shown")?.focus();
        return;
      }
      busy(submit, true, "Testing…");
      setResult(result, "Connecting to the server…");
      const res = id === "new"
        ? await bridgeSend(`guilds/${enc(guild)}/game-servers`, "POST", values)
        : await bridgeSend(`guilds/${enc(guild)}/game-servers/${enc(id)}`, "PUT", values);
      busy(submit, false);
      if (!res.ok) return setResult(result, res.error || "That could not be saved.", false);
      if (res.test && !res.test.ok) return setResult(result, `${testText(res.test)} Nothing was saved.`, false);
      apply(res);
      toast(res.message || "Saved.");
      return;
    }
    if (form.dataset.srvProfile) {
      busy(submit, true, "Saving…");
      const res = await bridgeSend(`guilds/${enc(guild)}/game-servers/${enc(form.dataset.srvProfile)}/profile`, "PUT", values);
      busy(submit, false);
      if (!res.ok) return toast(res.error || "Map details could not be saved.", "error");
      apply(res);
      toast(res.message || "Saved.");
    }
  });

  page.addEventListener("click", async (event) => {
    const card = event.target.closest("[data-srv]");
    const server = card && data.servers.find((entry) => entry.id === card.dataset.srv);
    const editor = card?.querySelector("[data-srv-editor]");
    if (event.target.closest("[data-srv-cancel]")) {
      if (editor) editor.innerHTML = "";
      return;
    }
    if (!server) return;
    if (event.target.closest("[data-srv-edit]")) {
      editor.innerHTML = serverForm({ server, submitLabel: "Test and save" });
      editor.querySelector("input")?.focus();
    } else if (event.target.closest("[data-srv-map]")) {
      editor.innerHTML = profileForm(server);
      editor.querySelector("input")?.focus();
    } else if (event.target.closest("[data-srv-test]")) {
      const button = event.target.closest("[data-srv-test]");
      const result = card.querySelector(".srv-card__result");
      busy(button, true, "Testing…");
      const res = await bridgeSend(`guilds/${enc(guild)}/game-servers/${enc(server.id)}/test`, "POST", {});
      busy(button, false);
      setResult(result, res.ok ? testText(res.test) : res.error || "The test could not run.", res.ok && res.test?.ok);
    } else if (event.target.closest("[data-srv-remove]")) {
      const typed = await removeDialog(server);
      if (typed === null) return;
      const res = await bridgeSend(`guilds/${enc(guild)}/game-servers/${enc(server.id)}`, "DELETE", { confirm: typed });
      if (!res.ok) return toast(res.error || "The server could not be removed.", "error");
      apply(res);
      toast(res.message || "Removed.");
    }
  });

  page.addEventListener("change", async (event) => {
    const toggle = event.target.closest("[data-srv-toggle]");
    const tool = event.target.closest("[data-tool-switch]");
    if (toggle) {
      const card = toggle.closest("[data-srv]");
      toggle.disabled = true;
      const res = await bridgeSend(`guilds/${enc(guild)}/game-servers/${enc(card.dataset.srv)}/toggle`, "POST", { enabled: toggle.checked });
      toggle.disabled = false;
      if (!res.ok) {
        toggle.checked = !toggle.checked;
        return toast(res.error || "That could not be changed.", "error");
      }
      apply(res);
      toast(res.message || "Saved.");
    } else if (tool) {
      tool.disabled = true;
      const res = await ctx.switchTool?.(tool.dataset.toolSwitch, tool.checked);
      tool.disabled = false;
      if (!res?.ok) tool.checked = !tool.checked;
    }
  });

  load();
}

/** Asks for the server's name before removing it. Resolves with the name to send, or null when cancelled. */
async function removeDialog(server) {
  const ok = await typedConfirm({
    title: `Remove ${server.label}?`,
    message: `KOBAbot disconnects from <strong>${esc(server.label)}</strong> and forgets its RCON password and map details. Kits, shop items and players are kept.`,
    word: server.label,
    confirmLabel: "Remove server",
  });
  return ok ? server.label : null;
}
