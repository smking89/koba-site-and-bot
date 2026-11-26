import { esc, fmt, icon, timeAgo, toast } from "../ui.js";
import { addPlanServer, botStatus, botOverview, bridgeGet, bridgeSend, checkoutPlan, checkoutLifetime, getPlan, openBillingPortal, planChanges, planSeat, planStepUp, previewPlanServer, removePlanServer, saveGuild, startTrial, unlinkGuild } from "../api.js";
import { profileHero, mountProfile } from "../profile.js";
import { regionCode, regionLabel } from "../regions.js";

// A network with 20+ game servers should not render one long table per page load.
const SERVER_PAGE_SIZE = 8;
let serverPage = 0;

const clampServerPage = (count, page) => {
  const last = Math.max(0, Math.ceil(count / SERVER_PAGE_SIZE) - 1);
  return Math.max(0, Math.min(Math.trunc(Number(page) || 0), last));
};

const serverRowsMarkup = (servers, page) => {
  const start = clampServerPage(servers.length, page) * SERVER_PAGE_SIZE;
  const visible = servers.slice(start, start + SERVER_PAGE_SIZE);
  if (!visible.length) {
    return `<tr><td colspan="4"><div class="empty">No game servers yet — add one with <span class="mono">/setup</span>.</div></td></tr>`;
  }
  return visible
    .map(
      (s) =>
        `<tr><td><strong>${esc(s.label)}</strong></td><td class="num">${s.players ?? "—"}${s.maxPlayers ? `/${s.maxPlayers}` : ""}</td><td class="dim">${s.wipes?.length ?? 0}</td><td><span class="tag ${s.connected ? "tag--green" : "tag--red"}">${s.connected ? "connected" : "offline"}</span></td></tr>`,
    )
    .join("");
};

const serverPagerMarkup = (servers, page) => {
  if (servers.length <= SERVER_PAGE_SIZE) return "";
  const current = clampServerPage(servers.length, page);
  const last = Math.max(0, Math.ceil(servers.length / SERVER_PAGE_SIZE) - 1);
  const start = current * SERVER_PAGE_SIZE;
  const shown = Math.min(servers.length, start + SERVER_PAGE_SIZE);
  return `<div class="row row--between" style="padding:10px 16px 12px;gap:8px">
          <span class="hint">Showing ${start + 1}–${shown} of ${servers.length} game servers</span>
          <div class="row" style="gap:6px">
            <button class="btn btn--xs btn--ghost" type="button" data-servers-page="${current - 1}" ${current === 0 ? "disabled" : ""}>Previous</button>
            <button class="btn btn--xs btn--ghost" type="button" data-servers-page="${current + 1}" ${current >= last ? "disabled" : ""}>Next</button>
          </div>
        </div>`;
};

export const title = "Business dashboard";
export function subtitle() {
  return "KOBAbot link, game servers, health checks and every bot setting";
}

export function render(state, ctx) {
  serverPage = 0;
  const hero = profileHero({
    session: ctx?.session,
    displayName: ctx?.session?.name ?? "Business account",
    compact: true,
    tags: `<span class="tag tag--green">Business account</span>${ctx?.session?.founder ? `<span class="tag tag--founder" title="Founder lifetime owner">★ Founder</span>` : ""}${ctx?.session?.region ? `<span class="tag" title="${esc(regionLabel(ctx.session.region))}">${esc(regionCode(ctx.session.region))}</span>` : ""}${ctx?.session?.email ? `<span class="tag tag--mono">${esc(ctx.session.email)}</span>` : ""}`,
    subtitle: "Your owner profile · the avatar and banner also appear in the sidebar",
  });
  return `
  ${hero}
  <section class="card card--accent" data-bot-status>
    <div class="row" style="gap:10px"><span class="sk" style="width:16px;height:16px;border-radius:50%"></span><span class="hint">Checking the KOBAbot bridge…</span></div>
  </section>
  <section class="card" data-plan-card>
    <div class="card-head">
      <div><h3>Plan &amp; trial</h3><p data-plan-sub>Start your 2-month Pro or Max trial from here — no card required.</p></div>
      <span class="tag" data-plan-badge>checking</span>
    </div>
    <div data-plan-body><p class="hint">Loading plan status…</p></div>
  </section>
  <p class="hint" style="margin:2px 2px 0">KOBA staff tools (quote leads, blocks and undelivered email) are on the staff dashboard at admin.koba.games.</p>
  <div data-bot-body></div>`;
}

const tagFor = (status) => (status === "ok" ? "tag--green" : status === "warn" ? "tag--amber" : "tag--red");

/** Stripe amounts are minor units; the sign is shown by the word "credit" instead. */
const fmtMoney = (minor, currency = "usd") => {
  const units = Math.abs(Number(minor) || 0) / 100;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: String(currency || "usd").toUpperCase() }).format(units);
  } catch {
    return `$${units.toFixed(2)}`;
  }
};

