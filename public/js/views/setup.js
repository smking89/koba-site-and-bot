import { chooseAccountType, saveRegion } from "../api.js";
import { PLAY_REGIONS, regionById, regionLabel } from "../regions.js";
import { esc, icon, toast } from "../ui.js";

// First-time setup, for new accounts (email, Discord or Xbox sign-up) and anyone who has not finished it:
// 1. play region  2. at least 4 interests as hashtags  3. confirm. The dashboard opens only after this is done.

export const title = "Set up your profile";
export const subtitle = "Your play region and interests";

export const MIN_INTERESTS = 4;
const MAX_INTERESTS = 12;
const SUGGESTED = [
  "pvp", "pve", "raiding", "building", "farming", "roleplay", "solo", "duo", "trio", "clan",
  "wipeday", "monuments", "oilrig", "cargo", "trading", "events", "minigames", "giveaways",
  "kitbuilder", "skins", "streaming", "competitive", "casual", "hardcore", "vanilla", "modded",
  "newplayer", "lfg",
];

let selected = "";
let interests = [];
let step = 1;

const stepMarkup = (number, label, active) => `
  <span class="setup__step${active ? " is-active" : ""}">
    <i>${number}</i>${label}
  </span>`;

const regionCard = (region) => `
  <button class="region-card${selected === region.id ? " is-active" : ""}" type="button" data-region="${region.id}" aria-pressed="${selected === region.id}">
    <span class="region-card__top">
      <span class="region-card__name">${esc(region.name)}</span>
      <span class="region-card__meta">
        <span class="region-card__code">${esc(region.code)}</span>
        <span class="region-card__check">${icon("check")}</span>
      </span>
    </span>
    <span class="region-card__hubs">${esc(region.hubs)}</span>
    <span class="region-card__note">${esc(region.note)}</span>
  </button>`;

const tagButton = (tag) => `<button type="button" class="interest${interests.includes(tag) ? " is-on" : ""}" data-tag="${esc(tag)}" aria-pressed="${interests.includes(tag)}">#${esc(tag)}</button>`;

/** Step 0, only for new accounts that have not chosen yet (Discord or Xbox sign-in without a choice). */
function accountTypeStep(session) {
  return `
  <div class="setup" data-setup-card data-type-step>
    <div class="setup__intro">
      <span class="tag tag--accent-text">Welcome to KOBA</span>
      <h2>What kind of account do you need?</h2>
      <p>Choose once. A Player account can open a Business account later from Settings.</p>
    </div>
    <div class="auth-type setup-type">
      <button class="auth-type-card" type="button" data-choose-type="player">
        <span class="auth-type-top"><strong>Player Account</strong><span class="tag tag--green">Free</span></span>
        <span class="micro-label">KOBA-PLR-xxxxxxxx</span>
        <span class="auth-type-desc">Track rewards, stats, battle pass, homes and orders across every server you play on.</span>
      </button>
      <button class="auth-type-card" type="button" data-choose-type="business">
        <span class="auth-type-top"><strong>Business Account</strong><span class="tag">Owner</span></span>
        <span class="micro-label">KOBA-BIZ-xxxxxxxx</span>
        <span class="auth-type-desc">Run your console servers, shop, kits and KOBAbot from one dashboard.</span>
      </button>
    </div>
  </div>`;
}

