import { esc, icon, kobaIdLabel, setTimePreferences, timezoneLabel, toast } from "../ui.js";
import { openBusinessAccount, savePreferences } from "../api.js";
import { lifecycleCard, mountLifecycleCard } from "../lifecycle.js";

export const title = "Settings";
export const subtitle = "Account, timezone and clock preferences";

const COMMON_ZONES = [
  "UTC",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Stockholm",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Australia/Sydney",
  "Asia/Singapore",
];

function zones(current) {
  let values = [];
  try {
    values = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  } catch {
    values = [];
  }
  return [...new Set([current, ...COMMON_ZONES, ...values].filter(Boolean))];
}

export function render(state, ctx) {
  const session = ctx.session;
  const currentZone = session?.timezone || "UTC";
  const currentFormat = session?.clockFormat || "24h";
  const isBusiness = session?.role === "owner";
  return `
  <section class="account-hero">
    <div>
      <span class="tag ${isBusiness ? "tag--red" : "tag--green"}">${isBusiness ? "Business account" : "Player account"}</span>
      <h2>${esc(session?.name ?? "KOBA account")}</h2>
      <p class="hint">${isBusiness ? "List your servers on KOBA Rivals and manage your plan." : "Track rewards, stats, battle pass and orders across every server you play on."}</p>
    </div>
    <div class="koba-id-box">
      <strong class="mono" data-kobaid>${esc(kobaIdLabel(session?.kobaId))}</strong>
      <button class="btn btn--sm btn--ghost" type="button" data-copy-kobaid>${icon("copy")} Copy</button>
    </div>
  </section>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head"><div><h3>Time and clock</h3><p>Stored on your profile and used by every dashboard clock</p></div><span class="tag">${esc(timezoneLabel())}</span></div>
      <form class="stack" data-preferences-form>
        <div class="grid cols-2">
          <div class="field">
            <label for="account-timezone">Timezone</label>
            <select id="account-timezone" name="timezone">
              ${zones(currentZone).map((zone) => `<option value="${esc(zone)}" ${zone === currentZone ? "selected" : ""}>${esc(zone)}</option>`).join("")}
            </select>
            <span class="hint">Auto-detected at sign-up from your browser.</span>
          </div>
          <div class="field">
            <label for="account-clock">Clock</label>
            <select id="account-clock" name="clockFormat">
              <option value="24h" ${currentFormat === "24h" ? "selected" : ""}>24-hour</option>
              <option value="12h" ${currentFormat === "12h" ? "selected" : ""}>12-hour</option>
            </select>
            <span class="hint">Changes timestamps immediately across the dashboard.</span>
          </div>
        </div>
        <div class="row"><button class="btn btn--primary btn--sm" type="submit">Save preferences</button><span class="hint" data-save-note>${esc(session?.email || "Signed in with Discord")}</span></div>
      </form>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Account type</h3><p>Your public KOBA account</p></div></div>
      <dl class="kv">
        <dt>Type</dt><dd>${isBusiness ? "Business" : "Player"}</dd>
        <dt>KOBAid</dt><dd class="mono">${esc(kobaIdLabel(session?.kobaId))}</dd>
        <dt>Consoles</dt><dd>${(() => { const links = Object.values(session?.consoles ?? {}).filter(Boolean); return links.length ? links.map((link) => esc(link.platform === "playstation" ? "PlayStation" : "Xbox") + " · " + esc(link.gamertag)).join("<br>") : session?.console ? esc(session.console.platform === "playstation" ? "PlayStation" : "Xbox") + " · " + esc(session.console.gamertag) : "Not linked"; })()}</dd>
        <dt>Discord</dt><dd>${session?.discordId ? "Linked" : "Not linked"}</dd>
      </dl>
      <div class="divider" style="margin:14px 0"></div>
      ${
        isBusiness
          ? `<a class="btn btn--sm btn--ghost" href="#/owner">Plan &amp; billing ${icon("arrow")}</a>`
          : `<button class="btn btn--sm btn--ghost" type="button" data-open-business>Open a Business account ${icon("arrow")}</button>
             <p class="hint" style="margin-top:8px">Creates the owner side of your KOBA account and a new KOBA-BIZ ID.</p>`
      }
    </section>
  </div>

  ${lifecycleCard(session)}

  <section class="card account-contact">
    <div><h3>Need a hand?</h3><p class="hint">Account and billing help goes to support, commercial enquiries go to business, and privacy or formal legal requests go to legal.</p></div>
    <div class="account-contact__links">
      <a href="mailto:support@koba.games">support@koba.games</a>
      <a href="mailto:business@koba.games">business@koba.games</a>
      <a href="mailto:legal@koba.games">legal@koba.games</a>
    </div>
  </section>`;
}

export function mount(root, ctx) {
  mountLifecycleCard(root);
  const form = root.querySelector("[data-preferences-form]");
  root.querySelector("[data-copy-kobaid]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(kobaIdLabel(ctx.session?.kobaId));
      toast("KOBAid copied.", "ok");
    } catch {
      toast("Could not copy the KOBAid.", "error");
    }
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = new FormData(form);
    const timezone = String(values.get("timezone") || "UTC");
    const clockFormat = String(values.get("clockFormat") || "24h");
    const result = await savePreferences({ timezone, clockFormat });
    if (!result.ok) return toast(result.error || "Could not save preferences.", "error");
    ctx.session.timezone = result.timezone;
    ctx.session.clockFormat = result.clockFormat;
    setTimePreferences({ timezone: result.timezone, clockFormat: result.clockFormat });
    toast("Time preferences saved.", "ok");
    ctx.refresh();
  });

  root.querySelector("[data-open-business]")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    button.textContent = "Opening…";
    const result = await openBusinessAccount();
    if (!result.ok) {
      button.disabled = false;
      button.textContent = "Open a Business account";
      return toast(result.error || "Could not open a Business account.", "error");
    }
    location.reload();
  });
}
