// KOBA staff dashboard. Everything is built with DOM nodes and textContent, never HTML strings, so nothing a customer typed
// can run here. The server decides what each level may see; this file only hides what the server already refuses.

import { initDropzones } from "./dropzone.js";
const app = document.getElementById("app");
let me = null;

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const when = (ms) => (ms ? new Date(ms).toLocaleString() : "—");
const LEVEL_LABEL = { support: "Support", mod: "Mod", admin: "Admin", superadmin: "Superadmin" };

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(path, {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({ ok: false, error: "The server sent an unexpected answer." }));
  if (res.status === 401 && data.reauth) return { ...data, ok: false, reauth: true };
  if ((res.status === 401 || res.status === 403) && data.signIn) {
    me = null;
    renderSignIn(data.error);
    throw new Error("signed out");
  }
  return data;
}

function renderSignIn(message) {
  const params = new URLSearchParams(location.search);
  const error = message || params.get("error");
  if (params.has("error")) history.replaceState(null, "", "/");
  app.className = "";
  app.replaceChildren(
    h("main", { class: "signin" },
      h("div", { class: "signin__card" },
        h("img", { src: "/koba-wordmark.png", alt: "KOBA" }),
        h("h1", {}, "KOBA staff"),
        h("p", {}, "Sign in with the Discord account that has your staff role. Two-factor must be on."),
        error ? h("div", { class: "error", role: "alert" }, error) : null,
        h("a", { class: "btn btn--primary", href: "/api/admin/auth/start" }, "Sign in with Discord"),
      ),
    ),
  );
}

