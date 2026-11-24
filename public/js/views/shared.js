// Shared view fragments: feature toggles, player pickers, manage modal.

import { esc, fmt, icon, initials, minutes, timeAgo, formValues, openModal, confirmDialog } from "../ui.js";

export function featureToggle({ key, label, desc, on }) {
  return `<div class="toggle-row">
    <div class="toggle-row__text">
      <strong>${esc(label)}</strong>
      ${desc ? `<span>${esc(desc)}</span>` : ""}
    </div>
    <label class="switch">
      <input type="checkbox" data-feature="${esc(key)}" ${on ? "checked" : ""} aria-label="${esc(label)}">
      <span></span>
    </label>
  </div>`;
}

export function bindFeatureToggles(root, ctx) {
  root.querySelectorAll("[data-feature]").forEach((input) => {
    input.addEventListener("change", (e) => {
      ctx.action("toggle", { key: e.target.dataset.feature, value: e.target.checked });
    });
  });
}

export function playerOptions(players, selected = "") {
  return players
    .map((p) => `<option value="${p.id}" ${p.id === selected ? "selected" : ""}>${esc(p.gamertag)}${p.vip ? " · VIP" : ""}${p.online ? " · online" : ""}</option>`)
    .join("");
}

export function playerSelect(name, players, selected = "") {
  return `<select name="${name}">${playerOptions(players, selected)}</select>`;
}

export function featureName(key) {
  return (
    {
      economy: "Economy",
      store: "Store",
      battlepass: "Battle Pass",
      orp: "Offline Raid Protection",
      srp: "Schedule Raid Protection",
      events: "Automated Events",
      teleportsHome: "Home teleport",
      teleportsTeam: "Team teleport",
      dialARide: "Dial-a-Ride",
      portals: "Portal system",
      bounties: "Bounties",
      prison: "Prison",
      minigames: "Minigames",
      killfeed: "Kill feed",
      alerts: "Server alerts",
      customZones: "Custom zones",
      nodeSigns: "Node signs",
      emoteBinds: "Emote binds",
    }[key] ?? key
  );
}

