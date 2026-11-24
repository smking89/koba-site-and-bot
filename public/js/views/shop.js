import { esc, fmt, icon, toast, openModal, confirmDialog } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

export const title = "Shop";
export function subtitle() {
  return "KOBAbot's server shop: products, stock, pricing and 30-day sales";
}

export function render() {
  return `
  <div data-shop-head><div class="card sk" style="height:150px"></div></div>
  <div data-shop-body></div>`;
}

const money = (n, currency) => `${fmt(n)} ${esc(currency || "coins")}`;

const stat = (label, value, foot) => `
  <div class="stat"><div class="stat__label">${esc(label)}</div><div class="stat__value">${value}</div><div class="stat__foot">${esc(foot)}</div></div>`;

function header(data) {
  const top = data.top ?? [];
  return `
  <section class="card card--accent">
    <div class="row row--between row--wrap" style="gap:12px">
      <div>
        <div class="row row--wrap" style="gap:8px">
          ${icon("cart")}
          <h3 style="margin:0;font-size:15px">Server shop</h3>
          <span class="tag ${data.enabled ? "tag--green" : ""}">${data.enabled ? "OPEN" : "CLOSED"}</span>
          ${data.minted ? '<span class="tag">minted economy</span>' : ""}
        </div>
        <p class="hint" style="margin-top:5px">Products save straight into KOBAbot's shop settings, so Discord sees them immediately. Prices are in ${esc(data.currency || "coins")}.</p>
      </div>
      <div class="row row--wrap">
        <button class="btn btn--sm btn--ghost" type="button" data-refresh>Refresh</button>
        <button class="btn btn--sm ${data.enabled ? "btn--danger" : "btn--primary"}" type="button" data-toggle>${data.enabled ? "Close shop" : "Open shop"}</button>
      </div>
    </div>
    <div class="grid cols-4" style="margin-top:14px">
      ${stat("Products", fmt(data.products?.length), data.enabled ? "live in Discord" : "shop is closed")}
      ${stat("Purchases · 30d", fmt(data.sales30d?.purchases), "paid orders")}
      ${stat("Units · 30d", fmt(data.sales30d?.units), "items delivered")}
      ${stat("Revenue · 30d", money(data.sales30d?.revenue, data.currency), "before fees")}
    </div>
    ${
      top.length
        ? `<div class="row row--wrap" style="margin-top:12px;gap:6px"><span class="hint">Top sellers:</span>${top
            .map((t) => `<span class="tag">${esc(t.name)} · ${fmt(t.purchases)}× · ${money(t.revenue, data.currency)}</span>`)
            .join("")}</div>`
        : ""
    }
  </section>`;
}

function products(list, currency, enabled) {
  return `
  <section class="card card--flush">
    <div class="card-head" style="padding:16px 16px 0">
      <div><h3>Products</h3><p>${list.length ? `${fmt(list.length)} product${list.length === 1 ? "" : "s"} in this shop` : "Nothing listed yet"}</p></div>
      <div class="row row--wrap">
        <button class="btn btn--sm btn--ghost" type="button" data-catalog>${icon("search")} Add from catalog</button>
        <button class="btn btn--sm btn--primary" type="button" data-new>${icon("plus")} New product</button>
      </div>
    </div>
    <div class="table-wrap" style="margin-top:10px">
      <table>
        <thead><tr><th>Product</th><th>Category</th><th class="num">Price</th><th class="num">Stock</th><th class="num">Limit</th><th></th></tr></thead>
        <tbody>
          ${
            list.length
              ? list
                  .map(
                    (p) => `<tr>
              <td>
                <div class="row" style="gap:8px">
                  ${p.image ? `<img src="${esc(p.image)}" alt="" width="28" height="28" style="border-radius:6px;object-fit:contain;background:#111" loading="lazy">` : ""}
                  <div><strong>${esc(p.name)}</strong>${p.shortname ? `<div class="hint mono">${esc(p.shortname)}</div>` : p.description ? `<div class="hint">${esc(p.description)}</div>` : ""}</div>
                </div>
              </td>
              <td><span class="tag">${esc(p.category || "General")}</span></td>
              <td class="num">${money(p.price, currency)}</td>
              <td class="num">${p.stock === null ? "∞" : fmt(p.stock)}</td>
              <td class="num">${p.limitPerMember ? `${fmt(p.limitPerMember)} / ${fmt(p.limitWindowHours)}h` : "—"}</td>
              <td>
                <div class="row" style="justify-content:flex-end;gap:6px">
                  <button class="btn btn--sm btn--ghost" type="button" data-edit="${esc(p.id)}">Edit</button>
                  <button class="btn btn--sm btn--ghost" type="button" data-delete="${esc(p.id)}" ${enabled ? "" : 'title="Shop is closed"'} aria-label="Delete ${esc(p.name)}">${icon("trash")}</button>
                </div>
              </td>
            </tr>`,
                  )
                  .join("")
              : `<tr><td colspan="6"><div class="empty">No products yet. Add one from the game catalog or create a custom product.</div></td></tr>`
          }
        </tbody>
      </table>
    </div>
  </section>`;
}

