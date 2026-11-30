// Dashboard shell: session roles, routing, polling, mobile drawer/tab bar and shared actions.

import { renderReactivate } from "./lifecycle.js";
import { getState, sendAction, getSession, login, register, logout, savePreferences, bridgeGet, bridgeSend, botStatus, openBusinessAccount } from "./api.js";
import { esc, icon, toast, countdown, initials, setTimePreferences, kobaIdLabel } from "./ui.js";
import { authMarkup, mountAuth } from "./auth-view.js";

import * as playerHome from "./views/player.js";
import * as linkConsole from "./views/link.js";
import * as setupWizard from "./views/setup.js";
import * as ownerHome from "./views/owner.js";
import * as overview from "./views/overview.js";
import * as server from "./views/server.js";
import * as players from "./views/players.js";
import * as leaderboards from "./views/leaderboards.js";
import * as bounties from "./views/bounties.js";
import * as teams from "./views/teams.js";
import * as tickets from "./views/tickets.js";
import * as marketplace from "./views/marketplace.js";
import * as orders from "./views/orders.js";
import * as economy from "./views/economy.js";
import * as kits from "./views/kits.js";
import * as battlepass from "./views/battlepass.js";
import * as achievements from "./views/achievements.js";
import * as store from "./views/store.js";
import * as protection from "./views/protection.js";
import * as events from "./views/events.js";
import * as teleports from "./views/teleports.js";
import * as entities from "./views/entities.js";
import * as shop from "./views/shop.js";
import * as wipes from "./views/wipes.js";
import * as discord from "./views/discord.js";
import * as killfeed from "./views/killfeed.js";
import * as giveaways from "./views/giveaways.js";
import * as publicPage from "./views/public-page.js";
import * as settings from "./views/settings.js";
import * as account from "./views/account.js";
import * as servers from "./views/servers.js";
import * as auditLog from "./views/audit.js";
import * as live from "./views/live.js";
import * as health from "./views/health.js";
import * as stats from "./views/stats.js";
import * as deathMessages from "./views/death-messages.js";
import * as homes from "./views/homes.js";
import * as automation from "./views/automation.js";
import * as start from "./views/start.js";
import { mountHelpButton, offerTourOnce, startTour } from "./guide.js";
import { initDropzones } from "./dropzone.js";

const VIEWS = { player: playerHome, owner: ownerHome, link: linkConsole, setup: setupWizard, account, server, overview, players, leaderboards, bounties, teams, tickets, marketplace, orders, economy, kits, battlepass, achievements, store, protection, events, teleports, entities, shop, wipes, giveaways, "public-page": publicPage, discord, killfeed, settings, servers, audit: auditLog, live, health, stats, "death-messages": deathMessages, homes, automation, start };

// The phone tab bar holds four pages plus "More", which opens the full menu: five icons, one menu button.
// Business accounts get six areas in the menu; each area's pages are tabs under the page title.
// Tab: [view, label, tool] — the tool is a KOBAbot system switch (see bridge-dashboard.js); an "off" tag shows when it is off.
const OWNER_AREAS = [
  { id: "home", label: "Home", icon: "overview", tabs: [["start", "Get started"], ["overview", "Overview"]] },
  { id: "servers", label: "Servers", icon: "server", tabs: [["servers", "Servers"], ["health", "Health"]] },
  { id: "listing", label: "Listing", icon: "store", tabs: [["public-page", "Rivals listing"]] },
  { id: "billing", label: "Plan & billing", icon: "shop", tabs: [["owner", "Plan & billing"]] },
  { id: "account", label: "Account", icon: "players", tabs: [["account", "Settings"], ["audit", "Audit log"]] },
];
// KOBAbot is KOBA's own private bot now, so its tools are not part of the Business dashboard.
const OWNER_VIEWS = new Set(["setup", ...OWNER_AREAS.flatMap((area) => area.tabs.map(([key]) => key))]);
// Account pages live in the profile menu, not the main menu.
const OWNER_ACCOUNT = [["account", "Settings"], ["audit", "Audit log"]];
const PLAYER_ACCOUNT = [["account", "Settings"]];
const areaOf = (view) => OWNER_AREAS.find((area) => area.tabs.some(([key]) => key === view)) ?? null;
// The last page opened in each area, so going back to an area returns to it.
const lastTab = {};
const areaHref = (area) => `#/${lastTab[area.id] && area.tabs.some(([key]) => key === lastTab[area.id]) ? lastTab[area.id] : area.tabs[0][0]}`;

