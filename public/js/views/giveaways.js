import { esc, fmt, timeAgo, countdown, toast, confirmDialog, icon } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

export const title = "Giveaways";
export const subtitle = "Create, run and draw Discord giveaways for your server";

const linkFor = (guild, channelId) =>
  guild && channelId ? `https://discord.com/channels/${encodeURIComponent(guild)}/${encodeURIComponent(channelId)}` : "";

function endLabel(giveaway) {
  const endsAt = new Date(giveaway.endsAt || 0).getTime();
  if (giveaway.status !== "active") {
    return endsAt ? `ended ${timeAgo(endsAt)}` : "ended";
  }
  if (!endsAt || endsAt <= Date.now()) return "closing now";
  return `ends in ${countdown(endsAt)}`;
}

function statusTag(giveaway) {
  if (giveaway.status === "active") return `<span class="tag tag--green">ACTIVE</span>`;
  if (giveaway.status === "ended") return `<span class="tag">ENDED</span>`;
  return `<span class="tag tag--amber">${esc(giveaway.status || "unknown").toUpperCase()}</span>`;
}

function giveawayRow(giveaway, guild) {
  const winners = giveaway.winnerIds?.length
    ? `<span class="giveaway-winners">Winners: ${giveaway.winnerIds.map((id) => `<span class="mono">${esc(id)}</span>`).join(", ")}</span>`
    : "";
  const discord = linkFor(guild, giveaway.channelId);
  return `<div class="giveaway-row" data-giveaway="${esc(giveaway.id)}">
    <div class="giveaway-row__main">
      <div class="giveaway-row__title">${statusTag(giveaway)} <strong>${esc(giveaway.prize || "Untitled giveaway")}</strong></div>
      <div class="giveaway-row__meta">
        <span>${fmt(giveaway.entries)} ${Number(giveaway.entries) === 1 ? "entry" : "entries"}</span>
        <span>${fmt(giveaway.winners)} ${Number(giveaway.winners) === 1 ? "winner" : "winners"}</span>
        <span>${esc(endLabel(giveaway))}</span>
        ${winners}
      </div>
    </div>
    <div class="giveaway-row__actions">
      ${giveaway.status === "active" ? `<button class="btn btn--sm btn--primary" type="button" data-end-giveaway="${esc(giveaway.id)}">End &amp; draw</button>` : ""}
      ${discord ? `<a class="btn btn--sm btn--ghost" href="${esc(discord)}" target="_blank" rel="noreferrer">Open post ${icon("external")}</a>` : ""}
    </div>
  </div>`;
}

