import { esc, fmt, icon, initials } from "./ui.js";

export const SOCIALS = [
  { key: "x", label: "X", mark: "X", placeholder: "https://x.com/yourname" },
  { key: "kick", label: "Kick", mark: "K", placeholder: "https://kick.com/yourname" },
  { key: "twitch", label: "Twitch", mark: "TW", placeholder: "https://twitch.tv/yourname" },
  { key: "tiktok", label: "TikTok", mark: "TT", placeholder: "https://tiktok.com/@yourname" },
  { key: "youtube", label: "YouTube", mark: "YT", placeholder: "https://youtube.com/@yourname" },
  { key: "instagram", label: "Instagram", mark: "IG", placeholder: "https://instagram.com/yourname" },
  { key: "snapchat", label: "Snapchat", mark: "SC", placeholder: "https://snapchat.com/add/yourname" },
  { key: "facebook", label: "Facebook", mark: "FB", placeholder: "https://facebook.com/yourpage" },
  { key: "discord", label: "Discord", mark: "D", placeholder: "https://discord.gg/yourserver" },
  { key: "website", label: "Website", mark: "WEB", placeholder: "https://your-site.com" },
];

const TYPE_ICON = { Kit: "🎒", Items: "📦", Entity: "🏗", VIP: "👑", Teleport: "📍", Command: "⌨" };

export function groupClans(players = []) {
  const clans = new Map();
  for (const player of players ?? []) {
    const name = String(player.team ?? "Solo");
    const clan = clans.get(name) ?? { name, members: 0, online: 0, kills: 0 };
    clan.members += 1;
    if (player.online && !player.banned) clan.online += 1;
    clan.kills += Number(player.kills) || 0;
    clans.set(name, clan);
  }
  return [...clans.values()].sort((a, b) => b.members - a.members || b.kills - a.kills).slice(0, 6);
}

function socialMark(key, label) {
  const social = SOCIALS.find((entry) => entry.key === key);
  return `<span class="pp-social__mark pp-social__mark--${esc(social?.key ?? "website")}" aria-hidden="true">${esc(social?.mark ?? label.slice(0, 2).toUpperCase())}</span>`;
}

function socialLink(key, url, preview) {
  const social = SOCIALS.find((entry) => entry.key === key);
  if (!social || !url) return "";
  const label = esc(social.label);
  const body = `${socialMark(key, social.label)}<span class="pp-sr-only">${label}</span>`;
  return preview
    ? `<span class="pp-social" title="${label}">${body}</span>`
    : `<a class="pp-social" href="${esc(url)}" target="_blank" rel="noreferrer noopener" title="${label}">${body}</a>`;
}

function pageAction(href, label, iconName, primary, preview) {
  const content = `${icon(iconName)}<span>${esc(label)}</span>`;
  return preview
    ? `<span class="pp-cta${primary ? " pp-cta--primary" : ""}">${content}</span>`
    : `<a class="pp-cta${primary ? " pp-cta--primary" : ""}" href="${esc(href)}">${content}</a>`;
}

function marketPrice(item) {
  if (Number(item.coins) > 0) return `${fmt(item.coins)} coins`;
  if (Number(item.real) > 0) return `£${Number(item.real).toFixed(2)}`;
  return "Free";
}

