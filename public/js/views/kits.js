import { esc, fmt, icon, openModal, confirmDialog, toast } from "../ui.js";
import { playerSelect } from "./shared.js";

export const title = "Kits";
export function subtitle(state, ctx) {
  return ctx?.session?.role === "player" ? "Claim the kits your KOBA account can use · cooldowns reset automatically" : "Visual kit builder · commands auto-generated for RCON";
}

function kitCard(kit, { isOwner, player }) {
  const items = Array.isArray(kit.items) ? kit.items : [];
  const cooldownHours = Math.max(1, Math.trunc(Number(kit.cooldownHours) || 24));
  const lastRaw = Number(player?.kitClaims?.[kit.id] || 0);
  const last = Number.isFinite(lastRaw) ? lastRaw : 0;
  const remaining = Math.max(0, cooldownHours * 60 * 60 * 1000 - (Date.now() - last));
  const vipLocked = Boolean(kit.vipOnly) && !player?.vip;
  const noItems = items.length === 0;
  const unavailable = !player || Boolean(player.banned) || noItems;
  const claimLabel = !player
    ? "Link account"
    : player.banned
      ? "Banned"
      : noItems
        ? "Unavailable"
        : vipLocked
          ? "VIP only"
          : remaining
            ? `Cooldown ${Math.ceil(remaining / 3_600_000)}h`
            : "Claim kit";
  return `<section class="store-item">
    <div class="store-item__top">
      <div class="row">
        <span style="font-size:20px">${esc(kit.icon)}</span>
        <div class="stack" style="gap:1px">
          <span class="store-item__name">${esc(kit.name)}</span>
          <span class="hint">${items.length} item stacks · ${cooldownHours}h cooldown</span>
        </div>
      </div>
      <span class="tag tag--mono">${fmt(kit.grants)} grants</span>
    </div>
    <div class="stack" style="gap:3px">
      ${items
        .slice(0, 6)
        .map(
          (i) => `<div class="row row--between tiny">
            <span class="muted">${esc(i.name)}</span>
            <span class="mono dim">×${fmt(i.qty)}</span>
          </div>`,
        )
        .join("")}
      ${items.length > 6 ? `<span class="hint">+ ${items.length - 6} more</span>` : ""}
    </div>
    <div class="row" style="margin-top:auto;padding-top:8px">
      ${isOwner
        ? `<button class="btn btn--sm btn--primary" data-grant="${kit.id}">Grant</button><button class="btn btn--sm btn--ghost" data-remove="${kit.id}">Delete</button>`
        : `<button class="btn btn--sm btn--primary" data-claim-kit="${kit.id}" ${unavailable || remaining || vipLocked ? "disabled" : ""}>${claimLabel}</button>`}
    </div>
  </section>`;
}

export function render(state, ctx) {
  const isOwner = ctx?.session?.role === "owner";
  const player = ctx?.session?.playerId ? state.players.find((entry) => entry.id === ctx.session.playerId) : null;
  return `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("kits")} Kits</div><div class="stat__value">${state.kits.length}</div><div class="stat__foot">usable in store, battle pass, binds</div></div>
    <div class="stat"><div class="stat__label">Grants this wipe</div><div class="stat__value">${fmt(state.kits.reduce((n, k) => n + k.grants, 0))}</div><div class="stat__foot">admin + automated</div></div>
    <div class="stat"><div class="stat__label">Item stacks</div><div class="stat__value">${state.kits.reduce((n, k) => n + k.items.length, 0)}</div><div class="stat__foot">across all kits</div></div>
    <div class="stat"><div class="stat__label">Shortest cooldown</div><div class="stat__value">${Math.min(...state.kits.map((k) => k.cooldownHours), 999)}<small>h</small></div><div class="stat__foot">${isOwner ? "per-player, resettable" : "your next claim window"}</div></div>
  </div>

  <div class="row row--between">
    <div>
      <h2 style="margin:0;font-size:15px">Kit library</h2>
      <p class="hint">Every kit is a stack list; RCON commands are generated automatically.</p>
    </div>
    ${isOwner ? `<button class="btn btn--primary btn--sm" id="new-kit">${icon("plus")} New kit</button>` : `<span class="hint">Kits are delivered by RCON · one claim per cooldown</span>`}
  </div>

  <div class="grid cols-3">
    ${state.kits.map((kit) => kitCard(kit, { isOwner, player })).join("")}
    ${isOwner ? `<button class="card" id="new-kit-tile" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:190px;cursor:pointer;border-style:dashed;background:transparent">
      <span style="width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:rgba(255,106,31,.12);color:var(--accent-text-soft)">${icon("plus")}</span>
      <strong style="font-size:12.5px">Build a new kit</strong>
      <span class="hint">Search real Rust items, set quantities</span>
    </button>` : ""}
  </div>`;
}

