// KOBA staff dashboard. Everything is built with DOM nodes and textContent, never HTML strings, so nothing a customer typed
// can run here. The server decides what each level may see; this file only hides what the server already refuses.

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
  { id: "audit", label: "Audit log", show: () => me.can.audit },
];

function shell(active, ...content) {
  app.className = "";
  app.replaceChildren(
    h("div", { class: "shell" },
      h("nav", { class: "side", "aria-label": "Staff sections" },
        h("div", { class: "side__brand" }, h("img", { src: "/koba-wordmark.png", alt: "KOBA" }), h("span", {}, "Staff")),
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
start();
