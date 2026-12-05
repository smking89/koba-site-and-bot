import { esc, icon, toast } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

export const title = "Killfeed Templates";
export const subtitle = "Helios + KOBA tokens, live preview and Discord-safe mentions";

const STORAGE_KEY = "koba-killfeed-templates-v2";
const LEGACY_STORAGE_KEY = "koba-killfeed-template-v1";

const TARGETS = [
  { key: "layout", field: "killfeed.layout", label: "Guild feed", hint: "Posted in this Discord's #killfeed" },
  { key: "regionalLayout", field: "killfeed.regionalLayout", label: "Regional feed", hint: "Posted in each player-region thread" },
  { key: "globalLayout", field: "killfeed.globalLayout", label: "Global feed", hint: "Posted to opted-in network servers" },
];

const DEFAULT_TEMPLATE = "[KOBA] {KillerPlayerName} eliminated {VictimPlayerName} with {Weapon} · {Distance}m · +{KillerKobaScore} KOBA";
const DEFAULTS = {
  layout: DEFAULT_TEMPLATE,
  regionalLayout: "**{KillerClanTag} {KillerPlayerName}** eliminated **{VictimPlayerName}** with **{Weapon}** · {Distance}m · Grid {Grid}",
  globalLayout: "**{server}** · **{KillerPlayerName}** eliminated **{VictimPlayerName}** with **{Weapon}** · {Distance}m",
};

const TOKEN_GROUPS = [
  {
    label: "Identity and match",
    open: true,
    tokens: [
      ["{KillerPlayerName}", "Killer gamertag", "Kraven"],
      ["{VictimPlayerName}", "Victim gamertag", "Mako"],
      ["{Weapon}", "Weapon used", "Bolt Action Rifle"],
      ["{Distance}", "Kill distance in metres", "142"],
      ["{Grid}", "Map grid reference", "H14"],
      ["{Server}", "Server label", "KOBA Main"],
      ["{server}", "Legacy server alias", "KOBA Main"],
    ],
  },
  {
    label: "Combat and progression",
    tokens: [
      ["{KillerKills}", "Killer total kills", "1,284"],
      ["{KillerDeaths}", "Killer total deaths", "611"],
      ["{KillerKD}", "Killer K/D", "2.10"],
      ["{KillerStreak}", "Killer current streak", "7"],
      ["{KillerBestStreak}", "Killer best streak", "19"],
      ["{KillerPvPKills}", "Killer PvP kills", "984"],
      ["{KillerPvEKills}", "Killer PvE kills", "312"],
      ["{KillerXP}", "Killer lifetime XP", "48,220"],
      ["{KillerLevel}", "Killer level", "42"],
      ["{KillerRank}", "Killer rank name", "Silver"],
      ["{KillerKobaScore}", "Killer KOBA Score", "1,840"],
      ["{KillerKobaRank}", "Killer leaderboard rank", "3"],
      ["{KillerBattlePassTier}", "Killer battle pass tier", "14"],
      ["{KillerBattlePassProgress}", "Killer battle pass progress", "620 / 1,000 XP"],
    ],
  },
  {
    label: "Clans, badges and currency",
    tokens: [
      ["{KillerClanTag}", "Killer clan tag", "[KOBA]"],
      ["{KillerClanName}", "Killer clan name", "KOBA Clan"],
      ["{KillerClanRank}", "Killer clan rank", "Officer"],
      ["{KillerAchievements}", "Killer earned badge names", "Sharpshooter, Century"],
      ["{KillerAchievementCount}", "Killer badge count", "4"],
      ["{Currency}", "Primary currency name", "coins"],
      ["{Currency:coins}", "Coin balance label", "coins"],
      ["{Currency:scrap}", "Scrap balance label", "scrap"],
      ["{Stolen}", "Resources stolen", "2,400 scrap"],
    ],
  },
  {
    label: "Victim and legacy Helios",
    tokens: [
      ["{VictimKills}", "Victim total kills", "890"],
      ["{VictimDeaths}", "Victim total deaths", "704"],
      ["{VictimKD}", "Victim K/D", "1.26"],
      ["{VictimPvPKills}", "Victim PvP kills", "702"],
      ["{VictimPvEKills}", "Victim PvE kills", "188"],
      ["{VictimClanTag}", "Victim clan tag", "[RIV]"],
      ["{VictimAchievements}", "Victim earned badge names", "Survivor"],
      ["{killer}", "Legacy killer alias", "Kraven"],
      ["{victim}", "Legacy victim alias", "Mako"],
      ["{weapon}", "Legacy weapon alias", "Bolt Action Rifle"],
      ["{distance}", "Legacy distance alias", "142"],
      ["{grid}", "Legacy grid alias", "H14"],
      ["{killer_clan}", "Legacy killer clan tag", "[KOBA]"],
      ["{victim_clan}", "Legacy victim clan tag", "[RIV]"],
      ["{region}", "Killer or victim region", "Europe"],
      ["{time}", "Discord timestamp", "12:40"],
    ],
  },
];

