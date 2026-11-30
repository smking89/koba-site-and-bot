import { esc, icon, toast, timeAgo } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

// Kill feed by cause: an in-game and a Discord message for each kind of death (traps, vehicles, NPCs,
// scientists, natural deaths) and each server or monument event, plus the in-game events countdown.

export const title = "Death & event messages";
export const subtitle = "A message for every way to die and every server event";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const CHANNEL_LABELS = { pve: "PvE", pvp: "PvP", events: "Events" };
const GROUP_TONES = { trap: "amber", vehicle: "blue", npc: "violet", scientist: "teal", natural: "slate", server: "red", monument: "indigo" };

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">This page is part of the Business dashboard.</p></section>`;
  if (!ctx.session?.guildId) return `<section class="card"><p class="hint">Connect your Discord server in <a href="#/owner">Plan &amp; billing</a> first.</p></section>`;
  return `<div class="dm" data-dm>
    <div data-dm-status></div>
    <section class="card dm-card">
      <div class="card-head"><div><h3>Discord channels</h3><p>Each message goes to the PvE, PvP or Events channel you choose here.</p></div>
        <label class="switch" title="All death and event messages"><input type="checkbox" data-dm-enabled aria-label="Death and event messages on or off"><span></span></label></div>
      <div class="dm-channels" data-dm-channels></div>
    </section>
    <section class="card dm-card" data-countdown>
      <div class="card-head"><div><h3>Server events countdown</h3><p>When a player types the trigger in game, KOBAbot answers in game chat with the events running. One answer per player every 5 minutes; players on cooldown get no answer.</p></div>
        <label class="switch"><input type="checkbox" data-cd-enabled aria-label="Events countdown on or off"><span></span></label></div>
      <div class="dm-countdown">
        <div class="field"><label for="cd-trigger">Trigger word</label><input id="cd-trigger" data-cd-trigger maxlength="60" placeholder="!events"></div>
        <div class="field"><label for="cd-quick">Or a quick-chat phrase</label><input id="cd-quick" data-cd-quick maxlength="80" placeholder="d11_quick_chat_questions_slot_3" spellcheck="false"></div>
        <div class="field"><label for="cd-type">Chat type</label><select id="cd-type" data-cd-type><option value="any">Any chat</option><option value="local">Local</option><option value="team">Team</option><option value="server">Server</option></select></div>
        <button class="btn btn--primary btn--sm" type="button" data-cd-save>Save countdown</button>
      </div>
      <p class="hint dm-countdown__now" data-cd-now></p>
    </section>
    <div class="dm-groups" data-dm-groups><div class="card sk" style="height:220px"></div></div>
    <section class="card dm-card" data-dm-unmatched hidden></section>
    <div class="dm-save"><span class="hint" data-dm-dirty></span><button class="btn btn--primary" type="button" data-dm-save>Save all messages</button></div>
  </div>`;
}