export function mount(root, ctx) {
  const head = root.querySelector("[data-shop-head]");
  const body = root.querySelector("[data-shop-body]");
  const guild = ctx.session?.guildId;
  let current = null;

  if (!guild) {
    head.innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>Connect a Discord server first</strong><p class="hint" style="margin-top:4px">Set the server ID on the Business dashboard, then come back to manage its shop.</p><a class="btn btn--sm btn--primary" style="margin-top:10px" href="#/owner">Open Business dashboard ${icon("arrow")}</a></div></div>`;
    body.innerHTML = "";
    return;
  }

  const fail = (message) => {
    head.innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>Shop unavailable</strong><p class="hint" style="margin-top:4px">${esc(message)}</p><p class="hint" style="margin-top:6px">Start KOBAbot with <span class="mono">BRIDGE_SECRET</span> set and make sure the dashboard uses the same value.</p></div></div>`;
    body.innerHTML = "";
  };

  const load = async () => {
    head.innerHTML = `<div class="card sk" style="height:150px"></div>`;
    body.innerHTML = `<div class="card sk" style="height:220px"></div>`;
    const res = await bridgeGet(`guilds/${guild}/shop`);
    if (!res.ok) return fail(res.error || "The KOBAbot bridge did not answer.");
    current = res;
    head.innerHTML = header(res);
    body.innerHTML = products(res.products ?? [], res.currency, res.enabled);
    bind();
  };

  const bind = () => {
    head.querySelector("[data-refresh]")?.addEventListener("click", load);
    head.querySelector("[data-toggle]")?.addEventListener("click", async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      const next = !current.enabled;
      const res = await bridgeSend(`guilds/${guild}/shop/toggle`, "POST", { enabled: next });
      button.disabled = false;
      if (!res.ok) return toast(res.error || "Could not change the shop state.", "error");
      toast(next ? "Shop opened — Discord customers can buy now." : "Shop closed.", "ok");
      load();
    });
    body.querySelector("[data-new]")?.addEventListener("click", () => productModal());
    body.querySelector("[data-catalog]")?.addEventListener("click", () => catalogModal());
    body.querySelectorAll("[data-edit]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const product = (current.products ?? []).find((p) => String(p.id) === btn.dataset.edit);
        if (product) productModal(product);
      }),
    );
    body.querySelectorAll("[data-delete]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const product = (current.products ?? []).find((p) => String(p.id) === btn.dataset.delete);
        if (!product) return;
        const ok = await confirmDialog({
          title: "Delete product",
          message: `Remove <strong>${esc(product.name)}</strong> from the shop? Discord customers will no longer be able to buy it. Past orders are kept.`,
          confirmLabel: "Delete product",
          danger: true,
        });
        if (!ok) return;
        const res = await bridgeSend(`guilds/${guild}/shop/products/${encodeURIComponent(product.id)}`, "DELETE", {});
        if (!res.ok) return toast(res.error || "Could not delete that product.", "error");
        toast(`"${product.name}" removed.`, "ok");
        load();
      }),
    );
  };

  const productModal = (product = null) => {
    const isEdit = Boolean(product);
    const p = product ?? { name: "", category: "General", price: 0, quantity: 1, stock: "", description: "", limitPerMember: 0, limitWindowHours: 24 };
    openModal({
      title: isEdit ? `Edit ${p.name}` : "New product",
      subtitle: isEdit ? "Changes save to KOBAbot's shop settings" : "A custom product, not tied to a game item",
      body: `
      <form data-product-form class="stack">
        <div class="field"><label>Name</label><input name="name" value="${esc(p.name)}" maxlength="80" required></div>
        <div class="grid cols-2" style="gap:10px">
          <div class="field"><label>Category</label><input name="category" value="${esc(p.category || "General")}" maxlength="40"></div>
          <div class="field"><label>Price (${esc(current.currency || "coins")})</label><input name="price" type="number" min="0" max="100000000" value="${Number(p.price) || 0}" required></div>
        </div>
        <div class="grid cols-2" style="gap:10px">
          <div class="field"><label>Quantity per purchase</label><input name="quantity" type="number" min="1" max="100000" value="${Number(p.quantity) || 1}"></div>
          <div class="field"><label>Stock <span class="dim">(blank = unlimited)</span></label><input name="stock" type="number" min="0" max="1000000" value="${p.stock === null || p.stock === undefined ? "" : p.stock}"></div>
        </div>
        <div class="grid cols-2" style="gap:10px">
          <div class="field"><label>Purchase limit per member</label><input name="limitPerMember" type="number" min="0" max="1000" value="${Number(p.limitPerMember) || 0}"></div>
          <div class="field"><label>Limit window (hours)</label><input name="limitWindowHours" type="number" min="1" max="720" value="${Number(p.limitWindowHours) || 24}"></div>
        </div>
        <div class="field"><label>Description</label><textarea name="description" rows="2" maxlength="300">${esc(p.description || "")}</textarea></div>
        <p class="hint">${isEdit ? "Game-item name, picture and shortname are managed by KOBAbot and stay unchanged." : "To sell a Rust item with its icon and shortname, use <strong>Add from catalog</strong> instead."}</p>
      </form>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button>
               <button class="btn btn--primary" data-save type="button">${isEdit ? "Save changes" : "Create product"}</button>`,
      onMount: (modal, close) => {
        modal.querySelector("[data-cancel]").addEventListener("click", close);
        modal.querySelector("[data-save]").addEventListener("click", async (e) => {
          const form = modal.querySelector("[data-product-form]");
          if (!form.reportValidity()) return;
          const data = Object.fromEntries(new FormData(form));
          const payload = {
            name: String(data.name).trim(),
            category: String(data.category).trim() || "General",
            price: Number(data.price) || 0,
            quantity: Math.max(1, Number(data.quantity) || 1),
            stock: String(data.stock).trim() === "" ? null : Number(data.stock),
            description: String(data.description ?? "").trim(),
            limitPerMember: Number(data.limitPerMember) || 0,
            limitWindowHours: Math.max(1, Number(data.limitWindowHours) || 24),
          };
          const button = e.currentTarget;
          button.disabled = true;
          const res = isEdit
            ? await bridgeSend(`guilds/${guild}/shop/products/${encodeURIComponent(p.id)}`, "PATCH", payload)
            : await bridgeSend(`guilds/${guild}/shop/products`, "POST", payload);
          button.disabled = false;
          if (!res.ok) return toast(res.error || "Could not save that product.", "error");
          close();
          toast(isEdit ? "Product updated." : "Product created.", "ok");
          load();
        });
      },
    });
  };

  const catalogModal = () => {
    openModal({
      title: "Add from the game catalog",
      subtitle: "The same items and suggested prices KOBAbot uses in Discord",
      wide: true,
      body: `
        <form class="row" data-catalog-form style="gap:8px;margin-bottom:12px">
          <div class="field" style="flex:1"><label>Search items</label><input name="q" autocomplete="off" minlength="2"></div>
          <div class="field" style="justify-content:flex-end"><label>&nbsp;</label><button class="btn btn--sm btn--primary" type="submit">${icon("search")} Search</button></div>
        </form>
        <div data-catalog-results><div class="empty">Type at least two characters to search the catalog.</div></div>`,
      footer: `<button class="btn btn--ghost" data-close type="button">Done</button>`,
      onMount: (modal, close) => {
        modal.querySelector("[data-close]").addEventListener("click", close);
        const results = modal.querySelector("[data-catalog-results]");
        const form = modal.querySelector("[data-catalog-form]");
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const q = String(new FormData(form).get("q") ?? "").trim();
          if (q.length < 2) return;
          results.innerHTML = `<div class="empty">Searching the catalog…</div>`;
          const res = await bridgeGet(`guilds/${guild}/shop/catalog?q=${encodeURIComponent(q)}`);
          if (!res.ok) {
            results.innerHTML = `<div class="empty">${esc(res.error || "Catalog unavailable.")}</div>`;
            return;
          }
          const items = res.items ?? [];
          results.innerHTML = items.length
            ? `<div class="table-wrap"><table><thead><tr><th>Item</th><th>Category</th><th class="num">Suggested</th><th></th></tr></thead><tbody>${items
                .map(
                  (item) => `<tr>
                    <td><div class="row" style="gap:8px">${item.image ? `<img src="${esc(item.image)}" alt="" width="26" height="26" style="border-radius:5px;background:#111" loading="lazy">` : ""}<div><strong>${esc(item.name)}</strong><div class="hint mono">${esc(item.shortname)}</div></div></div></td>
                    <td><span class="tag">${esc(item.category)}</span></td>
                    <td class="num">${money(item.price, current.currency)}</td>
                    <td>${item.listed ? '<span class="tag tag--green">listed</span>' : `<button class="btn btn--sm btn--primary" type="button" data-add="${esc(item.shortname)}" data-price="${Number(item.price) || 0}">Add</button>`}</td>
                  </tr>`,
                )
                .join("")}</tbody></table></div>`
            : `<div class="empty">No catalog items matched "${esc(q)}".</div>`;
          results.querySelectorAll("[data-add]").forEach((btn) =>
            btn.addEventListener("click", async () => {
              btn.disabled = true;
              const add = await bridgeSend(`guilds/${guild}/shop/products`, "POST", { shortname: btn.dataset.add, price: Number(btn.dataset.price) || 0 });
              if (!add.ok) {
                btn.disabled = false;
                return toast(add.error || "Could not add that item.", "error");
              }
              btn.outerHTML = '<span class="tag tag--green">listed</span>';
              toast("Item added to the shop.", "ok");
              load();
            }),
          );
        });
      },
    });
  };

  load();
}