function emptyState(text) {
  return `<div class="empty">${esc(text)}</div>`;
}

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") {
    return `<section class="card">
      <div class="card-head"><div><h3>Business access only</h3><p>Giveaways are managed by the Business account.</p></div></div>
      <p class="hint">Return to your <a href="#/player">player dashboard</a>.</p>
    </section>`;
  }
  const guild = ctx.session?.guildId || state.discord?.guildId || "";
  if (!guild) {
    return `<section class="card">
      <div class="card-head"><div><h3>Connect a Discord server first</h3><p>Giveaways are posted by KOBAbot, so the dashboard needs a server ID.</p></div></div>
      <p class="hint">Open the <a href="#/owner">Business dashboard</a> and connect your Discord server, then come back here.</p>
    </section>`;
  }
  return `
  <section class="card card--accent">
    <div class="row row--between row--wrap" style="gap:10px">
      <div class="row row--wrap" style="gap:8px;min-width:0">
        <span class="giveaway-icon">${icon("gift")}</span>
        <div style="min-width:0">
          <h3 style="margin:0;font-size:14px">Giveaway desk</h3>
          <p class="hint" style="margin-top:3px">Create a Discord giveaway, watch entries arrive, then draw winners when it ends.</p>
        </div>
      </div>
      <button class="btn btn--sm btn--ghost" type="button" data-giveaway-refresh>${icon("refresh")} Refresh</button>
    </div>
    <div class="row row--wrap" style="gap:6px;margin-top:12px">
      <span class="tag tag--mono">guild ${esc(guild)}</span>
      <span class="tag">KOBAbot posts the entry button</span>
      <span class="tag">owners only</span>
    </div>
    <div data-giveaway-status style="margin-top:12px"></div>
  </section>

  <div class="grid cols-3" data-giveaway-stats>
    <div class="stat"><div class="stat__label">Active</div><div class="stat__value">—</div><div class="stat__foot">Loading giveaways</div></div>
    <div class="stat"><div class="stat__label">Entries</div><div class="stat__value">—</div><div class="stat__foot">Across recent giveaways</div></div>
    <div class="stat"><div class="stat__label">Completed</div><div class="stat__value">—</div><div class="stat__foot">Drawn or ended</div></div>
  </div>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head">
        <div><h3>Your giveaways</h3><p>Active and recent draws from KOBAbot</p></div>
        <span class="tag" data-giveaway-count>Loading</span>
      </div>
      <div data-giveaway-list><div class="empty">Loading giveaways…</div></div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Create a giveaway</h3><p>It posts to Discord with an entry button</p></div></div>
      <form class="stack" data-giveaway-form>
        <div class="field">
          <label for="giveaway-prize">Prize</label>
          <input id="giveaway-prize" name="prize" maxlength="200" required placeholder="e.g. Raid Ready kit + 10,000 coins">
          <span class="hint">Shown in the Discord embed and the entry panel.</span>
        </div>
        <div class="grid cols-2" style="gap:10px">
          <div class="field">
            <label for="giveaway-winners">Winners</label>
            <input id="giveaway-winners" name="winners" type="number" min="1" max="25" value="1" required>
          </div>
          <div class="field">
            <label for="giveaway-hours">Duration (hours)</label>
            <input id="giveaway-hours" name="hours" type="number" min="1" max="720" value="24" required>
          </div>
        </div>
        <div class="field">
          <label for="giveaway-channel">Discord channel</label>
          <select id="giveaway-channel" name="channelId" required>
            <option value="">Loading channels…</option>
          </select>
          <span class="hint">KOBAbot needs permission to send messages and add reactions here.</span>
        </div>
        <button class="btn btn--primary btn--block" type="submit">Post giveaway ${icon("arrow")}</button>
      </form>
      <p class="hint" style="margin-top:12px">Entries are collected by KOBAbot's entry button. Nobody can enter twice, and the winner count is drawn from the weighted entry pool when you end the giveaway.</p>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  if (ctx.session?.role !== "owner") return;
  const guild = ctx.session?.guildId || ctx.state?.discord?.guildId || "";
  if (!guild) return;

  const statusEl = root.querySelector("[data-giveaway-status]");
  const statsEl = root.querySelector("[data-giveaway-stats]");
  const listEl = root.querySelector("[data-giveaway-list]");
  const countEl = root.querySelector("[data-giveaway-count]");
  const form = root.querySelector("[data-giveaway-form]");
  const channelSelect = root.querySelector("#giveaway-channel");
  let giveaways = [];
  let channels = [];

  const showStatus = (html) => {
    statusEl.innerHTML = html;
  };

  const renderStats = () => {
    const active = giveaways.filter((g) => g.status === "active");
    const entries = giveaways.reduce((sum, g) => sum + (Number(g.entries) || 0), 0);
    const completed = giveaways.filter((g) => g.status !== "active").length;
    statsEl.innerHTML = `
      <div class="stat"><div class="stat__label">Active</div><div class="stat__value">${fmt(active.length)}</div><div class="stat__foot">${active.length ? "Collecting entries now" : "Ready for your next drop"}</div></div>
      <div class="stat"><div class="stat__label">Entries</div><div class="stat__value">${fmt(entries)}</div><div class="stat__foot">Across ${fmt(giveaways.length)} recent giveaway${giveaways.length === 1 ? "" : "s"}</div></div>
      <div class="stat"><div class="stat__label">Completed</div><div class="stat__value">${fmt(completed)}</div><div class="stat__foot">Drawn or ended</div></div>`;
  };

  const renderList = () => {
    countEl.textContent = `${giveaways.length} total`;
    if (!giveaways.length) {
      listEl.innerHTML = `<div class="empty">No giveaways yet. Create your first one on the right.</div>`;
      return;
    }
    const active = giveaways.filter((g) => g.status === "active");
    const past = giveaways.filter((g) => g.status !== "active");
    listEl.innerHTML = `${
      active.length
        ? `<div class="giveaway-section-label">Active</div>${active.map((g) => giveawayRow(g, guild)).join("")}`
        : ""
    }${
      past.length
        ? `<div class="giveaway-section-label">Recent</div>${past.map((g) => giveawayRow(g, guild)).join("")}`
        : ""
    }`;
    listEl.querySelectorAll("[data-end-giveaway]").forEach((button) => {
      button.addEventListener("click", () => endGiveaway(button.dataset.endGiveaway, button));
    });
  };

  const loadChannels = async () => {
    const res = await bridgeGet(`guilds/${encodeURIComponent(guild)}/channels`);
    channels = Array.isArray(res.channels) ? res.channels : [];
    channelSelect.innerHTML = channels.length
      ? channels.map((channel) => `<option value="${esc(channel.id)}">#${esc(channel.name)}</option>`).join("")
      : `<option value="">No text channels found</option>`;
    channelSelect.disabled = !channels.length;
  };

  const loadGiveaways = async () => {
    showStatus(`<div class="row" style="gap:8px"><span class="dot dot--accent-text"></span><span class="hint">Syncing with KOBAbot…</span></div>`);
    const res = await bridgeGet(`guilds/${encodeURIComponent(guild)}/giveaways`);
    if (!res.ok) {
      listEl.innerHTML = emptyState("Giveaways could not be loaded.");
      countEl.textContent = "Offline";
      showStatus(`<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>KOBAbot bridge unavailable</strong><p class="hint" style="margin-top:4px">${esc(res.error || "Start KOBAbot with BRIDGE_SECRET set, then refresh.")}</p></div></div>`);
      renderStats();
      return;
    }
    giveaways = Array.isArray(res.giveaways) ? res.giveaways : [];
    renderStats();
    renderList();
    showStatus(`<div class="row row--wrap" style="gap:8px"><span class="dot dot--green"></span><span class="hint">Connected to KOBAbot · ${giveaways.filter((g) => g.status === "active").length} active</span></div>`);
  };

  const endGiveaway = async (id, button) => {
    const giveaway = giveaways.find((g) => g.id === id);
    if (!giveaway) return;
    const ok = await confirmDialog({
      title: "End giveaway and draw winners?",
      message: `This closes <strong>${esc(giveaway.prize)}</strong> immediately and draws ${fmt(giveaway.winners)} winner${Number(giveaway.winners) === 1 ? "" : "s"} from ${fmt(giveaway.entries)} entries. This cannot be undone.`,
      confirmLabel: "End & draw",
      danger: true,
    });
    if (!ok) return;
    button.disabled = true;
    const res = await bridgeSend(`guilds/${encodeURIComponent(guild)}/giveaways/${encodeURIComponent(id)}/end`, "POST", {
      actor: ctx.session?.name || "dashboard",
    });
    if (!res.ok) {
      button.disabled = false;
      toast(res.error || "Could not end the giveaway.", "error");
      return;
    }
    const winners = Array.isArray(res.winners) ? res.winners : [];
    toast(winners.length ? `Winners drawn: ${winners.join(", ")}` : "Giveaway ended with no entries.", winners.length ? "ok" : "info");
    await loadGiveaways();
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const data = Object.fromEntries(new FormData(form));
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    const res = await bridgeSend(`guilds/${encodeURIComponent(guild)}/giveaways`, "POST", {
      prize: String(data.prize || "").trim(),
      winners: Number(data.winners) || 1,
      hours: Number(data.hours) || 24,
      channelId: String(data.channelId || ""),
      actor: ctx.session?.name || "dashboard",
    });
    button.disabled = false;
    if (!res.ok) {
      toast(res.error || "Could not create the giveaway.", "error");
      return;
    }
    form.reset();
    form.querySelector('[name="winners"]').value = "1";
    form.querySelector('[name="hours"]').value = "24";
    toast("Giveaway posted to Discord.", "ok");
    await loadGiveaways();
  });

  root.querySelector("[data-giveaway-refresh]")?.addEventListener("click", async () => {
    await Promise.all([loadChannels(), loadGiveaways()]);
  });

  (async () => {
    await loadChannels();
    await loadGiveaways();
  })();
}
