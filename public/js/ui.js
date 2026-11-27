// Small UI toolkit: escaping, formatting, icons, modals, toasts, charts.

const ICONS = {
  player: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c0-4 3.4-6.6 7.5-6.6s7.5 2.6 7.5 6.6"/>',
  link: '<path d="M7 8h10a5 5 0 0 1 4.8 6.3l-1 3a3 3 0 0 1-5.2 1L13.8 16h-3.6l-1.8 2.3a3 3 0 0 1-5.2-1l-1-3A5 5 0 0 1 7 8Z"/><path d="M8 11v4M6 13h4"/>',
  achievements: '<circle cx="12" cy="9" r="5.5"/><path d="m8.6 13.4-1.6 7.1 5-2.6 5 2.6-1.6-7.1"/>',
  account: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z"/>',
  start: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  automation: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2"/><path d="M9.5 3h5M12 3v2.5"/>',
  homes: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.8V20h13V9.8"/><path d="M10 20v-5.5h4V20"/>',
  "death-messages": '<path d="M12 3c-4.4 0-8 3.1-8 7.5 0 2.4 1.1 4 2.6 5.2V19a1 1 0 0 0 1 1h8.8a1 1 0 0 0 1-1v-3.3c1.5-1.2 2.6-2.8 2.6-5.2C20 6.1 16.4 3 12 3Z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/><path d="M10 20v-2M14 20v-2"/>',
  live: '<path d="m4 6 5 6-5 6M12 18h8"/>',
  health: '<path d="M3 12h4l2.5-6 5 12L17 12h4"/>',
  stats: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  servers: '<rect x="3" y="4" width="18" height="7" rx="2"/><path d="M7 7.5h.01M11 7.5h3"/><circle cx="17" cy="17" r="2.6"/><path d="M17 12.6v1.8M17 19.6v1.8M12.6 17h1.8M19.6 17h1.8M3 16h7"/>',
  audit: '<path d="M8 4h11a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H8"/><path d="M4 7h3M4 12h3M4 17h3M11 8h6M11 12h6M11 16h4"/>',
  giveaways: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18"/><path d="M12 8C10 8 8 7 8 5.2A2.2 2.2 0 0 1 12 4a2.2 2.2 0 0 1 4 1.2C16 7 14 8 12 8Z"/>',
  killfeed: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  overview: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01M11 7.5h5M11 16.5h5"/>',
  terminal: '<path d="m4 6 5 6-5 6M12 18h8"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  broadcast: '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>',
  ticket: '<path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h13A2.5 2.5 0 0 1 21 8.5v1.2a2.3 2.3 0 0 0 0 4.6v1.2a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 15.5v-1.2a2.3 2.3 0 0 0 0-4.6V8.5Z"/><path d="M13 7v2M13 11v2M13 15v2"/>',
  team: '<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3 2.7-5 6-5s6 2 6 5"/><circle cx="17.5" cy="9" r="2.2"/><path d="M16.5 14.2c2.7.2 4.5 1.9 4.5 4.8"/>',
  players: '<circle cx="9" cy="8" r="3.2"/><path d="M2.6 20c0-3.3 2.9-5.6 6.4-5.6s6.4 2.3 6.4 5.6"/><circle cx="17.6" cy="9" r="2.4"/><path d="M17.2 14.7c2.5.3 4.3 2.1 4.3 4.7"/>',
  economy: '<ellipse cx="12" cy="6" rx="7.2" ry="3"/><path d="M4.8 6v5c0 1.7 3.2 3 7.2 3s7.2-1.3 7.2-3V6"/><path d="M4.8 11v5c0 1.7 3.2 3 7.2 3s7.2-1.3 7.2-3v-5"/>',
  kits: '<path d="M21 8.6 12 3 3 8.6v6.8L12 21l9-5.6V8.6Z"/><path d="M3.4 8.8 12 13.6l8.6-4.8"/><path d="M12 13.6V21"/>',
  entities: '<path d="M12 2.5 20 7v10l-8 4.5L4 17V7l8-4.5Z"/><path d="M4 7l8 4.5L20 7M12 11.5v10"/>',
  battlepass: '<path d="M12 3 3 8l9 5 9-5-9-5Z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 17l9 5 9-5"/>',
  store: '<path d="M6 8h12l1.2 12.1a1.5 1.5 0 0 1-1.5 1.6H6.3a1.5 1.5 0 0 1-1.5-1.6L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  shop: '<path d="M4 8h16l-1.1 12.1a1.5 1.5 0 0 1-1.5 1.4H6.6a1.5 1.5 0 0 1-1.5-1.4L4 8Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/><path d="M9 13h6"/>',
  wipes: '<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/><path d="M12 8v4l2.5 1.5"/>',
  protection: '<path d="M12 3 20 6v6c0 4.3-3.2 7.6-8 9-4.8-1.4-8-4.7-8-9V6l8-3Z"/><path d="m9 12 2.1 2.1L15.5 10"/>',
  shield: '<path d="M12 3 20 6v6c0 4.3-3.2 7.6-8 9-4.8-1.4-8-4.7-8-9V6l8-3Z"/><path d="M12 8v4M12 15h.01"/>',
  events: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
  gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18"/><path d="M12 8C10 8 8 7 8 5.2A2.2 2.2 0 0 1 12 4a2.2 2.2 0 0 1 4 1.2C16 7 14 8 12 8Z"/>',
  teleports: '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  discord: '<path d="M21 12a8 8 0 0 1-8 8H8l-5 3 1.6-4.6A8 8 0 1 1 21 12Z"/><path d="M8.5 11.5h.01M15.5 11.5h.01"/>',
  cart: '<circle cx="9" cy="20" r="1.6"/><circle cx="18" cy="20" r="1.6"/><path d="M2.5 3.5h3l2.6 12.2a2 2 0 0 0 2 1.6h8.7a2 2 0 0 0 2-1.6L22 7.5H6"/>',
  marketplace: '<path d="M6 8h12l1.2 12.1a1.5 1.5 0 0 1-1.5 1.6H6.3a1.5 1.5 0 0 1-1.5-1.6L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  orders: '<path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  fire: '<path d="M12 2.5s5.5 4.6 5.5 10a5.5 5.5 0 0 1-11 0c0-2 .8-3.6 1.6-4.8.5 1.2 1.3 2 2.4 2.4-.4-2.6.2-5.4 1.5-7.6Z"/>',
  settings: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="2.1"/><circle cx="15" cy="12" r="2.1"/><circle cx="8" cy="17" r="2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  play: '<path d="M7 4.5 19 12 7 19.5v-15Z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  coins: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M9.4 9.6h4a1.9 1.9 0 0 1 0 3.8h-3.2a1.9 1.9 0 0 0 0 3.8h4.4"/>',
  mail: '<rect x="2.8" y="4.8" width="18.4" height="14.4" rx="2.4"/><path d="m4.4 7.1 6.6 5.2a1.8 1.8 0 0 0 2.2 0l6.6-5.2"/><path d="M4 17.4l5.2-4.2M20 17.4l-5.2-4.2"/>',
  key: '<circle cx="7.8" cy="15.8" r="4"/><path d="m10.7 12.9 8.6-8.6M16.3 7.3l2.2 2.2M13.8 9.8l2.2 2.2"/>',
  gamepad: '<path d="M7 8h10a5 5 0 0 1 4.8 6.3l-1 3a3 3 0 0 1-5.2 1L13.8 16h-3.6l-1.8 2.3a3 3 0 0 1-5.2-1l-1-3A5 5 0 0 1 7 8Z"/><path d="M8 11v4M6 13h4"/><circle cx="16.5" cy="12" r=".8"/><circle cx="18.5" cy="14" r=".8"/>',
  copy: '<rect x="9" y="9" width="11" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 4.5-4.5a2 2 0 0 1 2.8 0L16 17M14 14l1.5-1.5a2 2 0 0 1 2.8 0L21 15"/>',
};

