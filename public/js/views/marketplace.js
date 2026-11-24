import { esc, fmt, icon, toast, openDrawer } from "../ui.js";

export const title = "Marketplace";
export function subtitle(state) {
  if (!state) return "One storefront for the whole server";
  return `${state.store.items.filter((i) => i.active).length} live listings · ${state.store.open ? "store open" : "store closed"} · pay with coins`;
}

const TYPE_ICON = { Kit: "🎒", Items: "📦", Entity: "🏗", VIP: "👑", Teleport: "📍", Command: "⌨" };

const ui = { q: "", cat: "all", sort: "featured", buyerId: null };
const cart = new Map(); // itemId -> qty

function activeItems(state) {
  return state.store.items.filter((i) => i.active);
}

function buyer(state, ctx) {
  if (ctx?.session?.role === "player") {
    const own = state.players.find((p) => p.id === ctx.session.playerId);
    if (own) {
      ui.buyerId = own.id;
      return own;
    }
  }
  if (!ui.buyerId || !state.players.some((p) => p.id === ui.buyerId)) {
    ui.buyerId = [...state.players].sort((a, b) => b.coins - a.coins)[0]?.id ?? null;
  }
  return state.players.find((p) => p.id === ui.buyerId) ?? null;
}

function cartCount() {
  let n = 0;
  for (const qty of cart.values()) n += qty;
  return n;
}

function cartTotal(state) {
  let total = 0;
  for (const [id, qty] of cart) {
    const item = state.store.items.find((i) => i.id === id);
    if (item) total += item.coins * qty;
  }
  return total;
}

function filtered(state) {
  const items = activeItems(state);
  const q = ui.q.trim().toLowerCase();
  let list = items.filter((i) => {
    if (ui.cat !== "all" && i.type !== ui.cat) return false;
    return !q || (i.name + " " + i.type).toLowerCase().includes(q);
  });
  const sorters = {
    featured: (a, b) => Number(b.featured) - Number(a.featured) || b.purchases - a.purchases,
    low: (a, b) => a.coins - b.coins,
    high: (a, b) => b.coins - a.coins,
    popular: (a, b) => b.purchases - a.purchases,
    name: (a, b) => a.name.localeCompare(b.name),
  };
  return [...list].sort(sorters[ui.sort] ?? sorters.featured);
}

function productCard(item) {
  const canBuy = item.coins > 0;
  return `<article class="product">
    <div class="product__top">
      <div class="product__icon" aria-hidden="true">${TYPE_ICON[item.type] ?? "📦"}</div>
      <div class="row" style="gap:4px">
        ${item.featured ? '<span class="tag tag--accent-text">HOT</span>' : ""}
        <span class="tag">${esc(item.type)}</span>
      </div>
    </div>
    <h4>${esc(item.name)}</h4>
    <p>${fmt(item.purchases)} sold · limit ${item.limit}/player${item.real ? ` · £${item.real.toFixed(2)} option` : ""}</p>
    <div class="product__foot">
      ${canBuy ? `<span class="price">${fmt(item.coins)} <small>coins</small></span>` : `<span class="price price--real">£${item.real.toFixed(2)}</span>`}
      <button class="btn btn--sm ${canBuy ? "btn--primary" : ""}" data-add="${esc(item.id)}" ${canBuy ? "" : "disabled"}>${canBuy ? "Add" : "Stripe only"}</button>
    </div>
  </article>`;
}

function productsHTML(state) {
  const list = filtered(state);
  if (!list.length) {
    return `<div class="card"><div class="empty">${icon("search")}<div style="margin-top:8px">No items match those filters.</div>
      <button class="btn btn--sm btn--ghost" style="margin-top:12px" data-clear>Clear filters</button></div></div>`;
  }
  return `<div class="products">${list.map(productCard).join("")}</div>`;
}

