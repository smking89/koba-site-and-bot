// Account lifecycle for the Business dashboard: download data, deactivate, delete (30-day hold) and reactivate.
import { esc } from "./ui.js";

async function post(path, body) {
  const res = await fetch(path, { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const data = await res.json().catch(() => ({ ok: false, error: "Malformed server response" }));
  return { ...data, ok: res.ok && data.ok !== false };
}

const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export const CLOSE_COPY = {
  deactivate: {
    title: "Deactivate account",
    word: "DEACTIVATE",
    button: "Deactivate account",
    note: "Your server listings, public pages and KOBA Rivals card are hidden until you sign in again and reactivate. Nothing is deleted. Your plan keeps billing while deactivated, so cancel it in Plan & billing first if you want billing to stop.",
  },
  delete: {
    title: "Delete account",
    word: "DELETE",
    button: "Delete account",
    note: "Everything is hidden now and removed for good after 30 days: the account, server listings, public pages and uploads. Sign in before then to restore it. Cancel any paid plan first, and download your data if you want a copy.",
  },
};

/** The "Your data" card on the Settings page. */
export function lifecycleCard(session) {
  const needsPassword = Boolean(session?.hasPassword);
  const form = (kind) => {
    const copy = CLOSE_COPY[kind];
    return `
    <form class="stack" data-close-form="${kind}" hidden style="margin-top:14px">
      <p class="hint">${esc(copy.note)}</p>
      ${needsPassword ? `<div class="field"><label for="close-${kind}-pw">Password</label><input id="close-${kind}-pw" name="password" type="password" autocomplete="current-password" required></div>` : ""}
      <div class="field"><label for="close-${kind}-word">Type ${copy.word} to confirm</label><input id="close-${kind}-word" name="confirm" autocomplete="off" autocapitalize="characters" required></div>
      <p class="auth-error" data-close-error hidden></p>
      <div class="row"><button class="btn btn--sm ${kind === "delete" ? "btn--danger" : "btn--primary"}" type="submit" disabled>${copy.button}</button><button class="btn btn--sm btn--ghost" type="button" data-close-cancel>Cancel</button></div>
    </form>`;
  };
  return `
  <section class="card">
    <div class="card-head"><div><h3>Your data</h3><p>Download a copy, take a break or close the account</p></div></div>
    <div class="row" style="flex-wrap:wrap;gap:8px">
      <a class="btn btn--sm btn--ghost" href="/api/auth/export" download>Download my data</a>
      <button class="btn btn--sm btn--ghost" type="button" data-close-open="deactivate">Deactivate account</button>
      <button class="btn btn--sm btn--ghost" type="button" data-close-open="delete" style="color:var(--red, #F80801)">Delete account</button>
    </div>
    <p class="hint" style="margin-top:8px">Deleted accounts are kept for 30 days in case you change your mind, then removed for good.</p>
    ${form("deactivate")}
    ${form("delete")}
  </section>`;
}

export function mountLifecycleCard(root) {
  root.querySelectorAll("[data-close-open]").forEach((button) =>
    button.addEventListener("click", () => {
      root.querySelectorAll("[data-close-form]").forEach((f) => (f.hidden = f.dataset.closeForm !== button.dataset.closeOpen));
      root.querySelector(`[data-close-form="${button.dataset.closeOpen}"] input`)?.focus();
    }),
  );
  root.querySelectorAll("[data-close-form]").forEach((form) => {
    const kind = form.dataset.closeForm;
    const submit = form.querySelector("[type=submit]");
    const word = form.querySelector("[name=confirm]");
    word.addEventListener("input", () => (submit.disabled = word.value !== CLOSE_COPY[kind].word));
    form.querySelector("[data-close-cancel]").addEventListener("click", () => (form.hidden = true));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      const values = new FormData(form);
      const res = await post(`/api/auth/${kind}`, { confirm: values.get("confirm"), password: values.get("password") ?? "" });
      if (!res.ok) {
        submit.disabled = false;
        const err = form.querySelector("[data-close-error]");
        err.textContent = res.error || "That didn't work. Try again.";
        err.hidden = false;
        return;
      }
      location.replace(`/business/app/?closed=${kind === "delete" ? "deleted" : "deactivated"}`);
    });
  });
}

/** Signing in to a deactivated or deleted account lands here before anything else. */
export function renderReactivate(root, lifecycle, { onSignOut }) {
  const deleted = lifecycle.status === "deleted";
  root.innerHTML = `
  <div class="auth-shell auth-shell--single">
    <section class="auth-form-panel">
      <div class="auth-form-wrap">
        <a class="auth-mobile-brand" href="/business" aria-label="KOBA for server owners" style="display:block;margin-bottom:22px"><img class="brand-wordmark" src="/assets/koba-wordmark.png" alt="KOBA" /></a>
        <p class="auth-kicker">${deleted ? "Account deleted" : "Account deactivated"}</p>
        <h2>${deleted ? "Restore your account?" : "Welcome back."}</h2>
        <p class="auth-sub">${
          deleted
            ? `You deleted this account${lifecycle.closedAt ? ` on ${esc(day(lifecycle.closedAt))}` : ""}. It's kept until ${lifecycle.purgeAt ? esc(day(lifecycle.purgeAt)) : "30 days after that"}, then removed for good. Restore it to get your server listings and pages back.`
            : "Your account is deactivated, so your server listings and pages are hidden. Reactivate to pick up where you left off."
        }</p>
        <div class="stack" style="gap:10px;margin-top:22px">
          <button class="btn btn--primary" type="button" data-reactivate style="width:100%;justify-content:center">${deleted ? "Restore my account" : "Reactivate my account"}</button>
          <a class="btn btn--ghost" href="/api/auth/export" download style="width:100%;justify-content:center">Download my data</a>
          <button class="btn btn--ghost" type="button" data-sign-out style="width:100%;justify-content:center">Not now, sign out</button>
        </div>
        <p class="auth-error" data-error hidden style="margin-top:10px"></p>
      </div>
    </section>
  </div>`;
  root.querySelector("[data-reactivate]").addEventListener("click", async (event) => {
    event.currentTarget.disabled = true;
    const res = await post("/api/auth/reactivate", {});
    if (!res.ok) {
      event.currentTarget.disabled = false;
      const err = root.querySelector("[data-error]");
      err.textContent = res.error || "Could not reactivate. Try again.";
      err.hidden = false;
      return;
    }
    location.reload();
  });
  root.querySelector("[data-sign-out]").addEventListener("click", onSignOut);
}