const PLAYER_NAV = [
  { group: "You", items: [["player", "Overview"], ["link", "My Servers"], ["battlepass", "Battle Pass & Rewards"], ["orders", "Shop & Orders"], ["achievements", "Achievements"]] },
];

const PLAYER_VIEWS = new Set(["player", "link", "marketplace", "store", "orders", "battlepass", "achievements", "leaderboards", "bounties", "teams", "events", "kits", "tickets", "account", "entities"]);

const TABS_BY_ROLE = {
  // Business: four areas; "More" opens the menu with all six.
  owner: [
    ["area:home", "Home", "overview"],
    ["area:servers", "Servers", "server"],
    ["area:listing", "Listing", "store"],
    ["area:billing", "Billing", "shop"],
  ],
  player: [
    ["player", "Overview", "overview"],
    ["link", "Servers", "server"],
    ["battlepass", "Rewards", "battlepass"],
    ["orders", "Orders", "orders"],
  ],
};

let session = null;
let state = null;
let current = "owner";
let navOpen = false;
let pollTimer = null;
let loadError = null;
// KOBAbot system switches for the linked Discord: { [toolId]: { label, enabled } }, or null before they load.
let tools = null;
let toolsGuild = "";

const ctx = {
  action,
  refresh: () => refresh({ silent: true }),
  get session() {
    return session;
  },
  get state() {
    return state;
  },
  get providers() {
    return providers;
  },
  get tools() {
    return tools;
  },
  setTools,
  switchTool,
  reloadTools: () => loadTools(),
};

function setTools(list) {
  tools = Object.fromEntries((list ?? []).map((tool) => [tool.id, { label: tool.label, enabled: Boolean(tool.enabled) }]));
  renderNav();
  renderSubtabs();
}

async function loadTools() {
  if (session?.role !== "owner" || !session.guildId) return;
  toolsGuild = session.guildId;
  const res = await bridgeGet(`guilds/${encodeURIComponent(session.guildId)}/tools`);
  if (res.ok) setTools(res.tools);
}

/** Turns a KOBAbot system on or off, keeping the sidebar and any open page in step. */
async function switchTool(id, enabled) {
  const res = await bridgeSend(`guilds/${encodeURIComponent(session.guildId)}/tools/${encodeURIComponent(id)}`, "PUT", { enabled });
  if (res.ok) setTools(res.tools);
  else renderNav();
  document.querySelectorAll(`[data-tool-switch="${CSS.escape(id)}"]`).forEach((input) => {
    if (tools?.[id]) input.checked = tools[id].enabled;
  });
  toast(res.ok ? res.message || "Saved." : res.error || "That switch could not be changed.", res.ok ? "ok" : "error");
  return res;
}

const homeFor = (role) => (role === "player" ? "player" : "start");

function queuedOrders() {
  if (!state) return 0;
  const mine = session?.playerId ? state.players.find((p) => p.id === session.playerId) : null;
  const list = session?.role === "player" ? state.orders.filter((o) => (mine ? o.player === mine.gamertag : false)) : state.orders;
  return list.filter((o) => o.status === "queued").length;
}

function setNav(open) {
  const wasOpen = navOpen;
  const mobile = window.matchMedia("(max-width: 900px)").matches;
  navOpen = open;
  document.getElementById("app").classList.toggle("nav-open", open);
  document.getElementById("menu-btn").setAttribute("aria-expanded", String(open));
  document.querySelector("#tabbar [data-more]")?.setAttribute("aria-expanded", String(open));
  document.body.style.overflow = open ? "hidden" : "";
  if (!mobile) return;
  if (open) {
    requestAnimationFrame(() => document.querySelector("#nav .nav-item")?.focus());
  } else if (wasOpen) {
    const menuButton = document.getElementById("menu-btn");
    (menuButton?.offsetParent ? menuButton : document.querySelector("#tabbar [data-more]"))?.focus();
  }
}

