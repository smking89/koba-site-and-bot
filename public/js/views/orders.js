import { esc, fmt, timeAgo, icon, confirmDialog } from "../ui.js";

export const title = "Orders";

function visibleOrders(state, ctx) {
  if (ctx?.session?.role !== "player") return state.orders;
  const me = ctx.session.playerId ? state.players.find((p) => p.id === ctx.session.playerId) : null;
  return me ? state.orders.filter((o) => o.player === me.gamertag) : [];
}

export function subtitle(state, ctx) {
  if (!state) return "Marketplace deliveries";
  const orders = visibleOrders(state, ctx);
  const queued = orders.filter((o) => o.status === "queued").length;
  return `${orders.length} orders · ${queued} waiting for delivery`;
}

const STATUS_TAG = { queued: "tag--amber", delivered: "tag--green", refunded: "tag--red" };

export function render(state, ctx) {
  const owner = ctx?.session?.role === "owner";
  const orders = visibleOrders(state, ctx);
  const queued = orders.filter((o) => o.status === "queued");
  const delivered = orders.filter((o) => o.status === "delivered");
  const revenue = delivered.reduce((n, o) => n + o.total, 0);

  return `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("orders")} Queued</div><div class="stat__value">${queued.length}</div><div class="stat__foot">waiting on RCON delivery</div></div>
    <div class="stat"><div class="stat__label">Delivered</div><div class="stat__value">${delivered.length}</div><div class="stat__foot">items dropped in-game</div></div>
    <div class="stat"><div class="stat__label">Coins spent</div><div class="stat__value">${fmt(revenue)}</div><div class="stat__foot">across delivered orders</div></div>
    <div class="stat"><div class="stat__label">Avg. order</div><div class="stat__value">${orders.length ? fmt(Math.round(orders.reduce((n, o) => n + o.total, 0) / orders.length)) : 0}</div><div class="stat__foot">coins per order</div></div>
  </div>

  <section class="card card--flush">
    <div class="card-head" style="padding:16px 16px 0">
      <div>
        <h3>Order queue</h3>
        <p>Checkout from the marketplace lands here. Deliver to push the items over RCON.</p>
      </div>
      <div class="row">
        ${queued.length ? `<button class="btn btn--sm btn--primary" id="deliver-all">Deliver ${queued.length} queued</button>` : '<span class="tag tag--green">All caught up</span>'}
      </div>
    </div>
    <div class="table-wrap" style="margin-top:10px">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Buyer</th>
            <th>Items</th>
            <th class="num">Total</th>
            <th>Status</th>
            <th class="hide-sm">Placed</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${
            orders.length
              ? orders
                  .map(
                    (o) => `<tr>
              <td class="mono">${esc(o.id)}</td>
              <td>
                <div class="cell-player">
                  <div class="pfp">${esc(o.player.slice(0, 2).toUpperCase())}</div>
                  <div class="cell-player__text"><strong>${esc(o.player)}</strong><span>${o.items.length} line${o.items.length === 1 ? "" : "s"}</span></div>
                </div>
              </td>
              <td class="dim" style="min-width:150px">${o.items.map((i) => `${esc(i.name)} ×${i.qty}`).join(", ")}</td>
              <td class="num">${fmt(o.total)}</td>
              <td><span class="tag ${STATUS_TAG[o.status] ?? ""}">${esc(o.status)}</span></td>
              <td class="dim hide-sm nowrap">${timeAgo(o.at)}</td>
              <td class="cell-actions">
                ${
                  !owner
                    ? '<span class="hint">—</span>'
                    : o.status === "queued"
                      ? `<button class="btn btn--xs btn--primary" data-deliver="${esc(o.id)}">Deliver</button>
                         <button class="btn btn--xs btn--ghost" data-refund="${esc(o.id)}">Refund</button>`
                      : o.status === "delivered"
                        ? `<button class="btn btn--xs btn--ghost" data-refund="${esc(o.id)}">Refund</button>`
                        : '<span class="hint">—</span>'
                }
              </td>
            </tr>`,
                  )
                  .join("")
              : `<tr><td colspan="7"><div class="empty">No orders yet — place one from the marketplace.</div></td></tr>`
          }
        </tbody>
      </table>
    </div>
  </section>

  <div class="grid cols-3">
    <section class="card">
      <div class="card-head"><div><h3>Delivery method</h3><p>How purchases reach players</p></div></div>
      <dl class="kv"><dt>Transport</dt><dd>RCON</dd><dt>Target</dt><dd>gamertag</dd><dt>Retries</dt><dd>3× / 30s</dd><dt>Status</dt><dd>queued → delivered</dd></dl>
    </section>
    <section class="card">
      <div class="card-head"><div><h3>Refunds</h3><p>Returns coins to the buyer</p></div></div>
      <p class="hint">Refunding an order credits the full order total back to the buyer's wallet and marks the order refunded. It does not remove items already dropped in-game.</p>
    </section>
    <section class="card">
      <div class="card-head"><div><h3>Purchase limits</h3><p>Configured on the Store page</p></div></div>
      <a class="btn btn--sm btn--ghost btn--block" href="#/store">Open store settings ${icon("arrow")}</a>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  root.querySelectorAll("[data-deliver]").forEach((btn) =>
    btn.addEventListener("click", () => ctx.action("deliverOrder", { orderId: btn.dataset.deliver })),
  );

  root.querySelector("#deliver-all")?.addEventListener("click", async () => {
    const queued = ctx.state.orders.filter((o) => o.status === "queued");
    for (const order of queued) await ctx.action("deliverOrder", { orderId: order.id });
  });

  root.querySelectorAll("[data-refund]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const order = ctx.state.orders.find((o) => o.id === btn.dataset.refund);
      if (!order) return;
      const yes = await confirmDialog({
        title: `Refund ${order.id}?`,
        message: `${fmt(order.total)} coins go back to ${esc(order.player)}. Items already delivered stay in-game.`,
        confirmLabel: "Refund order",
        danger: true,
      });
      if (yes) ctx.action("refundOrder", { orderId: order.id });
    }),
  );
}
