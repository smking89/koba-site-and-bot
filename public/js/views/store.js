import { esc, fmt, compact, icon, openModal, confirmDialog, formValues, toast } from "../ui.js";

export const title = "Store";
export const subtitle = "Coin + real-money storefront · kits, entities, VIP, teleports";

const TYPE_ICON = { Kit: "🎒", Items: "📦", Entity: "🏗", VIP: "👑", Teleport: "📍", Command: "⌨" };

function itemCard(item, isOwner) {
  return `<div class="store-item ${item.featured ? "store-item--featured" : ""} ${item.active ? "" : "store-item--off"}">
    <div class="store-item__top">
      <div class="row" style="gap:8px;align-items:flex-start">
        <span style="font-size:18px">${TYPE_ICON[item.type] ?? "📦"}</span>
        <div class="stack" style="gap:3px">
          <span class="store-item__name">${esc(item.name)}</span>
          <span class="row" style="gap:4px">
            <span class="tag">${esc(item.type)}</span>
            ${item.featured ? '<span class="tag tag--amber">Featured</span>' : ""}
            ${item.active ? "" : '<span class="tag tag--red">Disabled</span>'}
          </span>
        </div>
      </div>
      ${isOwner ? `<label class="switch"><input type="checkbox" data-toggle="${item.id}" ${item.active ? "checked" : ""} aria-label="Enable ${esc(item.name)}"><span></span></label>` : ""}
    </div>
    <div class="row row--between" style="margin-top:auto">
      <div>
        ${item.coins ? `<div class="price">${fmt(item.coins)} <small>coins</small></div>` : ""}
        ${item.real ? `<div class="price price--real">£${item.real.toFixed(2)}</div>` : ""}
      </div>
      <span class="hint">${fmt(item.purchases)} sold · max ${item.limit}/player</span>
    </div>
    <div class="row" style="gap:6px;padding-top:8px;border-top:1px solid var(--line-soft)">
      ${isOwner
        ? `<button class="btn btn--xs btn--ghost" data-feature="${item.id}">${item.featured ? "Unfeature" : "Feature"}</button><button class="btn btn--xs btn--danger" data-delete="${item.id}">Delete</button>`
        : `<button class="btn btn--xs btn--primary" data-buy="${item.id}" ${item.active && item.coins ? "" : "disabled"}>${item.coins ? `Buy for ${fmt(item.coins)}` : "Real money only"}</button>`}
    </div>
  </div>`;
}

