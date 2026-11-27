// Signed-out KOBA shell: player/business choice, Discord OAuth and email auth.
import { esc, icon, kobaIdLabel, toast } from "./ui.js";
import { login, register } from "./api.js";

const browserTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

const planLabel = (plan) => (plan === "max" ? "Max" : plan === "pro" ? "Pro" : "");

const registerSub = (plan) => {
  const label = planLabel(plan);
  return label
    ? `${label} selected. Create a Business account, then connect Discord and your server to start the 2-month trial from your dashboard.`
    : "Start free, then switch to Business whenever you link a server.";
};

export function authMarkup({ providers = {}, message = "", startRegister = false, startType = "", startPlan = "" } = {}) {
  const registerMode = startRegister ? "register" : "login";
  return `
  <div class="auth-shell">
    <aside class="auth-brand-panel">
      <a class="auth-brand" href="/" aria-label="KOBA home">
        <img class="brand-wordmark" src="/assets/koba-wordmark.png" alt="KOBA" />
      </a>
      <div class="auth-brand-copy">
        <p class="auth-eyebrow">Rust Console Edition · PlayStation &amp; Xbox</p>
        <h1>One login for your whole server.</h1>
        <p>Keep your players, rewards and community together without another console app or a second password.</p>
        <ul class="auth-value-list">
          <li><span class="auth-value-icon">${icon("gamepad")}</span><div><strong>PlayStation &amp; Xbox linking</strong><span>One verified identity across console and Discord.</span></div></li>
          <li><span class="auth-value-icon">${icon("gift")}</span><div><strong>Instant rewards &amp; kits</strong><span>Claim daily rewards, track the pass and send kits to game.</span></div></li>
          <li><span class="auth-value-icon">${icon("bolt")}</span><div><strong>Live server &amp; Discord sync</strong><span>Stats, roles and wipe timers stay current automatically.</span></div></li>
        </ul>
      </div>
      <div class="auth-brand-foot">
        <a href="mailto:support@koba.games">support@koba.games</a>
        <span>·</span>
        <a href="mailto:business@koba.games">business@koba.games</a>
        <span>·</span>
        <a href="mailto:legal@koba.games">legal@koba.games</a>
      </div>
    </aside>

    <section class="auth-form-panel">
      <div class="auth-form-wrap">
        <a class="auth-mobile-brand" href="/" aria-label="KOBA home"><img class="brand-wordmark" src="/assets/koba-wordmark.png" alt="KOBA" /></a>
        <p class="auth-kicker" data-auth-kicker>${registerMode === "register" ? "Create your account" : "Welcome back"}</p>
        <h2 data-auth-title>${registerMode === "register" ? "Choose how you play." : "Sign in to KOBA."}</h2>
        <p class="auth-sub" data-auth-sub>${registerMode === "register" ? registerSub(startPlan) : "Your player profile and Business dashboard live in one account."}</p>

        <div class="auth-type" data-auth-type ${registerMode === "register" ? "" : "hidden"}>
          <button class="auth-type-card${startType === "player" ? " is-active" : ""}" type="button" data-account-type="player" aria-pressed="${startType === "player"}">
            <span class="auth-type-top"><strong>Player Account</strong><span class="tag tag--green">Free</span></span>
            <span class="micro-label">KOBA-PLR-xxxxxxxx</span>
            <span class="auth-type-desc">Track rewards, stats, battle pass, and orders across every server you play on.</span>
          </button>
          <button class="auth-type-card${startType === "business" ? " is-active" : ""}" type="button" data-account-type="business" aria-pressed="${startType === "business"}">
            <span class="auth-type-top"><strong>Business Account</strong><span class="tag">Owner</span></span>
            <span class="micro-label">KOBA-BIZ-xxxxxxxx</span>
            <span class="auth-type-desc">Run your console servers, storefronts, kits, and KOBAbot from one screen.</span>
          </button>
          <p class="auth-helper" data-type-help>Choose one to continue. Players are free; a Business account runs servers, shops and KOBAbot.</p>
        </div>

        <div class="auth-providers">
          <button class="provider ${providers.discord ? "" : "is-off"}" type="button" data-provider="discord" ${providers.discord ? "" : "aria-disabled=\"true\""} title="${providers.discord ? "" : "Discord sign-in is not configured on this server yet."}">
            <span class="provider__logo social-mark social-mark--discord" aria-hidden="true"></span><span>Continue with Discord</span>
          </button>
          <button class="provider ${providers.xbox ? "" : "is-off"}" type="button" data-provider="xbox" ${providers.xbox ? "" : "aria-disabled=\"true\""} title="${providers.xbox ? "" : "Xbox sign-in is not configured on this server yet."}">
            <span class="provider__logo social-mark social-mark--xbox" aria-hidden="true"></span><span>Continue with Xbox</span>
          </button>
        </div>

        <div class="auth__divider"><span>or use email</span></div>

        <form class="auth-form stack" data-auth-form>
          <div class="field">
            <label for="auth-email">Email</label>
            <input id="auth-email" name="email" type="email" autocomplete="email" autocapitalize="off" spellcheck="false" required>
          </div>
          <div class="field">
            <label for="auth-password">Password</label>
            <input id="auth-password" name="password" type="password" autocomplete="current-password" minlength="8" required>
          </div>
          <p class="auth__error" data-auth-error ${message ? "" : "hidden"}>${esc(message)}</p>
          <button class="btn btn--primary btn--block" type="submit" data-submit>${registerMode === "register" ? "Create account" : "Sign in"}</button>
        </form>
        <p class="auth__switch"><button type="button" data-switch>${registerMode === "register" ? "Already have an account? Sign in" : "New here? Create an account"}</button></p>
        <p class="auth-legal">By continuing you agree to the <a href="/coc">KOBA Code of Conduct</a>. Need help? <a href="mailto:support@koba.games">Email support</a>.</p>
      </div>
    </section>
  </div>`;
}