function route() {
  const hash = location.hash.replace(/^#\/?/, "");
  let next = VIEWS[hash] ? hash : homeFor(session?.role);
  // Setup is finished once a region and at least 4 interests are saved (email, Discord and Xbox sign-ups alike).
  if (session && (session.roleChosen === false || !session.region || (session.interests?.length ?? 0) < 4)) next = "setup";
  else if (next === "setup") next = homeFor(session?.role);
  else if (session?.role === "player" && next === "entities" && state?.derived?.entityAccess !== "moderator") next = "player";
  else if (session?.role === "player" && !PLAYER_VIEWS.has(next)) next = "player";
  else if (session?.role !== "player" && !OWNER_VIEWS.has(next)) next = homeFor(session?.role);
  current = next;
  // Setup is a focused screen: no menu or tab bar that would only bounce back here.
  document.getElementById("app")?.classList.toggle("setup-mode", next === "setup");
  if (location.hash !== `#/${next}`) history.replaceState(null, "", `#/${next}`);
  setNav(false);
  render();
  renderSubtabs();
  if (state) chrome();
  // The linked Discord can change on Bot setup; reload its switches when it does.
  if (session?.role === "owner" && session.guildId && session.guildId !== toolsGuild) loadTools();
  // The tour is offered once, after setup is finished.
  if (session && current !== "setup") setTimeout(() => current !== "setup" && offerTourOnce({ owner: session.role === "owner" }), 1200);
  window.scrollTo({ top: 0 });
}

function interacting() {
  const el = document.activeElement;
  return Boolean(el && el !== document.body && el !== document.documentElement);
}

function navItems() {
  if (session?.role !== "player") return OWNER_NAV;
  // Linked players with in-game admin get the Entity Tools page for their own account.
  if (state?.derived?.entityAccess !== "moderator") return PLAYER_NAV;
  return PLAYER_NAV.map((group, index) =>
    index === 0 ? { ...group, items: [...group.items.slice(0, 2), ["entities", "Entity Tools"], ...group.items.slice(2)] } : group,
  );
}

function renderNav() {
  const nav = document.getElementById("nav");
  if (!session) {
    nav.innerHTML = "";
    delete nav.dataset.html;
    return;
  }
  const queued = queuedOrders();
  if (session.role === "owner") {
    const active = areaOf(current);
    const badge = (area) =>
      area.id === "players" && state ? `<span class="nav-badge">${state.derived.online}</span>`
      : area.id === "store" && queued ? `<span class="nav-badge">${queued}</span>`
      : area.id === "discord" && liveInfo.botOnline === false ? `<span class="nav-badge" style="color:#c60000">off</span>` : "";
    const ownerHtml = `<div class="nav-areas">${OWNER_AREAS.map((area) => `<a class="nav-item${active?.id === area.id ? " is-active" : ""}" href="${areaHref(area)}"${active?.id === area.id ? ' aria-current="true"' : ""}>${icon(area.icon)}<span>${area.label}</span>${badge(area)}</a>`).join("")}</div>`;
    if (nav.dataset.html === ownerHtml) return;
    nav.dataset.html = ownerHtml;
    nav.innerHTML = ownerHtml;
    return;
  }
  const navHtml = navItems()
    .map(
      ({ group, items }) => `
      <div class="nav-group">${group}</div>
      ${items
        .map(([key, label, toolId]) => {
          const tool = toolId && session.role === "owner" ? tools?.[toolId] : null;
          const link = `<a class="nav-item${current === key ? " is-active" : ""}${tool && !tool.enabled ? " is-off" : ""}" href="#/${key}"${current === key ? ' aria-current="page"' : ""}>
            ${icon(key)}
            <span>${label}</span>
            ${key === "players" && state ? `<span class="nav-badge">${state.derived.online}</span>` : ""}
            ${key === "orders" && queued ? `<span class="nav-badge">${queued}</span>` : ""}
            ${key === "discord" && state && !state.derived.botOnline ? `<span class="nav-badge" style="color:#ff6f61">off</span>` : ""}
          </a>`;
          if (!tool) return link;
          return `<div class="nav-row">${link}<label class="switch switch--nav" title="${tool.enabled ? "On: click to switch off" : "Off: click to switch on"}">
            <input type="checkbox" data-nav-tool="${toolId}" ${tool.enabled ? "checked" : ""} aria-label="${esc(tool.label)} on or off"><span></span></label></div>`;
        })
        .join("")}
    `,
    )
    .join("");
  if (nav.dataset.html === navHtml) return;
  nav.dataset.html = navHtml;
  nav.innerHTML = navHtml;
}

function renderTabbar() {
  const tabbar = document.getElementById("tabbar");
  if (!session) {
    tabbar.innerHTML = "";
    delete tabbar.dataset.html;
    tabbar.style.display = "none";
    document.getElementById("app").classList.remove("has-tabbar");
    return;
  }
  if (current === "setup") {
    tabbar.innerHTML = "";
    delete tabbar.dataset.html;
    tabbar.style.display = "none";
    document.getElementById("app").classList.remove("has-tabbar");
    return;
  }
  document.getElementById("app").classList.add("has-tabbar");
  tabbar.style.display = "";
  const queued = queuedOrders();
  const tabs = (TABS_BY_ROLE[session.role] ?? TABS_BY_ROLE.owner).slice(0, 4);
  const activeArea = areaOf(current)?.id;
  const isOn = (key) => (key.startsWith("area:") ? key.slice(5) === activeArea : key === current);
  const hrefOf = (key) => (key.startsWith("area:") ? areaHref(OWNER_AREAS.find((area) => area.id === key.slice(5))) : `#/${key}`);
  const inMore = !tabs.some(([key]) => isOn(key));
  const tabHtml =
    tabs
      .map(
        ([key, label, ico]) => `<a class="tabbar__item${isOn(key) ? " is-active" : ""}" href="${hrefOf(key)}"${isOn(key) ? ' aria-current="page"' : ""}>
        <span class="tabbar__ico">${icon(ico)}</span>${label}
        ${(key === "orders" || key === "area:store") && queued ? `<span class="nav-badge">${queued}</span>` : ""}
      </a>`,
      )
      .join("") +
    `<button class="tabbar__item${inMore ? " is-active" : ""}" type="button" data-more aria-controls="sidebar" aria-expanded="${navOpen}" aria-label="More pages">
      <span class="tabbar__ico">${icon("menu")}</span>More
      ${queued && !tabs.some(([key]) => key === "orders" || key === "area:store") ? `<span class="nav-badge">${queued}</span>` : ""}
    </button>`;
  if (tabbar.dataset.html === tabHtml) return;
  tabbar.dataset.html = tabHtml;
  tabbar.innerHTML = tabHtml;
  tabbar.querySelector("[data-more]").addEventListener("click", () => setNav(true));
}

/** The current area's pages as tabs under the page title (Business accounts). */
function renderSubtabs() {
  const bar = document.getElementById("subtabs");
  if (!bar) return;
  const area = session?.role === "owner" && current !== "setup" ? areaOf(current) : null;
  if (!area || area.tabs.length < 2) {
    bar.hidden = true;
    bar.innerHTML = "";
    delete bar.dataset.html;
    return;
  }
  lastTab[area.id] = current;
  const html = area.tabs
    .map(([key, label, toolId]) => {
      const off = toolId && tools?.[toolId] && !tools[toolId].enabled;
      return `<a class="subtab${key === current ? " is-active" : ""}" href="#/${key}"${key === current ? ' aria-current="page"' : ""}>${esc(label)}${off ? '<span class="subtab__off" title="Switched off in Server › Settings">off</span>' : ""}</a>`;
    })
    .join("");
  bar.hidden = false;
  if (bar.dataset.html !== html) {
    bar.dataset.html = html;
    bar.innerHTML = html;
  }
  bar.querySelector(".is-active")?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// Closes the profile menu on a click anywhere else; set by renderUser, listened for once.
let closeUserMenu = () => {};
document.addEventListener("click", (event) => {
  if (!event.target.closest?.(".user")) closeUserMenu();
});

function renderUser() {
  const user = document.querySelector(".user");
  if (!user) return;
  if (!session) {
    user.innerHTML = "";
    delete user.dataset.html;
    return;
  }
  const roleLabel = session.role === "owner" ? "Business account" : "Player account";
  const avatar = session.profile?.avatar;
  const userHtml = `
    <div class="avatar${avatar ? " avatar--img" : ""}">${avatar ? `<img src="${esc(avatar)}" alt="">` : '<img class="logo-placeholder" src="/assets/koba-mark-placeholder.png" alt="">'}</div>
    <div class="user-text">
      <strong>${esc(session.name)}</strong>
      <span>${roleLabel} · ${esc(kobaIdLabel(session.kobaId))}</span>
    </div>
    <button class="icon-btn user-menu-btn" type="button" id="user-menu-btn" aria-label="Account menu" aria-haspopup="menu" aria-expanded="false" title="Account">${icon("settings")}</button>
    <div class="user-menu" id="user-menu" role="menu" hidden>
      ${(session.role === "owner" ? OWNER_ACCOUNT : PLAYER_ACCOUNT).map(([key, label]) => `<a role="menuitem" href="#/${key}">${icon(key)}<span>${label}</span></a>`).join("")}
      <button role="menuitem" type="button" data-sign-out>${icon("external")}<span>Sign out</span></button>
    </div>`;
  if (user.dataset.html === userHtml) return;
  user.dataset.html = userHtml;
  user.innerHTML = userHtml;
  const menu = user.querySelector("#user-menu");
  const menuBtn = user.querySelector("#user-menu-btn");
  const setMenu = (open) => {
    menu.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
    if (open) menu.querySelector("[role=menuitem]")?.focus();
  };
  menuBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    setMenu(menu.hidden);
  });
  menu.addEventListener("click", (event) => {
    if (event.target.closest("a")) setMenu(false);
  });
  closeUserMenu = () => setMenu(false);
  menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      setMenu(false);
      menuBtn.focus();
    }
  });
  menu.querySelector("[data-sign-out]").addEventListener("click", async () => {
    await logout();
    location.reload();
  });
}