export function mount(root, ctx) {
  const openBuilder = () => {
    const draft = new Map();
    let items = [];

    const dialog = openModal({
      title: "Kit builder",
      subtitle: "Add items · quantities · auto-generated RCON commands",
      wide: true,
      body: `
        <div class="grid cols-2">
          <div class="field"><label>Kit name</label><input type="text" id="kit-name" maxlength="40"></div>
          <div class="field"><label>Cooldown (hours)</label><input type="number" id="kit-cooldown" value="24" min="1" max="720"></div>
        </div>
        <div class="grid cols-2" style="align-items:start">
          <div class="stack">
            <div class="field"><label>Item catalogue</label><input type="search" id="kit-search"></div>
            <div id="kit-items" style="max-height:260px;overflow-y:auto;border:1px solid var(--line);border-radius:10px"></div>
          </div>
          <div class="stack">
            <label style="font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);font-weight:650">Kit contents</label>
            <div id="kit-draft" style="min-height:120px;border:1px solid var(--line);border-radius:10px;padding:6px 10px"></div>
            <label style="font-size:10.5px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);font-weight:650">Generated commands</label>
            <div class="code" id="kit-preview" style="max-height:120px;overflow:auto"></div>
          </div>
        </div>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button>
               <button class="btn btn--primary" data-create type="button">Create kit</button>`,
      onMount(modal, close) {
        const listEl = modal.querySelector("#kit-items");
        const draftEl = modal.querySelector("#kit-draft");
        const searchEl = modal.querySelector("#kit-search");
        const previewEl = modal.querySelector("#kit-preview");

        const drawDraft = () => {
          if (!draft.size) {
            draftEl.innerHTML = '<div class="empty" style="padding:18px 6px">Click items on the left to add them.</div>';
          } else {
            draftEl.innerHTML = [...draft.entries()]
              .map(
                ([name, qty]) => `<div class="row row--between" style="padding:6px 0;border-bottom:1px solid var(--line-soft)">
                  <span style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</span>
                  <span class="row" style="gap:3px">
                    <button class="btn btn--xs btn--ghost" data-dec="${esc(name)}">−</button>
                    <span class="mono" style="width:34px;text-align:center;font-size:11px">${fmt(qty)}</span>
                    <button class="btn btn--xs btn--ghost" data-inc="${esc(name)}">+</button>
                    <button class="btn btn--xs btn--danger" data-drop="${esc(name)}">×</button>
                  </span>
                </div>`,
              )
              .join("");
          }
          previewEl.textContent = draft.size
            ? [...draft.entries()].map(([name, qty]) => `inventory.giveto {player} "${name}" ${qty}`).join("\n")
            : "# no items selected";
        };

        const drawList = (q = "") => {
          const needle = q.trim().toLowerCase();
          const shown = items.filter((i) => i.toLowerCase().includes(needle)).slice(0, 40);
          listEl.innerHTML = shown.length
            ? shown
                .map(
                  (name) => `<button type="button" data-add="${esc(name)}" style="display:flex;width:100%;justify-content:space-between;gap:8px;padding:7px 10px;background:transparent;border:0;border-bottom:1px solid var(--line-soft);color:var(--text);font-size:12px;cursor:pointer;text-align:left">
                    <span>${esc(name)}</span>
                    ${draft.has(name) ? '<span class="tag tag--accent-text">added</span>' : '<span class="dim">+</span>'}
                  </button>`,
                )
                .join("")
            : '<div class="empty">No items match that search.</div>';
        };

        fetch("/api/items")
          .then((r) => r.json())
          .then((data) => {
            items = data.items ?? [];
            drawList();
            drawDraft();
          })
          .catch(() => {
            listEl.innerHTML = '<div class="empty">Item catalogue unavailable.</div>';
          });

        searchEl.addEventListener("input", (e) => drawList(e.target.value));

        listEl.addEventListener("click", (e) => {
          const btn = e.target.closest("[data-add]");
          if (!btn) return;
          const name = btn.dataset.add;
          draft.set(name, (draft.get(name) ?? 0) + 1);
          drawDraft();
          drawList(searchEl.value);
        });

        draftEl.addEventListener("click", (e) => {
          const inc = e.target.closest("[data-inc]");
          const dec = e.target.closest("[data-dec]");
          const drop = e.target.closest("[data-drop]");
          const name = (inc || dec || drop)?.dataset[inc ? "inc" : dec ? "dec" : "drop"];
          if (!name) return;
          if (drop) draft.delete(name);
          else if (inc) draft.set(name, draft.get(name) + 1);
          else {
            const next = draft.get(name) - 1;
            if (next <= 0) draft.delete(name);
            else draft.set(name, next);
          }
          drawDraft();
          drawList(searchEl.value);
        });

        modal.querySelector("[data-cancel]").addEventListener("click", close);
        modal.querySelector("[data-create]").addEventListener("click", async () => {
          const name = modal.querySelector("#kit-name").value.trim();
          const cooldownHours = Number(modal.querySelector("#kit-cooldown").value);
          if (!name) return toast("Give the kit a name first.", "error");
          if (!draft.size) return toast("Add at least one item to the kit.", "error");
          const res = await ctx.action("createKit", {
            name,
            cooldownHours,
            icon: "📦",
            items: [...draft.entries()].map(([n, qty]) => ({ name: n, qty })),
          });
          if (res.ok) close();
        });
      },
    });
    return dialog;
  };

  root.querySelector("#new-kit")?.addEventListener("click", openBuilder);
  root.querySelector("#new-kit-tile")?.addEventListener("click", openBuilder);

  root.querySelectorAll("[data-claim-kit]").forEach((btn) =>
    btn.addEventListener("click", () => ctx.action("claimKit", { kitId: btn.dataset.claimKit })),
  );

  root.querySelectorAll("[data-grant]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const kit = ctx.state.kits.find((k) => k.id === btn.dataset.grant);
      if (!kit) return;
      const itemCount = Array.isArray(kit.items) ? kit.items.length : 0;
      const cooldownHours = Math.max(1, Math.trunc(Number(kit.cooldownHours) || 24));
      openModal({
        title: `Grant ${kit.name}`,
        subtitle: `${itemCount} item stacks · ${cooldownHours}h cooldown`,
        body: `<div class="field"><label>Player</label>${playerSelect("playerId", ctx.state.players)}</div>
               <p class="hint">The kit is delivered by RCON and logged as an admin action.</p>`,
        footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button><button class="btn btn--primary" data-ok type="button">Grant kit</button>`,
        onMount(modal, close) {
          modal.querySelector("[data-cancel]").addEventListener("click", close);
          modal.querySelector("[data-ok]").addEventListener("click", async () => {
            const playerId = modal.querySelector("select[name=playerId]").value;
            const res = await ctx.action("giveKit", { playerId, kitId: kit.id });
            if (res.ok) close();
          });
        },
      });
    }),
  );

  root.querySelectorAll("[data-remove]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const kit = ctx.state.kits.find((k) => k.id === btn.dataset.remove);
      if (!kit) return;
      const yes = await confirmDialog({
        title: `Delete ${kit.name}?`,
        message: "Store items and battle pass tiers referencing this kit will no longer deliver items.",
        confirmLabel: "Delete kit",
        danger: true,
      });
      if (yes) ctx.action("deleteKit", { kitId: kit.id });
    }),
  );
}