export function mountAuth(root, { providers = {}, redirects = {}, initialRegister = false, initialType = "", initialPlan = "" } = {}) {
  const form = root.querySelector("[data-auth-form]");
  const error = root.querySelector("[data-auth-error]");
  const submit = form.querySelector("[data-submit]");
  const emailInput = form.querySelector('[name="email"]');
  const passwordInput = form.querySelector('[name="password"]');
  const switchBtn = root.querySelector("[data-switch]");
  const typeWrap = root.querySelector("[data-auth-type]");
  const title = root.querySelector("[data-auth-title]");
  const sub = root.querySelector("[data-auth-sub]");
  const kicker = root.querySelector("[data-auth-kicker]");
  let mode = initialRegister ? "register" : "login";
  let accountType = initialType === "business" || initialType === "player" ? initialType : "";
  const needType = () => {
    showError("Choose a Player or Business account first.");
    root.querySelector("[data-account-type]")?.focus();
  };

  const showError = (text) => {
    error.textContent = text;
    error.hidden = false;
  };

  const paintType = () => {
    root.querySelectorAll("[data-account-type]").forEach((button) => {
      const active = button.dataset.accountType === accountType;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  };

  const setMode = (next) => {
    mode = next;
    const registering = mode === "register";
    submit.textContent = registering ? "Create account" : "Sign in";
    switchBtn.textContent = registering ? "Already have an account? Sign in" : "New here? Create an account";
    if (typeWrap) typeWrap.hidden = !registering;
    if (title) title.textContent = registering ? "Choose how you play." : "Sign in to KOBA.";
    if (sub) sub.textContent = registering ? registerSub(initialPlan) : "Your player profile and Business dashboard live in one account.";
    if (kicker) kicker.textContent = registering ? "Create your account" : "Welcome back";
    passwordInput.setAttribute("autocomplete", registering ? "new-password" : "current-password");
    error.hidden = true;
    paintType();
  };

  root.querySelectorAll("[data-account-type]").forEach((button) =>
    button.addEventListener("click", () => {
      accountType = button.dataset.accountType === "business" ? "business" : "player";
      error.hidden = true;
      paintType();
    }),
  );

  root.querySelectorAll("[data-provider]").forEach((button) =>
    button.addEventListener("click", () => {
      const provider = button.dataset.provider;
      if (!providers[provider]) {
        // Tell the operator exactly what to set and where the callback must be
        // registered: a disabled button with no feedback reads as broken.
        const label = provider === "discord" ? "Discord" : "Xbox";
        const env = provider === "discord" ? "DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET" : "XBOX_CLIENT_ID and XBOX_CLIENT_SECRET";
        const callback = redirects?.[provider];
        showError(
          `${label} sign-in is not configured yet. Set ${env} in the server environment${callback ? ` and register ${callback} as a redirect URI in the ${label} developer portal` : ""}, then restart the dashboard.`,
        );
        return;
      }
      // Signing up needs a choice. Signing in sends none: a brand-new account then picks in setup.
      if (mode === "register" && !accountType) return needType();
      const planQuery = initialPlan ? `&plan=${encodeURIComponent(initialPlan)}` : "";
      const roleQuery = mode === "register" ? `role=${accountType}` : "";
      location.href = `/api/auth/oauth/${provider}/start?${[roleQuery, planQuery.slice(1)].filter(Boolean).join("&")}`;
    }),
  );

  switchBtn.addEventListener("click", () => setMode(mode === "login" ? "register" : "login"));
  setMode(mode);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (mode === "register" && !accountType) return needType();
    submit.disabled = true;
    const values = new FormData(form);
    const payload = {
      email: values.get("email"),
      password: values.get("password"),
      timezone: browserTimezone(),
      clockFormat: "24h",
    };
    if (mode === "register") {
      payload.accountType = accountType;
      if (initialPlan) payload.plan = initialPlan;
    }
    const result = mode === "register" ? await register(payload) : await login(payload);
    submit.disabled = false;
    if (!result.ok) return showError(result.error || result.message || "Could not sign in.");
    location.href = `/app${location.hash}`;
  });

  if (initialRegister) setTimeout(() => emailInput.focus(), 40);
}