function control(field) {
  const attrs = `data-path="${esc(field.path)}" data-type="${esc(field.type)}" data-multiple="${field.multiple ? "1" : "0"}"`;
  const help = field.help ? `<span class="hint">${esc(field.help)}</span>` : "";
  if (field.type === "boolean") {
    return `<div class="toggle-row">
      <div class="toggle-row__text"><strong>${esc(field.label)}</strong>${field.help ? `<span>${esc(field.help)}</span>` : ""}</div>
      <label class="switch"><input type="checkbox" ${attrs} ${field.value ? "checked" : ""} aria-label="${esc(field.label)}"><span></span></label>
    </div>`;
  }
  if (field.type === "select") {
    const options = (field.options ?? []).map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(field.value) ? "selected" : ""}>${esc(o.label ?? o.value)}</option>`).join("");
    return `<div class="field"><label>${esc(field.label)}</label><select ${attrs}>${options}</select>${help}</div>`;
  }
  if (field.type === "json") {
    const raw = typeof field.value === "object" ? JSON.stringify(field.value) : field.value ?? "";
    return `<div class="field"><label>${esc(field.label)}</label><textarea rows="3" spellcheck="false" ${attrs}>${esc(raw)}</textarea>${help}</div>`;
  }
  const value = field.multiple && Array.isArray(field.value) ? field.value.join(", ") : typeof field.value === "object" ? JSON.stringify(field.value) : field.value ?? "";
  return `<div class="field"><label>${esc(field.label)}</label>
    <input type="${field.type === "number" ? "number" : "text"}" ${attrs} value="${esc(value)}" ${field.min !== null && field.min !== undefined ? `min="${field.min}"` : ""} ${field.max !== null && field.max !== undefined ? `max="${field.max}"` : ""}>
    ${help}</div>`;
}

function configSection(section) {
  const changed = section.fields.filter((f) => f.type !== "boolean").length;
  return `<details class="card config-section" ${changed < 8 ? "open" : ""}>
    <summary>
      <div><strong>${esc(section.label)}</strong><p class="hint">${esc(section.description ?? "")}</p></div>
      <span class="tag">${section.fields.length} setting${section.fields.length === 1 ? "" : "s"}</span>
    </summary>
    <form data-section="${esc(section.id)}" class="config-grid">
      ${section.fields.map(control).join("")}
      <div class="row" style="grid-column:1/-1;justify-content:flex-end">
        <button class="btn btn--sm btn--primary" type="submit">Save ${esc(section.label)}</button>
      </div>
    </form>
  </details>`;
}

export function mount(root, ctx) {
  mountProfile(root, ctx);
  const statusEl = root.querySelector("[data-bot-status]");
  const bodyEl = root.querySelector("[data-bot-body]");
  const planEl = root.querySelector("[data-plan-card]");
  const planBody = planEl?.querySelector("[data-plan-body]");
  const planBadge = planEl?.querySelector("[data-plan-badge]");

  let guild = ctx.session?.guildId || "";
  const checkoutParams = new URLSearchParams(location.search);
  const checkoutState = checkoutParams.get("checkout");
  if (checkoutState === "success") {
    toast("Payment received. Your plan updates as soon as Stripe confirms it.", "ok");
  } else if (checkoutState === "cancelled") {
    toast("Checkout cancelled. No payment was taken.", "info");
  }
  if (checkoutState) {
    checkoutParams.delete("checkout");
    checkoutParams.delete("session_id");
    const query = checkoutParams.toString();
    history.replaceState({}, "", `${location.pathname}${query ? `?${query}` : ""}${location.hash}`);
  }

  const guildForm = `<form data-guild-form class="row row--wrap" style="margin-top:12px">
      <div class="field" style="flex:1 1 240px"><label>Discord server ID</label><input name="guildId" inputmode="numeric" value="${esc(guild)}"></div>
      <div class="field" style="justify-content:flex-end"><label>&nbsp;</label><button class="btn btn--sm btn--primary" type="submit">Connect server</button></div>
    </form>`;

  const statusCard = (status) => `
    <div class="row row--between row--wrap" style="gap:10px">
      <div class="row row--wrap" style="gap:8px">
        ${icon("discord")}
        <h3 style="margin:0;font-size:14px">KOBAbot bridge</h3>
        <span class="tag ${status.online ? "tag--green" : "tag--red"}">${status.online ? "CONNECTED" : "OFFLINE"}</span>
        <span class="hint">${esc(status.bridgeUrl ?? "")}</span>
      </div>
      <div class="row row--wrap">
        <span class="tag tag--mono">secret ${status.secretConfigured ? "set" : "missing"}</span>
        <button class="btn btn--sm btn--ghost" data-refresh type="button">Refresh</button>
      </div>
    </div>
    <div class="row row--wrap" style="margin-top:10px;gap:6px">
      ${status.guild ? `<span class="tag">${esc(status.guild.name)}</span><span class="tag">${fmt(status.guild.members)} members</span><span class="tag">plan ${esc(status.guild.plan ?? "basic")}</span>` : ""}
      ${Number(status.pendingDeletes) ? `<span class="tag tag--amber">${fmt(status.pendingDeletes)} delete${Number(status.pendingDeletes) === 1 ? "" : "s"} pending</span>` : ""}
      <span class="tag">bot v${esc(status.catalog?.version || "?")}</span>
      <span class="tag">${fmt(status.catalog?.commands)} command files</span>
      <span class="tag">${fmt(status.catalog?.panels)} panels</span>
      ${status.health ? `<span class="tag ${status.health.discordReady ? "tag--green" : "tag--red"}">discord ${status.health.discordReady ? "ready" : "not ready"}</span><span class="tag">${fmt(status.health.guilds)} guilds</span><span class="tag">up ${fmt(Math.round((status.health.uptimeSec ?? 0) / 60))} min</span>${Number.isFinite(status.health.ping) ? `<span class="tag">ping ${status.health.ping}ms</span>` : ""}` : ""}
    </div>
    ${status.healthError ? `<div class="note note--warn" style="margin-top:12px"><span>${icon("bolt")}</span><div><strong>Health check failed</strong><p class="hint" style="margin-top:4px">${esc(status.healthError)}</p></div></div>` : ""}
    ${
      status.error
        ? `<div class="note note--warn" style="margin-top:12px"><span>${icon("bolt")}</span><div><strong>Bridge not available</strong><p class="hint" style="margin-top:4px">${esc(status.error)}</p>
            <p class="hint" style="margin-top:6px">Start KOBAbot with <span class="mono">BRIDGE_SECRET</span> set (24+ chars), then set the same value on this dashboard and restart it.</p></div></div>`
        : ""
    }
    ${!guild ? guildForm : ""}`;

  const loadStatus = async () => {
    statusEl.innerHTML = `<div class="row" style="gap:10px"><span class="hint">Checking the KOBAbot bridge…</span></div>`;
    const status = await botStatus(guild);
    statusEl.innerHTML = statusCard(status);
    statusEl.querySelector("[data-refresh]")?.addEventListener("click", () => loadStatus());
    statusEl.querySelector("[data-guild-form]")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const value = new FormData(e.target).get("guildId");
      const res = await saveGuild(String(value ?? "").trim());
      if (!res.ok) return toast(res.error || "Could not save that server ID.", "error");
      guild = res.guildId;
      ctx.session.guildId = guild;
      toast("Server connected.", "ok");
      await loadStatus();
      await loadPlan();
      await loadOverview();
    });
    return status;
  };

  const loadPlan = async () => {
    if (!planBody || !planBadge) return;
    const disconnectButton = guild
      ? `<button class="btn btn--sm btn--ghost" type="button" data-disconnect-guild>Disconnect server</button>`
      : "";
    // The card subtitle promises a trial; a revoked account is not eligible.
    const markRevoked = () => {
      planBadge.textContent = "revoked";
      planBadge.className = "tag";
      const sub = planBody.closest(".card")?.querySelector("[data-plan-sub]");
      if (sub) sub.textContent = "On Basic while a chargeback is open — access returns once it is resolved.";
    };
    const revokedNote = `<div class="note note--warn" style="margin-top:10px"><span>${icon("bolt")}</span><div><strong>Plan revoked after a chargeback</strong><p class="hint" style="margin-top:4px">KOBAbot treats this account as Basic. Access returns when the dispute is won, or straight away if you pay for a plan again. Questions: <a href="mailto:business@koba.games">business@koba.games</a>.</p></div></div>`;
    if (!guild) {
      planBadge.textContent = "waiting for server";
      planBody.innerHTML = `<div class="note"><span>${icon("discord")}</span><div><strong>Connect your Discord server to start a trial</strong><p class="hint" style="margin-top:4px">KOBAbot must be in the server, and you must be its owner or have Manage Server. The trial gives you Pro or Max access for 60 days on one Discord server and one game server.</p></div></div>`;
      return;
    }
    // The hold is visible before any Discord link or bridge answer, because the
    // reason matters more here than the next step.
    if (ctx.session?.revoked) {
      markRevoked();
      planBody.innerHTML = `${revokedNote}<div class="row row--wrap" style="margin-top:10px;gap:8px">${disconnectButton}</div>`;
      return;
    }
    if (!ctx.session?.discordId) {
      planBadge.textContent = "Discord needed";
      planBody.innerHTML = `<div class="note note--warn"><span>${icon("discord")}</span><div><strong>Link Discord first</strong><p class="hint" style="margin-top:4px">The trial is tied to the Discord account that manages this server. Link Discord, then start the trial here.</p><div class="row row--wrap" style="margin-top:10px;gap:8px"><a class="btn btn--sm btn--primary" href="#/link">${icon("discord")} Link Discord</a>${disconnectButton}</div></div></div>`;
      return;
    }
    planBadge.textContent = "checking";
    const result = await getPlan(guild);
    if (!result.ok) {
      planBadge.textContent = "unavailable";
      planBody.innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>Could not load the plan</strong><p class="hint" style="margin-top:4px">${esc(result.error || "KOBAbot did not answer.")}</p><div class="row" style="margin-top:10px;gap:8px">${disconnectButton}</div></div></div>`;
      return;
    }
    const plan = result.plan ?? { id: "basic", label: "Basic" };
    const limits = plan.limits ?? {};
    const lifetime = result.lifetime ?? {};
    const founderTag = lifetime.owned
      ? `<span class="tag tag--founder" title="Founder lifetime plan">★ Founder · ${lifetime.owned === "max" ? "Max" : "Pro"} for life</span>`
      : "";
    const addon = result.addon ?? {};
    const extraServers = Math.max(0, Number(addon.extraServers) || 0);
    const addonMax = Number(addon.max) || 10;
    const addonTag = extraServers > 0
      ? `<span class="tag tag--green">${extraServers} extra server${extraServers === 1 ? "" : "s"}</span>`
      : "";
    // Both intervals are offered when the site has a price for each. Stripe cannot
    // mix them on one subscription, so a mismatch is the server's 409 to answer.
    const addServerButtons = addon.available && extraServers < addonMax
      ? [
          addon.monthly ? `<button class="btn btn--sm btn--ghost" type="button" data-add-server="month">Add a game server · $4.99/mo</button>` : "",
          addon.yearly ? `<button class="btn btn--sm btn--ghost" type="button" data-add-server="year">Add a game server · $49.90/yr</button>` : "",
        ].filter(Boolean).join("")
      : "";
    // Removing is the other half of the proration story: the unused time comes
    // back as a credit on the next invoice instead of billing forever.
    const removeServerButton = addon.available && extraServers > 0
      ? `<button class="btn btn--sm btn--ghost" type="button" data-remove-server>Remove a game server</button>`
      : "";
    const seats = result.seats ?? null;
    const seatTag = seats?.active
      ? `<span class="tag" title="Discord-server seats included with your plan">${seats.used}/${seats.limit} seats · ${seats.included} included</span>`
      : "";
    const seatHistory = (seats?.history ?? []).slice(0, 3);
    const seatHistoryLine = seatHistory.length
      ? `<p class="hint" style="margin-top:8px">Recent seat moves: ${seatHistory
          .map((entry) => `${entry.action === "attach" ? "Attached" : entry.action === "detach" ? "Released" : "Moved"} ${esc(entry.name || entry.guildId)} · ${timeAgo(entry.at)}`)
          .join(" · ")}</p>`
      : "";
    const attachedHere = Boolean(seats?.active && seats.servers?.some((seat) => String(seat.id) === String(guild)));
    const seatButton = seats?.active
      ? attachedHere
        ? `<button class="btn btn--sm btn--ghost" type="button" data-seat="detach">Release this server</button>`
        : seats.used < seats.limit
          ? `<button class="btn btn--sm btn--ghost" type="button" data-seat="attach">Use a seat here</button>`
          : `<span class="hint">All ${seats.limit} seats are in use.</span>`
      : "";
    // Swap: move the seat from another attached server straight onto this one.
    const otherSeats = (seats?.servers ?? []).filter((seat) => String(seat.id) !== String(guild));
    const seatSwap = seats?.active && !attachedHere && otherSeats.length
      ? `<select data-seat-from aria-label="Server to move the seat from" style="min-height:32px;max-width:210px">${otherSeats.map((seat) => `<option value="${esc(seat.id)}">${esc(seat.name || seat.id)}</option>`).join("")}</select><button class="btn btn--sm btn--ghost" type="button" data-seat="transfer">Move that seat here</button>`
      : "";
    const bundleHint = addon.bundle
      ? `<span class="hint">Extra servers are billed monthly or yearly. On a 3- or 6-month plan, contact business@koba.games to add one.</span>`
      : "";
    const linkHint = addon.linkRequired
      ? `<span class="hint">Link Discord to add game servers. <a href="#/link">Link now</a></span>`
      : "";
    const requested = String(ctx.session?.requestedPlan || "").toLowerCase();
    planBadge.textContent = plan.trial ? "trial active" : plan.id === "basic" ? "free plan" : "active";
    planBadge.className = `tag ${plan.trial ? "tag--green" : plan.id === "basic" ? "" : "tag--green"}`;
    const trialEnds = plan.expiresAt ? new Date(plan.expiresAt).toLocaleDateString() : "";
    const summary = `<div class="row row--wrap" style="gap:8px"><span class="tag tag--mono">${esc(plan.label || plan.id || "Basic")}</span>
      ${plan.trial ? `<span class="tag tag--green">2-month trial${trialEnds ? ` · ends ${esc(trialEnds)}` : ""}</span>` : plan.id !== "basic" ? `<span class="tag tag--green">${esc(plan.source || "active")}${trialEnds ? ` · ends ${esc(trialEnds)}` : ""}</span>` : `<span class="tag">no card required</span>`}
      <span class="hint">${fmt(limits.discordServers ?? 1)} Discord · ${fmt(limits.rconServers ?? 1)} game server${Number(limits.rconServers) === 1 ? "" : "s"}</span>${addonTag}${seatTag}${founderTag}</div>`;
    const portalButton = result.portalAvailable
      ? `<button class="btn btn--sm btn--ghost" type="button" data-billing-portal>Manage billing</button>`
      : "";
    const options = result.checkoutOptions ?? {
      pro: { month: Boolean(result.checkoutAvailable), year: false },
      max: { month: Boolean(result.checkoutAvailable), year: false },
    };
    // Card checkout: pick how often to pay, then the tier. Only periods with a Stripe price are listed.
    const PERIODS = [["month", "Monthly"], ["quarter", "Every 3 months"], ["half", "Every 6 months"], ["year", "Yearly"]];
    const PRICES = {
      pro: { month: "$9.99/mo", quarter: "$26.99 / 3 mo", half: "$49.99 / 6 mo", year: "$99/yr" },
      max: { month: "$17.99/mo", quarter: "$47.99 / 3 mo", half: "$89.99 / 6 mo", year: "$179/yr" },
    };
    const periods = PERIODS.filter(([interval]) => ["pro", "max"].some((tier) => options[tier]?.[interval]));
    const buyButtons = periods.length
      ? `<div class="buy-row">
          <label class="buy-row__period"><span class="sr-only">How often to pay</span>
            <select data-buy-period>${periods.map(([interval, label]) => `<option value="${interval}">${label}</option>`).join("")}</select></label>
          ${["pro", "max"].map((tier) => `<button class="btn btn--sm btn--ghost" type="button" data-buy-plan="${tier}" data-buy-interval="${periods[0][0]}">Buy ${tier === "max" ? "Max" : "Pro"} · <span data-buy-price>${PRICES[tier][periods[0][0]]}</span></button>`).join("")}
        </div>`
      : "";
    const buyChoices = buyButtons
      ? `<span class="hint" style="width:100%">Already decided? Pay by card monthly, every 3 or 6 months, or yearly.</span>${buyButtons}`
      : "";
    // Founder lifetime: one payment, limited slots, slots tied to the tier's own server limits.
    const lifetimeOffer = lifetime.available && !lifetime.owned
      ? lifetime.left > 0
        ? `<div class="founder-offer">
            <div><strong>★ Founder lifetime</strong> <span class="tag tag--amber">${fmt(lifetime.left)} of ${fmt(lifetime.slots)} left</span>
              <p class="hint">Pay once, keep the plan for good: Pro covers 1 game server, Max covers 3. Swap which servers they cover any time. Includes the Founder badge and Discord role.</p></div>
            <div class="row row--wrap" style="gap:8px">
              ${lifetime.pro ? `<button class="btn btn--sm btn--primary" type="button" data-buy-lifetime="pro">Pro for life · $179.99</button>` : ""}
              ${lifetime.max ? `<button class="btn btn--sm btn--primary" type="button" data-buy-lifetime="max">Max for life · $299.99</button>` : ""}
            </div>
            ${result.subscriptionActive ? `<p class="hint">Cancel your current subscription in Manage billing first, so you are not charged twice.</p>` : ""}
          </div>`
        : `<p class="hint" style="width:100%">★ Founder lifetime is sold out.</p>`
      : "";
    if (plan.id !== "basic") {
      const canBuy = !result.subscriptionActive && !lifetime.owned && Boolean(buyButtons);
      const copy = canBuy
        ? `Choose a card plan whenever you're ready to keep ${plan.trial ? "the trial" : "the plan"}.`
        : portalButton
          ? "Use Manage billing to update payment details, switch plans or cancel."
          : "Manage seats, billing and server limits from KOBAbot's <span class=\"mono\">/checkout</span> panel.";
      planBody.innerHTML = `${summary}<p class="hint" style="margin-top:10px">Your ${esc(plan.trial ? "trial" : "plan")} is active. ${copy}</p>${seatHistoryLine}
        <div class="row row--wrap" style="margin-top:10px;gap:8px">${canBuy ? buyChoices : ""}${addServerButtons}${removeServerButton}${bundleHint}${seatButton}${seatSwap}${portalButton}${disconnectButton}${linkHint}</div>${lifetimeOffer}`;
      planBody.querySelectorAll("[data-seat]").forEach((button) =>
        button.addEventListener("click", async () => {
          const action = button.dataset.seat;
          const fromGuildId = planBody.querySelector("[data-seat-from]")?.value || "";
          if (action === "transfer" && !fromGuildId) return toast("Choose the server to move the seat from.", "error");
          button.disabled = true;
          const moved = await planSeat(action, { guildId: guild, ...(action === "transfer" ? { fromGuildId } : {}) });
          button.disabled = false;
          if (!moved.ok) return toast(moved.error || "Could not move that seat.", "error");
          toast(
            action === "detach"
              ? "Seat released — this server is back on Basic."
              : action === "transfer"
                ? "Seat moved to this server."
                : "Seat attached to this server.",
            "ok",
          );
          await loadPlan();
        }),
      );
      // A confirmed change can still be refused: the quote expired while the
      // dialog was open, or Stripe now prices it differently. Ask again with the
      // new figure rather than charging something the customer never saw.
      // An inline field rather than a browser prompt: the code arrives by email
      // and the customer types it without leaving the card they are reading.
      const askCode = (sentTo) =>
        new Promise((resolve) => {
          const form = document.createElement("form");
          form.className = "row row--wrap seat-stepup";
          form.style.cssText = "margin-top:10px;gap:8px;align-items:center";
          form.innerHTML = `<span class="hint">Code sent to ${esc(sentTo)}</span>
            <input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required aria-label="6-digit confirmation code" style="max-width:120px;min-height:32px;letter-spacing:2px">
            <button class="btn btn--sm btn--primary" type="submit">Confirm charge</button>
            <button class="btn btn--sm btn--ghost" type="button" data-stepup-cancel>Cancel</button>`;
          const finish = (value) => {
            form.remove();
            resolve(value);
          };
          form.addEventListener("submit", (event) => {
            event.preventDefault();
            const code = String(form.elements.code?.value || "").trim();
            if (!/^\d{6}$/.test(code)) return toast("Enter the six-digit code from the email.", "error");
            finish(code);
          });
          form.querySelector("[data-stepup-cancel]")?.addEventListener("click", () => finish(null));
          planBody.appendChild(form);
          form.elements.code?.focus();
        });
      const runSeatChange = async (button, op, interval) => {
        button.disabled = true;
        try {
          for (let attempt = 0; attempt < 2; attempt += 1) {
            const preview = await previewPlanServer({ op, quantity: 1, ...(interval ? { interval } : {}) });
            if (!preview.ok) return toast(preview.error || "Could not price that change.", "error");
            const amount =
              preview.amountDue === 0
                ? "No additional charge today."
                : preview.credit
                  ? `About ${preview.formatted} will be credited to your next invoice.`
                  : `About ${preview.formatted} will be added to your next invoice.`;
            const question = op === "remove" ? "Remove one game server?" : "Add one game server?";
            if (!confirm(`${question}\n\n${amount}`)) return;
            const apply = (code) =>
              op === "remove"
                ? removePlanServer(1, preview.proratedAt, preview.amountDue)
                : addPlanServer(1, interval, preview.proratedAt, preview.amountDue, code);
            let result = await apply();
            // Email confirmation: a paid change comes back needing a code. Send
            // one, ask for it, then replay the same quote once.
            if (!result.ok && ["stepup_required", "stepup_expired", "stepup_invalid"].includes(result.code)) {
              const sent = await planStepUp();
              if (!sent.ok) return toast(sent.error || "Could not send a confirmation code.", "error");
              const code = await askCode(sent.sentTo || "your address");
              if (code === null) return toast("No code entered — the change was not made.", "error");
              result = await apply(code);
            }
            if (result.ok) {
              toast(
                op === "remove"
                  ? result.extraServers
                    ? `Extra server removed — ${result.extraServers} left. The unused time is credited to your next invoice.`
                    : "Extra server removed. The unused time is credited to your next invoice."
                  : result.pending
                    ? "Your bank needs to confirm the new charge — finish it under Manage billing."
                    : `Game server added${result.extraServers ? ` (${result.extraServers} extra)` : ""}. KOBAbot applies it within a few minutes.`,
                "ok",
              );
              await loadPlan();
              return;
            }
            // Anything other than a stale or moved quote is a real failure.
            if (result.code !== "quote_expired" && result.code !== "quote_changed") {
              return toast(result.error || "Could not change your servers.", "error");
            }
          }
          toast("The price kept changing. Please try again in a moment.", "error");
        } finally {
          button.disabled = false;
        }
      };
      planBody.querySelectorAll("[data-remove-server]").forEach((button) =>
        button.addEventListener("click", () => runSeatChange(button, "remove")),
      );
      planBody.querySelectorAll("[data-add-server]").forEach((button) =>
        button.addEventListener("click", () => runSeatChange(button, "add", button.dataset.addServer === "year" ? "year" : "month")),
      );
      // The audit log: what each change actually did to the next invoice, so a
      // charge is explainable without opening Stripe.
      const changes = await planChanges();
      if (changes.ok && Array.isArray(changes.changes) && changes.changes.length) {
        const line = document.createElement("p");
        line.className = "hint";
        line.dataset.planChanges = "";
        line.style.marginTop = "10px";
        line.textContent = `Billing changes: ${changes.changes
          .slice(0, 4)
          .map((entry) => {
            const when = timeAgo(entry.at);
            if (entry.op === "cancel") {
              if (entry.status === "scheduled") {
                return `Plan ends ${entry.endsAt ? new Date(entry.endsAt * 1000).toLocaleDateString() : "at period end"} · ${when}`;
              }
              if (entry.status === "resumed") return `Cancellation undone · ${when}`;
              const label = entry.status === "unpaid" ? "Plan unpaid" : entry.status === "incomplete_expired" ? "Checkout expired" : "Plan cancelled";
              return `${label} · ${when}`;
            }
            if (entry.op === "dispute") {
              const money = entry.amountDue === null || entry.amountDue === undefined ? "" : ` ${fmtMoney(entry.amountDue, entry.currency)}`;
              return entry.status === "released" ? `Chargeback returned${money} · ${when}` : `Chargeback${money} · ${when}`;
            }
            // A settled line is what Stripe will bill; before that the stored
            // amount is only the projection the customer was shown.
            const settled = entry.settledAmount !== null && entry.settledAmount !== undefined;
            const value = settled ? entry.settledAmount : entry.amountDue;
            if (value === null || value === undefined) {
              return `${entry.op === "plan" ? "Plan" : entry.op === "remove" ? "−" : "+"} · amount pending · ${when}`;
            }
            const money = `${settled ? "" : "≈"}${fmtMoney(value, entry.settledCurrency || entry.currency)}`;
            if (entry.op === "plan") {
              return `${entry.plan === "max" ? "Max" : "Pro"} ${({ year: "yearly", quarter: "every 3 months", half: "every 6 months", lifetime: "lifetime" })[entry.interval] ?? "monthly"} · ${money} · ${when}`;
            }
            return `${entry.op === "remove" ? "−" : "+"}${entry.quantity} server${entry.quantity === 1 ? "" : "s"} · ${money}${Number(value) < 0 ? " credit" : ""} · ${when}`;
          })
          .join(" · ")}`;
        const exportLink = document.createElement("a");
        exportLink.href = "/api/plan/changes/export";
        exportLink.download = "";
        exportLink.textContent = "Export CSV";
        exportLink.style.marginLeft = "8px";
        line.append(" ");
        line.appendChild(exportLink);
        if (Number(changes.total) > 1000) {
          const note = document.createElement("span");
          note.className = "hint";
          note.textContent = ` (newest 1000 of ${Number(changes.total).toLocaleString()})`;
          line.appendChild(note);
        }
        planBody.appendChild(line);
      }
      return;
    }
    // A chargeback revokes the plan, so do not offer a free trial to an account
    // that disputed a payment; only the paid route restores access.
    if (result.revoked) {
      markRevoked();
      planBody.innerHTML = `${summary}${revokedNote}`;
      return;
    }
    const choices = ["pro", "max"].map((tier) => {
      const label = tier === "max" ? "Max" : "Pro";
      const preferred = requested === tier;
      return `<button class="btn btn--sm ${preferred ? "btn--primary" : "btn--ghost"}" type="button" data-start-trial="${tier}">Start ${label} trial${preferred ? " · selected" : ""}</button>`;
    }).join("");
    planBody.innerHTML = `${summary}
      <p class="hint" style="margin-top:10px">${requested ? `You chose <strong>${esc(requested === "max" ? "Max" : "Pro")}</strong> at sign-up. ` : ""}The trial starts immediately for this server and is once per Discord owner. It covers 1 Discord server and 1 game server.</p>
      <div class="row row--wrap" style="margin-top:10px;gap:8px">${choices}${buyChoices}${portalButton}${disconnectButton}</div>${lifetimeOffer}`;
    planBody.querySelectorAll("[data-buy-plan]").forEach((button) =>
      button.addEventListener("click", async () => {
        const tier = button.dataset.buyPlan;
        const interval = button.dataset.buyInterval || "month";
        button.disabled = true;
        const checkout = await checkoutPlan(tier, interval);
        button.disabled = false;
        if (!checkout.ok || !checkout.url) return toast(checkout.error || "Checkout is not configured yet.", "error");
        location.href = checkout.url;
      }),
    );
    planBody.querySelector("[data-buy-period]")?.addEventListener("change", (event) => {
      const interval = event.target.value;
      planBody.querySelectorAll("[data-buy-plan]").forEach((button) => {
        button.dataset.buyInterval = interval;
        const price = button.querySelector("[data-buy-price]");
        if (price) price.textContent = PRICES[button.dataset.buyPlan]?.[interval] ?? "";
        button.disabled = !options[button.dataset.buyPlan]?.[interval];
      });
    });
    planBody.querySelectorAll("[data-buy-lifetime]").forEach((button) =>
      button.addEventListener("click", async () => {
        button.disabled = true;
        const checkout = await checkoutLifetime(button.dataset.buyLifetime);
        button.disabled = false;
        if (!checkout.ok || !checkout.url) return toast(checkout.error || "Founder checkout is not open yet.", "error");
        location.href = checkout.url;
      }),
    );
    planBody.querySelectorAll("[data-start-trial]").forEach((button) =>
      button.addEventListener("click", async () => {
        const tier = button.dataset.startTrial;
        planBody.querySelectorAll("[data-start-trial]").forEach((entry) => { entry.disabled = true; });
        const started = await startTrial(tier);
        if (!started.ok) {
          planBody.querySelectorAll("[data-start-trial]").forEach((entry) => { entry.disabled = false; });
          toast(started.error || "Could not start the trial.", "error");
          return;
        }
        toast(`${tier === "max" ? "Max" : "Pro"} trial started.`, "ok");
        ctx.session.requestedPlan = undefined;
        await loadPlan();
        await loadStatus();
      }),
    );
  };

  planBody?.addEventListener("click", async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const portal = target.closest("[data-billing-portal]");
    if (portal && !portal.disabled) {
      portal.disabled = true;
      const result = await openBillingPortal();
      if (!result.ok || !result.url) {
        portal.disabled = false;
        toast(result.error || "Billing management is not available yet.", "error");
        return;
      }
      location.href = result.url;
      return;
    }
    const disconnect = target.closest("[data-disconnect-guild]");
    if (disconnect && !disconnect.disabled && guild) {
      disconnect.disabled = true;
      const result = await unlinkGuild(guild);
      if (!result.ok) {
        disconnect.disabled = false;
        toast(result.error || "Could not disconnect that server.", "error");
        return;
      }
      guild = "";
      ctx.session.guildId = "";
      bodyEl.innerHTML = `<div class="empty">Connect a Discord server above to load its KOBAbot controls.</div>`;
      toast("Server disconnected.", "ok");
      await loadStatus();
      await loadPlan();
    }
  });

  const loadOverview = async () => {
    if (!guild) {
      bodyEl.innerHTML = `<div class="empty">Connect a Discord server above to load its KOBAbot controls.</div>`;
      return;
    }
    bodyEl.innerHTML = `<div class="card sk" style="height:140px"></div>`;
    const overview = await botOverview(guild);
    if (!overview.ok) {
      bodyEl.innerHTML = `<div class="card"><p class="hint">${esc(overview.error || "Could not load bot data.")}</p></div>`;
      return;
    }
    const guildInfo = overview.guildInfo?.data;
    const servers = overview.servers?.data?.servers ?? [];
    // Pages render from the response already in hand: changing page must not
    // re-query the bridge for telemetry the view already has.
    serverPage = clampServerPage(servers.length, serverPage);
    const checks = overview.health?.data?.report?.checks ?? [];
    const sections = overview.config?.data?.sections ?? [];
    const setup = overview.setup?.data ?? null;
    const setupReady = Boolean(setup?.layouts?.length && setup?.styles?.length);
    const setupError = overview.setup?.error ?? null;

    bodyEl.innerHTML = `
      <section class="card">
        <div class="card-head">
          <div><h3>${esc(guildInfo?.name ?? "Discord server")}</h3><p>Linked through <span class="mono">/site-link</span> · live bot data</p></div>
          <div class="card-head__actions">
            <span class="tag tag--mono">${esc(guild)}</span>
            <button class="btn btn--sm btn--ghost" type="button" data-reload>Reload</button>
          </div>
        </div>
        <div class="grid cols-3">
          <div class="stat"><div class="stat__label">Game servers</div><div class="stat__value">${servers.length}</div><div class="stat__foot">${servers.filter((s) => s.connected).length} connected</div></div>
          <div class="stat"><div class="stat__label">Players online</div><div class="stat__value">${servers.reduce((n, s) => n + (Number(s.players) || 0), 0)}</div><div class="stat__foot">across ${servers.length} server${servers.length === 1 ? "" : "s"}</div></div>
          <div class="stat"><div class="stat__label">Health</div><div class="stat__value">${checks.filter((c) => c.status === "ok").length}<small>/ ${checks.length}</small></div><div class="stat__foot">${checks.filter((c) => c.status !== "ok").length} need attention</div></div>
        </div>
      </section>

      <div class="grid cols-2">
        <section class="card card--flush">
          <div class="card-head" style="padding:16px 16px 0"><div><h3>Game servers</h3><p>RCON connections and wipe schedules</p></div></div>
          <div class="table-wrap" style="margin-top:10px">
            <table><thead><tr><th>Server</th><th class="num">Players</th><th>Wipes</th><th>Status</th></tr></thead>
              <tbody data-servers-body>${serverRowsMarkup(servers, serverPage)}</tbody>
            </table>
          </div>
          <div data-servers-pager>${serverPagerMarkup(servers, serverPage)}</div>
        </section>

        <section class="card">
          <div class="card-head"><div><h3>Health checks</h3><p>The same checks as <span class="mono">/doctor</span></p></div><button class="btn btn--sm btn--ghost" type="button" data-reload>Re-run</button></div>
          ${
            checks.length
              ? checks
                  .map(
                    (c) => `<div class="check-row">
                      <span class="dot ${c.status === "ok" ? "dot--green" : c.status === "warn" ? "dot--amber" : "dot--red"}"></span>
                      <div style="min-width:0;flex:1"><strong style="font-size:12.5px">${esc(c.label)}</strong><p class="hint">${esc(c.detail ?? "")}</p></div>
                      ${c.fix ? `<button class="btn btn--xs" data-fix="${esc(c.fix.id)}">${esc(c.fix.label ?? "Fix")}</button>` : `<span class="tag ${tagFor(c.status)}">${esc(c.status)}</span>`}
                    </div>`,
                  )
                  .join("")
              : '<div class="empty">No health checks returned.</div>'
          }
        </section>
      </div>

      <section class="card" data-setup-card>
        <div class="card-head"><div><h3>Server setup presets</h3><p>Start from a channel layout and a play style. Preview first; applying only adds missing structure.</p></div><span class="tag">${setupReady ? `${setup.layouts.length} layouts · ${setup.styles.length} styles` : "unavailable"}</span></div>
        ${
          setupReady
            ? `<div class="grid cols-2">
                <div class="field">
                  <label for="setup-layout">Channel layout</label>
                  <select id="setup-layout" data-setup-layout>${setup.layouts.map((entry) => `<option value="${esc(entry.id)}">${esc(entry.label)}</option>`).join("")}</select>
                  <span class="hint">${esc(setup.layouts[0]?.description ?? "Choose what channels to add.")}</span>
                </div>
                <div class="field">
                  <label for="setup-style">Play style</label>
                  <select id="setup-style" data-setup-style>${setup.styles.map((entry) => `<option value="${esc(entry.id)}">${esc(entry.label)}</option>`).join("")}</select>
                  <span class="hint">${esc(setup.styles[0]?.description ?? "Choose the economy and game settings.")}</span>
                </div>
              </div>
              <div class="row row--wrap" style="margin-top:12px;gap:8px">
                <button class="btn btn--sm btn--primary" type="button" data-setup-preview>Preview changes</button>
                <button class="btn btn--sm btn--ghost" type="button" data-setup-apply disabled>Apply preset</button>
                <span class="hint">Applying from the site never grants staff access.</span>
              </div>
              <div class="stack" style="margin-top:12px" data-setup-result><p class="hint">Choose a preset, then preview exactly what it would add.</p></div>`
            : `<div class="note note--warn">${icon("bolt")}<div><strong>Setup presets unavailable</strong><p class="hint" style="margin-top:4px">${esc(setupError || "KOBAbot did not return its setup presets.")}</p></div></div>`
        }
      </section>

      <section class="card">
        <div class="card-head"><div><h3>KOBAbot settings</h3><p>Every section and field KOBAbot exposes to its dashboard — saved straight into KOBAbot</p></div><span class="tag">${sections.length} sections</span></div>
        <div class="stack" data-config>${sections.map(configSection).join("") || '<div class="empty">No settings sections returned.</div>'}</div>
      </section>`;

    bodyEl.querySelectorAll("[data-reload]").forEach((b) => b.addEventListener("click", () => loadOverview()));

    const setupCard = bodyEl.querySelector("[data-setup-card]");
    if (setupCard && setupReady) {
      const layout = setupCard.querySelector("[data-setup-layout]");
      const style = setupCard.querySelector("[data-setup-style]");
      const previewButton = setupCard.querySelector("[data-setup-preview]");
      const applyButton = setupCard.querySelector("[data-setup-apply]");
      const result = setupCard.querySelector("[data-setup-result]");
      let preview = null;
      const markDirty = () => { setupCard.dataset.dirty = "1"; };
      const choice = () => ({ layout: layout.value, style: style.value });
      const resetPreview = () => {
        preview = null;
        applyButton.disabled = true;
        result.innerHTML = '<p class="hint">Choose a preset, then preview exactly what it would add.</p>';
      };
      const showJob = (job) => {
        if (!job) return;
        const problems = Array.isArray(job.problems) ? job.problems : [];
        const done = Array.isArray(job.done) ? job.done : [];
        result.innerHTML = `<div class="note ${problems.length ? "note--warn" : ""}"><span>${icon(problems.length ? "bolt" : "check")}</span><div><strong>${job.status === "done" ? "Preset applied" : job.status === "failed" ? "Preset stopped" : "Applying preset…"}</strong>
          ${done.length ? `<ul class="hint" style="margin:5px 0 0;padding-left:16px">${done.map((entry) => `<li>${esc(entry)}</li>`).join("")}</ul>` : ""}
          ${problems.length ? `<ul class="hint" style="margin:5px 0 0;padding-left:16px">${problems.map((entry) => `<li>${esc(entry)}</li>`).join("")}</ul>` : ""}
        </div></div>`;
      };
      const pollJob = async () => {
        for (let attempt = 0; attempt < 20; attempt += 1) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          const state = await bridgeGet(`guilds/${guild}/setup`);
          if (!state.ok) {
            result.innerHTML = `<p class="hint">${esc(state.error || "Could not read the setup job.")}</p>`;
            return;
          }
          const job = state.job;
          if (!job || job.status !== "running") {
            showJob(job ?? { status: "done", done: ["Setup finished."], problems: [] });
            previewButton.disabled = false;
            if (job?.status === "done") toast("Server preset applied.", "ok");
            return;
          }
          showJob(job);
        }
        result.innerHTML = '<p class="hint">Setup is still running. Refresh this page in a minute to see its result.</p>';
        previewButton.disabled = false;
      };

      layout.addEventListener("change", () => { markDirty(); resetPreview(); });
      style.addEventListener("change", () => { markDirty(); resetPreview(); });
      previewButton.addEventListener("click", async () => {
        markDirty();
        previewButton.disabled = true;
        const res = await bridgeSend(`guilds/${guild}/setup/preview`, "POST", choice());
        previewButton.disabled = false;
        if (!res.ok) {
          result.innerHTML = `<p class="hint">${esc(res.error || "Could not preview that preset.")}</p>`;
          applyButton.disabled = true;
          return;
        }
        preview = res.preview ?? null;
        if (!preview) {
          result.innerHTML = '<p class="hint">No preview returned.</p>';
          return;
        }
        const adds = preview.adds ?? {};
        const changes = preview.changes ?? [];
        applyButton.disabled = false;
        result.innerHTML = `<div class="note"><span>${icon("check")}</span><div><strong>${adds.roles ?? 0} roles · ${adds.categories ?? 0} categories · ${adds.channels ?? 0} channels</strong><p class="hint" style="margin-top:4px">${esc(preview.layout)} with ${esc(preview.style)} settings. Existing structure is reused.</p></div></div>
          <ul class="hint" style="margin:8px 0 0;padding-left:16px">${changes.length ? changes.map((entry) => `<li>${esc(entry.text ?? `${entry.label}: ${entry.from} to ${entry.to}`)}</li>`).join("") : "<li>No economy or game settings would change.</li>"}</ul>`;
      });
      applyButton.addEventListener("click", async () => {
        if (!preview) return;
        markDirty();
        applyButton.disabled = true;
        previewButton.disabled = true;
        const res = await bridgeSend(`guilds/${guild}/setup/apply`, "POST", choice());
        if (!res.ok) {
          showJob({ status: "failed", done: [], problems: [res.error || "Could not apply that preset."] });
          previewButton.disabled = false;
          return;
        }
        showJob(res.job ?? { status: "running", done: [], problems: [] });
        await pollJob();
      });
      if (setup.job?.status === "running") {
        showJob(setup.job);
        pollJob();
      }
    }

    // Both the table body and the pager are replaced in place, so paging is a
    // local re-render with no network round trip and no scroll jump.
    const paintServers = () => {
      const tbody = bodyEl.querySelector("[data-servers-body]");
      const pager = bodyEl.querySelector("[data-servers-pager]");
      if (tbody) tbody.innerHTML = serverRowsMarkup(servers, serverPage);
      if (pager) pager.innerHTML = serverPagerMarkup(servers, serverPage);
      bodyEl.querySelectorAll("[data-servers-page]").forEach(bindServerPager);
    };
    const bindServerPager = (btn) =>
      btn.addEventListener("click", () => {
        const next = Number(btn.dataset.serversPage);
        if (!Number.isFinite(next)) return;
        const clamped = clampServerPage(servers.length, next);
        if (clamped === serverPage) return;
        serverPage = clamped;
        paintServers();
      });
    bodyEl.querySelectorAll("[data-servers-page]").forEach(bindServerPager);

    bodyEl.querySelectorAll("[data-fix]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        const res = await bridgeSend(`guilds/${guild}/health/fix`, "POST", { fix: btn.dataset.fix, actor: ctx.session.name });
        toast(res.ok ? res.message || "Fix applied." : res.error || "Fix failed.", res.ok ? "ok" : "error");
        await loadOverview();
      }),
    );

    bodyEl.querySelectorAll("form[data-section]").forEach((form) =>
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const values = {};
        form.querySelectorAll("[data-path]").forEach((input) => {
          const path = input.dataset.path;
          const type = input.dataset.type;
          if (type === "boolean") values[path] = input.checked;
          else if (type === "number") values[path] = Number(input.value);
          else if (input.dataset.multiple === "1") values[path] = input.value.split(",").map((v) => v.trim()).filter(Boolean);
          else values[path] = input.value;
        });
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        const res = await bridgeSend(`guilds/${guild}/config/${form.dataset.section}`, "PUT", { values, actor: ctx.session.name });
        button.disabled = false;
        toast(res.ok ? `Saved ${res.saved ?? Object.keys(values).length} setting${Object.keys(values).length === 1 ? "" : "s"}.` : res.error || "Save failed.", res.ok ? "ok" : "error");
      }),
    );
  };

  (async () => {
    const [status] = await Promise.all([loadStatus(), loadPlan()]);
    if (guild) await loadOverview();
    else if (status.online) bodyEl.innerHTML = `<div class="empty">Add your Discord server ID to load its controls.</div>`;
  })();
}
