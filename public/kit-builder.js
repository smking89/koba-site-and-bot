const SLOT_GROUPS = [
  { id: "wear", label: "Gear", container: "Wear", slots: 7 },
  { id: "main", label: "Inventory", container: "Main", slots: 24 },
  { id: "belt", label: "Belt", container: "Belt", slots: 6 },
];

const STORAGE_DRAFT = "koba.kitBuilder.draft.v1";
const STORAGE_SAVED = "koba.kitBuilder.saved.v1";
const GALLERY_PAGE = 80;
const TOTAL_SLOTS = SLOT_GROUPS.reduce((total, group) => total + group.slots, 0);
// Appearance-facing catalogue categories (items that commonly have skins); the
// appearance-facing catalogue categories (with art or a fallback tile).
const SKIN_SHOP_CATEGORIES = new Set(["weapons", "clothing", "armor", "building", "vehicles", "deployables"]);
const SKIN_SHOP_ID = "skin-shop";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);

const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `item-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const clamp = (number, min, max) => Math.min(max, Math.max(min, Number.isFinite(number) ? number : min));
const groupFor = (container) => SLOT_GROUPS.find((group) => group.id === container);

const state = {
  name: "Untitled kit",
  items: [],
  active: { container: "main", slot: 0 },
  selected: null,
  category: "all",
  query: "",
  galleryLimit: GALLERY_PAGE,
};

let catalogue = new Map();
// Skins from the KOBA Skin Store (GET /api/skins), by KOBA skin id. Loaded once; the picker and share links use them.
let skinsById = new Map();
let categoryList = [];
let saveTimer = null;
let editingItem = null;

const els = {
  name: $("#kit-name"),
  saveStatus: $("[data-save-status]"),
  search: $("#kit-search"),
  categories: $("[data-categories]"),
  items: $("#kit-items"),
  itemCount: $("[data-item-count]"),
  slots: $("[data-slots]"),
  boardSummary: $("[data-board-summary]"),
  selection: $("[data-selection]"),
  commands: $("#kit-commands"),
  saved: $("[data-saved]"),
  itemDialog: $("#item-dialog"),
  itemForm: $("[data-item-form]"),
  itemTitle: $("[data-item-title]"),
  itemSub: $("[data-item-sub]"),
  itemPreview: $("[data-item-preview]"),
  itemQty: $("[data-item-qty]"),
  itemCondition: $("[data-item-condition]"),
  itemError: $("[data-item-error]"),
  itemSave: $("[data-item-save]"),
  itemRemove: $("[data-item-remove]"),
  importDialog: $("#import-dialog"),
  importForm: $("[data-import-form]"),
  importValue: $("#import-value"),
  importError: $("[data-import-error]"),
  toasts: $("#kit-toasts"),
};

// If an item image is unavailable, show the item's abbreviation tile instead
// of a broken image. Catalogue entries without artwork use this path too.
document.addEventListener(
  "error",
  (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.matches("[data-item-icon]")) return;
    img.closest("[data-item-icon-wrap]")?.classList.remove("has-image");
    img.remove();
  },
  true,
);

function abbreviation(shortname) {
  const parts = String(shortname).split(".");
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)).toUpperCase();
}

function imageSource(item) {
  const src = String(item?.image ?? "").trim();
  if (!src) return "";
  if (/^\/assets\/items\/[A-Za-z0-9._%-]+$/.test(src)) return src;
  if (/^\/uploads\/[a-f0-9]{40}\.(?:png|jpg|webp|gif)$/.test(src)) return src;
  if (/^https?:\/\//i.test(src)) return src;
  return "";
}

function itemIcon(item, wrapClass) {
  const src = imageSource(item?.image ? item : catalogue.get(item?.shortname));
  return `<span class="${wrapClass}${src ? " has-image" : ""}" data-item-icon-wrap aria-hidden="true">
    ${src ? `<img class="${wrapClass}__img" data-item-icon src="${esc(src)}" alt="" loading="eager" decoding="async" referrerpolicy="no-referrer" />` : ""}
    <span class="kit-icon-abbr">${esc(abbreviation(item.shortname))}</span>
  </span>`;
}

function toast(message, kind = "ok") {
  const el = document.createElement("div");
  el.className = `kit-toast${kind === "error" ? " kit-toast--error" : ""}`;
  el.textContent = message;
  els.toasts.appendChild(el);
  window.setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(5px)";
    window.setTimeout(() => el.remove(), 180);
  }, 3200);
}

function itemAt(container, slot) {
  return state.items.find((item) => item.container === container && item.slot === slot);
}

function firstEmpty(container) {
  const group = groupFor(container);
  if (!group) return null;
  for (let slot = 0; slot < group.slots; slot += 1) {
    if (!itemAt(container, slot)) return slot;
  }
  return null;
}

function selectedItem() {
  return state.items.find((item) => item.uid === state.selected) ?? null;
}

function sortedItems() {
  return [...state.items].sort((a, b) => {
    const aGroup = SLOT_GROUPS.findIndex((group) => group.id === a.container);
    const bGroup = SLOT_GROUPS.findIndex((group) => group.id === b.container);
    return aGroup - bGroup || a.slot - b.slot;
  });
}

function kitName() {
  return String(state.name || "").replace(/["\r\n]/g, "'").trim() || "Untitled kit";
}

function formatCondition(value) {
  const number = Number(value);
  return String(Number((Number.isFinite(number) ? number : 1).toFixed(2)));
}

function renderCategories() {
  const entries = [
    { id: "all", label: "All" },
    { id: SKIN_SHOP_ID, label: skinsById.size ? "Has skins" : "Skin Shop" },
    ...categoryList.filter((category) => category.id !== "all" && category.id !== SKIN_SHOP_ID),
  ];
  els.categories.innerHTML = entries
    .map(
      (category) =>
        `<button class="kit-cat${state.category === category.id ? " is-active" : ""}" type="button" data-category="${esc(category.id)}">${esc(category.label)}</button>`,
    )
    .join("");
}

function inCategory(item) {
  if (state.category === "all") return true;
  if (state.category === SKIN_SHOP_ID) {
    // Items with skins in the KOBA Skin Store; until the store has skins, the item types that usually take them.
    if (skinsById.size) return [...skinsById.values()].some((skin) => skin.item === item.shortname);
    return SKIN_SHOP_CATEGORIES.has(item.category);
  }
  return item.category === state.category;
}

function renderGallery() {
  const needle = state.query.trim().toLowerCase();
  const filtered = [...catalogue.values()]
    .filter(inCategory)
    .filter((item) => !needle || item.name.toLowerCase().includes(needle) || item.shortname.toLowerCase().includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name));

  const shown = filtered.slice(0, state.galleryLimit);
  const remaining = filtered.length - shown.length;
  els.itemCount.textContent = `${filtered.length} of ${catalogue.size} items${remaining ? ` · showing ${shown.length}` : ""}`;
  els.items.innerHTML = filtered.length
    ? shown
        .map(
          (item) => `<button class="kit-item" type="button" draggable="true" data-add="${esc(item.shortname)}" title="Add ${esc(item.name)}">
            ${itemIcon(item, "kit-item__swatch")}
            <span class="kit-item__text"><strong>${esc(item.name)}</strong><small>${esc(item.shortname)}</small></span>
            <span class="kit-item__plus" aria-hidden="true">+</span>
          </button>`,
        )
        .join("") +
        (remaining
          ? `<button class="btn btn--ghost btn--sm kit-more" type="button" data-more-items>Show ${Math.min(GALLERY_PAGE, remaining)} more <span>(${remaining} remaining)</span></button>`
          : "")
    : `<div class="kit-empty">${catalogue.size ? "No items match that search." : "Item catalogue unavailable."}</div>`;
}

function renderSlots() {
  els.slots.innerHTML = SLOT_GROUPS.map((group) => {
    const filled = state.items.filter((item) => item.container === group.id).length;
    const slots = Array.from({ length: group.slots }, (_, slot) => {
      const item = itemAt(group.id, slot);
      const isTarget = !item && !state.selected && state.active.container === group.id && state.active.slot === slot;
      const isSelected = item && item.uid === state.selected;
      const classes = ["kit-slot", item ? "is-filled" : "", isTarget ? "is-target" : "", isSelected ? "is-selected" : ""].join(" ");
      return `<button class="${classes}" type="button" draggable="${item ? "true" : "false"}" data-container="${group.id}" data-slot="${slot}" aria-label="${group.label} slot ${slot + 1}${item ? `: ${esc(item.name)}` : ": empty"}" title="${item ? `${esc(item.name)} · ${item.qty}× · condition ${formatCondition(item.condition)}` : "Empty slot"}">
        ${item ? `${itemIcon(item, "kit-slot__thumb")}<span class="kit-slot__qty">${item.qty}</span>` : '<span class="kit-slot__empty">+</span>'}
      </button>`;
    }).join("");
    return `<div class="kit-group">
      <div class="kit-group__head"><h3>${group.label}</h3><span>${filled}/${group.slots}</span></div>
      <div class="kit-slots kit-slots--${group.id}">${slots}</div>
    </div>`;
  }).join("");
  els.boardSummary.textContent = `${state.items.length} of ${TOTAL_SLOTS} slots filled`;
}

function renderSelection() {
  const item = selectedItem();
  if (!item) {
    els.selection.innerHTML = '<div class="kit-selection__empty">Select a filled slot to edit quantity, condition or duplicate it.</div>';
    return;
  }
  els.selection.innerHTML = `<div class="kit-selection__item">
      ${itemIcon(item, "kit-selection__swatch")}
      <span><strong>${esc(item.name)}</strong><span>${esc(item.shortname)} · ${esc(groupFor(item.container)?.label ?? item.container)}</span></span>
    </div>
    <div class="kit-edit-grid">
      <label>Quantity<input type="number" min="1" max="9999" step="1" value="${item.qty}" data-edit-qty /></label>
      <label>Condition<input type="number" min="0" max="1" step="0.01" value="${formatCondition(item.condition)}" data-edit-cond /></label>
    </div>
    ${skinPicker(item)}
    <div class="kit-selection__actions">
      <button class="btn btn--ghost btn--sm" type="button" data-edit-selected>Edit</button>
      <button class="btn btn--ghost btn--sm" type="button" data-duplicate>Duplicate</button>
      <button class="btn btn--danger btn--sm" type="button" data-remove>Remove</button>
    </div>`;
}

/** Applies a store skin to an item in the kit (or clears it with null). The slot shows the skin's own picture. */
function setSkin(item, skin) {
  if (!skin) {
    delete item.skin;
    delete item.image;
    return;
  }
  item.skin = { id: skin.id, name: skin.name, skinId: skin.skinId || "" };
  if (skin.ownImage) item.image = skin.image;
  else delete item.image;
}

function skinPicker(item) {
  const options = [...skinsById.values()].filter((skin) => skin.item === item.shortname).sort((a, b) => a.name.localeCompare(b.name));
  if (!options.length && !item.skin) return "";
  return `<label class="kit-skin">Skin
      <select data-edit-skin>
        <option value="">Default look</option>
        ${options.map((skin) => `<option value="${esc(skin.id)}"${item.skin?.id === skin.id ? " selected" : ""}>${esc(skin.name)}${skin.skinId ? ` · ${esc(skin.skinId)}` : ""}</option>`).join("")}
      </select>
    </label>
    <p class="kit-skin__note">Rust Console kit commands cannot set a skin, so the server hands out the default look. The skin is saved with this kit and its share link. <a href="/skins">Browse the Skin Store</a></p>`;
}

function renderCommands() {
  if (!state.items.length) {
    els.commands.textContent = "# Add items to generate kit commands.";
    return;
  }
  const name = kitName();
  const lines = [`kit delete "${name}"`];
  for (const item of sortedItems()) {
    lines.push(`kit add "${name}" "${item.shortname}" "${item.qty}" "${formatCondition(item.condition)}" "${groupFor(item.container)?.container ?? "Main"}"`);
  }
  els.commands.textContent = lines.join("\n");
}

function renderName() {
  els.name.value = state.name === "Untitled kit" && state.items.length === 0 ? "" : state.name;
}

function renderAll() {
  renderName();
  renderSlots();
  renderSelection();
  renderCommands();
}

function markSaved() {
  els.saveStatus.textContent = "Draft saved in this browser";
}

function scheduleDraftSave() {
  markSaved();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_DRAFT, JSON.stringify(currentPayload()));
    } catch {
      els.saveStatus.textContent = "Draft could not be saved";
    }
  }, 220);
}

function currentPayload() {
  return {
    v: 1,
    n: state.name.slice(0, 48),
    i: sortedItems().map((item) => ({
      s: item.shortname,
      q: item.qty,
      c: Number(item.condition.toFixed(2)),
      t: item.container,
      p: item.slot,
      ...(item.skin ? { k: item.skin.id } : {}),
    })),
  };
}

function encodePayload(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodePayload(code) {
  const normalized = String(code || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  if (!normalized) throw new Error("Paste a KOBA kit link or code.");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

function applyPayload(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.i)) throw new Error("That kit link is missing its loadout.");
  state.name = String(payload.n || "Untitled kit").slice(0, 48);
  state.items = [];
  state.selected = null;
  state.active = { container: "main", slot: 0 };
  const seen = new Set();
  for (const entry of payload.i.slice(0, TOTAL_SLOTS)) {
    if (!entry || typeof entry !== "object") continue;
    const catalogueItem = catalogue.get(String(entry.s || ""));
    const group = groupFor(String(entry.t || "").toLowerCase());
    if (!catalogueItem || !group) continue;
    const slot = Math.trunc(Number(entry.p));
    if (!Number.isFinite(slot) || slot < 0 || slot >= group.slots) continue;
    const key = `${group.id}:${slot}`;
    if (seen.has(key)) continue;
    seen.add(key);
    state.items.push({
      uid: uid(),
      name: catalogueItem.name,
      shortname: catalogueItem.shortname,
      category: catalogueItem.category,
      qty: Math.round(clamp(Number(entry.q), 1, 9999)),
      condition: clamp(Number(entry.c ?? 1), 0, 1),
      container: group.id,
      slot,
    });
    if (entry.k) {
      const item = state.items[state.items.length - 1];
      const skin = skinsById.get(String(entry.k));
      if (skin && skin.item === item.shortname) setSkin(item, skin);
      else item.skin = { id: String(entry.k), name: "Skin", skinId: "" };
    }
  }
}

function addCatalogueItem(catalogueItem, target = null, options = {}) {
  let container = target?.container ?? state.active.container;
  let slot = target?.slot;

  if (slot !== undefined && itemAt(container, slot)) {
    toast("That slot is full. Move or remove the item first.", "error");
    return;
  }
  if (slot === undefined) {
    const at = itemAt(container, state.active.slot);
    slot = at ? firstEmpty(container) : state.active.slot;
  }
  if (slot === null || slot === undefined) {
    toast(`${groupFor(container)?.label ?? "That container"} is full.`, "error");
    return;
  }
  if (container === "wear" && !catalogueItem.wear) {
    toast("Gear slots only accept clothing and armor.", "error");
    return;
  }

  const item = {
    uid: uid(),
    name: catalogueItem.name,
    shortname: catalogueItem.shortname,
    category: catalogueItem.category,
    qty: Math.round(clamp(Number(options.qty ?? 1), 1, 9999)),
    condition: clamp(Number(options.condition ?? 1), 0, 1),
    container,
    slot,
  };
  state.items.push(item);
  state.selected = item.uid;
  state.active = { container, slot };
  renderAll();
  scheduleDraftSave();
}

function moveItem(item, container, slot) {
  const target = groupFor(container);
  if (!target) return;
  if (container === "wear" && !item.wear) {
    toast("Gear slots only accept clothing and armor.", "error");
    return;
  }
  const occupant = itemAt(container, slot);
  if (occupant && occupant.uid !== item.uid) {
    occupant.container = item.container;
    occupant.slot = item.slot;
  }
  item.container = container;
  item.slot = slot;
  state.active = { container, slot };
  state.selected = item.uid;
  renderAll();
  scheduleDraftSave();
}

function removeSelected() {
  const item = selectedItem();
  if (!item) return;
  state.items = state.items.filter((entry) => entry.uid !== item.uid);
  state.selected = null;
  renderAll();
  scheduleDraftSave();
}

function duplicateSelected() {
  const item = selectedItem();
  if (!item) return;
  const slot = firstEmpty(item.container);
  if (slot === null) {
    toast(`${groupFor(item.container)?.label ?? "Container"} is full.`, "error");
    return;
  }
  const copy = { ...item, uid: uid(), slot, qty: 1 };
  state.items.push(copy);
  state.selected = copy.uid;
  state.active = { container: copy.container, slot };
  renderAll();
  scheduleDraftSave();
}

function targetForCatalogue(catalogueItem) {
  const container = catalogueItem.wear ? "wear" : state.active.container === "wear" ? "main" : state.active.container;
  let slot = state.active.container === container ? state.active.slot : firstEmpty(container);
  if (slot !== null && itemAt(container, slot)) slot = firstEmpty(container);
  if (slot === null) {
    toast(`${groupFor(container)?.label ?? "That container"} is full.`, "error");
    return null;
  }
  return { container, slot };
}

function openCatalogueDialog(catalogueItem) {
  const target = targetForCatalogue(catalogueItem);
  if (!target) return;
  openItemDialog({ ...catalogueItem, ...target }, "add");
}

function openItemDialog(item, mode = "edit") {
  if (!item || !els.itemDialog) return;
  editingItem = mode === "add"
    ? { mode, item, container: item.container, slot: item.slot, uid: null }
    : { mode, item, container: item.container, slot: item.slot, uid: item.uid };
  const isAdd = mode === "add";
  els.itemTitle.textContent = isAdd ? `Add ${item.name}` : item.name;
  els.itemSub.textContent = `${item.shortname} · ${groupFor(item.container)?.label ?? item.container}`;
  els.itemPreview.innerHTML = itemIcon(item, "kit-selection__swatch");
  els.itemQty.value = String(isAdd ? 1 : item.qty);
  els.itemCondition.value = formatCondition(isAdd ? 1 : item.condition);
  els.itemRemove.hidden = isAdd;
  els.itemSave.textContent = isAdd ? "Add to kit" : "Save changes";
  els.itemError.hidden = true;
  els.itemDialog.showModal();
  window.setTimeout(() => els.itemQty.focus(), 30);
}

function closeItemDialog() {
  editingItem = null;
  if (els.itemDialog?.open) els.itemDialog.close();
}

function saveItemDialog() {
  if (!editingItem) return;
  const item = editingItem;
  const qty = Math.round(clamp(Number(els.itemQty.value), 1, 9999));
  const condition = clamp(Number(els.itemCondition.value), 0, 1);
  if (item.mode === "add") {
    if (itemAt(item.container, item.slot)) {
      els.itemError.hidden = false;
      els.itemError.textContent = "That slot has just been filled. Close and choose another slot.";
      return;
    }
    addCatalogueItem(item.item, { container: item.container, slot: item.slot }, { qty, condition });
    closeItemDialog();
    return;
  }
  const existing = state.items.find((entry) => entry.uid === item.uid);
  if (!existing) {
    closeItemDialog();
    return;
  }
  existing.qty = qty;
  existing.condition = condition;
  state.selected = existing.uid;
  renderAll();
  scheduleDraftSave();
  closeItemDialog();
}

function removeEditingItem() {
  if (!editingItem || editingItem.mode !== "edit") return;
  state.items = state.items.filter((entry) => entry.uid !== editingItem.uid);
  state.selected = null;
  renderAll();
  scheduleDraftSave();
  closeItemDialog();
  toast("Item removed from the kit.");
}

function setActive(container, slot) {
  state.active = { container, slot };
  const item = itemAt(container, slot);
  state.selected = item?.uid ?? null;
  renderSlots();
  renderSelection();
}

function getSaved() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_SAVED) || "[]");
    return Array.isArray(parsed) ? parsed.filter((entry) => entry && typeof entry.name === "string" && entry.payload) : [];
  } catch {
    return [];
  }
}

function renderSaved() {
  const saved = getSaved();
  els.saved.replaceChildren();
  if (!saved.length) {
    const option = document.createElement("option");
    option.textContent = "No saved kits yet";
    option.value = "";
    els.saved.appendChild(option);
    els.saved.disabled = true;
  } else {
    els.saved.disabled = false;
    for (const entry of saved) {
      const option = document.createElement("option");
      option.value = entry.name;
      option.textContent = entry.name;
      els.saved.appendChild(option);
    }
  }
  $("[data-load-saved]").disabled = !saved.length;
  $("[data-delete-saved]").disabled = !saved.length;
}

function saveNamed() {
  const name = state.name.trim().slice(0, 48) || "Untitled kit";
  state.name = name;
  const saved = getSaved().filter((entry) => entry.name !== name);
  saved.unshift({ name, at: Date.now(), payload: currentPayload() });
  try {
    localStorage.setItem(STORAGE_SAVED, JSON.stringify(saved.slice(0, 24)));
    localStorage.setItem(STORAGE_DRAFT, JSON.stringify(currentPayload()));
    renderName();
    renderSaved();
    els.saved.value = name;
    markSaved();
    toast(`Saved “${name}” in this browser.`);
  } catch {
    toast("This browser could not save the kit.", "error");
  }
}

function loadSaved() {
  const entry = getSaved().find((item) => item.name === els.saved.value);
  if (!entry) return toast("Choose a saved kit first.", "error");
  try {
    applyPayload(entry.payload);
    renderAll();
    scheduleDraftSave();
    toast(`Loaded “${entry.name}”.`);
  } catch {
    toast("That saved kit could not be read.", "error");
  }
}

function deleteSaved() {
  const name = els.saved.value;
  if (!name) return;
  const saved = getSaved().filter((entry) => entry.name !== name);
  localStorage.setItem(STORAGE_SAVED, JSON.stringify(saved));
  renderSaved();
  toast(`Removed “${name}” from this browser.`);
}

function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  area.remove();
  return Promise.resolve();
}

function shareKit() {
  const url = `${location.origin}/kit-builder?kit=${encodePayload(currentPayload())}`;
  history.replaceState(null, "", url);
  copyText(url)
    .then(() => toast("Share link copied. It contains the kit, not an account or server token."))
    .catch(() => toast("Could not copy the link. Select it from the address bar.", "error"));
}

function downloadText() {
  if (!state.items.length) return toast("Add at least one item first.", "error");
  const blob = new Blob([els.commands.textContent + "\n"], { type: "text/plain;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${kitName().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "koba-kit"}.txt`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function payloadFromInput(raw) {
  const value = raw.trim();
  if (!value) throw new Error("Paste a share link or kit code.");
  if (value.startsWith("{")) return JSON.parse(value);
  let code = value;
  try {
    const url = new URL(value, location.origin);
    if (url.searchParams.has("kit")) code = url.searchParams.get("kit");
  } catch {
    // Not a URL; treat it as a raw code.
  }
  return decodePayload(code);
}