// The real game servers and KOBAbot status for a Business account; players see no server chrome at all.
let liveInfo = { servers: null, wipeAt: null, botOnline: null, at: 0 };

async function loadLive() {
  if (session?.role !== "owner" || !session.guildId) return;
  const guild = encodeURIComponent(session.guildId);
  const [servers, summary, bot] = await Promise.all([
    bridgeGet(`guilds/${guild}/game-servers`).catch(() => null),
    bridgeGet(`guilds/${guild}/servers`).catch(() => null),
    botStatus(session.guildId).catch(() => null),
  ]);
  const wipes = (summary?.servers ?? []).flatMap((server) => server.wipes ?? []).map((wipe) => Date.parse(wipe.nextWipeAt)).filter(Number.isFinite);
  liveInfo = {
    servers: servers?.ok ? servers.servers : null,
    wipeAt: wipes.length ? Math.min(...wipes) : null,
    botOnline: bot ? Boolean(bot.online) : null,
    at: Date.now(),
  };
  chrome();
}

function chrome() {
  if (!session) return;
  const owner = session.role === "owner";
  const chip = document.getElementById("server-chip");
  const mobileChip = document.getElementById("mobile-server-chip");
  const metaOnline = document.getElementById("meta-online");
  const metaWipe = document.getElementById("meta-wipe");
  const botPill = document.getElementById("bot-pill");
  // Game servers belong to Business accounts. A player dashboard shows none of this.
  for (const el of [chip, mobileChip, metaOnline, metaWipe]) if (el) el.hidden = !owner;
  // KOBAbot is private now, so its status pill stays hidden.
  if (botPill) botPill.hidden = true;
  if (owner) {
    const servers = liveInfo.servers ?? [];
    const main = servers.find((server) => server.connected) ?? servers[0] ?? null;
    const players = servers.reduce((total, server) => total + (server.connected && Number.isFinite(server.players) ? server.players : 0), 0);
    const slots = servers.reduce((total, server) => total + (server.connected && Number.isFinite(server.maxPlayers) ? server.maxPlayers : 0), 0);
    const title = main ? main.label : session.guildId ? (liveInfo.servers ? "No game server yet" : "Loading servers…") : "No server connected";
    const sub = main
      ? `${main.host}:${main.port}${servers.length > 1 ? ` · +${servers.length - 1} more` : ""}`
      : session.guildId ? "Add one in Server settings" : "Open Plan & billing";
    const dot = main?.connected ? "var(--green)" : "var(--dim)";
    chip.innerHTML = `<span class="server-chip__dot" style="background:${dot}"></span>
      <span class="server-chip__text"><strong>${esc(title)}</strong><span>${esc(sub)}</span></span>
      <span class="server-chip__chev">▾</span>`;
    const onlineText = servers.some((server) => server.connected) ? `${players}${slots ? `/${slots}` : ""} online` : "offline";
    metaOnline.innerHTML = `<span class="dot ${servers.some((server) => server.connected) ? "dot--green" : "dot--muted"}"></span> ${esc(onlineText)}`;
    metaWipe.hidden = !liveInfo.wipeAt;
    if (liveInfo.wipeAt) metaWipe.textContent = `wipe ${countdown(liveInfo.wipeAt)}`;
    if (mobileChip) mobileChip.innerHTML = `<span class="server-chip__dot" style="background:${dot}"></span><span class="server-chip__text"><strong>${esc(title)}</strong><span>${esc(main ? onlineText : sub)}</span></span><span class="server-chip__chev">▾</span>`;
    botPill.innerHTML = `<span class="dot ${liveInfo.botOnline ? "dot--green" : "dot--muted"}"></span><span>${liveInfo.botOnline === null ? "Checking KOBAbot…" : liveInfo.botOnline ? "KOBAbot online" : "KOBAbot offline"}</span>`;
    if (Date.now() - liveInfo.at > 30_000) {
      liveInfo.at = Date.now();
      loadLive();
    }
  }

  renderUser();
  renderNav();
  renderTabbar();
  renderSubtabs();
}

