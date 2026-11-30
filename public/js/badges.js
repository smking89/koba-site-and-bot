// Badge row: the small badges beside a name, with a tooltip each, and a panel to see them all and pin favourites.
// Data comes from the session (session.badges, built by badges.ts on the server).
import { esc, openDrawer, toast } from "./ui.js";
import { saveBadgePins } from "./api.js";

const SHOWN = 6;
const FAMILY_LABEL = { role: "Role", founder: "Founder", membership: "Membership", recognition: "Recognition", verified: "Verified", loyalty: "Loyalty" };

const when = (at) => (at ? new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
const rarityText = (r) => (r == null ? "" : `Held by ${r < 0.01 ? "under 1" : Math.round(r * 100)}% of members`);

function chip(badge) {
  const meta = [badge.earnedAt ? `Earned ${when(badge.earnedAt)}` : "", rarityText(badge.rarity)].filter(Boolean).join(" · ");
  return `<button type="button" class="badge-chip" data-badge="${esc(badge.id)}" aria-label="${esc(badge.name)}: ${esc(badge.how)}">
    <img src="${esc(badge.art)}" alt="" width="28" height="28" loading="lazy" decoding="async">
    <span class="badge-tip" role="tooltip"><strong>${esc(badge.name)}</strong><span>${esc(badge.how)}</span>${meta ? `<small>${esc(meta)}</small>` : ""}</span>
  </button>`;
}

/** The row of badges. `view` is { badges, pins, maxPins } from the server. */
export function badgeRow(view, { own = true } = {}) {
  const badges = view?.badges ?? [];
  if (!badges.length) {
    return own
      ? `<div class="badge-row badge-row--empty" data-badge-row><span class="hint">No badges yet. Link your Xbox or PlayStation to earn your first.</span></div>`
      : "";
  }
  const extra = badges.length - SHOWN;
  return `<div class="badge-row" data-badge-row aria-label="Badges">
    ${badges.slice(0, SHOWN).map(chip).join("")}
    ${extra > 0 ? `<button type="button" class="badge-more" data-badge-all aria-label="See all ${badges.length} badges">+${extra}</button>` : ""}
  </div>`;
}

function card(badge, pinned, own) {
  const meta = [badge.earnedAt ? `Earned ${when(badge.earnedAt)}` : "", rarityText(badge.rarity)].filter(Boolean).join(" · ");
  const pinButton = !own
    ? ""
    : badge.fixed
      ? `<span class="tag" title="Role badges always come first">Always shown</span>`
      : `<button type="button" class="btn btn--sm ${pinned ? "btn--primary" : "btn--ghost"}" data-pin="${esc(badge.id)}" aria-pressed="${pinned}">${pinned ? "Pinned" : "Pin"}</button>`;
  return `<li class="badge-card${pinned ? " is-pinned" : ""}">
    <img src="${esc(badge.art)}" alt="" width="64" height="64" loading="lazy">
    <div class="badge-card__text">
      <span class="badge-card__family">${esc(FAMILY_LABEL[badge.family] ?? badge.family)}</span>
      <strong>${esc(badge.name)}</strong>
      <span class="hint">${esc(badge.how)}</span>
      ${meta ? `<small>${esc(meta)}</small>` : ""}
    </div>
    ${pinButton}
  </li>`;
}

/** Opens the panel with every badge; on your own profile, choose which badges lead your row. */
export function openBadges(ctx, { own = true, focus = "" } = {}) {
  const view = ctx.session?.badges ?? { badges: [], pins: [], maxPins: 6 };
  let pins = [...view.pins];
  const max = view.maxPins ?? 6;
  const draw = () =>
    `<p class="hint" style="margin-bottom:12px">${own ? `Pin up to ${max} badges to the front of your row. Role badges always come first.` : ""}</p>
     <ul class="badge-cards">${view.badges.map((badge) => card(badge, pins.includes(badge.id), own)).join("")}</ul>`;
  const { drawer, close } = openDrawer({
    title: "Badges",
    subtitle: `${view.badges.length} earned`,
    body: draw(),
    footer: own ? `<span class="hint" data-pin-count>${pins.length} of ${max} pinned</span><span class="spacer"></span><button class="btn btn--ghost" type="button" data-cancel>Cancel</button><button class="btn btn--primary" type="button" data-save>Save pins</button>` : "",
  });
  const body = drawer.querySelector(".drawer__body") ?? drawer;
  if (focus) drawer.querySelector(`[data-pin="${CSS.escape(focus)}"]`)?.closest(".badge-card")?.scrollIntoView({ block: "nearest" });
  drawer.addEventListener("click", async (event) => {
    const pin = event.target.closest("[data-pin]");
    if (pin) {
      const id = pin.dataset.pin;
      if (pins.includes(id)) pins = pins.filter((entry) => entry !== id);
      else if (pins.length >= max) return toast(`Pin up to ${max} badges.`, "error");
      else pins = [...pins, id];
      const list = body.querySelector(".badge-cards");
      if (list) list.outerHTML = `<ul class="badge-cards">${view.badges.map((badge) => card(badge, pins.includes(badge.id), own)).join("")}</ul>`;
      const count = drawer.querySelector("[data-pin-count]");
      if (count) count.textContent = `${pins.length} of ${max} pinned`;
      return;
    }
    if (event.target.closest("[data-cancel]")) return close();
    if (event.target.closest("[data-save]")) {
      const button = event.target.closest("[data-save]");
      button.disabled = true;
      const res = await saveBadgePins(pins);
      button.disabled = false;
      if (!res.ok) return toast(res.error || "Those pins could not be saved.", "error");
      ctx.session.badges = { badges: res.badges, pins: res.pins, maxPins: res.maxPins };
      document.querySelectorAll("[data-badge-row]").forEach((row) => {
        row.outerHTML = badgeRow(ctx.session.badges);
      });
      document.querySelectorAll("[data-profile-card]").forEach((root) => mountBadges(root, ctx));
      toast("Badge row saved.");
      close();
    }
  });
}

export function mountBadges(root, ctx) {
  const row = root.querySelector("[data-badge-row]");
  if (!row || row.dataset.bound) return;
  row.dataset.bound = "1";
  row.addEventListener("click", (event) => {
    const badge = event.target.closest("[data-badge]");
    if (badge || event.target.closest("[data-badge-all]")) openBadges(ctx, { focus: badge?.dataset.badge ?? "" });
  });
}