const SAMPLE = {
  KillerPlayerName: "Kraven",
  VictimPlayerName: "Mako",
  Weapon: "Bolt Action Rifle",
  Distance: "142",
  Grid: "H14",
  Server: "KOBA Main",
  server: "KOBA Main",
  KillerKills: "1,284",
  KillerDeaths: "611",
  KillerKD: "2.10",
  KillerStreak: "7",
  KillerBestStreak: "19",
  KillerPvPKills: "984",
  KillerPvEKills: "312",
  KillerXP: "48,220",
  KillerLevel: "42",
  KillerRank: "Silver",
  KillerKobaScore: "1,840",
  KillerKobaRank: "3",
  KillerBattlePassTier: "14",
  KillerBattlePassProgress: "620 / 1,000 XP",
  KillerClanTag: "[KOBA]",
  KillerClanName: "KOBA Clan",
  KillerClanRank: "Officer",
  KillerAchievements: "Sharpshooter, Century",
  KillerAchievementCount: "4",
  Currency: "coins",
  "Currency:coins": "coins",
  "Currency:scrap": "scrap",
  Stolen: "2,400 scrap",
  VictimKills: "890",
  VictimDeaths: "704",
  VictimKD: "1.26",
  VictimPvPKills: "702",
  VictimPvEKills: "188",
  VictimClanTag: "[RIV]",
  VictimAchievements: "Survivor",
  killer: "Kraven",
  victim: "Mako",
  weapon: "Bolt Action Rifle",
  distance: "142",
  grid: "H14",
  killer_clan: "[KOBA]",
  victim_clan: "[RIV]",
  region: "Europe",
  time: "12:40",
};

// Valid KOBAbot tokens that are too niche for the quick picker. They must not
// trigger an "unknown token" warning when typed manually.
const EXTRA_KNOWN_TOKENS = [
  "KillerCurrentStreak", "KillerWallet", "KillerRankIcon", "KillerRivalPoints", "KillerClanTagRaw",
  "KillerClanRankSlot", "KillerClanBadge", "KillerTeamTag", "KillerTeamName", "KillerAchievementIcons",
  "KillerLatestAchievement", "KillerBattlePassXP", "KillerBattlePassPremium", "KillerPvPDeaths",
  "KillerPvPKD", "KillerPvEDeaths", "KillerPvEKD",
  "VictimKills", "VictimDeaths", "VictimKD", "VictimStreak", "VictimCurrentStreak", "VictimBestStreak",
  "VictimWallet", "VictimXP", "VictimLevel", "VictimRank", "VictimRankIcon", "VictimRivalPoints",
  "VictimKobaScore", "VictimKobaRank", "VictimClanName", "VictimClanTag", "VictimClanTagRaw",
  "VictimClanRank", "VictimClanRankSlot", "VictimClanBadge", "VictimTeamTag", "VictimTeamName",
  "VictimAchievementCount", "VictimAchievements", "VictimLatestAchievement", "VictimAchievementIcons",
  "VictimBattlePassTier", "VictimBattlePassXP", "VictimBattlePassProgress", "VictimBattlePassPremium",
  "VictimPvPKills", "VictimPvPDeaths", "VictimPvPKD", "VictimPvEKills", "VictimPvEDeaths", "VictimPvEKD",
  "ServerName", "killer_id", "victim_id",
];

