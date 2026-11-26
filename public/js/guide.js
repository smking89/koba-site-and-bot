// The ? Help panel for the current page, and the guided tour of the dashboard.
import { esc, openDrawer } from "./ui.js";
import { GUIDES, TOUR } from "./guide-content.js";

const TOUR_DONE = "koba_tour_done_v1";
const storage = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private window: the tour may show again, which is fine */
    }
  },
};

function guideBody(key, title) {
  const guide = GUIDES[key];
  if (!guide) return `<p class="hint">There is no guide for this page yet.</p>`;
  return `<div class="guide">
    <p class="guide__what">${esc(guide.what)}</p>
    ${guide.steps.length ? `<h4>How to use it</h4><ol class="guide__steps">${guide.steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>` : ""}
    ${guide.tips.length ? `<h4>Good to know</h4><ul class="guide__tips">${guide.tips.map((tip) => `<li>${esc(tip)}</li>`).join("")}</ul>` : ""}
  </div>`;
}

/** Opens the Help panel for a page. */
export function openGuide(key, { title = "", owner = true, onTour } = {}) {
  const { drawer: modal, close } = openDrawer({
    title: title ? `Help: ${title}` : "Help",
    subtitle: "What this page does and how to use it",
    body: guideBody(key, title),
    footer: `<button class="btn btn--ghost" type="button" data-guide-tour>Take the tour</button>${owner ? `<a class="btn btn--primary" href="#/start" data-guide-start>Open Get started</a>` : ""}`,
  });
  modal.querySelector("[data-guide-tour]")?.addEventListener("click", () => {
    close();
    onTour?.();
  });
  modal.querySelector("[data-guide-start]")?.addEventListener("click", () => close());
  return close;
}

/** Adds the ? button to the top bar. `current()` returns { key, title }. */
export function mountHelpButton({ current, owner, onTour }) {
  const meta = document.querySelector(".topbar__meta");
  if (!meta || meta.querySelector("[data-help-btn]")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--ghost btn--sm help-btn";
  button.dataset.helpBtn = "";
  button.setAttribute("aria-label", "Help for this page");
  button.title = "What does this page do?";
  button.innerHTML = `<span aria-hidden="true">?</span><span class="hide-sm">Help</span>`;
  button.addEventListener("click", () => {
    const { key, title } = current();
    openGuide(key, { title, owner: owner(), onTour });
  });
  meta.prepend(button);
}

/* ── guided tour ───────────────────────────────────────────────────────── */

let active = null;

export function startTour() {
  endTour();
  const mobile = window.matchMedia("(max-width: 900px)").matches;
  const steps = (mobile ? TOUR.mobile : TOUR.desktop).filter((step) => {
    const el = document.querySelector(step.target);
    return el && el.getBoundingClientRect().width > 0;
  });
  if (!steps.length) return;
  const layer = document.createElement("div");
  layer.className = "tour";
  layer.innerHTML = `<div class="tour__veil"></div><div class="tour__ring" aria-hidden="true"></div>
    <div class="tour__card" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <p class="tour__count" data-count></p>
      <h3 id="tour-title" data-title></h3>
      <p class="tour__text" data-text></p>
      <div class="tour__actions">
        <button class="btn btn--ghost btn--sm" type="button" data-skip>Skip tour</button>
        <span class="tour__spacer"></span>
        <button class="btn btn--ghost btn--sm" type="button" data-back>Back</button>
        <button class="btn btn--primary btn--sm" type="button" data-next>Next</button>
      </div>
    </div>`;
  document.body.append(layer);
  const ring = layer.querySelector(".tour__ring");
  const card = layer.querySelector(".tour__card");
  let index = 0;

  const place = () => {
    const step = steps[index];
    const el = document.querySelector(step.target);
    if (!el) return;
    el.scrollIntoView({ block: "nearest", inline: "nearest" });
    const box = el.getBoundingClientRect();
    const pad = 6;
    Object.assign(ring.style, { top: `${box.top - pad}px`, left: `${box.left - pad}px`, width: `${box.width + pad * 2}px`, height: `${box.height + pad * 2}px` });
    card.querySelector("[data-count]").textContent = `${index + 1} of ${steps.length}`;
    card.querySelector("[data-title]").textContent = step.title;
    card.querySelector("[data-text]").textContent = step.text;
    card.querySelector("[data-back]").disabled = index === 0;
    card.querySelector("[data-next]").textContent = index === steps.length - 1 ? "Done" : "Next";
    // Put the card beside the highlighted area, keeping it on screen.
    const width = Math.min(340, window.innerWidth - 24);
    card.style.width = `${width}px`;
    const below = box.bottom + 14;
    const fitsBelow = below + card.offsetHeight < window.innerHeight - 12;
    const top = fitsBelow ? below : Math.max(12, box.top - card.offsetHeight - 14);
    const room = box.right + 14 + width < window.innerWidth;
    const left = box.height > window.innerHeight * 0.5 && room ? box.right + 14 : Math.min(Math.max(12, box.left), window.innerWidth - width - 12);
    card.style.top = `${box.height > window.innerHeight * 0.5 && room ? Math.max(12, box.top + 20) : top}px`;
    card.style.left = `${left}px`;
    card.querySelector("[data-next]").focus();
  };
  const finish = () => {
    storage.set(TOUR_DONE, "1");
    endTour();
  };
  card.querySelector("[data-next]").addEventListener("click", () => (index === steps.length - 1 ? finish() : (index += 1, place())));
  card.querySelector("[data-back]").addEventListener("click", () => {
    index = Math.max(0, index - 1);
    place();
  });
  card.querySelector("[data-skip]").addEventListener("click", finish);
  const onKey = (event) => {
    if (event.key === "Escape") finish();
    if (event.key === "ArrowRight") card.querySelector("[data-next]").click();
    if (event.key === "ArrowLeft") card.querySelector("[data-back]").click();
  };
  const onResize = () => place();
  document.addEventListener("keydown", onKey);
  window.addEventListener("resize", onResize);
  active = { layer, onKey, onResize };
  place();
}

export function endTour() {
  if (!active) return;
  document.removeEventListener("keydown", active.onKey);
  window.removeEventListener("resize", active.onResize);
  active.layer.remove();
  active = null;
}

/** On a first visit, a small card offers the tour and the setup checklist. */
export function offerTourOnce({ owner }) {
  if (storage.get(TOUR_DONE) || document.querySelector(".tour-offer")) return;
  const offer = document.createElement("aside");
  offer.className = "tour-offer";
  offer.setAttribute("role", "dialog");
  offer.setAttribute("aria-label", "New here?");
  offer.innerHTML = `<strong>New to the KOBA dashboard?</strong>
    <p>Take a one-minute tour${owner ? ", or follow the Get started checklist to set everything up" : ""}. You can open Help on any page with the ? button.</p>
    <div class="tour-offer__actions">
      <button class="btn btn--primary btn--sm" type="button" data-offer-tour>Take the tour</button>
      ${owner ? `<a class="btn btn--ghost btn--sm" href="#/start" data-offer-start>Get started</a>` : ""}
      <button class="btn btn--ghost btn--sm" type="button" data-offer-dismiss>Not now</button>
    </div>`;
  document.body.append(offer);
  const close = () => {
    storage.set(TOUR_DONE, "1");
    offer.remove();
  };
  offer.querySelector("[data-offer-tour]").addEventListener("click", () => {
    close();
    startTour();
  });
  offer.querySelector("[data-offer-start]")?.addEventListener("click", close);
  offer.querySelector("[data-offer-dismiss]").addEventListener("click", close);
}
