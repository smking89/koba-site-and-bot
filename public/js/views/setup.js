import { saveRegion } from "../api.js";
import { PLAY_REGIONS, regionById, regionLabel } from "../regions.js";
import { esc, icon, toast } from "../ui.js";

export const title = "Set up your profile";
export const subtitle = "Choose your play region";

let selected = "";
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

export function render(state, ctx) {
  const session = ctx?.session ?? {};
  const chosen = regionById(selected);
  return `
  <div class="setup" data-setup-card>
    <div class="setup__intro">
      <span class="tag tag--accent-text">Welcome to KOBA</span>
      <h2>Set up your profile</h2>
      <p>Two quick steps so server suggestions, events and regional tags match where you actually play.</p>
    </div>

    <div class="setup__steps" aria-label="Setup progress">
      ${stepMarkup(1, "Play region", step === 1)}
      <span class="setup__line" aria-hidden="true"></span>
      ${stepMarkup(2, "Confirm", step === 2)}
    </div>

    <section class="card" data-step-one ${step === 2 ? "hidden" : ""}>
      <div class="card-head">
        <div><h3>Where do you play?</h3><p>Choose the region with the best connection for you</p></div>
        <span class="tag">${PLAY_REGIONS.length} regions</span>
      </div>
      <div class="region-grid">${PLAY_REGIONS.map(regionCard).join("")}</div>
      <div class="setup__foot">
        <span class="hint">Step 1 of 2 · Choose the region you actually play in.</span>
        <button class="btn btn--primary" type="button" data-next-region ${selected ? "" : "disabled"}>
          Continue ${icon("arrow")}
        </button>
      </div>
    </section>

    <section class="card" data-step-two ${step === 1 ? "hidden" : ""}>
      <div class="card-head">
        <div><h3>Confirm your setup</h3><p>These details are tied to your permanent KOBA account</p></div>
        <span class="tag tag--green">ready</span>
      </div>
      <div class="setup-summary">
        <div>
          <span class="stat__label">KOBAid</span>
          <strong class="mono">${esc(session.kobaId ?? "—")}</strong>
        </div>
        <div>
          <span class="stat__label">Play region</span>
          <strong data-region-summary>${esc(chosen?.name ?? "Choose a region")}</strong>
          <span class="hint" data-region-hubs>${esc(chosen?.hubs ?? "")}</span>
        </div>
      </div>
      <div class="setup__foot">
        <button class="btn btn--ghost" type="button" data-back-region>${icon("arrow")} Back</button>
        <button class="btn btn--primary" type="button" data-finish-setup ${chosen ? "" : "disabled"}>
          Finish setup ${icon("check")}
        </button>
      </div>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  const card = root.querySelector("[data-setup-card]");
  if (!card) return;
  const one = card.querySelector("[data-step-one]");
  const two = card.querySelector("[data-step-two]");
  const next = card.querySelector("[data-next-region]");
  const finish = card.querySelector("[data-finish-setup]");
  const summary = card.querySelector("[data-region-summary]");
  const hubs = card.querySelector("[data-region-hubs]");
  const steps = card.querySelectorAll(".setup__step");

  const setStep = (value) => {
    step = value;
    one.hidden = step !== 1;
    two.hidden = step !== 2;
    steps.forEach((el, index) => el.classList.toggle("is-active", index === step - 1));
  };

  const paint = () => {
    const chosen = regionById(selected);
    card.querySelectorAll("[data-region]").forEach((btn) => {
      const active = btn.dataset.region === selected;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    next.disabled = !chosen;
    finish.disabled = !chosen;
    if (summary) summary.textContent = chosen?.name ?? "Choose a region";
    if (hubs) hubs.textContent = chosen?.hubs ?? "";
  };

  card.querySelectorAll("[data-region]").forEach((btn) =>
    btn.addEventListener("click", () => {
      selected = btn.dataset.region;
      paint();
    }),
  );

  next.addEventListener("click", () => {
    if (!selected) return toast("Choose your play region first.", "error");
    paint();
    setStep(2);
    card.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  card.querySelector("[data-back-region]").addEventListener("click", () => setStep(1));

  finish.addEventListener("click", async () => {
    if (!selected) return toast("Choose your play region first.", "error");
    finish.disabled = true;
    finish.textContent = "Saving…";
    const result = await saveRegion(selected);
    if (!result.ok) {
      finish.disabled = false;
      finish.innerHTML = `Finish setup ${icon("check")}`;
      toast(result.error || "Could not save your region.", "error");
      return;
    }
    ctx.session.region = result.region;
    toast(`Region set to ${regionLabel(result.region)}.`, "ok");
    location.hash = ctx.session.role === "player" ? "#/player" : "#/owner";
  });

  paint();
  setStep(step);
}