// Full player management dialog — used from the players table.
export function managePlayerModal(ctx, player) {
  const kd = (player.kills / Math.max(1, player.deaths)).toFixed(2);
  const state = ctx.state;

  const dialog = openModal({
    title: player.gamertag,
    subtitle: `${esc(player.platform)} · ${esc(player.team)} · ${player.online ? '<span style="color:var(--green)">online</span>' : "offline"}`,
    wide: true,
    body: `
      <div class="row row--wrap">
        ${player.vip ? '<span class="tag tag--amber">VIP</span>' : ""}
        ${player.banned ? '<span class="tag tag--red">Banned</span>' : ""}
        ${player.muted ? '<span class="tag tag--amber">Muted</span>' : ""}
        ${player.prisonUntil > Date.now() ? '<span class="tag tag--red">In prison</span>' : ""}
        <span class="tag">auth ${player.auth} · ${["player", "moderator", "owner"][player.auth] ?? "player"}</span>
        <span class="tag tag--mono">${esc(player.position)}</span>
      </div>
      <div class="grid cols-2">
        <dl class="kv">
          <dt>Kills</dt><dd>${fmt(player.kills)}</dd>
          <dt>Deaths</dt><dd>${fmt(player.deaths)}</dd>
          <dt>K/D</dt><dd>${kd}</dd>
          <dt>Scientist kills</dt><dd>${fmt(player.scientistKills)}</dd>
          <dt>Playtime</dt><dd>${minutes(player.playtime)}</dd>
        </dl>
        <dl class="kv">
          <dt>Coins</dt><dd>${fmt(player.coins)}</dd>
          <dt>Bank</dt><dd>${fmt(player.bank)}</dd>
          <dt>XP</dt><dd>${fmt(player.xp)}</dd>
          <dt>Last seen</dt><dd>${timeAgo(player.lastSeen)}</dd>
          <dt>Discord</dt><dd>${player.vip ? "linked · VIP role" : "not linked"}</dd>
        </dl>
      </div>
      <div class="divider"></div>
      <div class="grid cols-2">
        <form class="stack" data-form="coins">
          <div class="field"><label>Coins adjustment</label>
            <input type="number" name="amount" value="1000" step="50" required>
          </div>
          <div class="row">
            <button class="btn btn--sm btn--primary" type="submit">Apply coins</button>
            <button class="btn btn--sm btn--ghost" type="button" data-award="-1">Remove 1,000</button>
          </div>
        </form>
        <form class="stack" data-form="kit">
          <div class="field"><label>Grant kit</label>
            <select name="kitId">${state.kits.map((k) => `<option value="${k.id}">${esc(k.name)} · ${k.items.length} items</option>`).join("")}</select>
          </div>
          <button class="btn btn--sm" type="submit">Grant kit</button>
        </form>
      </div>
      <form class="grid cols-2" data-form="bounty">
        <div class="field"><label>Place bounty (coins)</label><input type="number" name="amount" value="1000" step="100" min="100"></div>
        <div class="field"><label>&nbsp;</label><button class="btn btn--sm" type="submit">Place bounty</button></div>
      </form>
      <div class="divider"></div>
      <div class="row row--wrap">
        <button class="btn btn--sm" data-simple="kick" ${player.online ? "" : "disabled"}>Kick</button>
        <button class="btn btn--sm" data-simple="mute">${player.muted ? "Unmute" : "Mute"}</button>
        <button class="btn btn--sm" data-simple="prison">Send to prison</button>
        <button class="btn btn--sm" data-simple="release" ${player.prisonUntil ? "" : "disabled"}>Release</button>
        <span class="spacer"></span>
        <button class="btn btn--sm btn--ghost" data-auth="2">Owner</button>
        <button class="btn btn--sm btn--ghost" data-auth="1">Mod</button>
        <button class="btn btn--sm btn--ghost" data-auth="0">Player</button>
        ${
          player.banned
            ? '<button class="btn btn--sm btn--ghost" data-simple="unban">Unban</button>'
            : '<button class="btn btn--sm btn--danger" data-simple="ban">Ban</button>'
        }
      </div>`,
    onMount(modal, close) {
      const run = async (type, payload) => {
        const res = await ctx.action(type, { playerId: player.id, ...payload });
        if (res?.ok) close();
      };

      modal.querySelector('[data-form="coins"]').addEventListener("submit", (e) => {
        e.preventDefault();
        const { amount } = formValues(e.target);
        run("giveCoins", { amount: Number(amount) });
      });
      modal.querySelector("[data-award]").addEventListener("click", () => run("giveCoins", { amount: -1000 }));
      modal.querySelector('[data-form="kit"]').addEventListener("submit", (e) => {
        e.preventDefault();
        run("giveKit", { kitId: formValues(e.target).kitId });
      });
      modal.querySelector('[data-form="bounty"]').addEventListener("submit", (e) => {
        e.preventDefault();
        run("bounty", { amount: Number(formValues(e.target).amount), placedBy: "Admin" });
      });
      modal.querySelectorAll("[data-simple]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const act = btn.dataset.simple;
          if (act === "ban") {
            confirmDialog({ title: `Ban ${player.gamertag}?`, message: "They will be removed from the server immediately.", confirmLabel: "Ban player", danger: true }).then(
              (yes) => yes && run("ban", { reason: "banned from dashboard" }),
            );
            return;
          }
          if (act === "prison") return run("imprison", { minutes: 30 });
          run(act);
        }),
      );
      modal.querySelectorAll("[data-auth]").forEach((btn) =>
        btn.addEventListener("click", () => run("auth", { level: Number(btn.dataset.auth) })),
      );
    },
  });
  return dialog;
}

export function playerCellSmall(player) {
  return `<div class="cell-player">
    <div class="pfp${player.vip ? " pfp--vip" : ""}">${esc(initials(player.gamertag))}</div>
    <div class="cell-player__text"><strong>${esc(player.gamertag)}</strong><span>${esc(player.platform)}</span></div>
  </div>`;
}

export function empty(message) {
  return `<div class="empty">${icon("search")}<div style="margin-top:6px">${esc(message)}</div></div>`;
}