function causeEditor(cause, placeholders) {
  const id = esc(cause.id);
  return `<article class="dm-cause${cause.enabled ? "" : " is-off"}" data-cause="${id}">
    <div class="dm-cause__head">
      <strong>${esc(cause.label)}</strong>
      <div class="row" style="gap:8px">
        <button class="btn btn--ghost btn--xs" type="button" data-dm-test="${id}">Send test</button>
        <label class="switch" title="This message"><input type="checkbox" data-f="enabled" ${cause.enabled ? "checked" : ""} aria-label="${esc(cause.label)} on or off"><span></span></label>
      </div>
    </div>
    <div class="dm-cause__grid">
      <div class="field dm-wide"><label for="ig-${id}">In-game message <label class="dm-inline"><input type="checkbox" data-f="inGameEnabled" ${cause.inGameEnabled ? "checked" : ""}> send in game</label></label>
        <input id="ig-${id}" data-f="inGame" maxlength="240" value="${esc(cause.inGame)}"></div>
      <div class="field dm-wide"><label for="dc-${id}">Discord message</label>
        <textarea id="dc-${id}" data-f="discord" maxlength="1500" rows="2">${esc(cause.discord)}</textarea></div>
      <div class="field"><label for="co-${id}">Colour</label><input id="co-${id}" data-f="color" type="color" value="${esc(cause.color)}"></div>
      <div class="field"><label for="ch-${id}">Discord channel</label><select id="ch-${id}" data-f="channel">${Object.entries(CHANNEL_LABELS).map(([value, label]) => `<option value="${value}"${cause.channel === value ? " selected" : ""}>${label}</option>`).join("")}</select></div>
      <div class="field"><label for="th-${id}">Thumbnail (https link)</label><input id="th-${id}" data-f="thumbnail" inputmode="url" maxlength="500" value="${esc(cause.thumbnail)}" placeholder="https://…"></div>
      <div class="field"><label for="im-${id}">Picture (https link)</label><input id="im-${id}" data-f="image" inputmode="url" maxlength="500" value="${esc(cause.image)}" placeholder="https://…"></div>
    </div>
  </article>`;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-dm]");
  if (!page) return;
  const guild = encodeURIComponent(ctx.session.guildId);
  const groupsEl = page.querySelector("[data-dm-groups]");
  const channelsEl = page.querySelector("[data-dm-channels]");
  const dirtyEl = page.querySelector("[data-dm-dirty]");
  let data = null;
  let channels = [];
  const dirty = new Set();

  const markDirty = (id) => {
    dirty.add(id);
    dirtyEl.textContent = `${dirty.size} unsaved change${dirty.size === 1 ? "" : "s"}`;
    page.querySelector(".dm-save").classList.add("is-dirty");
  };

  const channelSelect = (kind) =>
    `<div class="field"><label for="dmc-${kind}">${CHANNEL_LABELS[kind]} messages</label><select id="dmc-${kind}" data-channel="${kind}"><option value="">Not posted to Discord</option>${channels
      .map((channel) => `<option value="${esc(channel.id)}"${data.channels[kind] === channel.id ? " selected" : ""}>#${esc(channel.name)}</option>`)
      .join("")}</select></div>`;

  const renderAll = () => {
    page.querySelector("[data-dm-enabled]").checked = data.enabled;
    channelsEl.innerHTML = ["pve", "pvp", "events"].map(channelSelect).join("");
    groupsEl.innerHTML = data.groups
      .map((group) => {
        const causes = data.causes.filter((cause) => cause.group === group.id);
        const on = causes.filter((cause) => cause.enabled).length;
        return `<details class="dm-group dm-group--${GROUP_TONES[group.id] ?? "slate"}">
          <summary><span class="dm-group__name">${esc(group.label)}</span><span class="tag">${on} of ${causes.length} on</span><span class="dm-group__chev" aria-hidden="true">▾</span></summary>
          <p class="hint dm-group__hint">Placeholders: ${data.placeholders.map((p) => `<code>${esc(p)}</code>`).join(" ")}. {name} is the player who died (or the player who killed the scientist).</p>
          ${causes.map((cause) => causeEditor(cause, data.placeholders)).join("")}
        </details>`;
      })
      .join("");
    const unmatched = page.querySelector("[data-dm-unmatched]");
    unmatched.hidden = !data.unmatched.length;
    unmatched.innerHTML = data.unmatched.length
      ? `<div class="card-head"><div><h3>Killers KOBAbot did not recognise</h3><p>These names came from your server's kill lines and match no cause above yet. Send this list to KOBA support and they can be added.</p></div></div>
         <ul class="dm-unmatched">${data.unmatched.map((entry) => `<li><code>${esc(entry.raw)}</code><span class="hint">${entry.count}× · last ${esc(timeAgo(entry.lastAt))}</span></li>`).join("")}</ul>`
      : "";
  };

  const load = async () => {
    const [res, chans, countdown] = await Promise.all([
      bridgeGet(`guilds/${guild}/death-messages`),
      bridgeGet(`guilds/${guild}/channels`),
      bridgeGet(`guilds/${guild}/countdown`),
    ]);
    if (!res.ok) {
      groupsEl.innerHTML = "";
      page.querySelector("[data-dm-status]").innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>KOBAbot did not answer</strong><p class="hint" style="margin-top:4px">${esc(res.error || "Check that it is online.")}</p></div></div>`;
      return;
    }
    data = res;
    channels = Array.isArray(chans.channels) ? chans.channels : [];
    renderAll();
    if (countdown.ok) {
      page.querySelector("[data-cd-enabled]").checked = countdown.enabled;
      page.querySelector("[data-cd-trigger]").value = countdown.trigger;
      page.querySelector("[data-cd-quick]").value = countdown.quickChat;
      page.querySelector("[data-cd-type]").value = countdown.chatType;
      const running = countdown.active.flatMap((server) => server.events.map((event) => `${server.label}: ${event.label} (${event.minutesAgo}m ago)`));
      page.querySelector("[data-cd-now]").textContent = running.length ? `Running now: ${running.join(" · ")}` : "No events seen recently on your servers.";
    }
  };

  const collect = () => {
    const causes = {};
    for (const id of dirty) {
      if (id.startsWith("channel:") || id === "enabled") continue;
      const el = page.querySelector(`[data-cause="${CSS.escape(id)}"]`);
      if (!el) continue;
      const value = (field) => el.querySelector(`[data-f="${field}"]`);
      causes[id] = {
        enabled: value("enabled").checked,
        inGameEnabled: value("inGameEnabled").checked,
        inGame: value("inGame").value,
        discord: value("discord").value,
        color: value("color").value,
        channel: value("channel").value,
        thumbnail: value("thumbnail").value.trim(),
        image: value("image").value.trim(),
      };
    }
    const chosen = Object.fromEntries([...page.querySelectorAll("[data-channel]")].map((select) => [select.dataset.channel, select.value || null]));
    return { enabled: page.querySelector("[data-dm-enabled]").checked, channels: chosen, causes };
  };

  const save = async () => {
    const button = page.querySelector("[data-dm-save]");
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/death-messages`, "PUT", collect());
    button.disabled = false;
    if (!res.ok) return toast(res.error || "The messages could not be saved.", "error");
    dirty.clear();
    dirtyEl.textContent = "";
    page.querySelector(".dm-save").classList.remove("is-dirty");
    const open = [...page.querySelectorAll(".dm-group[open]")].map((el) => [...page.querySelectorAll(".dm-group")].indexOf(el));
    data = res;
    renderAll();
    open.forEach((index) => page.querySelectorAll(".dm-group")[index]?.setAttribute("open", ""));
    toast(res.message || "Saved.");
  };

  page.addEventListener("input", (event) => {
    const cause = event.target.closest("[data-cause]");
    if (cause) {
      markDirty(cause.dataset.cause);
      if (event.target.dataset.f === "enabled") cause.classList.toggle("is-off", !event.target.checked);
    }
  });
  page.addEventListener("change", (event) => {
    if (event.target.closest("[data-channel]")) markDirty(`channel:${event.target.dataset.channel}`);
    if (event.target.closest("[data-dm-enabled]")) markDirty("enabled");
    const cause = event.target.closest("[data-cause]");
    if (cause) markDirty(cause.dataset.cause);
  });
  page.querySelector("[data-dm-save]").addEventListener("click", save);
  page.addEventListener("click", async (event) => {
    const test = event.target.closest("[data-dm-test]");
    if (!test) return;
    if (dirty.size) return toast("Save your changes first, then send a test.", "error");
    test.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/death-messages/test`, "POST", { causeId: test.dataset.dmTest });
    test.disabled = false;
    toast(res.ok ? res.message || "Test sent." : res.error || "The test could not be sent.", res.ok ? "ok" : "error");
  });
  page.querySelector("[data-cd-save]").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/countdown`, "PUT", {
      enabled: page.querySelector("[data-cd-enabled]").checked,
      trigger: page.querySelector("[data-cd-trigger]").value,
      quickChat: page.querySelector("[data-cd-quick]").value,
      chatType: page.querySelector("[data-cd-type]").value,
    });
    button.disabled = false;
    toast(res.ok ? res.message || "Saved." : res.error || "The countdown could not be saved.", res.ok ? "ok" : "error");
  });
  window.addEventListener("beforeunload", (event) => {
    if (dirty.size && document.body.contains(page)) event.preventDefault();
  });

  load();
}
