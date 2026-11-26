import { esc, fmt, icon, timeAgo, toast, formValues } from "../ui.js";
import { botStatus } from "../api.js";

export const title = "KOBAbot";
export const subtitle = "Economy, community, RCON and Discord alerts — managed from one dashboard";

const MODULES = [
  ["reactionRoles", "Reaction roles", "Multiple roles per message, custom emoji"],
  ["linkedRoles", "Linked roles", "Synced to auth level or economy milestones"],
  ["welcome", "Welcome & goodbye", "Custom embeds and channel targeting"],
  ["automod", "Auto-moderation", "Word filter, spam guard, penalties"],
  ["giveaways", "Giveaways", "Timed draws with reroll"],
  ["polls", "Polls", "Post polls straight from the dashboard"],
  ["tempVoice", "Temp voice", "Self-deleting player voice rooms"],
  ["tickets", "Tickets", "Support threads with staff assignment"],
  ["afk", "AFK system", "Auto-role and status"],
  ["killfeed", "Kill feed", "Live PvP announcements"],
  ["alerts", "Server alerts", "Raids, intruders, vending, upkeep"],
  ["broadcasts", "Scheduled broadcasts", "Recurring Discord + in-game messages"],
  ["statChannels", "Stat channels", "Live player count + server status"],
];

const COMMANDS = [
  ["/server", "Server status, wipe countdown and player count", "everyone"],
  ["/players", "Who is online right now, with auth level", "everyone"],
  ["/stats <gamertag>", "Kills, deaths, K/D, coins, XP, playtime", "everyone"],
  ["/leaderboard [stat]", "Top 10 by kills, coins, XP or bank", "everyone"],
  ["/killfeed", "Last 5 PvP kills", "everyone"],
  ["/bounty <gamertag> <coins>", "Place a coin bounty from Discord", "everyone"],
  ["/kit <gamertag> <kit>", "Grant a kit to a player", "moderator"],
  ["/give <gamertag> <coins>", "Adjust a player's coin balance", "moderator"],
  ["/event <start|stop> <name>", "Run an automated event", "moderator"],
  ["/say <message>", "Broadcast to the game server", "owner"],
  ["/link", "Link a console account to a Discord profile", "everyone"],
  ["/battlepass", "Progress, tiers and battle-pass rewards", "everyone"],
  ["/team", "Create or manage a Rust Console clan", "everyone"],
  ["/shop", "Browse live shop stock and prices", "everyone"],
];