/** Asks for a reason (and optional extra fields), then runs the action. Every staff change needs one. */
function confirmAction({ title, text, confirm = "Confirm", danger = false, fields = [] }) {
  return new Promise((resolve) => {
    const reason = h("textarea", { class: "input", id: "reason", required: true, maxlength: 500 });
    const extra = fields.map((field) => ({ ...field, input: field.render() }));
    const dialog = h("dialog", {},
      h("form", { method: "dialog" },
        h("h2", {}, title),
        h("p", {}, text),
        ...extra.map((field) => h("div", { class: "field" }, h("label", { for: field.input.id }, field.label), field.input)),
        h("div", { class: "field" }, h("label", { for: "reason" }, "Reason (goes into the audit log)"), reason),
        h("div", { class: "actions" },
          h("button", { class: "btn", value: "cancel", formnovalidate: true }, "Cancel"),
          h("button", { class: `btn ${danger ? "btn--danger" : "btn--primary"}`, value: "ok" }, confirm),
        ),
      ),
    );
    dialog.addEventListener("close", () => {
      const ok = dialog.returnValue === "ok" && reason.value.trim();
      const values = Object.fromEntries(extra.map((field) => [field.name, field.input.value]));
      dialog.remove();
      resolve(ok ? { reason: reason.value.trim(), ...values } : null);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

function notice(container, text, kind = "") {
  container.querySelector(":scope > .notice")?.remove();
  if (!text) return;
  container.prepend(h("div", { class: `notice ${kind}`, role: kind === "bad" ? "alert" : "status" }, text));
}
const reauthNote = (container) =>
  notice(container, "", "") ||
  container.prepend(h("div", { class: "notice bad", role: "alert" }, "This needs a recent sign-in. ", h("a", { href: "/api/admin/auth/start" }, "Sign in again"), ", then repeat it."));

const NAV = [
  { id: "overview", label: "Overview", show: () => true },
  { id: "accounts", label: "Accounts", show: () => true },
  { id: "safety", label: "Safety", show: () => me.can.safety },
  { id: "quotes", label: "Quote leads", show: () => true },
  { id: "email", label: "Email", show: () => me.can.email },
  { id: "skins", label: "Skins", show: () => me.can.skins },
  { id: "audit", label: "Audit log", show: () => me.can.audit },
];

function shell(active, ...content) {
  app.className = "";
  app.replaceChildren(
    h("div", { class: "shell" },
      h("nav", { class: "side", "aria-label": "Staff sections" },
        h("a", { class: "side__brand", href: "#overview", "aria-label": "Staff overview", title: "Staff overview" }, h("img", { src: "/koba-wordmark.png", alt: "KOBA" }), h("span", {}, "Staff")),
        NAV.filter((item) => item.show()).map((item) => h("a", { class: "nav", href: `#${item.id}`, "aria-current": item.id === active ? "page" : null }, item.label)),
        h("div", { class: "side__me" },
          h("div", {}, h("strong", {}, me.staff.name)),
          h("div", { class: "soft" }, `${LEVEL_LABEL[me.staff.level]} · until ${new Date(me.staff.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`),
          h("button", { class: "btn btn--sm", type: "button", style: null, onclick: signOut }, "Sign out"),
        ),
      ),
      h("main", { class: "main", id: "main" }, ...content),
    ),
  );
}

async function signOut() {
  await fetch("/api/admin/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
  me = null;
  renderSignIn("You are signed out.");
}

const stat = (value, label) => h("div", { class: "card" }, h("div", { class: "stat__value" }, value), h("div", { class: "stat__label" }, label));
const yes = (value, okText = "on", offText = "off") => h("span", { class: `pill ${value ? "ok" : "warn"}` }, value ? okText : offText);

async function viewOverview() {
  shell("overview", h("h1", {}, "Overview"), h("p", { class: "lead" }, "Accounts, safety and how the site and KOBAbot are doing."), h("p", { class: "muted" }, "Loading…"));
  const data = await api("/api/admin/overview");
  const main = document.getElementById("main");
  if (!data.ok) return notice(main, data.error, "bad");
  const bot = data.bot ?? {};
  main.replaceChildren(
    h("h1", {}, "Overview"),
    h("p", { class: "lead" }, "Accounts, safety and how the site and KOBAbot are doing."),
    h("div", { class: "grid" },
      stat(data.accounts.total, "accounts"),
      stat(data.accounts.business, "business accounts"),
      stat(data.accounts.players, "players"),
      data.accounts.paying !== undefined ? stat(data.accounts.paying, "paying or in trial") : null,
      data.accounts.chargebackHolds !== undefined ? stat(data.accounts.chargebackHolds, "chargeback holds") : null,
      stat(data.blocked.users + data.blocked.guilds, "blocked users and servers"),
      stat(data.quotes.open, "open quote leads"),
      data.email ? stat(data.email.undelivered, "undelivered emails") : null,
    ),
    h("div", { class: "card" },
      h("h2", {}, "Health"),
      h("dl", { class: "facts" },
        h("dt", {}, "KOBAbot"), h("dd", {}, bot.ok ? h("span", { class: "pill ok" }, `online · ${bot.guilds ?? "?"} server(s)`) : h("span", { class: "pill bad" }, bot.error || "unreachable")),
        h("dt", {}, "Site uptime"), h("dd", {}, `${Math.round((data.site.uptimeSec ?? 0) / 60)} min`),
        h("dt", {}, "Stripe"), h("dd", {}, yes(data.site.stripe), " ", yes(data.site.stripeWebhook, "webhook on", "webhook off")),
        h("dt", {}, "Email"), h("dd", {}, yes(data.site.resend), " ", yes(data.site.emailWebhook, "inbound on", "inbound off")),
        h("dt", {}, "Sign-in"), h("dd", {}, yes(data.site.discordSignIn, "Discord on", "Discord off"), " ", yes(data.site.xboxSignIn, "Xbox on", "Xbox off")),
        data.email ? [h("dt", {}, "Last inbound email"), h("dd", {}, when(data.email.lastWebhookAt))] : null,
      ),
    ),
  );
}

async function viewAccounts(query = "") {
  const input = h("input", { class: "input", id: "q", type: "search", value: query, placeholder: me.can.emails ? "Name, email, KOBAid, Discord ID or account ID" : "Name, KOBAid, Discord ID or account ID", autocomplete: "off" });
  const results = h("div", {});
  const form = h("form", { class: "row", onsubmit: (event) => { event.preventDefault(); location.hash = `accounts/${encodeURIComponent(input.value.trim())}`; } },
    h("div", { class: "field" }, h("label", { for: "q" }, "Find an account"), input),
    h("button", { class: "btn btn--primary", type: "submit" }, "Search"),
  );
  shell("accounts", h("h1", {}, "Accounts"), h("p", { class: "lead" }, "Look up a customer. Opening an account is recorded in the audit log."), h("div", { class: "card stack" }, form, results));
  input.focus();
  if (query.length < 2) return results.replaceChildren(h("p", { class: "soft" }, "Type at least 2 characters."));
  const data = await api(`/api/admin/accounts?q=${encodeURIComponent(query)}`);
  if (!data.ok) return notice(results, data.error, "bad");
  if (!data.accounts.length) return results.replaceChildren(h("div", { class: "empty" }, "No accounts match."));
  results.replaceChildren(
    h("div", { class: "table-wrap" },
      h("table", {},
        h("thead", {}, h("tr", {}, h("th", {}, "Name"), h("th", {}, "Type"), h("th", {}, "KOBAid"), me.can.emails ? h("th", {}, "Email") : null, me.can.billing ? h("th", {}, "Plan") : null, h("th", {}, "Joined"))),
        h("tbody", {}, data.accounts.map((account) =>
          h("tr", { class: "click", tabindex: 0, onclick: () => (location.hash = `account/${account.id}`), onkeydown: (event) => event.key === "Enter" && (location.hash = `account/${account.id}`) },
            h("td", {}, account.name),
            h("td", {}, account.role),
            h("td", { class: "mono" }, account.kobaId ?? "—"),
            me.can.emails ? h("td", {}, account.email ?? "—") : null,
            me.can.billing ? h("td", {}, account.plan ?? "basic") : null,
            h("td", {}, new Date(account.createdAt).toLocaleDateString()),
          ),
        )),
      ),
    ),
  );
}

async function viewAccount(id) {
  shell("accounts", h("p", { class: "muted" }, "Loading…"));
  const data = await api(`/api/admin/accounts/${encodeURIComponent(id)}`);
  const main = document.getElementById("main");
  if (!data.ok) return notice(main, data.error, "bad");
  const a = data.account;
  const note = h("textarea", { class: "input", id: "note", maxlength: 1000, placeholder: "What happened, what you told them, what to do next." });
  const billing = a.billing;
  main.replaceChildren(
    h("p", {}, h("a", { href: "#accounts" }, "← Accounts")),
    h("h1", {}, a.name),
    h("p", { class: "lead" }, `${a.role} account · KOBAid ${a.kobaId ?? "none"}`),
    h("div", { class: "grid" },
      h("div", { class: "card" },
        h("h2", {}, "Identity"),
        h("dl", { class: "facts" },
          h("dt", {}, "Account ID"), h("dd", { class: "mono" }, a.id),
          h("dt", {}, "Email"), h("dd", {}, a.email ?? "—"),
          h("dt", {}, "Discord ID"), h("dd", { class: "mono" }, a.discordId ?? "not linked"),
          h("dt", {}, "Xbox sign-in"), h("dd", {}, a.xboxLinked ? "linked" : "not linked"),
          h("dt", {}, "Consoles"), h("dd", {}, a.consoles.length ? a.consoles.map((c) => `${c.platform}: ${c.gamertag}`).join(", ") : "none"),
          h("dt", {}, "Region"), h("dd", {}, a.region ?? "—"),
          h("dt", {}, "Discord servers"), h("dd", { class: "mono" }, a.guildIds.length ? a.guildIds.join(", ") : "none"),
          h("dt", {}, "Joined"), h("dd", {}, when(a.createdAt)),
        ),
      ),
      billing
        ? h("div", { class: "card" },
            h("h2", {}, "Plan"),
            h("dl", { class: "facts" },
              h("dt", {}, "Plan"), h("dd", {}, billing.plan, billing.trial ? " (trial)" : ""),
              h("dt", {}, "Status"), h("dd", {}, billing.status ?? "—"),
              h("dt", {}, "Renews or ends"), h("dd", {}, when(billing.renewsOrEnds)),
              h("dt", {}, "Extra servers"), h("dd", {}, billing.extraServers),
              h("dt", {}, "Chargeback hold"), h("dd", {}, billing.chargebackHold ? h("span", { class: "pill bad" }, "yes") : "no"),
              h("dt", {}, "Stripe customer"), h("dd", { class: "mono" }, billing.stripeCustomer ?? "—"),
            ),
          )
        : null,
      h("div", { class: "card" },
        h("h2", {}, "Safety"),
        a.blocked
          ? h("p", {}, h("span", { class: "pill bad" }, "Blocked"), ` ${a.blocked.reason || ""}`, a.blocked.expiresAt ? h("span", { class: "soft" }, ` · until ${when(a.blocked.expiresAt)}`) : null)
          : h("p", { class: "muted" }, "Not blocked."),
        me.can.safety && a.discordId ? h("a", { class: "btn btn--sm", href: `#safety/${a.discordId}` }, a.blocked ? "Manage block" : "Block this user") : null,
      ),
    ),
    h("div", { class: "card stack" },
      h("h2", {}, "Staff notes"),
      h("form", { class: "stack", onsubmit: async (event) => {
        event.preventDefault();
        const result = await api(`/api/admin/accounts/${encodeURIComponent(a.id)}/notes`, { method: "POST", body: { text: note.value } });
        if (!result.ok) return notice(event.target, result.error, "bad");
        viewAccount(a.id);
      } },
        h("div", { class: "field" }, h("label", { for: "note" }, "Add a note (only staff see it)"), note),
        h("div", {}, h("button", { class: "btn btn--primary", type: "submit" }, "Add note")),
      ),
      a.notes.length
        ? h("div", { class: "table-wrap" }, h("table", {}, h("tbody", {}, a.notes.map((n) => h("tr", {}, h("td", {}, h("div", {}, n.text), h("div", { class: "soft" }, `${n.staffName} · ${when(n.at)}`)))))))
        : h("p", { class: "soft" }, "No notes yet."),
    ),
  );
}

async function viewSafety(prefill = "") {
  shell("safety", h("h1", {}, "Safety"), h("p", { class: "lead" }, "Blocked Discord users and servers. KOBAbot refuses them within a few minutes."), h("p", { class: "muted" }, "Loading…"));
  const data = await api("/api/admin/blacklist");
  const main = document.getElementById("main");
  if (!data.ok) return notice(main, data.error, "bad");
  const kind = h("select", { class: "input", id: "kind" }, h("option", { value: "user" }, "User"), h("option", { value: "guild" }, "Server"));
  const target = h("input", { class: "input mono", id: "target", value: prefill, inputmode: "numeric", placeholder: "Discord ID", autocomplete: "off" });
  const days = h("input", { class: "input", id: "days", type: "number", min: 1, max: me.can.permanentBlocks ? 365 : 30, value: me.can.permanentBlocks ? "" : 7, placeholder: me.can.permanentBlocks ? "Empty = permanent" : "1 to 30" });
  const card = h("div", { class: "card stack" });

  async function change(body, label) {
    const answer = await confirmAction({ title: label, text: "KOBAbot applies this on its next check, within a few minutes.", confirm: label, danger: body.blocked !== false });
    if (!answer) return;
    const result = await api("/api/admin/blacklist", { method: "POST", body: { ...body, reason: answer.reason } });
    if (result.reauth) return reauthNote(card);
    if (!result.ok) return notice(card, result.error, "bad");
    viewSafety();
  }

  const listTable = (rows, kindName) =>
    rows.length
      ? h("div", { class: "table-wrap" }, h("table", {},
          h("thead", {}, h("tr", {}, h("th", {}, "ID"), h("th", {}, "Reason"), h("th", {}, "Added"), h("th", {}, "Until"), h("th", {}, ""))),
          h("tbody", {}, rows.map((entry) => {
            const canLift = me.can.permanentBlocks || entry.expiresAt;
            return h("tr", {},
              h("td", { class: "mono" }, entry.id),
              h("td", {}, entry.reason || "—", entry.source === "stripe" ? h("span", { class: "soft" }, " · chargeback") : null),
              h("td", {}, h("div", {}, when(entry.at)), h("div", { class: "soft" }, entry.by || "")),
              h("td", {}, entry.expiresAt ? when(entry.expiresAt) : "permanent"),
              h("td", {}, canLift ? h("button", { class: "btn btn--sm", type: "button", onclick: () => change({ kind: kindName, id: entry.id, blocked: false }, "Unblock") }, "Unblock") : h("span", { class: "soft" }, "admin only")),
            );
          })),
        ))
      : h("div", { class: "empty" }, "Nobody is blocked.");

  card.append(
    h("h2", {}, "Block someone"),
    h("form", { class: "row", onsubmit: (event) => { event.preventDefault(); change({ kind: kind.value, id: target.value.trim(), days: days.value ? Number(days.value) : undefined }, "Block"); } },
      h("div", { class: "field" }, h("label", { for: "kind" }, "Type"), kind),
      h("div", { class: "field" }, h("label", { for: "target" }, "Discord ID"), target),
      h("div", { class: "field" }, h("label", { for: "days" }, me.can.permanentBlocks ? "Days (optional)" : "Days"), days),
      h("button", { class: "btn btn--primary", type: "submit" }, "Block…"),
    ),
    ...(me.can.permanentBlocks ? [] : [h("p", { class: "soft" }, "Mods can block for up to 30 days. An admin can make it permanent.")]),
  );
  main.replaceChildren(
    h("h1", {}, "Safety"),
    h("p", { class: "lead" }, "Blocked Discord users and servers. KOBAbot refuses them within a few minutes."),
    card,
    h("h2", {}, `Users (${data.users.length})`), listTable(data.users, "user"),
    h("h2", {}, `Servers (${data.guilds.length})`), listTable(data.guilds, "guild"),
  );
}

async function viewQuotes() {
  shell("quotes", h("h1", {}, "Quote leads"), h("p", { class: "muted" }, "Loading…"));
  const data = await api("/api/admin/quotes");
  const main = document.getElementById("main");
  if (!data.ok) return notice(main, data.error, "bad");
  main.replaceChildren(
    h("h1", {}, "Quote leads"),
    h("p", { class: "lead" }, `Requests from the pricing page. ${data.total} stored, newest first.`),
    data.quotes.length
      ? h("div", { class: "table-wrap" }, h("table", {},
          h("thead", {}, h("tr", {}, h("th", {}, "Who"), h("th", {}, "Network"), h("th", {}, "Note"), h("th", {}, "Received"), h("th", {}, "Contacted"))),
          h("tbody", {}, data.quotes.map((lead) => {
            const box = h("input", { type: "checkbox", checked: lead.contacted ? true : null, "aria-label": `Contacted ${lead.name}` });
            box.addEventListener("change", async () => {
              const result = await api("/api/admin/quotes", { method: "POST", body: { id: lead.id, contacted: box.checked } });
              if (!result.ok) { box.checked = !box.checked; notice(main, result.error, "bad"); }
            });
            return h("tr", {},
              h("td", {}, h("div", {}, lead.name), me.can.emails ? h("a", { href: `mailto:${lead.email}` }, lead.email) : null),
              h("td", {}, lead.network, h("div", { class: "soft" }, `${lead.servers} server(s)`)),
              h("td", {}, lead.note || "—"),
              h("td", {}, when(lead.at)),
              h("td", {}, box),
            );
          })),
        ))
      : h("div", { class: "empty card" }, "No quote leads yet."),
  );
}

async function viewEmail() {
  shell("email", h("h1", {}, "Email"), h("p", { class: "muted" }, "Loading…"));
  const [letters, deliveries] = await Promise.all([api("/api/admin/email/undelivered"), api("/api/admin/email/deliveries")]);
  const main = document.getElementById("main");
  if (!letters.ok) return notice(main, letters.error, "bad");
  const card = h("div", { class: "stack" });
  async function act(entry, retry) {
    const label = retry ? "Retry forwarding" : "Delete";
    const answer = await confirmAction({ title: label, text: `${entry.subject || "(no subject)"} from ${entry.from}`, confirm: label, danger: !retry });
    if (!answer) return;
    const result = await api(`/api/admin/email/undelivered/${encodeURIComponent(entry.id)}${retry ? "/retry" : ""}`, { method: retry ? "POST" : "DELETE", body: { reason: answer.reason } });
    if (result.reauth) return reauthNote(card);
    if (!result.ok) return notice(card, result.error, "bad");
    viewEmail();
  }
  card.append(
    h("div", { class: "row" },
      h("p", { class: "muted" }, `Last inbound email: ${when(letters.lastWebhookAt)}. `, deliveries.ok ? `Resend delivery log: ${deliveries.failed ?? 0} failed of ${deliveries.events?.length ?? 0} recent.` : `Resend delivery log unavailable: ${deliveries.error}`),
      h("a", { class: "btn btn--sm", href: "/api/admin/email/undelivered.csv" }, "Export CSV"),
    ),
    letters.deadLetters.length
      ? h("div", { class: "table-wrap" }, h("table", {},
          h("thead", {}, h("tr", {}, h("th", {}, "Received"), h("th", {}, "From"), h("th", {}, "To"), h("th", {}, "Subject"), h("th", {}, "Why it failed"), h("th", {}, ""))),
          h("tbody", {}, letters.deadLetters.map((entry) =>
            h("tr", {},
              h("td", {}, when(entry.at)),
              h("td", {}, entry.from),
              h("td", {}, entry.alias || (entry.to ?? []).join(", ")),
              h("td", {}, entry.subject || "—"),
              h("td", {}, entry.reason),
              h("td", {}, h("div", { class: "row" },
                h("button", { class: "btn btn--sm", type: "button", onclick: () => act(entry, true) }, "Retry"),
                h("button", { class: "btn btn--sm btn--danger", type: "button", onclick: () => act(entry, false) }, "Delete"),
              )),
            ),
          )),
        ))
      : h("div", { class: "empty card" }, "Every inbound email was forwarded."),
  );
  main.replaceChildren(h("h1", {}, "Email"), h("p", { class: "lead" }, "Mail to koba.games addresses that could not be forwarded."), card);
}

async function viewAudit(query = "") {
  const input = h("input", { class: "input", id: "aq", type: "search", value: query, placeholder: "Staff name, action, target or reason" });
  const results = h("div", {});
  shell("audit", h("h1", {}, "Audit log"), h("p", { class: "lead" }, "Every staff action, newest first. Nobody can edit or delete it from here."),
    h("form", { class: "row card", onsubmit: (event) => { event.preventDefault(); location.hash = `audit/${encodeURIComponent(input.value.trim())}`; } },
      h("div", { class: "field" }, h("label", { for: "aq" }, "Filter"), input),
      h("button", { class: "btn", type: "submit" }, "Filter"),
    ),
    h("div", { style: null }, results),
  );
  const data = await api(`/api/admin/audit?q=${encodeURIComponent(query)}`);
  if (!data.ok) return notice(results, data.error, "bad");
  results.replaceChildren(
    data.entries.length
      ? h("div", { class: "table-wrap" }, h("table", {},
          h("thead", {}, h("tr", {}, h("th", {}, "When"), h("th", {}, "Who"), h("th", {}, "Did"), h("th", {}, "Target"), h("th", {}, "Reason"))),
          h("tbody", {}, data.entries.map((entry) =>
            h("tr", {},
              h("td", {}, when(entry.at)),
              h("td", {}, entry.staffName, h("div", { class: "soft" }, LEVEL_LABEL[entry.level] ?? entry.level)),
              h("td", {}, entry.action),
              h("td", { class: "mono" }, entry.target),
              h("td", {}, entry.reason || "—"),
            ),
          )),
        ))
      : h("div", { class: "empty card" }, "Nothing matches."),
    h("p", { class: "soft" }, `${data.total} matching entries; showing up to 200.`),
  );
}

const GEN_LABEL = { both: "Both", new: "New-Gen", old: "Old-Gen" };
const today = () => new Date().toISOString().slice(0, 10);

function readImage(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) return reject(new Error("Use a PNG, JPEG, WebP or GIF picture."));
    if (file.size > 2_000_000) return reject(new Error("Pictures must be under 2 MB."));
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("That picture could not be read."));
    reader.readAsDataURL(file);
  });
}

/* ── skin import helpers ── */
const SKIN_COLUMNS = ["name", "item", "skin_id", "generation", "release_date", "last_seen_date", "image", "tags"];
// Spreadsheets run cells starting with = + - @ (or a tab/return) as formulas, so those get a leading ' (removed again on import).
const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const csvRow = (cells) => cells.map(csvCell).join(",");

function downloadText(filename, text, type = "text/csv") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const link = h("a", { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A starter CSV: the header, then example lines starting with # (skipped on import). */
function skinTemplate() {
  return [
    "# KOBA skin import. One skin per line under the header. Lines starting with # are skipped, so these examples are never imported.",
    "# name: the skin's name | item: base item shortname (see Item shortnames) | skin_id: numbers only, optional",
    "# generation: both, new or old | release_date and last_seen_date: YYYY-MM-DD, optional",
    "# image: an https:// picture address, optional (or use Add pictures with files named by skin ID) | tags: separated by ; optional",
    SKIN_COLUMNS.join(","),
    "# Example Neon AK,rifle.ak,100001,new,2026-11-26,2026-11-26,,neon;bundle",
    "# Example Arctic Hoodie,hoodie,100002,both,2026-10-01,,,winter",
  ].join("\n") + "\n";
}

function skinExport(skins) {
  return [SKIN_COLUMNS.join(","), ...skins.map((skin) => csvRow([skin.name, skin.item, skin.skinId, skin.generation, skin.releasedAt, skin.lastSeenAt, skin.ownImage ? skin.image : "", (skin.tags ?? []).join(";")]))].join("\n") + "\n";
}

const SKINNABLE = new Set(["weapons", "clothing", "armor", "tools", "deployables", "building", "misc"]);
function itemShortnames(items) {
  return [csvRow(["shortname", "name", "category"]), ...items.filter((item) => SKINNABLE.has(item.category)).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)).map((item) => csvRow([item.shortname, item.name, item.category]))].join("\n") + "\n";
}

/** Saves one skin through the normal add/edit endpoint; an existing skin ID updates that skin. */
async function saveSkinRow(data, row) {
  const existing = row.skinId ? data.skins.find((skin) => skin.skinId === row.skinId) : null;
  const imageData = await readImage(row.file);
  const payload = {
    ...(existing ? { id: existing.id, generation: existing.generation, releasedAt: existing.releasedAt, tags: existing.tags, hidden: existing.hidden } : { generation: row.generation || "both" }),
    name: row.name, item: row.item, skinId: row.skinId, lastSeenAt: row.lastSeenAt,
    ...(row.releasedAt ? { releasedAt: row.releasedAt } : {}),
    ...(imageData ? { imageData } : {}),
  };
  return api("/api/admin/skins", { method: "POST", body: payload });
}

/** This week's shop: several skins at once, each marked as seen on the shop date, with optional pictures. */
function weeklyShopDialog(data) {
  return new Promise((resolve) => {
    const date = h("input", { class: "input", id: "wk-date", type: "date", value: today() });
    const list = h("datalist", { id: "wk-items" }, data.items.filter((item) => SKINNABLE.has(item.category)).map((item) => h("option", { value: item.shortname }, item.name)));
    const rowsEl = h("div", { class: "stack" });
    const error = h("div", { class: "notice bad", role: "alert", hidden: true });
    let count = 0;
    let latest = null;
    let total = 0;
    const addRow = () => {
      count += 1;
      const n = count;
      const row = h("fieldset", { class: "card stack", "data-row": "" },
        h("legend", { class: "soft" }, `Skin ${n}`),
        h("div", { class: "row" },
          h("div", { class: "field" }, h("label", { for: `wk-name-${n}` }, "Name"), h("input", { class: "input", id: `wk-name-${n}`, "data-f": "name", maxlength: 80 })),
          h("div", { class: "field" }, h("label", { for: `wk-item-${n}` }, "Item shortname"), h("input", { class: "input mono", id: `wk-item-${n}`, "data-f": "item", list: "wk-items", placeholder: "rifle.ak", autocomplete: "off" })),
        ),
        h("div", { class: "row" },
          h("div", { class: "field" }, h("label", { for: `wk-id-${n}` }, "Skin ID (if known)"), h("input", { class: "input mono", id: `wk-id-${n}`, "data-f": "skinId", inputmode: "numeric", maxlength: 20 })),
          h("div", { class: "field" }, h("label", { for: `wk-file-${n}` }, "Picture (optional)"), h("input", { class: "input", id: `wk-file-${n}`, "data-f": "file", type: "file", "data-dz": "compact", "data-dz-label": "Picture", accept: "image/png,image/jpeg,image/webp,image/gif" })),
        ),
        h("label", { class: "soft", for: `wk-new-${n}` }, h("input", { type: "checkbox", id: `wk-new-${n}`, "data-f": "isNew" }), " New release this week"),
      );
      rowsEl.append(row);
      row.querySelector("[data-f=name]").focus();
    };
    const go = h("button", { class: "btn btn--primary", type: "submit" }, "Save this week's shop");
    const form = h("form", { class: "stack" },
      h("h2", {}, "Add this week's shop"),
      h("p", { class: "muted" }, "Type in the skins from the in-game shop. Each one is marked as in the shop on this date. A skin ID that is already in the table updates that skin instead of adding it again."),
      error, list,
      h("div", { class: "field" }, h("label", { for: "wk-date" }, "Shop date"), date),
      rowsEl,
      h("div", { class: "actions" },
        h("button", { class: "btn", type: "button", onclick: addRow }, "+ Another skin"),
        h("button", { class: "btn", type: "button", onclick: () => dialog.close() }, "Cancel"), go),
    );
    const dialog = h("dialog", { class: "wide" }, form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      error.hidden = true;
      const rows = [...rowsEl.querySelectorAll("[data-row]")].map((el) => {
        const get = (f) => el.querySelector(`[data-f=${f}]`);
        return { el, name: get("name").value.trim(), item: get("item").value.trim().toLowerCase(), skinId: get("skinId").value.trim(), file: get("file").files?.[0], isNew: get("isNew").checked };
      }).filter((row) => row.name || row.item || row.skinId);
      if (!rows.length) {
        error.textContent = "Fill in at least one skin.";
        error.hidden = false;
        return;
      }
      go.disabled = true;
      const problems = [];
      let saved = 0;
      for (const [index, row] of rows.entries()) {
        go.textContent = `Saving ${index + 1} of ${rows.length}…`;
        try {
          const result = await saveSkinRow(latest ?? data, { ...row, lastSeenAt: date.value, releasedAt: row.isNew ? date.value : "" });
          if (!result.ok) throw new Error(result.error);
          latest = result;
          saved += 1;
          total += 1;
          row.el.remove();
        } catch (err) {
          problems.push(`${row.name || row.skinId || "A skin"}: ${err.message}`);
        }
      }
      go.disabled = false;
      go.textContent = "Save this week's shop";
      if (problems.length) {
        error.replaceChildren(h("div", {}, `${saved} saved. These need fixing (they are still in the form):`), ...problems.map((line) => h("div", { class: "soft" }, line)));
        error.hidden = false;
        return;
      }
      dialog.close();
      dialog.remove();
      resolve({ ...latest, saved: total });
    });
    dialog.addEventListener("close", () => {
      if (dialog.isConnected) {
        dialog.remove();
        // Skins already saved before Cancel still count, so the table refreshes.
        resolve(latest ? { ...latest, saved: total } : null);
      }
    });
    document.body.append(dialog);
    dialog.showModal();
    addRow();
    addRow();
    addRow();
  });
}

/** Many pictures at once: each file named by its skin ID (102428.png) goes on that skin. */
async function addPicturesByIds(data, files, onProgress) {
  const done = [];
  const skipped = [];
  let last = null;
  for (const [index, file] of [...files].entries()) {
    onProgress?.(index + 1, files.length);
    const id = (file.name.match(/^(\d{1,20})\.(png|jpe?g|webp|gif)$/i) ?? [])[1];
    const skin = id ? (last ?? data).skins.find((entry) => entry.skinId === id) : null;
    if (!skin) {
      skipped.push(`${file.name}: ${id ? "no skin has that ID" : "name the file by its skin ID, like 102428.png"}`);
      continue;
    }
    try {
      const imageData = await readImage(file);
      const result = await api("/api/admin/skins", { method: "POST", body: { id: skin.id, name: skin.name, item: skin.item, skinId: skin.skinId, generation: skin.generation, releasedAt: skin.releasedAt, lastSeenAt: skin.lastSeenAt, tags: skin.tags, hidden: skin.hidden, imageData } });
      if (!result.ok) throw new Error(result.error);
      last = result;
      done.push(skin.name);
    } catch (err) {
      skipped.push(`${file.name}: ${err.message}`);
    }
  }
  return { result: last, done, skipped };
}

/** Add or edit one skin. Resolves with the server's answer, or null when cancelled. */
function skinDialog(skin, items) {
  return new Promise((resolve) => {
    const field = (label, input, hint) => h("div", { class: "field" }, h("label", { for: input.id }, label), input, hint ? h("span", { class: "soft" }, hint) : null);
    const list = h("datalist", { id: "skin-items" }, items.map((item) => h("option", { value: item.shortname }, `${item.name} (${item.category})`)));
    const name = h("input", { class: "input", id: "s-name", required: true, maxlength: 80, value: skin?.name ?? "" });
    const item = h("input", { class: "input mono", id: "s-item", required: true, list: "skin-items", value: skin?.item ?? "", placeholder: "rifle.ak", autocomplete: "off" });
    const skinId = h("input", { class: "input mono", id: "s-id", inputmode: "numeric", maxlength: 20, value: skin?.skinId ?? "" });
    const generation = h("select", { class: "input", id: "s-gen" }, ["both", "new", "old"].map((g) => h("option", { value: g, selected: (skin?.generation ?? "both") === g ? true : null }, GEN_LABEL[g])));
    const released = h("input", { class: "input", id: "s-rel", type: "date", value: skin?.releasedAt ?? "" });
    const seen = h("input", { class: "input", id: "s-seen", type: "date", value: skin?.lastSeenAt ?? "" });
    const tags = h("input", { class: "input", id: "s-tags", maxlength: 200, value: (skin?.tags ?? []).join(", "), placeholder: "halloween, bundle" });
    const imageUrl = h("input", { class: "input", id: "s-img", value: skin?.ownImage ? skin.image : "", placeholder: "https://… or upload below" });
    const upload = h("input", { class: "input", id: "s-file", type: "file", "data-dz-label": "Upload a picture", "data-dz-max": "2 MB", accept: "image/png,image/jpeg,image/webp,image/gif" });
    const hidden = h("input", { type: "checkbox", id: "s-hidden", checked: skin?.hidden ? true : null });
    const error = h("div", { class: "notice bad", role: "alert", hidden: true });
    const save = h("button", { class: "btn btn--primary", type: "submit" }, skin ? "Save skin" : "Add skin");
    const form = h("form", { class: "stack" },
      h("h2", {}, skin ? `Edit ${skin.name}` : "Add a skin"),
      error, list,
      field("Name", name),
      field("Base item shortname", item, "The item this skin goes on, from the KOBA catalogue."),
      h("div", { class: "row" }, field("Skin ID", skinId), field("Generation", generation)),
      h("div", { class: "row" }, field("Released", released), field("Last in the shop", seen)),
      field("Tags", tags, "Comma separated."),
      field("Picture address", imageUrl),
      field("Or upload a picture", upload, "Empty uses the base item's picture."),
      h("label", { class: "soft", for: "s-hidden" }, hidden, " Hide from the public store"),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => dialog.close() }, "Cancel"), save),
    );
    const dialog = h("dialog", {}, form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      error.hidden = true;
      save.disabled = true;
      try {
        const imageData = await readImage(upload.files?.[0]);
        const payload = { id: skin?.id, name: name.value, item: item.value.trim().toLowerCase(), skinId: skinId.value.trim(), generation: generation.value, releasedAt: released.value, lastSeenAt: seen.value, tags: tags.value, hidden: hidden.checked, image: imageUrl.value.trim(), ...(imageData ? { imageData } : {}) };
        const result = await api("/api/admin/skins", { method: "POST", body: payload });
        if (!result.ok) throw new Error(result.error);
        dialog.close();
        dialog.remove();
        resolve(result);
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        save.disabled = false;
      }
    });
    dialog.addEventListener("close", () => {
      if (dialog.isConnected) {
        dialog.remove();
        resolve(null);
      }
    });
    document.body.append(dialog);
    dialog.showModal();
    name.focus();
  });
}