export function pageMarkup(data = {}, { preview = false } = {}) {
  const page = data.page ?? {};
  const server = data.server ?? {};
  const live = data.live ?? {};
  const marketplace = data.marketplace ?? {};
  // The server store and marketplace are gone; older pages that had them switched on just hide them.
  const show = { ...(page.show ?? {}), shop: false, marketplace: false };
  const socials = SOCIALS.map((social) => socialLink(social.key, page.socials?.[social.key], preview)).join("");
  const banner = page.banner
    ? ` style="background-image:url('${esc(page.banner)}')"`
    : "";
  const avatar = page.avatar
    ? `<img src="${esc(page.avatar)}" alt="${esc(page.name || "Server")} avatar">`
    : '<img class="logo-placeholder" src="/assets/koba-mark-placeholder.png" alt="">';
  const serverLine = [server.platform, server.map].filter(Boolean).map((value) => esc(value)).join(" · ");
  const liveCount = `${fmt(live.online)}${server.maxPlayers ? `/${fmt(server.maxPlayers)}` : ""}`;
  const items = Array.isArray(marketplace.items) ? marketplace.items : [];
  const clans = Array.isArray(data.clans) ? data.clans : [];

  return `<div class="public-page${preview ? " public-page--preview" : ""}">
    <section class="pp-hero">
      <div class="pp-banner"${banner}></div>
      <div class="pp-hero-body">
        <div class="pp-avatar">${avatar}</div>
        <div class="pp-identity">
          <div class="pp-name-line">
            <${preview ? "h2" : "h1"}>${esc(page.name || "Your server")}</${preview ? "h2" : "h1"}>
            <span class="pp-chip">Server page</span>
            ${data.founder ? `<span class="pp-chip pp-chip--founder" title="A KOBA founder">★ Founder</span>` : ""}
          </div>
          <div class="pp-handle">@${esc(page.slug || "yourserver")}${serverLine ? ` <span class="pp-server-line">${serverLine}</span>` : ""}</div>
          <p class="pp-about">${esc(page.about || "Tell people what your community is about.")}</p>
          ${socials ? `<div class="pp-socials" aria-label="Social links">${socials}</div>` : ""}
        </div>
        <div class="pp-live${server.status === "online" ? " pp-live--on" : ""}">
          <span class="pp-live__dot"></span>
          <span><strong>${liveCount}</strong> online now</span>
        </div>
      </div>
      ${(show.shop || show.marketplace) ? `<div class="pp-actions">
        ${show.shop ? pageAction("/business/app/#/store", "Server store", "store", true, preview) : ""}
        ${show.marketplace ? pageAction("/business/app/#/marketplace", "Marketplace", "marketplace", !show.shop, preview) : ""}
      </div>` : ""}
    </section>

    ${show.marketplace ? `<section class="pp-section">
      <div class="pp-section-head">
        <div><span class="pp-kicker">Marketplace</span><h2>On the marketplace</h2></div>
        ${preview ? `<span class="pp-section-link">Browse all ${icon("arrow")}</span>` : `<a class="pp-section-link" href="/business/app/#/marketplace">Browse all ${icon("arrow")}</a>`}
      </div>
      ${items.length ? `<div class="pp-market-grid">${items.map((item) => `<article class="pp-market-item">
        <div class="pp-market-item__top"><span class="pp-market-icon">${TYPE_ICON[item.type] ?? "📦"}</span><span class="pp-market-type">${esc(item.type)}</span></div>
        <strong>${esc(item.name)}</strong>
        <span class="pp-market-price">${marketPrice(item)}</span>
      </article>`).join("")}</div>` : `<div class="pp-empty">No live marketplace listings yet.</div>`}
    </section>` : ""}

    ${show.clans ? `<section class="pp-section">
      <div class="pp-section-head">
        <div><span class="pp-kicker">Community</span><h2>Clans</h2></div>
        <span class="pp-section-note">${esc(server.name || "Server")} · ${fmt(live.tracked)} players tracked</span>
      </div>
      ${clans.length ? `<div class="pp-clan-grid">${clans.map((clan) => `<article class="pp-clan">
        <div class="pp-clan__mark">${esc(initials(clan.name))}</div>
        <div class="pp-clan__body"><strong>${esc(clan.name)}</strong><span>${fmt(clan.members)} member${Number(clan.members) === 1 ? "" : "s"} · ${fmt(clan.kills)} kills</span></div>
        <span class="pp-clan__online"><i></i>${fmt(clan.online)}</span>
      </article>`).join("")}</div>` : `<div class="pp-empty">No clans tracked yet.</div>`}
    </section>` : ""}

    <div class="pp-powered"><span class="pp-powered__brand">Powered by <img class="pp-powered__logo" src="/assets/koba-wordmark-white.png" alt="KOBA" /></span>${preview ? "" : `<a href="/">Create your server page ${icon("external")}</a>`}</div>
  </div>`;
}