const KNOWN_TOKENS = new Set([
  ...TOKEN_GROUPS.flatMap((group) => group.tokens.map(([token]) => token.slice(1, -1))),
  ...EXTRA_KNOWN_TOKENS,
]);

function readTemplates() {
  const templates = { ...DEFAULTS };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      for (const target of TARGETS) {
        if (typeof saved?.[target.key] === "string" && saved[target.key].trim()) templates[target.key] = saved[target.key];
      }
      return templates;
    }
    const legacy = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacy?.trim()) templates.layout = legacy;
  } catch {
    /* A locked-down browser still gets the defaults. */
  }
  return templates;
}

function writeTemplates(templates) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}

function escapeMentions(text) {
  return text.replace(/@(everyone|here)/gi, (match, name) => `@\u200b${name}`);
}

function renderMarkdown(text) {
  return esc(text)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/\n/g, "<br>");
}

const RICH_TEXT_TAG = /<\/?(?:color|size|material|alpha|font|b|i|u)(?:\s*=\s*[^<>]*)?>/gi;

function preview(template) {
  return renderMarkdown(
    escapeMentions(
      String(template)
        .replace(RICH_TEXT_TAG, "")
        .replace(/\{([A-Za-z:-]+)\}/g, (match, key) => SAMPLE[key] ?? match),
    ),
  );
}

function validate(template) {
  const errors = [];
  const warnings = [];
  const text = String(template ?? "").trim();
  if (!text) errors.push("Add a message template before saving.");
  if (text.length > 2000) errors.push(`The template is ${text.length} characters; Discord messages are limited to 2,000.`);
  if ((text.match(/\{/g)?.length ?? 0) !== (text.match(/\}/g)?.length ?? 0) || /\{[^}]*$/.test(text)) {
    warnings.push("A placeholder brace is unclosed. It will be sent literally.");
  }
  const unknown = [...new Set([...text.matchAll(/\{([A-Za-z:-]+)\}/g)].map((match) => match[1]).filter((name) => !KNOWN_TOKENS.has(name) && !name.startsWith("Currency:")))];
  if (unknown.length) warnings.push(`Unknown token${unknown.length === 1 ? "" : "s"} will stay visible: ${unknown.map((name) => `{${name}}`).join(", ")}.`);
  if (/@everyone|@here/i.test(text)) warnings.push("Mentions are escaped automatically; remove @everyone or @here unless you really want them visible.");
  if (/<\/?(?:color|size|material|alpha|font|b|i|u)(?:\s*=\s*[^<>]*)?>/i.test(text)) {
    warnings.push("Game-chat colour tags such as <Color=red> are removed before posting; Discord cannot colour plain text.");
  }
  return { errors, warnings };
}

function tokenButton(token, hint) {
  return `<button type="button" class="token-chip" data-token="${esc(token)}" title="${esc(hint)}"><span class="mono">${esc(token)}</span><small>${esc(hint)}</small></button>`;
}

function tokenGroups() {
  return TOKEN_GROUPS.map(
    (group) => `<details class="killfeed-token-group"${group.open ? " open" : ""}>
      <summary>${esc(group.label)} <span>${group.tokens.length}</span></summary>
      <div class="token-list">${group.tokens.map(([token, hint]) => tokenButton(token, hint)).join("")}</div>
    </details>`,
  ).join("");
}

