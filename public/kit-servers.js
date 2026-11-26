// Kit Builder: Server panel.
//
// Anyone can connect a server for this visit: the site holds a temporary WebRCON connection (kit-rcon.ts) and this
// page keeps only its token, in memory. Leaving the page closes it. Business accounts can also pick any game server
// of their Discord servers, or all of them at once, and choose a price currency set up in KOBAbot.
(() => {
  const root = document.querySelector("[data-kit-server]");
  const builder = window.kobaKitBuilder;
  if (!root || !builder) return;
  const body = root.querySelector("[data-server-body]");
  const tag = root.querySelector("[data-server-tag]");
  const sub = root.querySelector("[data-server-sub]");
  const PRICE_KEY = "koba.kitBuilder.price.v1";

  const state = {
    business: false,
    guilds: [],
    mode: "guest", // "guest" | "business"
    guest: null, // { token, label, hostname }
    target: "", // business: "<guildId>|<serverId>" or "<guildId>|all"
    busy: false,
    log: [],
    kits: null, // { names, raw }
  };

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

  async function post(path, payload) {
    const res = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json().catch(() => ({ ok: false, error: "The server sent an unexpected answer." }));
    return { status: res.status, ...data };
  }

  function readPrice() {
    try {
      return JSON.parse(localStorage.getItem(PRICE_KEY) || "{}");
    } catch {
      return {};
    }
  }
  function writePrice(value) {
    try {
      localStorage.setItem(PRICE_KEY, JSON.stringify(value));
    } catch {
      /* storage off: the price just is not remembered */
    }
  }

  const connected = () => (state.mode === "guest" ? Boolean(state.guest) : Boolean(state.target));
  const selectedGuild = () => state.guilds.find((guild) => guild.guildId === state.target.split("|")[0]);

  /** Runs one kit command on the chosen target. Returns [{ label, ok, output, error }]. */
  async function run(command) {
    if (state.mode === "guest") {
      const result = await post("/api/kit-rcon/command", { token: state.guest.token, command });
      if (result.status === 410) {
        state.guest = null;
        render();
      }
      return [{ label: state.guest?.hostname || state.guest?.label || "Server", ok: result.ok, output: result.output ?? "", error: result.error }];
    }
    const [guildId, serverId] = state.target.split("|");
    const result = await post("/api/kit-builder/command", { guildId, serverId, command });
    if (!result.ok) return [{ label: "KOBAbot", ok: false, error: result.error }];
    return (result.results ?? []).map((entry) => ({ label: entry.label, ok: entry.ok, output: entry.output ?? "", error: entry.error }));
  }

  function targetLabel() {
    if (state.mode === "guest") return state.guest ? state.guest.hostname || state.guest.label : "";
    const guild = selectedGuild();
    const serverId = state.target.split("|")[1];
    if (!guild) return "";
    if (serverId === "all") return `All servers in ${guild.name}`;
    return guild.servers.find((server) => String(server.id) === serverId)?.label ?? "Server";
  }

  function logLine(text, kind = "") {
    state.log.unshift({ text, kind, at: new Date() });
    state.log = state.log.slice(0, 30);
    renderLog();
  }

  // Server output formats differ between builds, so reading is forgiving: quoted names first, then plain lines.
  function parseKitList(output) {
    const quoted = [...String(output).matchAll(/"([^"\n]{1,48})"/g)].map((match) => match[1].trim());
    if (quoted.length) return [...new Set(quoted)];
    return [
      ...new Set(
        String(output)
          .split(/\r?\n/)
          .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim())
          .filter((line) => line && line.length <= 48 && !/^(?:kits?|available kits|kit list)\s*:?\s*$/i.test(line) && !/^\[|^(?:no kits|usage)/i.test(line))
          .map((line) => line.replace(/:$/, "")),
      ),
    ];
  }

  function parseKitInfo(output) {
    const entries = [];
    let unread = 0;
    for (const line of String(output).split(/\r?\n/)) {
      const tokens = line.toLowerCase().match(/[a-z0-9][a-z0-9._-]+/g) ?? [];
      const shortname = tokens.find((token) => builder.isItem(token));
      if (!shortname) {
        if (line.trim()) unread += 1;
        continue;
      }
      const qty = Number((/x\s*(\d{1,5})\b/i.exec(line) || /\b(\d{1,5})\s*x\b/i.exec(line) || /\b(?:amount|qty|quantity)\D{0,3}(\d{1,5})/i.exec(line) || [])[1]) || 1;
      const condition = Number((/\b(0(?:\.\d+)?|1(?:\.0+)?)\b(?!\s*x)/.exec(line.replace(shortname, "")) || [])[1]);
      const container = (/\b(main|belt|wear)\b/i.exec(line) || [])[1];
      entries.push({ shortname, qty, condition: Number.isFinite(condition) ? condition : 1, container });
    }
    return { entries, unread };
  }

  async function sendKit() {
    const commands = builder.commands();
    if (!commands.length) return logLine("Add items to the kit first.", "bad");
    const name = builder.kitName();
    if (!window.confirm(`Send "${name}" to ${targetLabel()}? A kit with the same name there is replaced.`)) return;
    state.busy = true;
    render();
    const servers = new Map(); // label -> first error, or "" when every command worked there
    for (const command of commands) {
      const results = await run(command);
      if (!connected()) break;
      for (const result of results) {
        if (!servers.has(result.label)) servers.set(result.label, "");
        // The first command deletes any old kit with this name; on a new kit there is nothing to delete, which is fine.
        if (!result.ok && !command.startsWith("kit delete") && !servers.get(result.label)) servers.set(result.label, result.error || "a command failed");
      }
    }
    state.busy = false;
    render();
    const failed = [...servers].filter(([, error]) => error);
    const worked = servers.size - failed.length;
    if (!failed.length) logLine(`Sent "${name}" to ${targetLabel()}.`, "ok");
    else logLine(`Sent "${name}" to ${worked} of ${servers.size} server(s). Not sent to ${failed.map(([label, error]) => `${label} (${error})`).join(", ")}.`, "bad");
  }

  async function loadKits() {
    state.busy = true;
    render();
    const results = await run("kit list");
    state.busy = false;
    const first = results.find((result) => result.ok);
    if (!first) {
      state.kits = null;
      render();
      return logLine(results[0]?.error || "The server did not list its kits.", "bad");
    }
    state.kits = { names: parseKitList(first.output), raw: first.output, from: first.label };
    render();
    logLine(`Read ${state.kits.names.length} kit(s) from ${first.label}.`, "ok");
  }

  async function openKit(name) {
    state.busy = true;
    render();
    const results = await run(`kit info "${name.replace(/"/g, "")}"`);
    state.busy = false;
    render();
    const first = results.find((result) => result.ok);
    if (!first) return logLine(results[0]?.error || `Could not read "${name}".`, "bad");
    const { entries } = parseKitInfo(first.output);
    if (!entries.length) {
      state.kits = { ...(state.kits ?? { names: [] }), raw: first.output };
      render();
      return logLine(`Could not read the items in "${name}". The server's answer is shown below; send it to KOBA support so we can add this format.`, "bad");
    }
    const { loaded, skipped } = builder.loadKit(name, entries);
    logLine(`Loaded "${name}": ${loaded} item(s)${skipped ? `, ${skipped} not recognised` : ""}. Edit it, then Send kit.`, "ok");
  }

  async function connectGuest(form) {
    const data = new FormData(form);
    state.busy = true;
    render();
    const result = await post("/api/kit-rcon/connect", {
      host: data.get("host"),
      port: data.get("port"),
      password: data.get("password"),
      secure: data.get("secure") === "on",
    });
    state.busy = false;
    if (!result.ok) {
      render();
      return logLine(result.error || "Could not connect.", "bad");
    }
    state.guest = { token: result.token, label: result.label, hostname: result.hostname };
    state.kits = null;
    render();
    logLine(`Connected to ${result.hostname || result.label}. The connection is kept only while this page is open.`, "ok");
  }

  async function disconnectGuest() {
    if (!state.guest) return;
    const token = state.guest.token;
    state.guest = null;
    state.kits = null;
    render();
    await post("/api/kit-rcon/disconnect", { token }).catch(() => {});
    logLine("Disconnected. The server details are gone.", "ok");
  }

  function renderLog() {
    const list = root.querySelector("[data-server-log]");
    if (!list) return;
    list.innerHTML = state.log.map((entry) => `<li class="${entry.kind ? `is-${entry.kind}` : ""}">${esc(entry.text)}</li>`).join("");
  }

  function priceBlock() {
    const guild = selectedGuild();
    const currencies = guild?.currencies ?? [];
    if (state.mode !== "business" || !currencies.length) return "";
    const saved = readPrice()[builder.kitName()] ?? {};
    return `<div class="kit-server__price">
      <label>Price<input type="number" min="0" step="1" inputmode="numeric" value="${esc(saved.amount ?? "")}" placeholder="0" data-price-amount></label>
      <label>Currency<select data-price-currency>${currencies.map((currency) => `<option value="${esc(currency.name)}"${saved.currency === currency.name ? " selected" : ""}>${esc(currency.name)}${currency.main ? " (main)" : ""}</option>`).join("")}</select></label>
      <p class="kit-server__hint">From the currencies set up in KOBAbot for ${esc(guild.name)}. Saved with this kit for selling it in Discord.</p>
    </div>`;
  }

  function render() {
    const isConnected = connected();
    tag.textContent = isConnected ? "connected" : "not connected";
    tag.className = `tag${isConnected ? " tag--green" : ""}`;
    sub.textContent = isConnected ? targetLabel() : "Send kits straight to your Rust Console server";

    const tabs = state.business
      ? `<div class="kit-server__tabs" role="tablist">
          <button type="button" role="tab" aria-selected="${state.mode === "business"}" class="${state.mode === "business" ? "is-active" : ""}" data-mode="business">My servers</button>
          <button type="button" role="tab" aria-selected="${state.mode === "guest"}" class="${state.mode === "guest" ? "is-active" : ""}" data-mode="guest">Connect a server</button>
        </div>`
      : "";

    let main;
    if (state.mode === "business") {
      const options = state.guilds
        .map((guild) => {
          if (guild.error) return `<optgroup label="${esc(guild.name)}"><option disabled>${esc(guild.error)}</option></optgroup>`;
          const servers = guild.servers.map((server) => `<option value="${esc(`${guild.guildId}|${server.id}`)}"${state.target === `${guild.guildId}|${server.id}` ? " selected" : ""}>${esc(server.label)}${server.connected ? "" : " (offline)"}</option>`);
          const all = guild.servers.length > 1 ? [`<option value="${esc(`${guild.guildId}|all`)}"${state.target === `${guild.guildId}|all` ? " selected" : ""}>All servers (${guild.servers.length})</option>`] : [];
          return `<optgroup label="${esc(guild.name)}">${[...all, ...servers].join("") || "<option disabled>No game servers yet</option>"}</optgroup>`;
        })
        .join("");
      main = state.guilds.length
        ? `<label class="kit-server__field">Game server<select data-target><option value="">Choose a server…</option>${options}</select></label>${priceBlock()}`
        : `<p class="kit-server__hint">Connect a Discord server on your <a href="/app/">Business dashboard</a> to use its game servers here.</p>`;
    } else if (state.guest) {
      main = `<p class="kit-server__hint">Connected to <strong>${esc(state.guest.hostname || state.guest.label)}</strong>. The password is not stored; leaving this page ends the connection.</p>
        <button class="btn btn--ghost btn--sm" type="button" data-disconnect>Disconnect</button>`;
    } else {
      main = `<form class="kit-server__form" data-connect autocomplete="off">
          <label class="kit-server__field">Server IP or host<input name="host" required maxlength="253" placeholder="123.45.67.89" spellcheck="false"></label>
          <label class="kit-server__field">WebRCON port<input name="port" required inputmode="numeric" pattern="[0-9]{4,5}" maxlength="5" placeholder="28016"></label>
          <label class="kit-server__field">WebRCON password<input name="password" type="password" required maxlength="128" autocomplete="off"></label>
          <label class="kit-server__check"><input name="secure" type="checkbox"> Secure connection (wss)</label>
          <button class="btn btn--primary btn--sm" type="submit">Connect</button>
          <p class="kit-server__hint">Kept only while this page is open, then forgotten. Only kit commands are sent.</p>
        </form>`;
    }

    const kits = state.kits
      ? `<div class="kit-server__kits">
          <p class="kit-server__label">Kits on ${esc(state.kits.from || "the server")}</p>
          ${state.kits.names?.length ? `<ul>${state.kits.names.map((name) => `<li><button type="button" data-open-kit="${esc(name)}">${esc(name)}</button></li>`).join("")}</ul>` : '<p class="kit-server__hint">No kits found.</p>'}
          <details><summary>Server's answer</summary><pre>${esc(state.kits.raw ?? "")}</pre></details>
        </div>`
      : "";

    body.innerHTML = `${tabs}${main}
      ${isConnected ? `<div class="kit-actions kit-server__actions">
          <button class="btn btn--primary btn--sm" type="button" data-send${state.busy ? " disabled" : ""}>Send kit</button>
          <button class="btn btn--ghost btn--sm" type="button" data-load${state.busy ? " disabled" : ""}>Load server kits</button>
        </div>` : ""}
      ${kits}
      <ul class="kit-server__log" data-server-log aria-live="polite"></ul>`;
    renderLog();
  }

  body.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const mode = target.closest("[data-mode]")?.dataset.mode;
    if (mode) {
      state.mode = mode;
      state.kits = null;
      return render();
    }
    if (target.closest("[data-disconnect]")) return disconnectGuest();
    if (target.closest("[data-send]")) return sendKit();
    if (target.closest("[data-load]")) return loadKits();
    const kit = target.closest("[data-open-kit]")?.dataset.openKit;
    if (kit) return openKit(kit);
  });
  body.addEventListener("submit", (event) => {
    const form = event.target instanceof HTMLFormElement ? event.target.closest("[data-connect]") : null;
    if (!form) return;
    event.preventDefault();
    connectGuest(form);
  });
  body.addEventListener("change", (event) => {
    const target = event.target;
    if (target.matches?.("[data-target]")) {
      state.target = target.value;
      state.kits = null;
      return render();
    }
    if (target.matches?.("[data-price-amount], [data-price-currency]")) {
      const prices = readPrice();
      prices[builder.kitName()] = {
        amount: Math.max(0, Math.trunc(Number(body.querySelector("[data-price-amount]")?.value) || 0)),
        currency: body.querySelector("[data-price-currency]")?.value ?? "",
      };
      writePrice(prices);
    }
  });

  // The temporary connection ends when the visitor leaves: the server forgets it right away instead of waiting for the idle timeout.
  window.addEventListener("pagehide", () => {
    if (!state.guest) return;
    navigator.sendBeacon?.("/api/kit-rcon/disconnect", new Blob([JSON.stringify({ token: state.guest.token })], { type: "application/json" }));
  });

  (async () => {
    try {
      const res = await fetch("/api/kit-builder/targets", { credentials: "same-origin" });
      const data = await res.json();
      if (data.ok && data.business) {
        state.business = true;
        state.guilds = data.guilds ?? [];
        state.mode = "business";
      }
    } catch {
      /* signed out or offline: the guest connection still works */
    }
    render();
  })();
})();
