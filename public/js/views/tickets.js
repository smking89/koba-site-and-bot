import { esc, icon, timeAgo, toast } from "../ui.js";

export const title = "Support tickets";
export function subtitle(state, ctx) {
  return ctx?.session?.role === "owner" ? "Player reports, requests and server issues" : "Open a private ticket with the server staff";
}

export function render(state, ctx) {
  const isOwner = ctx?.session?.role === "owner";
  const tickets = state.tickets ?? [];
  const open = tickets.filter((ticket) => ticket.status === "open").length;

  return `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("ticket")} Open tickets</div><div class="stat__value">${open}</div><div class="stat__foot">${tickets.length} total</div></div>
    <div class="stat"><div class="stat__label">${icon("mail")} Awaiting staff</div><div class="stat__value">${tickets.filter((ticket) => ticket.status === "open" && ticket.messages.at(-1)?.author !== "Admin").length}</div><div class="stat__foot">player replied last</div></div>
    <div class="stat"><div class="stat__label">${icon("check")} Closed</div><div class="stat__value">${tickets.filter((ticket) => ticket.status === "closed").length}</div><div class="stat__foot">resolved</div></div>
    <div class="stat"><div class="stat__label">${icon("team")} Scope</div><div class="stat__value" style="font-size:17px">${isOwner ? "All players" : "Your tickets"}</div><div class="stat__foot">private thread</div></div>
  </div>

  ${!isOwner ? `<section class="card">
    <div class="card-head"><div><h3>Open a ticket</h3><p>Staff see this in the Business dashboard and can reply here</p></div></div>
    <form class="grid cols-3" data-ticket-form style="align-items:end">
      <div class="field"><label>Subject</label><input name="subject" maxlength="100" placeholder="Brief summary" required></div>
      <div class="field"><label>Category</label><select name="category">${["Gameplay", "Store", "Account", "ORP / SRP", "Report a player", "Other"].map((category) => `<option>${category}</option>`).join("")}</select></div>
      <div class="field"><label>&nbsp;</label><button class="btn btn--sm btn--primary" type="submit">${icon("plus")} Open ticket</button></div>
      <div class="field" style="grid-column:1/-1"><label>Message</label><textarea name="body" rows="3" maxlength="1200" placeholder="What happened? Include gamertags, times and any order ID." required></textarea></div>
    </form>
  </section>` : ""}

  <div class="stack">
    ${tickets.length
      ? tickets.map((ticket) => `<section class="card">
          <div class="card-head">
            <div><h3>${esc(ticket.subject)}</h3><p>${esc(ticket.category)} · ${esc(ticket.gamertag)} · opened ${timeAgo(ticket.createdAt)}</p></div>
            <span class="tag ${ticket.status === "open" ? "tag--amber" : "tag--green"}">${esc(ticket.status)}</span>
          </div>
          <div class="stack" style="gap:7px;margin-bottom:12px">
            ${ticket.messages.map((message) => `<div class="note ${message.author === "Admin" ? "note--warn" : ""}" style="align-items:flex-start">
              <span>${icon(message.author === "Admin" ? "shield" : "players")}</span>
              <div><strong style="font-size:11.5px">${esc(message.author)} · ${timeAgo(message.ts)}</strong><p class="hint" style="margin-top:3px;white-space:pre-wrap">${esc(message.body)}</p></div>
            </div>`).join("")}
          </div>
          ${ticket.status === "open" ? `<form class="row row--wrap" data-ticket-reply="${ticket.id}">
            <div class="field" style="flex:1;min-width:220px"><label>Reply</label><input name="body" maxlength="1200" placeholder="Write a reply…" required></div>
            <div class="field" style="justify-content:flex-end"><label>&nbsp;</label><button class="btn btn--sm btn--primary" type="submit">Send</button></div>
            <div class="field" style="justify-content:flex-end"><label>&nbsp;</label><button class="btn btn--sm btn--ghost" type="button" data-ticket-close="${ticket.id}">Close ticket</button></div>
          </form>` : `<div class="row"><span class="hint">Closed ${timeAgo(ticket.updatedAt)}</span></div>`}
        </section>`).join("")
      : '<section class="card"><div class="empty">No support tickets yet.</div></section>'}
  </div>`;
}

export function mount(root, ctx) {
  root.querySelector("[data-ticket-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(event.target);
    const subject = String(values.get("subject") ?? "").trim();
    const body = String(values.get("body") ?? "").trim();
    if (!subject || !body) return toast("Add a subject and a message.", "error");
    ctx.action("ticketCreate", { subject, body, category: values.get("category") });
  });

  root.querySelectorAll("[data-ticket-reply]").forEach((form) =>
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const body = String(new FormData(form).get("body") ?? "").trim();
      if (!body) return;
      ctx.action("ticketReply", { ticketId: form.dataset.ticketReply, body });
    }),
  );

  root.querySelectorAll("[data-ticket-close]").forEach((button) =>
    button.addEventListener("click", () => ctx.action("ticketClose", { ticketId: button.dataset.ticketClose })),
  );
}