function importDialog() {
  return new Promise((resolve) => {
    const text = h("textarea", { class: "input mono", id: "imp-text", rows: 10, placeholder: "name,item,skin_id,generation,release_date,last_seen_date,image,tags\nNeon Ak,rifle.ak,102428,new,2026-11-20,2026-11-26,https://…,neon" });
    const file = h("input", { class: "input", id: "imp-file", type: "file", "data-dz-label": "Choose a CSV or JSON file", "data-dz-max": "8 MB", accept: ".csv,.json,text/csv,application/json" });
    const error = h("div", { class: "notice bad", role: "alert", hidden: true });
    file.addEventListener("change", async () => {
      const chosen = file.files?.[0];
      if (chosen) text.value = await chosen.text();
    });
    const go = h("button", { class: "btn btn--primary", type: "submit" }, "Import");
    const form = h("form", { class: "stack" },
      h("h2", {}, "Import skins"),
      h("p", { class: "muted" }, "CSV with a header row, or a JSON list. Rows with a known skin ID (or the same name and item) update that skin; the rest are added. If any row has a problem, nothing is imported."),
      error,
      h("div", { class: "field" }, h("label", { for: "imp-file" }, "File"), file),
      h("div", { class: "field" }, h("label", { for: "imp-text" }, "Or paste"), text),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "button", onclick: () => dialog.close() }, "Cancel"), go),
    );
    const dialog = h("dialog", {}, form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      go.disabled = true;
      const result = await api("/api/admin/skins/import", { method: "POST", body: { text: text.value } });
      go.disabled = false;
      if (!result.ok) {
        error.replaceChildren(h("div", {}, result.error), ...(result.problems ?? []).map((line) => h("div", { class: "soft" }, line)));
        error.hidden = false;
        return;
      }
      dialog.close();
      dialog.remove();
      resolve(result);
    });
    dialog.addEventListener("close", () => {
      if (dialog.isConnected) {
        dialog.remove();
        resolve(null);
      }
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

async function viewSkins(query = "") {
  shell("skins", h("h1", {}, "Skins"), h("p", { class: "muted" }, "Loading…"));
  let data = await api("/api/admin/skins");
  const main = document.getElementById("main");
  if (!data.ok) return notice(main, data.error, "bad");
  const selected = new Set();
  const search = h("input", { class: "input", id: "sq", type: "search", value: query, placeholder: "Name, item or skin ID" });
  const shopDate = h("input", { class: "input", id: "shop-date", type: "date", value: today() });
  const markBtn = h("button", { class: "btn", type: "button" }, "Mark ticked as in the shop");
  const tableWrap = h("div", {});
  const status = h("div", {});

  const say = (text, kind) => notice(status, text, kind);
  const pictures = h("input", { class: "input", id: "skin-pics", type: "file", multiple: true, "data-dz-label": "Add pictures, each named by its skin ID", "data-dz-max": "2 MB each", accept: "image/png,image/jpeg,image/webp,image/gif" });
  pictures.addEventListener("change", async () => {
    if (!pictures.files?.length) return;
    pictures.disabled = true;
    const { result, done, skipped } = await addPicturesByIds(data, pictures.files, (n, total) => say(`Adding picture ${n} of ${total}…`, "info"));
    pictures.disabled = false;
    pictures.value = "";
    if (result) data = result;
    draw();
    status.replaceChildren();
    notice(status, `${done.length} picture(s) added.${skipped.length ? ` Skipped ${skipped.length}: ${skipped.slice(0, 8).join(" · ")}${skipped.length > 8 ? " …" : ""}` : ""}`, skipped.length ? "bad" : "ok");
  });
  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const rows = data.skins.filter((skin) => !q || [skin.name, skin.item, skin.itemName, skin.skinId, ...(skin.tags ?? [])].some((v) => String(v ?? "").toLowerCase().includes(q)));
    markBtn.disabled = !selected.size;
    tableWrap.replaceChildren(
      rows.length
        ? h("div", { class: "table-wrap" }, h("table", {},
            h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "Skin"), h("th", {}, "Item"), h("th", {}, "Skin ID"), h("th", {}, "Gen"), h("th", {}, "Released"), h("th", {}, "Last in shop"), h("th", {}, ""))),
            h("tbody", {}, rows.slice(0, 300).map((skin) => {
              const box = h("input", { type: "checkbox", checked: selected.has(skin.id) ? true : null, "aria-label": `Select ${skin.name}` });
              box.addEventListener("change", () => { box.checked ? selected.add(skin.id) : selected.delete(skin.id); markBtn.disabled = !selected.size; });
              return h("tr", {},
                h("td", {}, box),
                h("td", {}, h("div", { class: "skin-cell" }, skin.image ? h("img", { src: skin.image, alt: "", loading: "lazy" }) : null, h("div", {}, h("strong", {}, skin.name), skin.hidden ? h("div", { class: "soft" }, "hidden") : null))),
                h("td", {}, skin.itemName, h("div", { class: "soft mono" }, skin.item)),
                h("td", { class: "mono" }, skin.skinId || "—"),
                h("td", {}, GEN_LABEL[skin.generation] ?? skin.generation),
                h("td", {}, skin.releasedAt || "—"),
                h("td", {}, skin.lastSeenAt || "—"),
                h("td", {}, h("div", { class: "row" },
                  h("button", { class: "btn btn--sm", type: "button", onclick: async () => { const r = await skinDialog(skin, data.items); if (r) { data = r; say(`Saved ${skin.name}.`, "ok"); draw(); } } }, "Edit"),
                  h("button", { class: "btn btn--sm btn--danger", type: "button", onclick: async () => {
                    const answer = await confirmAction({ title: `Delete ${skin.name}`, text: "It disappears from the store and the Kit Builder.", confirm: "Delete", danger: true });
                    if (!answer) return;
                    const r = await api(`/api/admin/skins/${encodeURIComponent(skin.id)}`, { method: "DELETE", body: { reason: answer.reason } });
                    if (!r.ok) return say(r.error, "bad");
                    data = r; selected.delete(skin.id); say(`Deleted ${skin.name}.`, "ok"); draw();
                  } }, "Delete"),
                )),
              );
            })),
          ))
        : h("div", { class: "empty card" }, data.skins.length ? "No skins match." : "No skins yet. Add one, or import a CSV or JSON file."),
      rows.length > 300 ? h("p", { class: "soft" }, `Showing 300 of ${rows.length}. Search to narrow it down.`) : "",
    );
  };
  search.addEventListener("input", draw);
  markBtn.addEventListener("click", async () => {
    const r = await api("/api/admin/skins/seen", { method: "POST", body: { ids: [...selected], date: shopDate.value } });
    if (!r.ok) return say(r.error, "bad");
    data = r; selected.clear(); say(`Marked ${r.marked} skin(s) as in the shop on ${shopDate.value}.`, "ok"); draw();
  });
  main.replaceChildren(
    h("h1", {}, "Skins"),
    h("p", { class: "lead" }, `The skin store's master table: ${data.skins.length} skin(s). Changes show on the store within a minute.`),
    status,
    h("div", { class: "card stack" },
      h("div", { class: "row" },
        h("div", { class: "field" }, h("label", { for: "sq" }, "Search"), search),
        h("button", { class: "btn btn--primary", type: "button", onclick: async () => { const r = await skinDialog(null, data.items); if (r) { data = r; say("Skin added.", "ok"); draw(); } } }, "Add skin"),
        h("button", { class: "btn", type: "button", onclick: async () => { const r = await weeklyShopDialog(data); if (r) { data = r; say(`Saved ${r.saved} skin(s) from this week's shop.`, "ok"); draw(); } } }, "Add this week's shop"),
        h("button", { class: "btn", type: "button", onclick: async () => { const r = await importDialog(); if (r) { data = r; say(`Imported: ${r.added} new, ${r.updated} updated.`, "ok"); draw(); } } }, "Import…"),
      ),
      h("div", { class: "row" },
        h("div", { class: "field" }, h("label", { for: "skin-pics" }, "Add pictures (files named by skin ID, like 102428.png)"), pictures),
        h("button", { class: "btn btn--sm", type: "button", onclick: () => downloadText("koba-skins-template.csv", skinTemplate()) }, "Download template"),
        h("button", { class: "btn btn--sm", type: "button", onclick: () => downloadText("koba-item-shortnames.csv", itemShortnames(data.items)) }, "Item shortnames"),
        h("button", { class: "btn btn--sm", type: "button", disabled: data.skins.length ? null : true, onclick: () => downloadText(`koba-skins-${today()}.csv`, skinExport(data.skins)) }, "Export CSV"),
      ),
      h("div", { class: "row" },
        h("div", { class: "field" }, h("label", { for: "shop-date" }, "Thursday shop date"), shopDate),
        markBtn,
      ),
    ),
    tableWrap,
  );
  draw();
}