export function render(state) {
  const d = state.discord;
  const online = state.derived.botOnline;
  const enabled = Object.values(d.toggles).filter(Boolean).length;

  return `
  <section class="card ${online ? "card--accent" : ""}">
    <div class="row row--between row--wrap" style="gap:10px">
      <div class="row row--wrap" style="gap:8px;min-width:0">
        <span style="display:grid;place-items:center;width:18px;height:18px;color:var(--accent-2)">${icon("discord")}</span>
        <h3 style="margin:0;font-size:14px">KOBAbot</h3>
        <span class="tag ${online ? "tag--green" : "tag--red"}" id="bot-state">${online ? "CONNECTED" : "OFFLINE"}</span>
        <span class="hint" id="bot-detail">${
          online
            ? `${timeAgo(state.bot.lastSeen)} · <span class="mono">${esc(state.bot.tag)}</span>`
            : "start the process below to go live"
        }</span>
      </div>
      <div class="row row--wrap">
        <button class="btn btn--sm btn--ghost" id="test-kill">Push test kill</button>
        <button class="btn btn--sm btn--primary" id="invite">Invite KOBAbot ${icon("external")}</button>
      </div>
    </div>
    <div class="row row--wrap" style="margin-top:10px;gap:6px">
      <span class="tag tag--mono">guild ${esc(d.guildId)}</span>
      <span class="tag">${enabled}/${Object.keys(d.toggles).length} modules</span>
      <span class="tag">${COMMANDS.length} commands</span>
      <span class="tag">role gating ${d.roleGated ? "on" : "off"}</span>
    </div>
  </section>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head"><div><h3>Commands</h3><p>KOBAbot works against this dashboard's API — no duplicate setup</p></div><span class="tag tag--mono">prefix-free</span></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Command</th><th>What it does</th><th class="right">Who</th></tr></thead>
          <tbody>
            ${COMMANDS.map(
              ([cmd, desc, who]) => `<tr>
                <td class="mono tiny" style="white-space:nowrap;color:var(--accent-text-soft)">${esc(cmd)}</td>
                <td class="dim">${esc(desc)}</td>
                <td class="right"><span class="tag ${who === "everyone" ? "" : who === "owner" ? "tag--accent-text" : "tag--blue"}">${esc(who)}</span></td>
              </tr>`,
            ).join("")}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Channels</h3><p>Where KOBAbot posts</p></div></div>
      <form id="channels-form" class="stack">
        ${[
          ["killfeed", "Kill feed channel"],
          ["alerts", "Server alerts"],
          ["welcome", "Welcome messages"],
          ["modlog", "Moderation log"],
        ]
          .map(
            ([key, label]) => `<div class="field"><label>${label}</label><input type="text" name="${key}" value="${esc(d.channels[key] ?? "")}"></div>`,
          )
          .join("")}
        <button class="btn btn--sm btn--primary" type="submit">Save channels</button>
      </form>
      <p class="hint" style="margin-top:10px">These belong to the dashboard demo. Set the real KOBAbot channels with <span class="mono">/setup</span> in Discord.</p>
    </section>
  </div>

  <div class="grid split-1-2">
    <section class="card">
      <div class="card-head"><div><h3>Run KOBAbot</h3><p>Runs on your server, next to this dashboard</p></div></div>
      <div class="stack">
        <div class="code">cp .env.example .env   # in the KOBAbot folder
npm install</div>
        <div class="code">DISCORD_TOKEN=your-bot-token
DISCORD_CLIENT_ID=application-id
OFFICIAL_GUILD_ID=server-id
DEVELOPER_IDS=your-user-id
BRIDGE_SECRET=same-value-as-dashboard</div>
        <div class="code">npm run migrate
npm run deploy     # register slash commands
npm start</div>
        <p class="hint">Create the application at discord.com/developers → Bot → Reset Token, and turn on the <strong>Server Members</strong> and <strong>Message Content</strong> intents there.</p>
        <div class="note">${icon("bolt")} <span>This page flips to <strong>CONNECTED</strong> once KOBAbot runs with the same <span class="mono">BRIDGE_SECRET</span> as the dashboard.</span></div>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Community modules</h3><p>Toggle independently — no extra bot needed</p></div><span class="tag">${enabled} on</span></div>
      <div class="grid cols-2" style="gap:0 22px">
        ${MODULES.map(
          ([key, label, desc]) => `<div class="toggle-row">
            <div class="toggle-row__text"><strong style="font-size:12px">${esc(label)}</strong><span>${esc(desc)}</span></div>
            <label class="switch"><input type="checkbox" data-module="${key}" ${d.toggles[key] ? "checked" : ""} aria-label="${esc(label)}"><span></span></label>
          </div>`,
        ).join("")}
      </div>
    </section>
  </div>
  <div class="row row--wrap" style="gap:8px">
    <a class="btn btn--sm btn--ghost" href="/coc">KOBAbot Code of Conduct</a>
    <a class="btn btn--sm btn--ghost" href="/skins">Skin Directory</a>
    <a class="btn btn--sm btn--ghost" href="/kit-builder">Kit Builder</a>
  </div>`;
}

export function mount(root, ctx) {
  const state = ctx.state;

  root.querySelectorAll("[data-module]").forEach((input) =>
    input.addEventListener("change", () =>
      ctx.action("discordConfig", { patch: { toggles: { [input.dataset.module]: input.checked } } }),
    ),
  );

  root.querySelector("#channels-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const channels = formValues(e.target);
    ctx.action("discordConfig", { patch: { channels } });
  });

  // The real KOBAbot reports through the bridge; the heartbeat only covers the demo bot.
  if (ctx.session?.role === "owner") {
    botStatus().then((status) => {
      const tag = root.querySelector("#bot-state");
      if (!tag || !status.health?.discordReady) return;
      tag.className = "tag tag--green";
      tag.textContent = "CONNECTED";
      const detail = root.querySelector("#bot-detail");
      if (detail) detail.textContent = `${status.health.botTag} · ${status.health.guilds} server${status.health.guilds === 1 ? "" : "s"}`;
    }).catch(() => null);
  }

  root.querySelector("#test-kill")?.addEventListener("click", () => ctx.action("killfeedTest"));

  root.querySelector("#invite")?.addEventListener("click", () => {
    const id = (state.derived.discordClientId || state.discord.clientId || "").trim();
    if (!/^\d{17,20}$/.test(id)) {
      toast("Set DISCORD_CLIENT_ID in the dashboard .env and restart it.", "error");
      return;
    }
    window.open(
      `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(id)}&permissions=8&integration_type=0&scope=bot+applications.commands`,
      "_blank",
      "noopener",
    );
  });
}