let providers = { discord: false, xbox: false };
// Exact callback URLs this deployment sends, so a failed provider button can say
// which URI to register instead of just "not configured".
let oauthRedirects = { discord: "", xbox: "" };

function renderLogin(message = "") {
  document.getElementById("app").classList.add("auth-mode");
  renderNav();
  renderTabbar();
  document.getElementById("page-title").textContent = "Sign in";
  document.getElementById("page-sub").textContent = "Player and Business dashboards";
  const root = document.getElementById("view");
  const params = new URLSearchParams(location.search);
  const urlError = params.get("auth_error") || "";
  const closed = params.get("closed");
  const closedNote = closed === "deleted" ? "Your account is deleted. It's kept for 30 days: sign in before then to restore it." : closed === "deactivated" ? "Your account is deactivated. Sign in any time to reactivate it." : "";
  const note = message || urlError || closedNote;
  const startRegister = params.get("register") === "1";
  const requestedPlan = params.get("plan") === "pro" || params.get("plan") === "max" ? params.get("plan") : "";
  // Nothing is preselected: a new account picks Player or Business itself (or the link asked for one).
  const startType = params.get("role") === "business" || requestedPlan ? "business" : params.get("role") === "player" ? "player" : "";
  root.innerHTML = authMarkup({ providers, message: note, startRegister, startType, startPlan: requestedPlan });
  mountAuth(root, { providers, redirects: oauthRedirects, initialRegister: startRegister, initialType: startType, initialPlan: requestedPlan });
}

