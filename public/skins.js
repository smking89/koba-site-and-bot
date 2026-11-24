// Public skin directory. Reads the shared kit catalogue and presents the
// appearance-facing categories without requiring a dashboard session.

const CATEGORY_IDS = ["weapons", "clothing", "armor", "building", "vehicles", "deployables"];
const PAGE_SIZE = 36;

const els = {
  search: document.getElementById("skins-search"),
  cats: document.getElementById("skins-cats"),
  grid: document.getElementById("skins-grid"),
  count: document.getElementById("skins-count"),
  total: document.getElementById("skins-total"),
  more: document.getElementById("skins-more"),
};

const state = { query: "", category: "all", limit: PAGE_SIZE, items: [], labels: new Map() };

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

const initials = (name) =>
  String(name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

function filtered() {
  const query = state.query.trim().toLowerCase();
  return state.items.filter((item) => {
    if (state.category !== "all" && item.category !== state.category) return false;
    return !query || `${item.name} ${item.shortname} ${item.category}`.toLowerCase().includes(query);
  });
}

function card(item) {
  const src = String(item.image ?? "").trim();
  const label = state.labels.get(item.category) ?? item.category;
  return `<article class="skin-card">
    <div class="skin-card__art">
      ${
        src
          ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">`
          : `<span class="skin-card__fallback">${esc(initials(item.name))}</span>`
      }
    </div>
    <div class="skin-card__body">
      <span class="skin-card__cat">${esc(label)}</span>
      <h2 title="${esc(item.name)}">${esc(item.name)}</h2>
      <code>${esc(item.shortname)}</code>
      <a class="skin-card__link" href="/kit-builder?item=${encodeURIComponent(item.shortname)}"><span>Build a kit</span><span>→</span></a>
    </div>
  </article>`;
}

function render() {
  const list = filtered();
  const visible = list.slice(0, state.limit);
  els.grid.innerHTML = visible.length
    ? visible.map(card).join("")
    : `<div class="skins-empty">No entries match that search. Try a category or a different name.</div>`;
  els.count.textContent = `${list.length.toLocaleString("en-US")} ${list.length === 1 ? "entry" : "entries"}`;
  els.more.hidden = list.length <= state.limit;
}

function renderCats() {
  const categories = [
    ["all", "All"],
    ...CATEGORY_IDS.filter((id) => state.items.some((item) => item.category === id)).map((id) => [id, state.labels.get(id) ?? id]),
  ];
  els.cats.innerHTML = categories
    .map(
      ([id, label]) =>
        `<button class="skins-cat${state.category === id ? " is-active" : ""}" type="button" role="tab" aria-selected="${state.category === id}" data-cat="${esc(id)}">${esc(label)}</button>`,
    )
    .join("");
  els.cats.querySelectorAll("[data-cat]").forEach((button) =>
    button.addEventListener("click", () => {
      state.category = button.dataset.cat;
      state.limit = PAGE_SIZE;
      renderCats();
      render();
    }),
  );
}

async function boot() {
  try {
    const response = await fetch("/api/kit-catalog", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Catalogue request failed (${response.status})`);
    const data = await response.json();
    for (const category of data.categories ?? []) state.labels.set(category.id, category.label);
    state.items = (data.items ?? []).filter((item) => CATEGORY_IDS.includes(item.category) && item.image);
    els.total.textContent = `${state.items.length.toLocaleString("en-US")} entries`;
    renderCats();
    render();
  } catch (error) {
    els.total.textContent = "Unavailable";
    els.count.textContent = "The catalogue could not be loaded.";
    els.grid.innerHTML = `<div class="skins-empty">The skin directory is temporarily unavailable. Start the dashboard server and refresh.</div>`;
    console.error(error);
  }
}

let searchTimer = null;
els.search?.addEventListener("input", () => {
  state.query = els.search.value;
  state.limit = PAGE_SIZE;
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(render, 90);
});

els.more?.addEventListener("click", () => {
  state.limit += PAGE_SIZE;
  render();
});

boot();
