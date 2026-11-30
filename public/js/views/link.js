import { cancelLink, linkStatus, startLink } from "../api.js";
import { esc, icon, toast } from "../ui.js";

export const title = "Link console";
export const subtitle = "Verify your Xbox or PlayStation identity with KOBAbot";

const PLATFORM_LABEL = { xbox: "Xbox", playstation: "PlayStation" };
const PLATFORM_ORDER = ["xbox", "playstation"];

const platformBadge = (platform) =>
  `<span class="social-mark social-mark--${platform}" aria-hidden="true"></span>
  <span>${PLATFORM_LABEL[platform] ?? "Console"}</span>`;

const consoleLinks = (session) => {
  const saved = session?.consoles && typeof session.consoles === "object" ? session.consoles : {};
  const links = PLATFORM_ORDER.map((platform) => saved[platform]).filter(Boolean);
  if (links.length) return links;
  return session?.console ? [session.console] : [];
};

function linkedCard(links) {
  return `
  <section class="card" data-link-card>
    <div class="card-head">
      <div><h3>${links.length === 2 ? "Both consoles linked" : "Console linked"}</h3><p>KOBAbot verified ${links.length === 2 ? "each console" : "this console"} against your KOBAid</p></div>
      <span class="tag tag--green">${links.length === 2 ? "2 verified" : "verified"}</span>
    </div>
    <div class="stack">
      ${links.map((consoleLink) => `<div class="row row--between row--wrap" style="gap:10px">
        <div class="row" style="gap:10px">${platformBadge(consoleLink.platform)}</div>
        <strong class="mono">${esc(consoleLink.gamertag)}</strong>
        <span class="tag tag--green">verified</span>
      </div>`).join("")}
    </div>
    <p class="hint" style="margin-top:14px">Killfeed attribution and delivery use the newest verified console; both identities stay on this KOBA profile.</p>
  </section>`;
}

function formCard(session, providers, linked = []) {
  const initial = PLATFORM_ORDER.find((platform) => !linked.some((link) => link.platform === platform)) || "xbox";
  return `
  <section class="card" data-link-card>
    <div class="card-head">
      <div><h3>${linked.length ? "Verify your second console" : "Verify a console"}</h3><p>Choose where you play, then enter the exact name you use in game</p></div>
      <span class="tag">step 1 of 2</span>
    </div>
    ${
      session.discordId
        ? ""
        : `<div class="note note--warn" style="margin-bottom:14px">
            <span>${icon("discord")}</span>
            <div><strong>Link Discord first</strong>
            <p class="hint" style="margin-top:4px">KOBAbot sends the KOBAid check as a Discord DM. Link Discord to this KOBA profile — it does not create a second account.</p>
            <button class="btn btn--sm btn--primary" type="button" data-link-discord style="margin-top:10px" ${providers?.discord ? "" : "disabled"}>${icon("discord")} Link Discord</button>
            ${providers?.discord ? "" : '<p class="hint" style="margin-top:6px">Discord linking is not configured on this server yet.</p>'}</div>
          </div>`
    }
    <form class="stack" data-verification-form>
      <div class="field">
        <label>Platform</label>
        <div class="platforms" data-platforms>
          <button class="platform${initial === "xbox" ? " is-active" : ""}${linked.some((link) => link.platform === "xbox") ? " is-linked" : ""}" type="button" data-platform="xbox" aria-pressed="${initial === "xbox"}">${platformBadge("xbox")}${linked.some((link) => link.platform === "xbox") ? "<small>linked</small>" : ""}</button>
          <button class="platform${initial === "playstation" ? " is-active" : ""}${linked.some((link) => link.platform === "playstation") ? " is-linked" : ""}" type="button" data-platform="playstation" aria-pressed="${initial === "playstation"}">${platformBadge("playstation")}${linked.some((link) => link.platform === "playstation") ? "<small>linked</small>" : ""}</button>
        </div>
      </div>
      <div class="field">
        <label for="link-gamertag" data-gamertag-label>Xbox gamertag</label>
        <input id="link-gamertag" name="gamertag" maxlength="32" autocomplete="off" autocapitalize="off" spellcheck="false" required>
        <span class="hint" data-gamertag-hint>Join the server as this gamertag and send the quick chat KOBAbot shows; it then DMs you for your KOBAid.</span>
      </div>
      <button class="btn btn--primary" type="submit" data-start-link ${session.discordId ? "" : "disabled"}>
        ${icon("gamepad")} Start verification
      </button>
    </form>
    <p class="hint" style="margin-top:10px">${linked.length ? "Your existing link stays on this account while you verify the other platform." : "You can link the other console after this one is verified."}</p>
    <div data-link-status style="margin-top:14px"></div>
  </section>`;
}