async function route() {
  if (!me) return;
  const [name, ...rest] = location.hash.replace(/^#/, "").split("/");
  const arg = decodeURIComponent(rest.join("/"));
  try {
    if (name === "accounts") return await viewAccounts(arg);
    if (name === "account" && arg) return await viewAccount(arg);
    if (name === "safety" && me.can.safety) return await viewSafety(arg);
    if (name === "quotes") return await viewQuotes();
    if (name === "email" && me.can.email) return await viewEmail();
    if (name === "audit" && me.can.audit) return await viewAudit(arg);
    if (name === "skins" && me.can.skins) return await viewSkins(arg);
    return await viewOverview();
  } catch (err) {
    if (err?.message !== "signed out") {
      const main = document.getElementById("main");
      if (main) notice(main, "Something went wrong loading this page. Refresh to try again.", "bad");
    }
  }
}

async function start() {
  try {
    // Not being signed in yet is the normal first visit, not an error worth a red box.
    const res = await fetch("/api/admin/me", { credentials: "same-origin" });
    const data = await res.json().catch(() => ({ ok: false }));
    if (res.status === 401) return renderSignIn();
    if (!data.ok) return renderSignIn(data.error);
    me = data;
    route();
  } catch {
    /* renderSignIn already ran */
  }
}

window.addEventListener("hashchange", route);
// Every file input becomes a drag-and-drop upload box (dropzone.js).
initDropzones(document.body);
start();