/** Shown when a player account signs in to the Business dashboard, instead of silently leaving. */
function renderPlayerAccount() {
  document.getElementById("app").classList.add("auth-mode");
  renderNav();
  renderTabbar();
  document.getElementById("page-title").textContent = "Business sign in";
  document.getElementById("page-sub").textContent = "";
  const root = document.getElementById("view");
  root.innerHTML = `
  <div class="auth-shell auth-shell--single">
    <section class="auth-form-panel">
      <div class="auth-form-wrap">
        <a class="auth-mobile-brand" href="/business" aria-label="KOBA Rivals for server owners" style="display:block;margin-bottom:22px"><img class="brand-wordmark" src="/assets/koba-wordmark.png" alt="KOBA" /></a>
        <p class="auth-kicker">Signed in as ${esc(session.name || "a player")}</p>
        <h2>This is a player account.</h2>
        <p class="auth-sub">You signed in with a KOBA Rivals player account. The Business dashboard is for server owners who list servers on KOBA Rivals.</p>
        <div class="stack" style="gap:10px;margin-top:22px">
          <button class="btn btn--primary" type="button" data-make-business style="width:100%;justify-content:center">Turn this into a Business account</button>
          <a class="btn btn--ghost" href="/" style="width:100%;justify-content:center">Open KOBA Rivals</a>
          <button class="btn btn--ghost" type="button" data-sign-out style="width:100%;justify-content:center">Sign out and use another account</button>
        </div>
        <p class="hint" style="margin-top:14px">A Business account can still use KOBA Rivals with the same sign-in.</p>
        <p class="auth-error" data-error hidden style="margin-top:10px"></p>
      </div>
    </section>
  </div>`;
  root.querySelector("[data-make-business]").addEventListener("click", async (event) => {
    event.currentTarget.disabled = true;
    const res = await openBusinessAccount();
    if (!res.ok) {
      event.currentTarget.disabled = false;
      const err = root.querySelector("[data-error]");
      err.textContent = res.error || "Could not switch this account. Try again.";
      err.hidden = false;
      return;
    }
    location.replace("/business/app/#/setup");
    location.reload();
  });
  root.querySelector("[data-sign-out]").addEventListener("click", async () => {
    await logout();
    location.replace("/business/app/");
  });
}