export function render(state, ctx) {
  const isOwner = ctx?.session?.role === "owner";
  const store = state.store;
  const active = store.items.filter((i) => i.active);
  return `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("store")} Store</div><div class="stat__value" style="font-size:20px">${store.open ? "Open" : "Closed"}</div><div class="stat__foot">${active.length} of ${store.items.length} items live</div></div>
    <div class="stat"><div class="stat__label">Revenue</div><div class="stat__value">£${compact(store.revenue / 100)}</div><div class="stat__foot">${fmt(store.orders)} orders this wipe</div></div>
    <div class="stat"><div class="stat__label">Coin sales</div><div class="stat__value">${fmt(store.items.reduce((n, i) => n + i.purchases, 0))}</div><div class="stat__foot">purchases across all items</div></div>
    <div class="stat"><div class="stat__label">Featured</div><div class="stat__value">${store.items.filter((i) => i.featured).length}</div><div class="stat__foot">shown first on storefront</div></div>
  </div>

  <section class="card ${store.open ? "" : "card--accent"}">
    <div class="row row--between row--wrap">
      <div>
        <div class="row" style="gap:8px">
          <span class="tag ${store.open ? "tag--green" : "tag--red"}">${store.open ? "OPEN" : "CLOSED"}</span>
          <span class="tag tag--blue">Payments: Stripe ready</span>
        </div>
        <p class="hint" style="margin-top:8px">${esc(store.notice || "No store notice set.")}</p>
      </div>
      ${isOwner ? `<div class="row">
        <button class="btn btn--sm ${store.open ? "btn--danger" : "btn--primary"}" id="store-toggle">${store.open ? "Close store" : "Open store"}</button>
        <button class="btn btn--sm btn--ghost" id="store-add">${icon("plus")} Add item</button>
      </div>` : `<span class="tag tag--mono">${store.open ? "purchases open" : "store closed"}</span>`}
    </div>
  </section>

  <div class="grid cols-3">
    ${store.items.map((item) => itemCard(item, isOwner)).join("")}
    ${isOwner ? `<button class="card" id="store-add-tile" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:180px;cursor:pointer;border-style:dashed;background:transparent">
      <span style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:rgba(255,106,31,.12);color:var(--accent-text-soft)">${icon("plus")}</span>
      <strong style="font-size:12.5px">New store item</strong>
      <span class="hint">Coins, real money or both</span>
    </button>` : ""}
  </div>

  <div class="grid cols-3">
    <section class="card">
      <div class="card-head"><div><h3>Payment split</h3><p>Funds go straight to the owner</p></div></div>
      <dl class="kv">
        <dt>Provider</dt><dd>Stripe Connect</dd>
        <dt>Platform fee</dt><dd>1.5%</dd>
        <dt>Payouts</dt><dd>Instant to bank</dd>
        <dt>Status</dt><dd style="color:var(--amber)">Not connected</dd>
      </dl>
      <button class="btn btn--sm btn--ghost btn--block" style="margin-top:12px" id="connect-stripe">Connect Stripe</button>
    </section>
    <section class="card">
      <div class="card-head"><div><h3>Vouchers</h3><p>Discount codes for coins or cash</p></div></div>
      <div class="stack" style="gap:6px">
        <div class="row row--between"><span class="mono tiny">WIPE20</span><span class="tag tag--green">20% off · active</span></div>
        <div class="row row--between"><span class="mono tiny">VIPMONTH</span><span class="tag tag--green">£2 off VIP</span></div>
        <div class="row row--between"><span class="mono tiny">LAUNCH</span><span class="tag">expired</span></div>
      </div>
      <p class="hint" style="margin-top:10px">Vouchers are validated server-side at checkout.</p>
    </section>
    <section class="card">
      <div class="card-head"><div><h3>Purchase limits</h3><p>Enforced per player, per day</p></div></div>
      <dl class="kv">
        <dt>Daily cap</dt><dd>3 items / player</dd>
        <dt>VIP bypass</dt><dd style="color:var(--green)">Enabled</dd>
        <dt>Role gating</dt><dd>2 items</dd>
        <dt>Cooldowns</dt><dd>1h – 24h</dd>
      </dl>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  root.querySelector("#store-toggle")?.addEventListener("click", () => ctx.action("storeToggle"));
  root.querySelectorAll("[data-buy]").forEach((button) =>
    button.addEventListener("click", () => {
      if (!ctx.session?.playerId) return toast("Link a console account before buying from the store.", "error");
      ctx.action("checkout", { playerId: ctx.session.playerId, items: [{ itemId: button.dataset.buy, qty: 1 }] });
    }),
  );
  ["#store-add", "#store-add-tile"].forEach((id) =>
    root.querySelector(id)?.addEventListener("click", () => {
      openModal({
        title: "Add store item",
        subtitle: "Six item types supported · coins, cash or both",
        body: `
          <div class="field"><label>Item name</label><input type="text" id="si-name"></div>
          <div class="grid cols-2">
            <div class="field"><label>Type</label>
              <select id="si-type">${["Kit", "Items", "Entity", "VIP", "Teleport", "Command"].map((t) => `<option>${t}</option>`).join("")}</select>
            </div>
            <div class="field"><label>Purchase limit per player</label><input type="number" id="si-limit" value="1" min="1"></div>
          </div>
          <div class="grid cols-2">
            <div class="field"><label>Price in coins (0 = off)</label><input type="number" id="si-coins" value="2500" min="0" step="100"></div>
            <div class="field"><label>Price in £ (0 = off)</label><input type="number" id="si-real" value="0" min="0" step="0.5"></div>
          </div>
          <p class="hint">Items with both prices can be bought either way. Commands support {player}, {gamertag} and {playerpos}.</p>`,
        footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button><button class="btn btn--primary" data-ok type="button">Add to store</button>`,
        onMount(modal, close) {
          modal.querySelector("[data-cancel]").addEventListener("click", close);
          modal.querySelector("[data-ok]").addEventListener("click", async () => {
            const name = modal.querySelector("#si-name").value.trim();
            if (!name) return;
            const res = await ctx.action("createStoreItem", {
              name,
              itemType: modal.querySelector("#si-type").value,
              coins: Number(modal.querySelector("#si-coins").value),
              real: Number(modal.querySelector("#si-real").value),
              limit: Number(modal.querySelector("#si-limit").value),
            });
            if (res.ok) close();
          });
        },
      });
    }),
  );

  root.querySelectorAll("[data-toggle]").forEach((input) =>
    input.addEventListener("change", () => ctx.action("storeItemToggle", { itemId: input.dataset.toggle })),
  );
  root.querySelectorAll("[data-feature]").forEach((btn) =>
    btn.addEventListener("click", () => ctx.action("storeItemFeature", { itemId: btn.dataset.feature })),
  );
  root.querySelectorAll("[data-delete]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const item = ctx.state.store.items.find((i) => i.id === btn.dataset.delete);
      if (!item) return;
      const yes = await confirmDialog({ title: `Delete ${item.name}?`, message: "Existing owners keep what they bought.", confirmLabel: "Delete item", danger: true });
      if (yes) ctx.action("deleteStoreItem", { itemId: item.id });
    }),
  );
  root.querySelector("#connect-stripe")?.addEventListener("click", () => ctx.action("console", { command: 'say Store checkout demo: Stripe not connected in this build' }));
}