export function render(state, ctx) {
  const session = ctx.session;
  const kobaId = session?.kobaId ?? "";
  const links = consoleLinks(session);
  return `
  <div class="grid cols-2">
    <section class="card">
      <div class="card-head">
        <div><h3>Your KOBAid</h3><p>Generated when you registered, tied to this account</p></div>
        <span class="tag tag--green">permanent</span>
      </div>
      <div class="koba-id-box">
        <strong class="mono" data-kobaid>${esc(kobaId)}</strong>
        <button class="btn btn--sm btn--ghost" type="button" data-copy-kobaid>${icon("copy")} Copy</button>
      </div>
      <div class="row" style="margin-top:10px;gap:6px">
        ${session?.discordId ? '<span class="tag tag--green">Discord linked</span>' : '<span class="tag tag--amber">Discord not linked</span>'}
      </div>
      <p class="hint" style="margin-top:12px">It cannot be edited or deleted. KOBAbot asks for this ID by DM as the last step of linking — never share it anywhere else.</p>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>How verification works</h3><p>KOBAbot proves the console is yours, then asks for your KOBAid</p></div></div>
      <div class="link-step">
        <span class="link-step__ico"><span class="social-mark social-mark--xbox" aria-hidden="true"></span></span>
        <div><strong>Xbox</strong><p>Start with your gamertag, join the server and send the quick chat KOBAbot shows. It checks the feed, then DMs you for the KOBAid above.</p></div>
      </div>
      <div class="link-step">
        <span class="link-step__ico"><span class="social-mark social-mark--playstation" aria-hidden="true"></span></span>
        <div><strong>PlayStation</strong><p>KOBAbot picks a quick-chat phrase. Send it in game; it checks the console for your PSN ID, then DMs you for your KOBAid.</p></div>
      </div>
      <div class="link-step">
        <span class="link-step__ico">${icon("lock")}</span>
        <div><strong>Ownership check</strong><p>Only the Discord account on this KOBA profile can finish the link, so a KOBAid alone can never attach someone else's console.</p></div>
      </div>
    </section>
  </div>

  ${links.length ? linkedCard(links) : ""}
  ${links.length < 2 ? formCard(session, ctx.providers, links) : ""}`;
}