function render() {
  const view = VIEWS[current];
  document.getElementById("page-title").textContent = view.title;
  document.getElementById("page-sub").textContent = typeof view.subtitle === "function" ? view.subtitle(state, ctx) : view.subtitle;

  const root = document.getElementById("view");
  if (!state && current !== "setup") {
    root.innerHTML = loadError
      ? `<div class="card"><div class="card-head"><h3>Dashboard API unreachable</h3></div>
           <p class="hint">${esc(loadError)}</p>
           <p class="hint" style="margin-top:8px">Start the app with <span class="mono">npm run dev</span>, then reload.</p>
           <button class="btn btn--primary btn--sm" style="margin-top:12px" id="retry">Retry</button></div>`
      : `<div class="card loading-hero sk"></div><div class="grid cols-4"><div class="card sk" style="height:96px"></div><div class="card sk" style="height:96px"></div><div class="card sk" style="height:96px"></div><div class="card sk" style="height:96px"></div></div>`;
    if (loadError) document.getElementById("retry")?.addEventListener("click", () => boot());
    return;
  }
  root.innerHTML = view.render(state, ctx);
  view.mount?.(root, ctx);
}

async function action(type, payload = {}) {
  const result = await sendAction(type, payload);
  if (result.state) {
    state = result.state;
    chrome();
  }
  toast(result.message || (result.ok ? "Done" : "Action failed"), result.ok ? "ok" : "error");
  if (result.ok && !document.querySelector(".modal-backdrop, .drawer-backdrop")) render();
  return result;
}