let gradientSeq = 0;

export function icon(name, cls = "", gradient = false) {
  if (gradient) {
    const id = `koba-icon-grad-${++gradientSeq}`;
    return `<svg class="${cls}" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="url(#${id})" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="24" y2="24"><stop offset="0" stop-color="var(--brand-lime)"/><stop offset="0.48" stop-color="var(--brand-green)"/><stop offset="1" stop-color="var(--brand-mint)"/></linearGradient></defs>${ICONS[name] ?? ICONS.overview}</svg>`;
  }
  return `<svg class="${cls}" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ICONS.overview}</svg>`;
}

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

export function fmt(n) {
  return Number(n || 0).toLocaleString("en-US");
}

export function compact(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000) return (num / 1_000_000).toFixed(num >= 10_000_000 ? 0 : 1) + "M";
  if (num >= 1_000) return (num / 1_000).toFixed(num >= 10_000 ? 0 : 1) + "k";
  return String(num);
}

export function initials(name) {
  const parts = String(name || "?").replace(/[^\w\s]/g, " ").trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase().slice(0, 2);
}

export function timeAgo(ts) {
  const diff = Date.now() - Number(ts || 0);
  if (diff < 45_000) return "just now";
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

let timePreferences = { timezone: "UTC", clockFormat: "24h" };

export function setTimePreferences(next = {}) {
  timePreferences = {
    timezone: next.timezone || timePreferences.timezone || "UTC",
    clockFormat: next.clockFormat === "12h" ? "12h" : "24h",
  };
}

export function getTimePreferences() {
  return { ...timePreferences };
}

export function timezoneLabel() {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: timePreferences.timezone, timeZoneName: "short" }).formatToParts(new Date()).find((part) => part.type === "timeZoneName")?.value ?? timePreferences.timezone;
  } catch {
    return timePreferences.timezone;
  }
}

