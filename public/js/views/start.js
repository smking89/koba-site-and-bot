import { esc, icon } from "../ui.js";
import { bridgeGet, botStatus, getPlan } from "../api.js";
import { openGuide, startTour } from "../guide.js";

// Get started: the setup checklist for Business owners. Every step checks the real state, so it ticks itself off.

export const title = "Get started";
export const subtitle = "Get your server listed on KOBA Rivals";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const REVIEWED = "koba_systems_reviewed_v1";
const reviewed = () => {
  try {
    return localStorage.getItem(REVIEWED) === "1";
  } catch {
    return false;
  }
};

/** The checklist. `check` returns { done, note } from what was loaded. */
const STEPS = [
  { id: "discord", title: "Connect your Discord server", what: "Your plan is tied to your Discord server for now. This step goes away when servers connect directly.", go: "#/owner", guide: "owner", action: "Open Plan & billing",
    check: (s) => ({ done: Boolean(s.guild), note: s.guild ? "Discord server connected." : "Not connected yet." }) },
  { id: "bot", title: "Make sure KOBAbot is online", what: "KOBAbot must be in your Discord and online for anything to work.", go: "#/owner", guide: "owner", action: "Check KOBAbot",
    check: (s) => ({ done: Boolean(s.bot?.online), note: s.bot ? (s.bot.online ? "KOBAbot is online." : "KOBAbot is not answering.") : "Connect your Discord first." }) },
  { id: "plan", title: "Pick a plan or start a trial", what: "Pick the plan for your listing, or start a free trial.", go: "#/owner", guide: "owner", action: "See plans", optional: true,
    check: (s) => ({ done: Boolean(s.plan && s.plan.id !== "basic"), note: s.plan ? `You are on ${s.plan.label || s.plan.id}${s.plan.trial ? " (trial)" : ""}.` : "" }) },
  { id: "server", title: "Connect a game server", what: "Add your server's IP, RCON port and password, so your listing shows live players, queue and FPS.", go: "#/servers", guide: "servers", action: "Add a game server",
    check: (s) => {
      const list = s.servers ?? [];
      const connected = list.filter((server) => server.connected).length;
      return { done: connected > 0, note: list.length ? `${list.length} server${list.length === 1 ? "" : "s"} added, ${connected} connected.` : "No game server yet." };
    } },
  { id: "systems", title: "Choose which systems to use", what: "Turn on the features you want (shop, battle pass, minigames, kill feed…) and switch off the rest.", go: "#/servers", guide: "servers", action: "Open system switches",
    check: (s) => ({ done: reviewed(), note: s.tools ? `${s.tools.filter((tool) => tool.enabled).length} of ${s.tools.length} systems on.` : "", confirm: "I've chosen my systems" }) },
  { id: "channels", title: "Choose where messages go in Discord", what: "Pick the Discord channels for PvE, PvP and event messages.", go: "#/death-messages", guide: "death-messages", action: "Choose channels",
    check: (s) => {
      const set = Object.values(s.channels ?? {}).filter(Boolean).length;
      return { done: set > 0, note: set ? `${set} of 3 message channels set.` : "No channels set yet." };
    } },
  { id: "players", title: "Turn on player features", what: "Home teleports, skip night and timed messages make your server easier to play.", go: "#/homes", guide: "homes", action: "Set up home teleports", optional: true,
    check: (s) => ({ done: Boolean(s.homesOn || s.nightOn), note: [s.homesOn ? "Home teleports on" : null, s.nightOn ? "Skip night on" : null].filter(Boolean).join(" · ") || "None on yet." }) },
  { id: "page", title: "Build your Rivals listing", what: "Map image, hashtags, wipe schedule and links: the card players see on KOBA Rivals.", go: "#/public-page", guide: "public-page", action: "Build your listing",
    check: () => ({ done: false, note: "" }) },
].filter((step) => !["bot", "systems", "channels", "players"].includes(step.id)); // KOBAbot is a separate product: its setup steps are gone.

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">Get started is for Business accounts.</p></section>`;
  return `<div class="start" data-start>
    <section class="card start__hero">
      <div><h3>Get listed on KOBA Rivals</h3><p class="hint">Work down the list. Each step checks itself, so you can see what is left. Press <strong>Explain</strong> on any step to learn what that part of KOBA does.</p></div>
      <div class="start__progress"><div class="start__bar"><span data-bar style="width:0%"></span></div><span class="hint" data-progress>Checking…</span></div>
      <div class="row row--wrap" style="gap:8px"><button class="btn btn--ghost btn--sm" type="button" data-tour>Take the tour</button><button class="btn btn--ghost btn--sm" type="button" data-recheck>${icon("refresh")} Check again</button></div>
    </section>
    <ol class="start__steps" data-steps>${STEPS.map((step, index) => `<li class="start-step" data-step="${step.id}"><span class="start-step__num">${index + 1}</span><div class="start-step__body"><strong>${esc(step.title)}</strong><p class="hint">${esc(step.what)}</p></div></li>`).join("")}</ol>
  </div>`;
}