export function render(state, ctx) {
  const items = activeItems(state);
  const types = [...new Set(items.map((i) => i.type))];
  const me = buyer(state, ctx);
  const isPlayer = ctx?.session?.role === "player";
  const queued = state.orders.filter((o) => o.status === "queued").length;

  return `
  <section class="market-hero">
    <div style="min-width:0">
      <h2>Marketplace</h2>
      <p>Every kit, entity, VIP package and teleport on ${esc(state.server.name)} — delivered to the buyer's gamertag over RCON.</p>
      <div class="market-hero__stats">
        <div><b>${items.length}</b><span>Live listings</span></div>
        <div><b>${me ? fmt(me.coins) : "—"}</b><span>Buyer wallet</span></div>
        <div><b>${queued}</b><span>Queued deliveries</span></div>
      </div>
    </div>
    <div class="market-hero__mark" aria-hidden="true">${icon("fire")}</div>
    <button class="btn btn--primary" id="open-cart" style="margin-left:auto">${icon("cart")} Cart (${cartCount()})</button>
  </section>

  <div class="toolbar">
    <div class="field">
      <label for="market-search">Search</label>
      <input id="market-search" type="search" value="${esc(ui.q)}" autocomplete="off">
    </div>
    <div class="field field--tight">
      <label for="market-sort">Sort</label>
      <select id="market-sort">
        ${[
          ["featured", "Featured first"],
          ["popular", "Most sold"],
          ["low", "Price: low → high"],
          ["high", "Price: high → low"],
          ["name", "Name A–Z"],
        ]
          .map(([v, l]) => `<option value="${v}" ${ui.sort === v ? "selected" : ""}>${l}</option>`)
          .join("")}
      </select>
    </div>
    <div class="field field--tight">
      <label>${isPlayer ? "Buying as" : "Buying as"}</label>
      ${
        isPlayer
          ? `<div class="meta-pill" style="min-height:40px;justify-content:center">${me ? `${esc(me.gamertag)} · ${fmt(me.coins)}` : "KOBAid not linked to this server"}</div>`
          : `<select id="market-buyer">
        ${state.players
          .map((p) => `<option value="${p.id}" ${p.id === ui.buyerId ? "selected" : ""}>${esc(p.gamertag)} · ${fmt(p.coins)}</option>`)
          .join("")}
      </select>`
      }
    </div>
  </div>

  <div class="chips" role="tablist" aria-label="Categories">
    <button class="chip ${ui.cat === "all" ? "is-on" : ""}" data-cat="all" role="tab" aria-selected="${ui.cat === "all"}">🔥 All</button>
    ${types.map((t) => `<button class="chip ${ui.cat === t ? "is-on" : ""}" data-cat="${esc(t)}" role="tab" aria-selected="${ui.cat === t}">${TYPE_ICON[t] ?? "📦"} ${esc(t)}</button>`).join("")}
  </div>

  <div id="market-grid">${productsHTML(state)}</div>

  <div class="note" style="margin-top:4px">${icon("bolt")} <span>Checkout spends the selected player's coins and drops a delivery in <a href="#/orders">Orders</a>. Real-money items need Stripe connected server-side.</span></div>`;
}

function cartBodyHTML(state) {
  if (!cart.size) {
    return `<div class="empty">${icon("cart")}<div style="margin-top:10px">Your cart is empty.</div></div>`;
  }
  return [...cart.entries()]
    .map(([id, qty]) => {
      const item = state.store.items.find((i) => i.id === id);
      if (!item) return "";
      return `<div class="cart-line">
        <div class="cart-line__icon" aria-hidden="true">${TYPE_ICON[item.type] ?? "📦"}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:12.5px;font-weight:600">${esc(item.name)}</div>
          <div class="hint">${fmt(item.coins)} coins each</div>
        </div>
        <div class="qty">
          <button type="button" data-dec="${esc(id)}" aria-label="Remove one">−</button>
          <span>${qty}</span>
          <button type="button" data-inc="${esc(id)}" aria-label="Add one">+</button>
        </div>
      </div>`;
    })
    .join("");
}