async function refresh({ silent = false } = {}) {
  try {
    const next = await getState();
    state = next;
    loadError = null;
    chrome();
    // Link console and setup own their form/attempt state; a global refresh must not
    // re-render them or the half-finished step disappears. Their first render (before
    // state loads) has no card yet, so that one still needs this refresh.
    if (current === "link" && document.querySelector("#view [data-link-card]")) return;
    if (current === "setup" && document.querySelector("#view [data-setup-card]")) return;
    if (silent && current === "owner" && document.querySelector("#view [data-setup-card]")?.dataset.dirty === "1") return;
    if (current === "public-page" && document.querySelector("#view [data-page-editor]")) return;
    // Pages that load their own data from KOBAbot keep their filters, forms and scroll position.
    if (silent && VIEWS[current]?.ownData && document.querySelector("#view")?.children.length) return;
    const selection = document.getSelection()?.toString().trim();
    if (!silent || (!interacting() && !selection && !document.querySelector(".modal-backdrop, .drawer-backdrop"))) render();
  } catch (err) {
    if (!silent) {
      loadError = err instanceof Error ? err.message : String(err);
      render();
    }
  }
}

async function boot() {
  // Every file input on every page becomes a drag-and-drop upload box.
  initDropzones(document.body);
  document.getElementById("server-chip").addEventListener("click", () => {
    location.hash = session?.role === "owner" ? (session.guildId ? "#/servers" : "#/owner") : "#/link";
  });
  document.getElementById("mobile-server-chip")?.addEventListener("click", () => setNav(true));
  document.getElementById("menu-btn").addEventListener("click", () => setNav(!navOpen));
  document.getElementById("scrim").addEventListener("click", () => setNav(false));
  document.getElementById("refresh-btn").addEventListener("click", async () => {
    await refresh();
    toast("Dashboard synced with the server.", "info");
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && navOpen) setNav(false);
  });
  window.addEventListener("resize", () => {
    if (window.innerWidth > 900 && navOpen) setNav(false);
  });

  window.addEventListener("hashchange", route);
  document.getElementById("nav").addEventListener("change", async (event) => {
    const input = event.target.closest?.("[data-nav-tool]");
    if (!input) return;
    input.disabled = true;
    await switchTool(input.dataset.navTool, input.checked);
  });

  try {
    const result = await getSession();
    session = result.session ?? null;
    providers = result.providers ?? providers;
    oauthRedirects = result.redirects ?? oauthRedirects;
  } catch {
    session = null;
  }

  if (!session) {
    renderLogin();
    return;
  }

  // A deactivated or deleted (inside the 30-day hold) account must reactivate before anything else.
  if (session.lifecycle && session.lifecycle.status !== "active") {
    document.getElementById("app").classList.add("auth-mode");
    renderNav();
    renderTabbar();
    document.getElementById("page-title").textContent = "Reactivate";
    document.getElementById("page-sub").textContent = "";
    renderReactivate(document.getElementById("view"), session.lifecycle, {
      onSignOut: async () => {
        await logout();
        location.replace("/business/app/");
      },
    });
    return;
  }

  // Players use KOBA Rivals at the site root; the dashboard is for Business accounts only.
  // A KOBA Rivals player account signed in here: say so, and offer to make it a Business account.
  if (session.role === "player" && session.roleChosen !== false) {
    renderPlayerAccount();
    return;
  }
  document.getElementById("app").classList.remove("auth-mode");
  const detectedZone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  })();
  setTimePreferences({ timezone: session.timezone || detectedZone, clockFormat: session.clockFormat || "24h" });
  if (!session.timezone) {
    const saved = await savePreferences({ timezone: detectedZone, clockFormat: session.clockFormat || "24h" });
    if (saved.ok) {
      session.timezone = saved.timezone;
      session.clockFormat = saved.clockFormat;
      setTimePreferences({ timezone: saved.timezone, clockFormat: saved.clockFormat });
    }
  }
  if (!session.region) location.hash = "#/setup";
  current = homeFor(session.role);
  route();
  mountHelpButton({
    current: () => ({ key: current, title: VIEWS[current]?.title ?? "" }),
    owner: () => session?.role === "owner",
    onTour: startTour,
  });

  await refresh();
  if (!pollTimer) pollTimer = setInterval(() => refresh({ silent: true }), 5000);
}

boot();