export function clock(ts) {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timePreferences.timezone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: timePreferences.clockFormat === "12h",
    }).format(new Date(Number(ts) || Date.now()));
  } catch {
    return new Date(Number(ts) || Date.now()).toLocaleTimeString("en-GB", { hour12: timePreferences.clockFormat === "12h" });
  }
}

export function dateTime(ts) {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: timePreferences.timezone,
      dateStyle: "medium",
      timeStyle: "short",
      hour12: timePreferences.clockFormat === "12h",
    }).format(new Date(Number(ts) || Date.now()));
  } catch {
    return new Date(Number(ts) || Date.now()).toLocaleString("en-GB");
  }
}

export function kobaIdLabel(raw) {
  const value = String(raw ?? "");
  if (!value) return "—";
  if (value.startsWith("B")) return `KOBA-BIZ-${value.slice(1)}`;
  if (value.startsWith("P")) return `KOBA-PLR-${value.slice(1)}`;
  return value;
}

export function countdown(ts) {
  const diff = Math.max(0, Number(ts) - Date.now());
  const d = Math.floor(diff / 86_400_000);
  const h = Math.floor((diff % 86_400_000) / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function minutes(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

export function pct(part, total) {
  if (!total) return 0;
  return Math.max(0, Math.min(100, Math.round((Number(part) / Number(total)) * 100)));
}

export function toast(message, kind = "ok") {
  const wrap = document.getElementById("toasts");
  if (!wrap) return;
  const el = document.createElement("div");
  el.className = `toast${kind === "error" ? " toast--error" : kind === "info" ? " toast--info" : ""}`;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.transition = "opacity .2s, transform .2s";
    el.style.opacity = "0";
    el.style.transform = "translateY(6px)";
    setTimeout(() => el.remove(), 220);
  }, 4200);
}

let escapeHandler = null;

export function openModal({ title, subtitle = "", body = "", footer = "", wide = false, onMount, onClose }) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal-backdrop" data-backdrop>
      <div class="modal${wide ? " modal--wide" : ""}" role="dialog" aria-modal="true">
        <div class="modal__head">
          <div>
            <h2>${esc(title)}</h2>
            ${subtitle ? `<p>${subtitle}</p>` : ""}
          </div>
          <button class="modal-close" type="button" data-close aria-label="Close">×</button>
        </div>
        <div class="modal__body">${body}</div>
        ${footer ? `<div class="modal__foot">${footer}</div>` : ""}
      </div>
    </div>`;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    root.innerHTML = "";
    if (escapeHandler) document.removeEventListener("keydown", escapeHandler);
    escapeHandler = null;
    onClose?.();
  };
  escapeHandler = (e) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", escapeHandler);
  root.querySelector("[data-close]").addEventListener("click", close);
  root.querySelector("[data-backdrop]").addEventListener("mousedown", (e) => {
    if (e.target === e.currentTarget) close();
  });
  const modal = root.querySelector(".modal");
  onMount?.(modal, close);
  return { root, modal, close };
}

export function confirmDialog({ title, message, confirmLabel = "Confirm", danger = false }) {
  return new Promise((resolve) => {
    let settled = false;
    const { modal, close } = openModal({
      title,
      body: `<p class="hint" style="font-size:12.5px">${message}</p>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button>
               <button class="btn ${danger ? "btn--danger" : "btn--primary"}" data-ok type="button">${esc(confirmLabel)}</button>`,
    });
    const finish = (value) => {
      if (settled) return;
      settled = true;
      close();
      resolve(value);
    };
    modal.querySelector("[data-cancel]").addEventListener("click", () => finish(false));
    modal.querySelector("[data-ok]").addEventListener("click", () => finish(true));
    modal.querySelector("[data-close]").addEventListener("click", () => finish(false));
  });
}

// Destructive confirmation that requires typing an exact word.
export function typedConfirm({ title, message, word = "WIPE", confirmLabel = "Confirm" }) {
  return new Promise((resolve) => {
    let settled = false;
    const { modal, close } = openModal({
      title,
      body: `<p class="hint" style="font-size:12.5px;line-height:1.6">${message}</p>
        <div class="field">
          <label for="confirm-word">Type ${esc(word)} to confirm</label>
          <input id="confirm-word" type="text" autocomplete="off" spellcheck="false">
        </div>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button>
               <button class="btn btn--danger" data-ok type="button" disabled>${esc(confirmLabel)}</button>`,
    });
    const finish = (value) => {
      if (settled) return;
      settled = true;
      close();
      resolve(value);
    };
    const input = modal.querySelector("#confirm-word");
    const ok = modal.querySelector("[data-ok]");
    input.addEventListener("input", () => {
      ok.disabled = input.value.trim().toUpperCase() !== word.toUpperCase();
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !ok.disabled) finish(true);
    });
    modal.querySelector("[data-cancel]").addEventListener("click", () => finish(false));
    modal.querySelector("[data-close]").addEventListener("click", () => finish(false));
    ok.addEventListener("click", () => finish(true));
    modal.closest(".modal-backdrop")?.addEventListener("mousedown", (e) => {
      if (e.target === e.currentTarget) finish(false);
    });
    setTimeout(() => input.focus(), 40);
  });
}

export function openDrawer({ title, subtitle = "", body = "", footer = "", onMount }) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="drawer-backdrop" data-backdrop>
      <aside class="drawer" role="dialog" aria-modal="true">
        <div class="drawer__head">
          <div>
            <h2>${esc(title)}</h2>
            ${subtitle ? `<div class="hint">${subtitle}</div>` : ""}
          </div>
          <span class="spacer"></span>
          <button class="modal-close" type="button" data-close aria-label="Close">×</button>
        </div>
        <div class="drawer__body">${body}</div>
        ${footer ? `<div class="drawer__foot">${footer}</div>` : ""}
      </aside>
    </div>`;
  const close = () => {
    root.innerHTML = "";
    if (escapeHandler) document.removeEventListener("keydown", escapeHandler);
    escapeHandler = null;
  };
  escapeHandler = (e) => {
    if (e.key === "Escape") close();
  };
  document.addEventListener("keydown", escapeHandler);
  root.querySelector("[data-close]").addEventListener("click", close);
  root.querySelector("[data-backdrop]").addEventListener("mousedown", (e) => {
    if (e.target === e.currentTarget) close();
  });
  const drawer = root.querySelector(".drawer");
  onMount?.(drawer, close);
  return { root, drawer, close };
}