export function render(state, ctx) {
  const session = ctx?.session ?? {};
  if (session.roleChosen === false) return accountTypeStep(session);
  if (!selected && session.region) selected = session.region;
  if (!interests.length && Array.isArray(session.interests)) interests = [...session.interests];
  const chosen = regionById(selected);
  const custom = interests.filter((tag) => !SUGGESTED.includes(tag));
  return `
  <div class="setup" data-setup-card>
    <div class="setup__intro">
      <span class="tag tag--accent-text">Welcome to KOBA</span>
      <h2>Set up your profile</h2>
      <p>Three quick steps so servers, events, groups and players that match you show up first.</p>
    </div>

    <div class="setup__steps" aria-label="Setup progress">
      ${stepMarkup(1, "Play region", step === 1)}
      <span class="setup__line" aria-hidden="true"></span>
      ${stepMarkup(2, "Interests", step === 2)}
      <span class="setup__line" aria-hidden="true"></span>
      ${stepMarkup(3, "Confirm", step === 3)}
    </div>

    <section class="card" data-step="1" ${step === 1 ? "" : "hidden"}>
      <div class="card-head">
        <div><h3>Where do you play?</h3><p>Choose the region with the best connection for you</p></div>
        <span class="tag">${PLAY_REGIONS.length} regions</span>
      </div>
      <div class="region-grid">${PLAY_REGIONS.map(regionCard).join("")}</div>
      <div class="setup__foot">
        <span class="hint">Step 1 of 3</span>
        <button class="btn btn--primary" type="button" data-go="2" ${selected ? "" : "disabled"}>Continue ${icon("arrow")}</button>
      </div>
    </section>

    <section class="card" data-step="2" ${step === 2 ? "" : "hidden"}>
      <div class="card-head">
        <div><h3>What are you into?</h3><p>Pick at least ${MIN_INTERESTS} hashtags. Add your own if they are missing.</p></div>
        <span class="tag">${interests.length} chosen</span>
      </div>
      <div class="interests">${SUGGESTED.map(tagButton).join("")}</div>
      ${custom.length ? `<div class="interests interests--custom">${custom.map(tagButton).join("")}</div>` : ""}
      <form class="interest-add" data-add novalidate>
        <label class="sr-only" for="interest-new">Add your own hashtag</label>
        <span class="interest-add__hash" aria-hidden="true">#</span>
        <input id="interest-new" maxlength="24" placeholder="Add your own, e.g. rustconsole" autocomplete="off" spellcheck="false">
        <button class="btn btn--ghost btn--sm" type="submit">Add</button>
      </form>
      <div class="setup__foot">
        <button class="btn btn--ghost" type="button" data-go="1">Back</button>
        <span class="hint">${interests.length >= MIN_INTERESTS ? `${interests.length} chosen` : `Choose ${MIN_INTERESTS - interests.length} more`}</span>
        <button class="btn btn--primary" type="button" data-go="3" ${interests.length >= MIN_INTERESTS ? "" : "disabled"}>Continue ${icon("arrow")}</button>
      </div>
    </section>

    <section class="card" data-step="3" ${step === 3 ? "" : "hidden"}>
      <div class="card-head">
        <div><h3>Confirm your setup</h3><p>You can change these later in Settings</p></div>
        <span class="tag tag--green">ready</span>
      </div>
      <div class="setup-summary">
        <div><span class="stat__label">KOBAid</span><strong class="mono">${esc(session.kobaId ?? "—")}</strong></div>
        <div><span class="stat__label">Play region</span><strong>${esc(chosen?.name ?? "Choose a region")}</strong><span class="hint">${esc(chosen?.hubs ?? "")}</span></div>
        <div class="setup-summary__wide"><span class="stat__label">Interests</span><span class="interests" data-interest-summary>${interests.map((tag) => `<span class="interest is-on">#${esc(tag)}</span>`).join("")}</span></div>
      </div>
      <div class="setup__foot">
        <button class="btn btn--ghost" type="button" data-go="2">Back</button>
        <button class="btn btn--primary" type="button" data-finish ${chosen && interests.length >= MIN_INTERESTS ? "" : "disabled"}>Finish setup ${icon("check")}</button>
      </div>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  const card = root.querySelector("[data-setup-card]");
  if (!card) return;
  if (card.hasAttribute("data-type-step")) {
    card.addEventListener("click", async (event) => {
      const choice = event.target.closest("[data-choose-type]");
      if (!choice) return;
      card.querySelectorAll("[data-choose-type]").forEach((button) => (button.disabled = true));
      const result = await chooseAccountType(choice.dataset.chooseType);
      if (!result.ok) {
        card.querySelectorAll("[data-choose-type]").forEach((button) => (button.disabled = false));
        return toast(result.error || "That could not be saved.", "error");
      }
      // The menu and pages differ by account type, so start the dashboard fresh on the next setup step.
      location.replace("/app/#/setup");
      location.reload();
    });
    return;
  }
  const rerender = (focus = "") => {
    root.innerHTML = render(null, ctx);
    mount(root, ctx);
    if (focus) root.querySelector(focus)?.focus();
  };
  const toggle = (tag) => {
    if (interests.includes(tag)) interests = interests.filter((entry) => entry !== tag);
    else if (interests.length >= MAX_INTERESTS) return toast(`Choose up to ${MAX_INTERESTS} interests.`, "error");
    else interests = [...interests, tag];
    rerender(`[data-tag="${CSS.escape(tag)}"]`);
  };

  card.addEventListener("click", async (event) => {
    const region = event.target.closest("[data-region]");
    if (region) {
      selected = region.dataset.region;
      return rerender(`[data-region="${CSS.escape(selected)}"]`);
    }
    const tag = event.target.closest("[data-tag]");
    if (tag) return toggle(tag.dataset.tag);
    const go = event.target.closest("[data-go]");
    if (go && !go.disabled) {
      step = Number(go.dataset.go);
      rerender();
      root.querySelector("[data-setup-card]")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const finish = event.target.closest("[data-finish]");
    if (!finish || finish.disabled) return;
    finish.disabled = true;
    finish.textContent = "Saving…";
    const result = await saveRegion(selected, interests);
    if (!result.ok) {
      finish.disabled = false;
      finish.innerHTML = `Finish setup ${icon("check")}`;
      return toast(result.error || "Could not save your setup.", "error");
    }
    ctx.session.region = result.region;
    ctx.session.interests = result.interests;
    step = 1;
    toast(`All set: ${regionLabel(result.region)}, ${result.interests.length} interests.`, "ok");
    location.hash = ctx.session.role === "player" ? "#/player" : "#/start";
  });

  card.querySelector("[data-add]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = event.target.querySelector("input");
    const tag = input.value.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "_");
    if (!/^[a-z0-9_]{2,24}$/.test(tag)) return toast("Use letters, numbers and underscores (2 to 24 characters).", "error");
    if (interests.includes(tag)) return toast("You already chose that one.", "info");
    toggle(tag);
    root.querySelector("#interest-new")?.focus();
  });
}
