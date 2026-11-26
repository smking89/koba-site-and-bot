// KOBA Skin Store: browse the skins staff keep in the master table (GET /api/skins), filter and sort them, open one for
// details, and send it to the Kit Builder.

const PAGE_SIZE = 24;
const NEW_DAYS = 60;
const SHOP_DAYS = 7;
const GEN = { both: "Both gens", new: "New-Gen", old: "Old-Gen" };

const $ = (id) => document.getElementById(id);
const els = {
  search: $("skins-search"),
  item: $("skins-item"),
  sort: $("skins-sort"),
  cats: $("skins-cats"),
  clear: $("skins-clear"),
  grid: $("skins-grid"),
  count: $("skins-count"),
  total: $("skins-total"),
  prev: $("skins-prev"),
  next: $("skins-next"),
  page: $("skins-page"),
  dialog: $("skin-dialog"),
  dialogBody: $("skin-dialog-body"),
};

const state = { skins: [], categories: [], tab: "all", query: "", category: "", item: "", sort: "newest", page: 1 };

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const daysAgo = (date) => (date ? (Date.now() - Date.parse(`${date}T00:00:00Z`)) / 86_400_000 : Infinity);
const inShop = (skin) => daysAgo(skin.lastSeenAt) <= SHOP_DAYS;
const isNew = (skin) => daysAgo(skin.releasedAt) <= NEW_DAYS;
const formatDate = (date) => (date ? new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

function filtered() {
  const q = state.query.trim().toLowerCase();
  const list = state.skins.filter(
    (skin) =>
      (state.tab === "all" || (state.tab === "new" ? isNew(skin) : inShop(skin))) &&
      (!state.category || skin.category === state.category) &&
      (!state.item || skin.item === state.item) &&
      (!q || [skin.name, skin.itemName, skin.item, skin.skinId, ...(skin.tags ?? [])].some((value) => String(value ?? "").toLowerCase().includes(q))),
  );
  const byName = (a, b) => a.name.localeCompare(b.name);
  const byDate = (key) => (a, b) => (b[key] || "").localeCompare(a[key] || "") || byName(a, b);
  const sorters = {
    newest: byDate("releasedAt"),
    oldest: (a, b) => (a.releasedAt || "9999").localeCompare(b.releasedAt || "9999") || byName(a, b),
    seen: byDate("lastSeenAt"),
    name: byName,
    "name-desc": (a, b) => byName(b, a),
  };
  return list.sort(sorters[state.sort] ?? sorters.newest);
}

function card(skin) {
  return `<button class="store-card" type="button" data-skin="${esc(skin.id)}">
    <span class="store-card__art">${skin.image ? `<img src="${esc(skin.image)}" alt="" loading="lazy" decoding="async">` : ""}
      ${inShop(skin) ? '<span class="store-badge store-badge--shop">In the shop</span>' : isNew(skin) ? '<span class="store-badge">New</span>' : ""}
    </span>
    <span class="store-card__body">
      <strong>${esc(skin.name)}</strong>
      <span>${esc(skin.itemName)}</span>
      <small>${esc(GEN[skin.generation] ?? "")}${skin.skinId ? ` · ID ${esc(skin.skinId)}` : ""}</small>
    </span>
  </button>`;
}

function render() {
  const list = filtered();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  state.page = Math.min(Math.max(1, state.page), pages);
  const shown = list.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
  const filtering = state.query || state.category || state.item || state.tab !== "all";
  els.clear.hidden = !filtering;
  els.count.textContent = state.skins.length
    ? `${list.length} skin${list.length === 1 ? "" : "s"}${filtering ? " match" : ""}`
    : "No skins in the store yet. The KOBA team adds them after each Thursday shop rotation.";
  els.grid.innerHTML = shown.length
    ? shown.map(card).join("")
    : state.skins.length
      ? '<div class="skins-empty">No skins match. Try another search, or clear the filters.</div>'
      : "";
  els.page.textContent = list.length ? `Page ${state.page} of ${pages}` : "";
  els.prev.disabled = state.page <= 1;
  els.next.disabled = state.page >= pages;
  els.prev.closest(".store-pager").hidden = pages <= 1;
  els.cats.innerHTML = [{ id: "", label: "Everything" }, ...state.categories]
    .map((cat) => `<button type="button" class="skins-cat${state.category === cat.id ? " is-active" : ""}" aria-pressed="${state.category === cat.id}" data-cat="${esc(cat.id)}">${esc(cat.label)}</button>`)
    .join("");
  document.querySelectorAll("[data-tab]").forEach((tab) => {
    const active = tab.dataset.tab === state.tab;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  });
}

function openSkin(id) {
  const skin = state.skins.find((entry) => entry.id === id);
  if (!skin) return;
  const builder = `/kit-builder?item=${encodeURIComponent(skin.item)}&skin=${encodeURIComponent(skin.id)}`;
  els.dialogBody.innerHTML = `
    <div class="store-detail">
      <div class="store-detail__art">${skin.image ? `<img src="${esc(skin.image)}" alt="${esc(skin.name)}">` : ""}</div>
      <div class="store-detail__info">
        <p class="eyebrow">${esc(skin.itemName)}</p>
        <h2 id="skin-dialog-title">${esc(skin.name)}</h2>
        <dl>
          <dt>Item</dt><dd>${esc(skin.itemName)} <code>${esc(skin.item)}</code></dd>
          <dt>Skin ID</dt><dd>${skin.skinId ? `<code>${esc(skin.skinId)}</code>` : "Not known yet"}</dd>
          <dt>Generation</dt><dd>${esc(GEN[skin.generation] ?? "")}</dd>
          <dt>Released</dt><dd>${esc(formatDate(skin.releasedAt))}</dd>
          <dt>Last in the shop</dt><dd>${esc(formatDate(skin.lastSeenAt))}${inShop(skin) ? ' <span class="store-badge store-badge--shop">This week</span>' : ""}</dd>
          ${skin.tags?.length ? `<dt>Tags</dt><dd>${skin.tags.map((tag) => `<span class="store-tag">#${esc(tag)}</span>`).join(" ")}</dd>` : ""}
        </dl>
        <div class="store-detail__actions">
          <a class="btn btn--primary btn--sm" href="${esc(builder)}">Add to a kit</a>
          ${skin.skinId ? `<button class="btn btn--ghost btn--sm" type="button" data-copy-id="${esc(skin.skinId)}">Copy skin ID</button>` : ""}
          <button class="btn btn--ghost btn--sm" type="button" data-close>Close</button>
        </div>
        ${skin.ownImage ? "" : '<p class="store-hint">Showing the base item’s picture until this skin’s artwork is added.</p>'}
      </div>
    </div>`;
  els.dialog.showModal();
  history.replaceState(null, "", `#${encodeURIComponent(skin.id)}`);
}

function bind() {
  els.search.addEventListener("input", () => {
    state.query = els.search.value;
    state.page = 1;
    render();
  });
  els.item.addEventListener("change", () => {
    state.item = els.item.value;
    state.page = 1;
    render();
  });
  els.sort.addEventListener("change", () => {
    state.sort = els.sort.value;
    render();
  });
  els.cats.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-cat]");
    if (!button) return;
    state.category = button.dataset.cat;
    state.page = 1;
    render();
  });
  document.querySelectorAll("[data-tab]").forEach((tab) =>
    tab.addEventListener("click", () => {
      state.tab = tab.dataset.tab;
      state.page = 1;
      render();
    }),
  );
  els.clear.addEventListener("click", () => {
    Object.assign(state, { tab: "all", query: "", category: "", item: "", page: 1 });
    els.search.value = "";
    els.item.value = "";
    render();
  });
  const turn = (step) => {
    state.page += step;
    render();
    els.grid.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  els.prev.addEventListener("click", () => turn(-1));
  els.next.addEventListener("click", () => turn(1));
  els.grid.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-skin]");
    if (button) openSkin(button.dataset.skin);
  });
  els.dialog.addEventListener("click", async (event) => {
    if (event.target === els.dialog || event.target.closest?.("[data-close]")) return els.dialog.close();
    const copy = event.target.closest?.("[data-copy-id]");
    if (copy) {
      await navigator.clipboard?.writeText(copy.dataset.copyId).catch(() => {});
      copy.textContent = "Copied";
    }
  });
  els.dialog.addEventListener("close", () => history.replaceState(null, "", location.pathname + location.search));
}

async function init() {
  bind();
  try {
    const res = await fetch("/api/skins", { headers: { Accept: "application/json" } });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error("unavailable");
    state.skins = data.skins ?? [];
    state.categories = data.categories ?? [];
  } catch {
    els.count.textContent = "The skin store could not be loaded. Refresh to try again.";
    els.total.textContent = "—";
    return;
  }
  els.total.textContent = `${state.skins.length} skin${state.skins.length === 1 ? "" : "s"}`;
  const items = new Map(state.skins.map((skin) => [skin.item, skin.itemName]));
  els.item.insertAdjacentHTML("beforeend", [...items].sort((a, b) => a[1].localeCompare(b[1])).map(([item, name]) => `<option value="${esc(item)}">${esc(name)}</option>`).join(""));
  render();
  const fromHash = decodeURIComponent(location.hash.slice(1));
  if (fromHash) openSkin(fromHash);
}

init();