export function formValues(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    out[el.name] = el.type === "checkbox" ? el.checked : el.value;
  }
  return out;
}

export function sparkline(values = [], { width = 132, height = 34, color = "var(--brand-green)" } = {}) {
  const nums = values.length ? values.map(Number) : [0, 0];
  const max = Math.max(...nums, 1);
  const min = Math.min(...nums, 0);
  const span = Math.max(1, max - min);
  const stepX = width / Math.max(1, nums.length - 1);
  const pts = nums.map((v, i) => [i * stepX, height - 3 - ((v - min) / span) * (height - 6)]);
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L${width},${height} L0,${height} Z`;
  const gid = "sg" + Math.random().toString(36).slice(2, 7);
  return `<svg class="stat__spark" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${color}" stop-opacity=".28"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/>
    </linearGradient></defs>
    <path d="${area}" fill="url(#${gid})"/>
    <path d="${line}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
  </svg>`;
}

export function barChart(values = [], { height = 112, highlight = "var(--brand-green)", base = "var(--line-strong)" } = {}) {
  const nums = values.length ? values.map(Number) : [0];
  const max = Math.max(...nums, 1);
  const gap = 3;
  const barW = Math.max(3, 700 / nums.length - gap);
  return `<div style="width:100%;overflow-x:auto"><svg width="100%" height="${height}" viewBox="0 0 ${nums.length * (barW + gap)} ${height}" preserveAspectRatio="none" aria-hidden="true">
    ${nums
      .map((v, i) => {
        const h = Math.max(2, (v / max) * (height - 6));
        const last = i === nums.length - 1;
        return `<rect x="${i * (barW + gap)}" y="${height - h}" width="${barW}" height="${h}" rx="2" fill="${last ? highlight : base}"></rect>`;
      })
      .join("")}
  </svg></div>`;
}

export function playerCell(player) {
  return `<div class="cell-player">
    <div class="pfp${player.vip ? " pfp--vip" : ""}">${esc(initials(player.gamertag))}</div>
    <div class="cell-player__text"><strong>${esc(player.gamertag)}</strong><span>${esc(player.platform)} · ${esc(player.team)}</span></div>
  </div>`;
}