function tokenListText() {
  const seen = new Set();
  const lines = ["KOBA killfeed tokens"];
  for (const group of TOKEN_GROUPS) {
    const tokens = group.tokens.filter(([token]) => {
      if (seen.has(token)) return false;
      seen.add(token);
      return true;
    });
    if (!tokens.length) continue;
    lines.push("", group.label);
    for (const [token, hint] of tokens) lines.push(`${token} — ${hint}`);
  }
  const extras = EXTRA_KNOWN_TOKENS.filter((name) => !seen.has(`{${name}}`));
  if (extras.length) lines.push("", "Additional valid tokens", ...extras.map((name) => `{${name}}`));
  return lines.join("\n");
}

export function render() {
  const templates = readTemplates();
  return `
  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head">
        <div><h3>Killfeed template</h3><p>One message for every PvP kill. Helios placeholders and KOBA tokens can be mixed.</p></div>
        <span class="tag tag--red">Helios + KOBA</span>
      </div>

      <div class="killfeed-targets" data-targets>
        ${TARGETS.map((target, index) => `<button type="button" class="chip${index === 0 ? " is-on" : ""}" data-target="${target.key}" aria-pressed="${index === 0}">${esc(target.label)}</button>`).join("")}
      </div>
      <p class="hint" data-target-hint style="margin:6px 0 12px">${esc(TARGETS[0].hint)}</p>

      <div class="field">
        <label for="killfeed-template">Message template</label>
        <div class="killfeed-editor">
          <textarea id="killfeed-template" data-template rows="5" spellcheck="false">${esc(templates.layout)}</textarea>
          <div class="token-menu" data-token-menu hidden></div>
        </div>
        <span class="hint">Type <span class="mono">{</span> for tokens. Mentions are escaped automatically for Discord.</span>
      </div>

      <div class="note note--warn" data-template-warning hidden></div>

      <div class="row row--wrap" style="margin-top:12px">
        <button class="btn btn--primary btn--sm" type="button" data-save-template>${icon("check")} Save template</button>
        <button class="btn btn--ghost btn--sm" type="button" data-test-kill>${icon("bolt")} Send test kill</button>
        <button class="btn btn--ghost btn--sm" type="button" data-reset-template>Reset to default</button>
        <span class="hint" data-template-state>Local draft</span>
      </div>

      <div class="divider" style="margin:16px 0"></div>
      <div class="card-head" style="margin-bottom:6px"><div><h3 style="font-size:12px">Placeholders</h3><p>Push a token into the template, or type its name</p></div><button class="btn btn--xs btn--ghost" type="button" data-share-tokens>Share token list</button></div>
      <div class="killfeed-token-groups">${tokenGroups()}</div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Live preview</h3><p>Rendered with Kraven vs Mako</p></div><span class="tag tag--green"><span class="dot dot--green"></span> sample</span></div>
      <div class="killfeed-preview" data-preview>${preview(templates.layout)}</div>
      <dl class="kv" style="margin-top:14px">
        <dt>Mention escaping</dt><dd>Automatic</dd>
        <dt>Currency tokens</dt><dd><span class="mono">{Currency:slug}</span></dd>
        <dt>Unknown tokens</dt><dd>Stay visible</dd>
        <dt>Saved to</dt><dd data-save-target>This browser</dd>
      </dl>
      <p class="hint" style="margin-top:12px">With a Business account connected to KOBAbot, this editor saves the guild, regional and global layouts through the bot bridge. Without a bridge, drafts stay in this browser.</p>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  const textarea = root.querySelector("[data-template]");
  const menu = root.querySelector("[data-token-menu]");
  const previewBox = root.querySelector("[data-preview]");
  const state = root.querySelector("[data-template-state]");
  const warning = root.querySelector("[data-template-warning]");
  const saveTarget = root.querySelector("[data-save-target]");
  const targetHint = root.querySelector("[data-target-hint]");
  const saveButton = root.querySelector("[data-save-template]");
  const testButton = root.querySelector("[data-test-kill]");
  const shareButton = root.querySelector("[data-share-tokens]");
  if (!textarea || !menu || !previewBox) return;

  const templates = readTemplates();
  let active = TARGETS[0];
  let remoteAvailable = false;
  let remoteGuild = "";
  let dirty = false;
  const guild = String(ctx.session?.guildId ?? "");

  const allTokens = TOKEN_GROUPS.flatMap((group) => group.tokens);

  const remember = () => {
    templates[active.key] = textarea.value;
  };

  const paintWarnings = () => {
    const { errors, warnings } = validate(textarea.value);
    if (!warning) return;
    if (!errors.length && !warnings.length) {
      warning.hidden = true;
      warning.innerHTML = "";
      return;
    }
    warning.hidden = false;
    warning.innerHTML = `<strong>${errors.length ? "Fix before saving" : "Check before saving"}</strong>
      <ul class="hint" style="margin:5px 0 0;padding-left:16px">${[...errors, ...warnings].map((message) => `<li>${esc(message)}</li>`).join("")}</ul>`;
  };

  const paint = () => {
    previewBox.innerHTML = preview(textarea.value);
    paintWarnings();
  };

  const setTarget = (target) => {
    remember();
    active = target;
    textarea.value = templates[target.key] ?? DEFAULTS[target.key];
    root.querySelectorAll("[data-target]").forEach((button) => {
      const on = button.dataset.target === target.key;
      button.classList.toggle("is-on", on);
      button.setAttribute("aria-pressed", String(on));
    });
    if (targetHint) targetHint.textContent = target.hint;
    menu.hidden = true;
    paint();
  };

  const insert = (token) => {
    const start = textarea.selectionStart ?? textarea.value.length;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(textarea.selectionEnd ?? start);
    // Replace a partially typed token too: {Kill + a picker click should not
    // become {Kill{KillerPlayerName}.
    const open = before.lastIndexOf("{");
    const replaceStart = open >= 0 && !before.slice(open).includes("}") ? open : before.length;
    const tail = replaceStart < before.length && after.startsWith("}") ? after.slice(1) : after;
    const next = `${before.slice(0, replaceStart)}${token}${tail}`;
    textarea.value = next;
    textarea.focus();
    textarea.selectionStart = textarea.selectionEnd = replaceStart + token.length;
    menu.hidden = true;
    dirty = true;
    remember();
    paint();
  };

  const showMenu = () => {
    const pos = textarea.selectionStart ?? 0;
    const before = textarea.value.slice(0, pos);
    const open = before.lastIndexOf("{");
    if (open < 0 || before.slice(open).includes("}")) {
      menu.hidden = true;
      return;
    }
    const query = before.slice(open + 1).toLowerCase();
    const matches = allTokens.filter(([token]) => token.toLowerCase().includes(query));
    if (!matches.length) {
      menu.hidden = true;
      return;
    }
    menu.innerHTML = matches
      .slice(0, 30)
      .map(([token, hint]) => `<button type="button" data-token-choice="${esc(token)}"><span class="mono">${esc(token)}</span><small>${esc(hint)}</small></button>`)
      .join("");
    menu.hidden = false;
  };

  root.querySelectorAll("[data-target]").forEach((button) =>
    button.addEventListener("click", () => {
      const target = TARGETS.find((entry) => entry.key === button.dataset.target);
      if (target && target !== active) setTarget(target);
    }),
  );

  textarea.addEventListener("input", () => {
    dirty = true;
    remember();
    paint();
    showMenu();
  });
  textarea.addEventListener("keyup", showMenu);
  textarea.addEventListener("click", showMenu);
  textarea.addEventListener("blur", () => setTimeout(() => { menu.hidden = true; }, 140));

  root.querySelectorAll("[data-token]").forEach((button) => button.addEventListener("click", () => insert(button.dataset.token)));
  menu.addEventListener("mousedown", (event) => {
    const button = event.target.closest("[data-token-choice]");
    if (!button) return;
    event.preventDefault();
    insert(button.dataset.tokenChoice);
  });

  shareButton?.addEventListener("click", async () => {
    const text = tokenListText();
    try {
      if (navigator.share) {
        await navigator.share({ title: "KOBA killfeed tokens", text });
        toast("Token list shared.", "ok");
        return;
      }
      await navigator.clipboard.writeText(text);
      toast("Token list copied to the clipboard.", "ok");
    } catch {
      toast("Could not share or copy the token list.", "error");
    }
  });

  testButton?.addEventListener("click", async () => {
    if (!remoteAvailable || !remoteGuild) return toast("Connect KOBAbot and a killfeed channel first.", "error");
    const value = textarea.value.trim();
    const { errors } = validate(value);
    if (errors.length) {
      paintWarnings();
      return toast(errors[0], "error");
    }
    testButton.disabled = true;
    const result = await bridgeSend(`guilds/${encodeURIComponent(remoteGuild)}/killfeed/test`, "POST", {
      layout: value,
      actor: ctx.session?.name || "dashboard",
    });
    testButton.disabled = false;
    toast(result.ok ? result.message || "Test kill sent." : result.error || "Could not send the test kill.", result.ok ? "ok" : "error");
  });

  root.querySelector("[data-reset-template]")?.addEventListener("click", () => {
    textarea.value = DEFAULTS[active.key];
    dirty = true;
    remember();
    paint();
    menu.hidden = true;
  });

  saveButton?.addEventListener("click", async () => {
    const value = textarea.value.trim();
    const { errors } = validate(value);
    if (errors.length) {
      paintWarnings();
      toast(errors[0], "error");
      return;
    }
    remember();
    const stored = writeTemplates(templates);
    dirty = false;
    if (!stored) toast("Saved for this tab only; this browser blocked local storage.", "error");
    if (!remoteAvailable || !remoteGuild) {
      if (state) state.textContent = stored ? "Saved locally just now" : "Saved for this tab only";
      toast(stored ? "Killfeed template saved in this browser." : "Killfeed template saved for this tab only.", stored ? "ok" : "error");
      return;
    }

    saveButton.disabled = true;
    const result = await bridgeSend(`guilds/${encodeURIComponent(remoteGuild)}/config/killfeed`, "PUT", {
      values: { [active.field]: value },
      actor: ctx.session?.name || "dashboard",
    });
    saveButton.disabled = false;
    if (!result.ok) {
      if (state) state.textContent = "Saved locally · bot save failed";
      toast(`Saved locally. KOBAbot: ${result.error || "save failed"}`, "error");
      return;
    }
    if (state) state.textContent = stored ? "Saved to KOBAbot just now" : "Saved to KOBAbot · local copy blocked";
    toast(`${active.label} template saved to KOBAbot.`, "ok");
  });

  const loadRemote = async () => {
    if (!guild) {
      if (state) state.textContent = "Local draft · no Discord server connected";
      return;
    }
    const result = await bridgeGet(`guilds/${encodeURIComponent(guild)}/config`);
    if (!result.ok) {
      if (state) state.textContent = `Local draft · ${result.error || "KOBAbot unavailable"}`;
      if (saveTarget) saveTarget.textContent = "This browser";
      return;
    }
    const section = (result.sections ?? []).find((entry) => entry.id === "killfeed");
    if (!section) return;
    remoteAvailable = true;
    remoteGuild = guild;
    for (const target of TARGETS) {
      const field = section.fields?.find((entry) => entry.path === target.field);
      if (typeof field?.value === "string" && field.value.trim()) templates[target.key] = field.value;
    }
    if (saveTarget) saveTarget.textContent = `KOBAbot · ${guild}`;
    if (state) state.textContent = dirty ? "KOBAbot connected · local edits kept" : "Loaded from KOBAbot";
    if (!dirty) textarea.value = templates[active.key] ?? DEFAULTS[active.key];
    paint();
  };

  paint();
  loadRemote();
}