export function mount(root, ctx) {
  const kobaId = ctx.session?.kobaId ?? "";
  let timer = null;
  let platform = root.querySelector("[data-platform].is-active")?.dataset.platform || "xbox";
  let knownLinks = consoleLinks(ctx.session);
  const stopPolling = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  window.addEventListener("hashchange", stopPolling, { once: true });

  const params = new URLSearchParams(location.search);
  const linked = params.get("linked");
  const linkError = params.get("link_error");
  if (linked === "discord" || linked === "xbox" || linked === "playstation") toast(`${linked === "discord" ? "Discord" : linked === "playstation" ? "PlayStation" : "Xbox"} linked to your KOBA profile.`, "ok");
  if (linkError) toast(linkError, "error");
  if (linked === "discord" || linked === "xbox" || linked === "playstation" || linkError) history.replaceState(null, "", "/business/app/#/link");

  root.querySelector("[data-link-discord]")?.addEventListener("click", () => {
    location.href = "/api/auth/oauth/discord/start?link=1";
  });

  root.querySelector("[data-copy-kobaid]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(kobaId);
      toast("KOBAid copied.", "ok");
    } catch {
      toast("Could not copy — select the KOBAid manually.", "error");
    }
  });

  const card = root.querySelector("[data-link-card]");
  const form = root.querySelector("[data-verification-form]");
  if (!card || !form) return;

  const status = form.closest("[data-link-card]")?.querySelector("[data-link-status]") ?? card.querySelector("[data-link-status]");
  const input = form.querySelector('[name="gamertag"]');
  const label = form.querySelector("[data-gamertag-label]");
  const hint = form.querySelector("[data-gamertag-hint]");
  const start = form.querySelector("[data-start-link]");

  const show = (html) => {
    if (status) status.innerHTML = html;
  };

  form.querySelectorAll("[data-platform]").forEach((btn) =>
    btn.addEventListener("click", () => {
      platform = btn.dataset.platform;
      form.querySelectorAll("[data-platform]").forEach((other) => {
        const active = other === btn;
        other.classList.toggle("is-active", active);
        other.setAttribute("aria-pressed", String(active));
      });
      if (label) label.textContent = platform === "xbox" ? "Xbox gamertag" : "PlayStation online ID";
      if (hint) {
        hint.textContent =
          platform === "xbox"
            ? "Join the server as this gamertag and send the quick chat KOBAbot shows; it then DMs you for your KOBAid."
            : "KOBAbot checks this PSN ID in the console's quick-chat feed, then DMs you for your KOBAid.";
      }
    }),
  );

  const showAttempt = (attempt) => {
    const emote = attempt?.emote ? `<strong class="mono" style="font-size:15px">${esc(attempt.emote)}</strong>` : "";
    const html =
      attempt?.stage === "emote"
        ? `<div class="note">
            <span>${icon("gamepad")}</span>
            <div><strong>Send the quick chat in game</strong>
            <p class="hint" style="margin-top:4px">Join the server as <span class="mono">${esc(attempt.gamertag)}</span> and send quick chat ${emote} within 10 minutes. KOBAbot is watching the console feed.</p></div>
          </div>`
        : `<div class="note">
            <span>${icon("discord")}</span>
            <div><strong>Check your Discord DMs</strong>
            <p class="hint" style="margin-top:4px">KOBAbot has asked for your KOBAid. Reply with <span class="mono">${esc(kobaId)}</span> to finish linking <span class="mono">${esc(attempt?.gamertag ?? "")}</span>.</p></div>
          </div>`;
    show(`${html}<div class="row" style="margin-top:10px"><button class="btn btn--sm btn--ghost" type="button" data-cancel-link>Cancel</button></div>`);
    status?.querySelector("[data-cancel-link]")?.addEventListener("click", async () => {
      stopPolling();
      await cancelLink();
      show('<p class="hint">Verification cancelled. Start again whenever you are ready.</p>');
    });
  };

  const finish = (link, links = []) => {
    stopPolling();
    const merged = [...links];
    if (link && !merged.some((entry) => entry.platform === link.platform)) merged.push(link);
    ctx.session.consoles = Object.fromEntries(merged.map((entry) => [entry.platform, entry]));
    if (merged.length) ctx.session.console = merged[0];
    knownLinks = merged;
    show(`<div class="note" style="border-color:rgba(125,255,61,.45)">
      <span>${icon("check")}</span>
      <div><strong>${esc(PLATFORM_LABEL[link?.platform] ?? "Console")} linked</strong>
      <p class="hint" style="margin-top:4px">${esc(link?.gamertag ?? "Your console")} is now tied to your KOBAid.</p></div>
    </div>`);
    toast("Console verified and linked.", "ok");
    setTimeout(() => location.reload(), 900);
  };

  const poll = async (initial = false) => {
    const result = await linkStatus();
    if (!result.ok) {
      if (!initial) show(`<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>Could not check verification</strong><p class="hint" style="margin-top:4px">${esc(result.error || "KOBAbot is unreachable right now.")}</p></div></div>`);
      return;
    }
    const remoteLinks = Array.isArray(result.links) ? result.links : result.link ? [result.link] : [];
    const newLink = remoteLinks.find((link) => !knownLinks.some((known) => known.platform === link.platform));
    if (newLink) return finish(newLink, remoteLinks);
    if (!knownLinks.length && result.link) return finish(result.link, remoteLinks);
    if (result.attempt) {
      showAttempt(result.attempt);
      timer = setTimeout(() => poll(false), 4000);
      return;
    }
    if (!initial) show('<p class="hint">No verification is in progress. Start one above.</p>');
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!ctx.session?.discordId) return toast("Link Discord first to receive KOBAbot's DM.", "error");
    const gamertag = String(input?.value ?? "").trim();
    if (gamertag.length < 2) return toast("Enter your exact gamertag or PSN online ID.", "error");
    if (start) {
      start.disabled = true;
      start.textContent = "Starting…";
    }
    const result = await startLink({ platform, gamertag });
    if (start) {
      start.disabled = false;
      start.innerHTML = `${icon("gamepad")} Start verification`;
    }
    if (!result.ok) {
      toast(result.error || "Could not start verification.", "error");
      if (result.error) show(`<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>Verification did not start</strong><p class="hint" style="margin-top:4px">${esc(result.error)}</p></div></div>`);
      return;
    }
    stopPolling();
    showAttempt(result.attempt);
    timer = setTimeout(() => poll(false), 4000);
  });

  if (ctx.session?.discordId) poll(true);
}
