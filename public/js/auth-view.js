// Signed-out KOBA Business shell: Discord OAuth and email auth. Players use KOBA Rivals at the site root.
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
    : "Create your account, then connect your server and build your KOBA Rivals listing.";
};

export function authMarkup({ providers = {}, message = "", startRegister = false, startType = "", startPlan = "" } = {}) {
  const registerMode = startRegister ? "register" : "login";
  return `
  <div class="auth-shell">
    <aside class="auth-brand-panel">
      <a class="auth-brand" href="/business" aria-label="KOBA Rivals for server owners">
        <img class="brand-wordmark" src="/assets/koba-wordmark.png" alt="KOBA" />
      </a>
      <div class="auth-brand-copy">
        <p class="auth-eyebrow">KOBA Rivals · for server owners</p>
        <h1>List your server where players look.</h1>
        <p>Connect your Rust PC or Console Edition server and give it a live listing on KOBA Rivals.</p>
        <ul class="auth-value-list">
          <li><span class="auth-value-icon">${icon("server")}</span><div><strong>Live server card</strong><span>Players, queue, FPS and a wipe countdown, kept current.</span></div></li>
          <li><span class="auth-value-icon">${icon("gamepad")}</span><div><strong>PC and Console Edition</strong><span>Steam, PlayStation and Xbox servers.</span></div></li>
          <li><span class="auth-value-icon">${icon("settings")}</span><div><strong>You stay in control</strong><span>Edit your listing any time and disconnect your server whenever you like.</span></div></li>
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
        <a class="auth-mobile-brand" href="/business" aria-label="KOBA Rivals for server owners"><img class="brand-wordmark" src="/assets/koba-wordmark.png" alt="KOBA" /></a>
        <p class="auth-kicker" data-auth-kicker>${registerMode === "register" ? "Create your account" : "Welcome back"}</p>
        <h2 data-auth-title>${registerMode === "register" ? "Create a Business account." : "Sign in to KOBA Business."}</h2>
        <p class="auth-sub" data-auth-sub>${registerMode === "register" ? registerSub(startPlan) : "For server owners listing on KOBA Rivals. Players: open koba.games on your phone."}</p>

        <div class="auth-type" data-auth-type ${registerMode === "register" ? "" : "hidden"}>
          <button class="auth-type-card${startType === "business" ? " is-active" : ""}" type="button" data-account-type="business" aria-pressed="${startType === "business"}">
            <span class="auth-type-top"><strong>Business Account</strong><span class="tag">Owner</span></span>
            <span class="micro-label">KOBA-BIZ-xxxxxxxx</span>
            <span class="auth-type-desc">Connect your servers and manage your KOBA Rivals listing.</span>
          </button>
          <p class="auth-helper" data-type-help>KOBA accounts are for server owners. Players use KOBA Rivals at <a href="/">koba.games</a>.</p>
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
  let accountType = "business";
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
    if (title) title.textContent = registering ? "Create a Business account." : "Sign in to KOBA Business.";
    if (sub) sub.textContent = registering ? registerSub(initialPlan) : "For server owners listing on KOBA Rivals. Players: open koba.games on your phone.";
    if (kicker) kicker.textContent = registering ? "Create your account" : "Welcome back";
    passwordInput.setAttribute("autocomplete", registering ? "new-password" : "current-password");
    error.hidden = true;
    paintType();
  };

  root.querySelectorAll("[data-account-type]").forEach((button) =>
    button.addEventListener("click", () => {
      accountType = "business";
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