function openImport() {
  els.importValue.value = "";
  els.importError.hidden = true;
  els.importDialog.showModal();
  window.setTimeout(() => els.importValue.focus(), 30);
}

function closeImport() {
  els.importDialog.close();
}

async function saveImage() {
  if (!state.items.length) return toast("Add at least one item first.", "error");
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 760;
  const ctx = canvas.getContext("2d");
  if (!ctx) return toast("This browser cannot create the image.", "error");

  const styles = getComputedStyle(document.documentElement);
  const red = styles.getPropertyValue("--accent").trim() || "#f80801";
  const redBright = styles.getPropertyValue("--accent-2").trim() || "#ff3b2f";
  const redDeep = styles.getPropertyValue("--accent-deep").trim() || "#c60000";
  const text = styles.getPropertyValue("--text").trim() || "#f3f4f6";
  const muted = styles.getPropertyValue("--muted").trim() || "#b6bcc7";
  const dim = styles.getPropertyValue("--dim").trim() || "#8e95a1";
  const bg = styles.getPropertyValue("--bg").trim() || "#050506";

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const gradient = ctx.createLinearGradient(60, 0, 720, 0);
  gradient.addColorStop(0, redBright);
  gradient.addColorStop(0.5, red);
  gradient.addColorStop(1, redDeep);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, 5);

  try {
    const mark = new Image();
    mark.src = "/assets/koba-mark.png";
    await new Promise((resolve, reject) => {
      mark.onload = resolve;
      mark.onerror = reject;
    });
    ctx.drawImage(mark, 60, 38, 44, 44);
  } catch {
    ctx.fillStyle = red;
    ctx.fillRect(60, 38, 44, 44);
  }
  ctx.fillStyle = text;
  ctx.font = "800 19px Inter, system-ui, sans-serif";
  ctx.fillText("KOBA", 116, 59);
  ctx.fillStyle = dim;
  ctx.font = "600 10px ui-monospace, monospace";
  ctx.fillText("KIT BUILDER · RUST CONSOLE", 116, 77);

  ctx.fillStyle = text;
  ctx.font = "800 36px Inter, system-ui, sans-serif";
  ctx.fillText(kitName().slice(0, 42), 60, 145);
  ctx.fillStyle = muted;
  ctx.font = "500 12px Inter, system-ui, sans-serif";
  ctx.fillText(`${state.items.length} items · ${SLOT_GROUPS.map((group) => `${state.items.filter((item) => item.container === group.id).length}/${group.slots} ${group.label.toLowerCase()}`).join(" · ")}`, 60, 169);

  const columns = SLOT_GROUPS;
  columns.forEach((group, index) => {
    const x = 60 + index * 364;
    const y = 228;
    ctx.fillStyle = group.id === "belt" ? redDeep : group.id === "main" ? red : redBright;
    ctx.font = "800 11px ui-monospace, monospace";
    ctx.fillText(group.label.toUpperCase(), x, y);
    ctx.fillStyle = dim;
    ctx.font = "500 10px ui-monospace, monospace";
    ctx.fillText(`${state.items.filter((item) => item.container === group.id).length}/${group.slots}`, x + 118, y);
    ctx.strokeStyle = "rgba(255,255,255,0.1)";
    ctx.beginPath();
    ctx.moveTo(x, y + 10);
    ctx.lineTo(x + 318, y + 10);
    ctx.stroke();
    const items = state.items.filter((item) => item.container === group.id).sort((a, b) => a.slot - b.slot);
    if (!items.length) {
      ctx.fillStyle = dim;
      ctx.font = "500 12px Inter, system-ui, sans-serif";
      ctx.fillText("Empty", x, y + 36);
    }
    items.slice(0, 12).forEach((item, row) => {
      const lineY = y + 36 + row * 30;
      ctx.fillStyle = "rgba(255,255,255,0.035)";
      ctx.fillRect(x, lineY - 16, 318, 24);
      ctx.fillStyle = text;
      ctx.font = "600 12px Inter, system-ui, sans-serif";
      ctx.fillText(item.name.slice(0, 30), x + 8, lineY);
      ctx.fillStyle = muted;
      ctx.font = "500 10px ui-monospace, monospace";
      ctx.fillText(`×${item.qty}`, x + 276, lineY);
    });
  });

  ctx.fillStyle = muted;
  ctx.font = "500 12px Inter, system-ui, sans-serif";
  ctx.fillText("koba.games/kit-builder", 60, 716);
  ctx.fillStyle = dim;
  ctx.font = "500 10px ui-monospace, monospace";
  ctx.fillText("Console kit commands · review before deploying", 60, 734);

  canvas.toBlob((blob) => {
    if (!blob) return toast("Could not export the image.", "error");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${kitName().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "koba-kit"}.png`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, "image/png");
}

function clearKit() {
  if (!state.items.length && state.name === "Untitled kit") return;
  if (!window.confirm("Clear this kit from the builder? Saved kits are not affected.")) return;
  state.name = "Untitled kit";
  state.items = [];
  state.selected = null;
  state.active = { container: "main", slot: 0 };
  renderAll();
  scheduleDraftSave();
  toast("Kit cleared.");
}

document.addEventListener(
  "error",
  (event) => {
    const image = event.target;
    if (!(image instanceof HTMLImageElement) || !image.matches("[data-item-icon]")) return;
    image.closest("[data-item-icon-wrap]")?.classList.add("is-missing");
    image.remove();
  },
  true,
);

function bindEvents() {
  els.name.addEventListener("input", () => {
    state.name = els.name.value.slice(0, 48);
    renderCommands();
    scheduleDraftSave();
  });

  els.search.addEventListener("input", () => {
    state.query = els.search.value;
    state.galleryLimit = GALLERY_PAGE;
    renderGallery();
  });

  els.categories.addEventListener("click", (event) => {
    const button = event.target.closest("[data-category]");
    if (!button) return;
    state.category = button.dataset.category;
    state.galleryLimit = GALLERY_PAGE;
    renderCategories();
    renderGallery();
  });

  els.items.addEventListener("click", (event) => {
    if (event.detail > 1) return;
    if (event.target.closest("[data-more-items]")) {
      state.galleryLimit += GALLERY_PAGE;
      renderGallery();
      return;
    }
    const button = event.target.closest("[data-add]");
    if (!button) return;
    const item = catalogue.get(button.dataset.add);
    if (item) openCatalogueDialog(item);
  });

  els.items.addEventListener("dragstart", (event) => {
    const button = event.target.closest("[data-add]");
    if (!button) return;
    event.dataTransfer.setData("text/plain", `add:${button.dataset.add}`);
    event.dataTransfer.effectAllowed = "copy";
  });

  els.slots.addEventListener("click", (event) => {
    if (event.detail > 1) return;
    const slot = event.target.closest("[data-container][data-slot]");
    if (!slot) return;
    const container = slot.dataset.container;
    const index = Number(slot.dataset.slot);
    const item = itemAt(container, index);
    setActive(container, index);
    // KADS-style editing: a filled slot opens its quantity/condition editor on
    // every viewport, while an empty slot stays selected as the next add target.
    if (item) openItemDialog(item);
  });

  els.slots.addEventListener("dragstart", (event) => {
    const slot = event.target.closest("[data-container][data-slot]");
    if (!slot || !slot.classList.contains("is-filled")) return;
    const item = itemAt(slot.dataset.container, Number(slot.dataset.slot));
    if (!item) return;
    event.dataTransfer.setData("text/plain", `move:${item.uid}`);
    event.dataTransfer.effectAllowed = "move";
  });

  els.slots.addEventListener("dragover", (event) => {
    const slot = event.target.closest("[data-container][data-slot]");
    if (!slot) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  });

  els.slots.addEventListener("drop", (event) => {
    const slot = event.target.closest("[data-container][data-slot]");
    if (!slot) return;
    event.preventDefault();
    const raw = event.dataTransfer.getData("text/plain");
    const container = slot.dataset.container;
    const index = Number(slot.dataset.slot);
    if (raw.startsWith("add:")) {
      const item = catalogue.get(raw.slice(4));
      if (item) addCatalogueItem(item, { container, slot: index });
      return;
    }
    if (raw.startsWith("move:")) {
      const item = state.items.find((entry) => entry.uid === raw.slice(5));
      if (item) moveItem(item, container, index);
    }
  });

  els.selection.addEventListener("input", (event) => {
    const item = selectedItem();
    if (!item) return;
    if (event.target.matches("[data-edit-qty]") && event.target.value !== "") {
      item.qty = Math.round(clamp(Number(event.target.value), 1, 9999));
      renderSlots();
      renderCommands();
      scheduleDraftSave();
    }
    if (event.target.matches("[data-edit-cond]") && event.target.value !== "") {
      item.condition = clamp(Number(event.target.value), 0, 1);
      renderCommands();
      scheduleDraftSave();
    }
  });

  els.selection.addEventListener("change", (event) => {
    const item = selectedItem();
    if (!item) return;
    if (event.target.matches("[data-edit-skin]")) {
      setSkin(item, skinsById.get(event.target.value) ?? null);
      renderAll();
      scheduleDraftSave();
      return;
    }
    if (event.target.matches("[data-edit-qty]")) {
      item.qty = Math.round(clamp(Number(event.target.value), 1, 9999));
      event.target.value = String(item.qty);
      renderSlots();
      renderCommands();
      scheduleDraftSave();
    }
    if (event.target.matches("[data-edit-cond]")) {
      item.condition = clamp(Number(event.target.value), 0, 1);
      event.target.value = formatCondition(item.condition);
      renderCommands();
      scheduleDraftSave();
    }
  });

  els.selection.addEventListener("click", (event) => {
    if (event.target.closest("[data-edit-selected]")) {
      const item = selectedItem();
      if (item) openItemDialog(item);
    }
    if (event.target.closest("[data-remove]")) removeSelected();
    if (event.target.closest("[data-duplicate]")) duplicateSelected();
  });

  els.itemForm.addEventListener("submit", (event) => {
    event.preventDefault();
    saveItemDialog();
  });
  els.itemDialog.querySelectorAll("[data-item-close], [data-item-cancel]").forEach((button) =>
    button.addEventListener("click", closeItemDialog),
  );
  els.itemRemove.addEventListener("click", removeEditingItem);
  els.itemDialog.addEventListener("close", () => {
    editingItem = null;
  });

  $("[data-save]").addEventListener("click", saveNamed);
  $("[data-copy]").addEventListener("click", () => {
    if (!state.items.length) return toast("Add items before copying commands.", "error");
    copyText(els.commands.textContent).then(() => toast("Commands copied.")).catch(() => toast("Could not copy the commands.", "error"));
  });
  $("[data-share]").addEventListener("click", shareKit);
  $("[data-image]").addEventListener("click", saveImage);
  $("[data-download]").addEventListener("click", downloadText);
  $("[data-load-saved]").addEventListener("click", loadSaved);
  $("[data-delete-saved]").addEventListener("click", deleteSaved);
  $("[data-clear]").addEventListener("click", clearKit);
  $("[data-import]").addEventListener("click", openImport);
  $("[data-import-close]").addEventListener("click", closeImport);
  $("[data-import-cancel]").addEventListener("click", closeImport);
  els.importDialog.addEventListener("click", (event) => {
    if (event.target === els.importDialog) closeImport();
  });

  els.importForm.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const payload = payloadFromInput(els.importValue.value);
      applyPayload(payload);
      renderAll();
      scheduleDraftSave();
      closeImport();
      toast("Kit imported.");
    } catch (error) {
      els.importError.hidden = false;
      els.importError.textContent = error instanceof Error ? error.message : "That kit could not be imported.";
    }
  });
}

/**
 * Hooks for the Server panel (kit-servers.js): the commands for the current kit, and loading a kit read from a server.
 * Items not in the catalogue are skipped and counted.
 */
window.kobaKitBuilder = {
  kitName: () => kitName(),
  commands: () => (state.items.length ? els.commands.textContent.split("\n").filter(Boolean) : []),
  loadKit(name, entries) {
    const counters = Object.fromEntries(SLOT_GROUPS.map((group) => [group.id, 0]));
    const items = [];
    let skipped = 0;
    for (const entry of entries) {
      const catalogueItem = catalogue.get(String(entry.shortname || "").toLowerCase());
      const wanted = String(entry.container || "").toLowerCase();
      const group = groupFor(wanted) ?? groupFor(catalogueItem?.wear ? "wear" : "main");
      if (!catalogueItem || !group || counters[group.id] >= group.slots) {
        skipped += 1;
        continue;
      }
      items.push({ s: catalogueItem.shortname, q: entry.qty ?? 1, c: entry.condition ?? 1, t: group.id, p: counters[group.id]++ });
    }
    applyPayload({ n: name, i: items });
    renderAll();
    scheduleDraftSave();
    return { loaded: items.length, skipped };
  },
  isItem: (shortname) => catalogue.has(String(shortname || "").toLowerCase()),
};

async function init() {
  bindEvents();
  try {
    const response = await fetch("/api/kit-catalog", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error("Catalogue unavailable");
    catalogue = new Map((data.items ?? []).map((item) => [item.shortname, item]));
    const skinData = await fetch("/api/skins", { cache: "no-store" }).then((res) => res.json()).catch(() => null);
    skinsById = new Map((skinData?.ok ? skinData.skins : []).map((skin) => [skin.id, skin]));
    categoryList = data.categories?.length ? data.categories : [{ id: "all", label: "All" }];
  } catch {
    catalogue = new Map();
    categoryList = [{ id: "all", label: "All" }];
    els.items.innerHTML = '<div class="kit-empty">The item catalogue could not be loaded. Start the dashboard server and refresh.</div>';
  }

  renderCategories();
  renderGallery();
  renderSaved();

  const fromUrl = new URL(location.href).searchParams.get("kit");
  let loaded = false;
  if (fromUrl) {
    try {
      applyPayload(decodePayload(fromUrl));
      loaded = true;
    } catch {
      toast("That share link could not be read.", "error");
    }
  }
  if (!loaded) {
    try {
      const draft = localStorage.getItem(STORAGE_DRAFT);
      if (draft) applyPayload(JSON.parse(draft));
    } catch {
      // Ignore a stale draft.
    }
  }

  renderAll();
  markSaved();

  const requestedItem = new URL(location.href).searchParams.get("item")?.trim().toLowerCase();
  const catalogueItem = requestedItem ? catalogue.get(requestedItem) : null;
  if (requestedItem && !catalogueItem) {
    toast("That item is not in the current kit catalogue.", "error");
  } else if (catalogueItem && !state.items.some((item) => item.shortname === catalogueItem.shortname)) {
    const container = catalogueItem.wear ? "wear" : "main";
    const slot = firstEmpty(container);
    if (slot === null) toast(`${groupFor(container)?.label ?? "That container"} is full.`, "error");
    else addCatalogueItem(catalogueItem, { container, slot });
  }

  // From the Skin Store's "Add to a kit": put the skin on that item (the one just added, or one already in the kit).
  const requestedSkin = skinsById.get(new URL(location.href).searchParams.get("skin") ?? "");
  if (requestedSkin && catalogueItem && requestedSkin.item === catalogueItem.shortname) {
    const target = [...state.items].reverse().find((item) => item.shortname === catalogueItem.shortname && !item.skin) ?? state.items.find((item) => item.shortname === catalogueItem.shortname);
    if (target) {
      setSkin(target, requestedSkin);
      state.selected = target.uid;
      renderAll();
      scheduleDraftSave();
      toast(`${requestedSkin.name} added to the kit.`);
    }
  }
}

init();
