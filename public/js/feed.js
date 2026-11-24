// Shared live-console feed types, category colours and persisted filters.

import { clock, esc } from "./ui.js";

export const FEED_TYPES = [
  { id: "chat", label: "Chat" },
  { id: "kill", label: "Kill" },
  { id: "event", label: "Event" },
  { id: "join", label: "Join" },
  { id: "leave", label: "Leave" },
  { id: "server", label: "Server" },
  { id: "zone", label: "Zone" },
  { id: "save", label: "Save" },
  { id: "other", label: "Other" },
];

const FEED_IDS = new Set(FEED_TYPES.map((type) => type.id));
const STORAGE_KEY = "koba.feed.filters.v1";

const allOn = () => Object.fromEntries(FEED_TYPES.map((type) => [type.id, true]));

/** Load the saved type switches. Anything unavailable or malformed falls back to on. */
export function loadFeedFilters() {
  const filters = allOn();
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
    for (const type of FEED_TYPES) if (saved?.[type.id] === false) filters[type.id] = false;
  } catch {
    // Private mode/storage policy: show every type.
  }
  return filters;
}

export function saveFeedFilters(filters) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Private mode/storage policy: filters still work for this page.
  }
}

let filters = loadFeedFilters();

/** Best-effort classification for a Rust console line, matching the sample GUI. */
export function feedCategory(line) {
  if (!line) return "other";
  if (typeof line.cat === "string" && FEED_IDS.has(line.cat)) return line.cat;
  if (line.kind === "command" || line.kind === "result" || String(line.level).toLowerCase() === "cmd") return "command";
  const text = String(line.text ?? "");
  if (/\bzone\b|\bORP\b|\bSRP\b/i.test(text)) return "zone";
  if (/^\s*saved?\b.*\bents\b|saving (complete|world|\.\.\.)|world saved|\bautosave\b|\bsave (complete|finished)\b/i.test(text)) return "save";
  if (/\bkilled\b|\bwas killed by\b|\bsuicide\b|\[kill\]|\bwas (shot|headshot|executed)\b/i.test(text)) return "kill";
  if (/^\s*\[event\]|\bair ?drop\b|\bcargo ?ship\b|\bpatrol ?heli|\bchinook\b|\bbradley\b|\boil ?rig\b|\bsupply (drop|signal)\b|\bcrate (spawned|unlocked)\b|\bevent (started|ended|spawned)\b/i.test(text)) return "event";
  if (/\bdisconnect(ed|ing)\b|\bleft the game\b|\bhas left\b|\bwas kicked\b|\bkicked\b|\bconnection (lost|closed)\b/i.test(text)) return "leave";
  if (/\bjoined\b|\bconnected\b.*\[(windows|linux|xbox|ps4|ps5|steam)/i.test(text) || /\bhas (entered|joined)\b/i.test(text)) return "join";
  if (/^\[?(chat|say|whisper)\]?\b|\b(chat|says?|whispered)\b|^\s*[A-Za-z0-9_]{1,24}:\s/i.test(text)) return "chat";
  if (/^\s*\[(server|rcon|oxide|carbon|umod|steam|network|fps)\b|\bserver (started|running|shutting|restart|is)\b|\bfps\b|\bplugin\b|\bsteam\b|\bnetwork(ing)?\b|\bworld (size|seed)\b|\bhostname\b|\bmax ?players\b/i.test(text)) return "server";
  return "other";
}

export function lineVisible(line) {
  const category = feedCategory(line);
  return category === "command" || filters[category] !== false;
}

export function visibleConsoleLines(lines) {
  return lines.filter(lineVisible);
}

function catLabel(category) {
  if (category === "command") return "CMD";
  return (FEED_TYPES.find((type) => type.id === category)?.label ?? "Other").toUpperCase();
}

export function consoleLinesMarkup(lines) {
  return `${lines
    .map((line) => {
      const category = feedCategory(line);
      return `<div class="console-line console-line--${category}" data-feed-cat="${category}">
        <time>${clock(line.ts)}</time>
        <span class="lvl lvl--${esc(line.level)}">${esc(String(line.level).toUpperCase())}</span>
        <span class="feed-cat feed-cat--${category}">${catLabel(category)}</span>
        <span>${esc(line.text)}</span>
      </div>`;
    })
    .join("")}<div class="console-empty" data-feed-empty hidden>No messages match these filters.</div>`;
}

/** The clickable category row, with per-type counts from the current buffer. */
export function feedFilterMarkup(lines) {
  const counts = Object.fromEntries(FEED_TYPES.map((type) => [type.id, 0]));
  for (const line of lines) {
    const category = feedCategory(line);
    if (category !== "command" && counts[category] != null) counts[category] += 1;
  }
  const anyOff = FEED_TYPES.some((type) => !filters[type.id]);
  return `<div class="feed-filters" data-feed-filters role="group" aria-label="Show console types">
    ${FEED_TYPES.map(
      (type) => `<button class="feed-chip feed-chip--${type.id}${filters[type.id] ? "" : " is-off"}" type="button" data-feed-toggle="${type.id}" aria-pressed="${filters[type.id]}" title="Show or hide ${type.label.toLowerCase()} messages">
        ${type.label}${counts[type.id] ? `<b>${counts[type.id]}</b>` : ""}
      </button>`,
    ).join("")}
    <button class="feed-chip feed-chip--all" type="button" data-feed-reset ${anyOff ? "" : "hidden"}>Show all</button>
  </div>`;
}

function applyFeedFilters(root) {
  const anyOff = FEED_TYPES.some((type) => !filters[type.id]);
  root.querySelectorAll("[data-feed-toggle]").forEach((button) => {
    const on = filters[button.dataset.feedToggle] !== false;
    button.classList.toggle("is-off", !on);
    button.setAttribute("aria-pressed", String(on));
  });
  root.querySelectorAll("[data-feed-reset]").forEach((button) => {
    button.hidden = !anyOff;
  });
  root.querySelectorAll("[data-feed-cat]").forEach((line) => {
    line.hidden = line.dataset.feedCat !== "command" && !filters[line.dataset.feedCat];
  });
  const visible = [...root.querySelectorAll("[data-feed-cat]")].filter((line) => !line.hidden).length;
  root.querySelectorAll("[data-feed-visible]").forEach((node) => {
    node.textContent = String(visible);
  });
  root.querySelectorAll("[data-feed-empty]").forEach((node) => {
    node.hidden = visible !== 0;
  });
}

/** Bind the chips once after a view renders. Toggling is local, so the console does not re-render. */
export function bindFeedFilters(root) {
  root.querySelectorAll("[data-feed-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const type = button.dataset.feedToggle;
      if (!FEED_IDS.has(type)) return;
      filters[type] = !filters[type];
      saveFeedFilters(filters);
      applyFeedFilters(root);
    });
  });
  root.querySelectorAll("[data-feed-reset]").forEach((button) => {
    button.addEventListener("click", () => {
      filters = allOn();
      saveFeedFilters(filters);
      applyFeedFilters(root);
    });
  });
  applyFeedFilters(root);
}