async function loadState(guild) {
  const state = { guild };
  if (!guild) return state;
  const enc = encodeURIComponent(guild);
  const [bot, plan, servers, tools, messages, homes, night] = await Promise.all([
    botStatus(guild).catch(() => null),
    getPlan(guild).catch(() => null),
    bridgeGet(`guilds/${enc}/game-servers`).catch(() => null),
    bridgeGet(`guilds/${enc}/tools`).catch(() => null),
    bridgeGet(`guilds/${enc}/death-messages`).catch(() => null),
    bridgeGet(`guilds/${enc}/homes`).catch(() => null),
    bridgeGet(`guilds/${enc}/skip-night`).catch(() => null),
  ]);
  state.bot = bot ? { online: Boolean(bot.online) } : null;
  state.plan = plan?.ok ? plan.plan : null;
  state.servers = servers?.ok ? servers.servers : null;
  state.tools = tools?.ok ? tools.tools : null;
  state.channels = messages?.ok ? messages.channels : null;
  state.homesOn = Boolean(homes?.ok && homes.settings?.enabled);
  state.nightOn = Boolean(night?.ok && night.settings?.enabled);
  return state;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-start]");
  if (!page) return;
  const list = page.querySelector("[data-steps]");

  const draw = (state) => {
    let done = 0;
    const required = STEPS.filter((step) => !step.optional).length;
    let requiredDone = 0;
    let nextFound = false;
    list.innerHTML = STEPS.map((step, index) => {
      const result = step.check(state);
      if (result.done) {
        done += 1;
        if (!step.optional) requiredDone += 1;
      }
      const isNext = !result.done && !nextFound && !step.optional;
      if (isNext) nextFound = true;
      return `<li class="start-step${result.done ? " is-done" : ""}${isNext ? " is-next" : ""}" data-step="${step.id}">
        <span class="start-step__num" aria-hidden="true">${result.done ? icon("check") : index + 1}</span>
        <div class="start-step__body">
          <div class="start-step__title"><strong>${esc(step.title)}</strong>${step.optional ? `<span class="tag">optional</span>` : ""}<span class="tag ${result.done ? "tag--green" : isNext ? "tag--accent-text" : ""}">${result.done ? "Done" : isNext ? "Next" : "To do"}</span></div>
          <p class="hint">${esc(step.what)}</p>
          ${result.note ? `<p class="start-step__note">${esc(result.note)}</p>` : ""}
          <div class="start-step__actions">
            <a class="btn btn--sm ${isNext ? "btn--primary" : "btn--ghost"}" href="${step.go}">${esc(step.action)}</a>
            <button class="btn btn--ghost btn--sm" type="button" data-explain="${esc(step.guide)}" data-explain-title="${esc(step.title)}">Explain</button>
            ${result.confirm && !result.done ? `<button class="btn btn--ghost btn--sm" type="button" data-confirm="${step.id}">${esc(result.confirm)}</button>` : ""}
          </div>
        </div>
      </li>`;
    }).join("");
    page.querySelector("[data-bar]").style.width = `${Math.round((requiredDone / required) * 100)}%`;
    page.querySelector("[data-progress]").textContent = requiredDone === required
      ? `All ${required} main steps done. Your server is set up.`
      : `${requiredDone} of ${required} main steps done${done > requiredDone ? ` (plus ${done - requiredDone} optional)` : ""}.`;
  };

  const refresh = async () => {
    page.querySelector("[data-progress]").textContent = "Checking…";
    draw(await loadState(ctx.session.guildId || ""));
  };

  page.addEventListener("click", (event) => {
    const explain = event.target.closest("[data-explain]");
    if (explain) return openGuide(explain.dataset.explain, { title: explain.dataset.explainTitle, owner: true, onTour: startTour });
    const confirm = event.target.closest("[data-confirm]");
    if (confirm) {
      try {
        localStorage.setItem(REVIEWED, "1");
      } catch {
        /* the step will just stay unticked */
      }
      refresh();
    }
    if (event.target.closest("[data-tour]")) startTour();
    if (event.target.closest("[data-recheck]")) refresh();
  });
  refresh();
}