function cartFootHTML(state, ctx) {
  const me = buyer(state, ctx);
  const total = cartTotal(state);
  const short = me ? me.coins < total : true;
  return `
    <div class="sum-row"><span>Items</span><span>${cartCount()}</span></div>
    <div class="sum-row"><span>Buyer</span><span>${me ? esc(me.gamertag) : "—"}</span></div>
    <div class="sum-row"><span>Wallet</span><span>${me ? fmt(me.coins) : "—"}</span></div>
    <div class="sum-row total"><span>Total</span><span class="price">${fmt(total)} <small>coins</small></span></div>
    ${short && cart.size ? '<div class="hint" style="color:var(--red)">Not enough coins — award coins on the Economy page or pick another buyer.</div>' : ""}
    <button class="btn btn--primary btn--block" data-checkout ${cart.size && !short ? "" : "disabled"}>Checkout · ${fmt(total)} coins</button>`;
}

function openCart(state, ctx) {
  const { drawer, close } = openDrawer({
    title: `Cart · ${cartCount()}`,
    subtitle: "Review before checkout",
    body: `<div id="cart-body" style="display:flex;flex-direction:column;gap:10px">${cartBodyHTML(state)}</div>`,
    footer: `<div id="cart-foot" style="display:flex;flex-direction:column;gap:8px">${cartFootHTML(state, ctx)}</div>`,
    onMount(el) {
      const paint = () => {
        el.querySelector("#cart-body").innerHTML = cartBodyHTML(state);
        el.querySelector("#cart-foot").innerHTML = cartFootHTML(state, ctx);
        el.querySelector(".drawer__head h2").textContent = `Cart · ${cartCount()}`;
        bind();
      };
      const bind = () => {
        el.querySelectorAll("[data-inc]").forEach((b) =>
          b.addEventListener("click", () => {
            cart.set(b.dataset.inc, (cart.get(b.dataset.inc) ?? 0) + 1);
            paint();
          }),
        );
        el.querySelectorAll("[data-dec]").forEach((b) =>
          b.addEventListener("click", () => {
            const next = (cart.get(b.dataset.dec) ?? 0) - 1;
            if (next <= 0) cart.delete(b.dataset.dec);
            else cart.set(b.dataset.dec, next);
            if (!cart.size) close();
            else paint();
          }),
        );
        el.querySelector("[data-checkout]")?.addEventListener("click", async () => {
          const me = buyer(state, ctx);
          if (!me) return;
          const res = await ctx.action("checkout", {
            playerId: me.id,
            buyerId: me.id,
            items: [...cart.entries()].map(([itemId, qty]) => ({ itemId, qty })),
          });
          if (res.ok) {
            cart.clear();
            close();
          }
        });
      };
      bind();
    },
  });
  return { drawer, close };
}

export function mount(root, ctx) {
  const state = ctx.state;
  const grid = root.querySelector("#market-grid");
  const search = root.querySelector("#market-search");

  const paintGrid = () => {
    grid.innerHTML = productsHTML(state);
    bindGrid();
  };
  const bindGrid = () => {
    grid.querySelectorAll("[data-add]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const id = btn.dataset.add;
        cart.set(id, (cart.get(id) ?? 0) + 1);
        toast(`${btn.closest(".product").querySelector("h4").textContent} added to cart`);
        const cartBtn = root.querySelector("#open-cart");
        if (cartBtn) cartBtn.innerHTML = `${icon("cart")} Cart (${cartCount()})`;
      }),
    );
    grid.querySelector("[data-clear]")?.addEventListener("click", () => {
      ui.q = "";
      ui.cat = "all";
      ctx.refresh();
    });
  };
  bindGrid();

  search.addEventListener("input", (e) => {
    ui.q = e.target.value;
    paintGrid();
  });
  root.querySelector("#market-sort").addEventListener("change", (e) => {
    ui.sort = e.target.value;
    paintGrid();
  });
  root.querySelector("#market-buyer")?.addEventListener("change", (e) => {
    ui.buyerId = e.target.value;
    ctx.refresh();
  });
  root.querySelectorAll("[data-cat]").forEach((chip) =>
    chip.addEventListener("click", () => {
      ui.cat = chip.dataset.cat;
      root.querySelectorAll("[data-cat]").forEach((c) => {
        const on = c.dataset.cat === ui.cat;
        c.classList.toggle("is-on", on);
        c.setAttribute("aria-selected", String(on));
      });
      paintGrid();
    }),
  );
  root.querySelector("#open-cart")?.addEventListener("click", () => openCart(state, ctx));
}
