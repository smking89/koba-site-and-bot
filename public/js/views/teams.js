import { esc, fmt, icon, minutes, toast } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

export const title = "Teams";
export function subtitle() {
  return "Clan rosters, online members, combined PvP totals and the server rank ladder";
}

export function render(state, ctx) {
  const players = state.leaderboard ?? state.players ?? [];
  const teams = new Map();
  for (const player of players) {
    const name = player.team || "Solo";
    const team = teams.get(name) ?? { name, members: [], online: 0, kills: 0, deaths: 0, coins: 0, playtime: 0 };
    team.members.push(player);
    team.online += player.online ? 1 : 0;
    team.kills += Number(player.kills) || 0;
    team.deaths += Number(player.deaths) || 0;
    team.coins += Number(player.coins) || 0;
    team.playtime += Number(player.playtime) || 0;
    teams.set(name, team);
  }
  const list = [...teams.values()].sort((a, b) => b.kills - a.kills || b.members.length - a.members.length);

  return `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("team")} Teams</div><div class="stat__value">${list.length}</div><div class="stat__foot">${list.filter((team) => team.online).length} with players online</div></div>
    <div class="stat"><div class="stat__label">${icon("players")} Largest</div><div class="stat__value">${Math.max(0, ...list.map((team) => team.members.length))}</div><div class="stat__foot">${esc([...list].sort((a, b) => b.members.length - a.members.length)[0]?.name ?? "—")}</div></div>
    <div class="stat"><div class="stat__label">${icon("fire")} Top team</div><div class="stat__value" style="font-size:19px">${esc(list[0]?.name ?? "—")}</div><div class="stat__foot">${fmt(list[0]?.kills ?? 0)} combined kills</div></div>
    <div class="stat"><div class="stat__label">${icon("coins")} Team economy</div><div class="stat__value">${fmt(list.reduce((total, team) => total + team.coins, 0))}</div><div class="stat__foot">coins across all rosters</div></div>
  </div>

  <div class="grid cols-2">
    ${list.map((team) => `<section class="card">
      <div class="card-head">
        <div><h3>${esc(team.name)}</h3><p>${team.members.length} members · ${team.online} online · ${minutes(team.playtime)} combined playtime</p></div>
        <span class="tag ${team.online ? "tag--green" : ""}">${team.online ? "ONLINE" : "OFFLINE"}</span>
      </div>
      <div class="grid cols-3" style="margin-bottom:10px">
        <div><span class="stat__label">Kills</span><strong class="mono">${fmt(team.kills)}</strong></div>
        <div><span class="stat__label">Deaths</span><strong class="mono">${fmt(team.deaths)}</strong></div>
        <div><span class="stat__label">K/D</span><strong class="mono">${(team.kills / Math.max(1, team.deaths)).toFixed(2)}</strong></div>
      </div>
      <div class="stack" style="gap:5px">
        ${team.members.sort((a, b) => b.kills - a.kills).map((member) => `<div class="row row--between" style="padding:5px 0;border-top:1px solid var(--line-soft)">
          <div class="cell-player" style="gap:8px"><div class="pfp${member.vip ? " pfp--vip" : ""}" style="width:24px;height:24px;font-size:9px">${esc(member.gamertag.slice(0, 2).toUpperCase())}</div><div class="cell-player__text"><strong style="font-size:12px">${esc(member.gamertag)}</strong><span>${esc(member.platform)} · ${member.online ? "online" : "offline"}</span></div></div>
          <span class="mono tiny dim">${fmt(member.kills)} kills</span>
        </div>`).join("")}
      </div>
    </section>`).join("")}
  </div>

  ${ctx?.session?.role === "owner" ? `<section class="card" data-rank-studio>
    <div class="card-head"><div><h3>Clan rank studio</h3><p>25 ranks · 5 permission tiers · six built-in badge packs</p></div><span class="tag">KOBAbot</span></div>
    <div class="hint">Loading the server ladder…</div>
  </section>` : ""}`;
}

export function mount(root, ctx) {
  const studio = root.querySelector("[data-rank-studio]");
  if (!studio) return;
  const guild = ctx?.session?.guildId;
  if (!guild) {
    studio.innerHTML = `<p class="hint">Connect your Discord server on the Business dashboard to edit its clan ranks.</p>`;
    return;
  }
  loadRankStudio(studio, guild, ctx);
}

async function loadRankStudio(studio, guild, ctx) {
  const res = await bridgeGet(`guilds/${encodeURIComponent(guild)}/clan-ranks`);
  if (!res.ok || !res.ranks) {
    studio.innerHTML = `<p class="hint">${esc(res.error || "The KOBAbot bridge did not return a clan rank ladder.")}</p>`;
    return;
  }
  const data = res;
  studio.innerHTML = rankStudioMarkup(data);
  bindRankStudio(studio, guild, ctx, data);
}

function tierFields(data, tier) {
  const permissions = data.permissions.filter((permission) => permission.tier === tier.tier);
  return `<div class="stack" style="gap:6px">
    <div class="row row--between"><strong style="font-size:12px">Tier ${tier.tier} · ${esc(tier.name)}</strong><span class="hint">${tier.min}-${tier.max}</span></div>
    <p class="hint" style="margin:0">${esc(tier.visual)}</p>
    ${permissions
      .map(
        (permission) => `<label class="row" style="gap:7px;align-items:flex-start;cursor:pointer">
          <input type="checkbox" data-tier="${tier.tier}" data-permission="${esc(permission.key)}" ${
            (data.ranks.find((rank) => rank.tier === tier.tier)?.permissions ?? []).includes(permission.key) ? "checked" : ""
          } style="margin-top:2px">
          <span><strong style="font-size:11.5px">${esc(permission.label)}</strong><span class="hint" style="display:block">${esc(permission.description)}</span></span>
        </label>`,
      )
      .join("")}
  </div>`;
}

function rankRows(data, tier) {
  return data.ranks
    .filter((rank) => rank.tier === tier.tier)
    .map((rank) => {
      const style = rank.style ?? 1;
      return `<div class="row row--wrap" data-rank-row data-position="${rank.position}" data-original-icon="${esc(rank.icon)}" data-original-label="${esc(rank.label)}" data-original-style="${style}" data-original-badge="${rank.badge ?? rank.position}" style="gap:7px;padding:6px 0;border-top:1px solid var(--line-soft)">
        <img src="${rank.iconUrl ?? `/assets/clan-ranks/style-${style}/${String(rank.badge ?? rank.position).padStart(2, "0")}.png`}" alt="" width="28" height="28" style="border-radius:6px" data-rank-preview>
        <span class="mono tiny dim" style="width:24px">#${rank.position}</span>
        <input data-rank-name value="${esc(rank.label)}" maxlength="24" style="flex:1 1 150px" aria-label="Rank ${rank.position} name">
        <select data-rank-style aria-label="Rank ${rank.position} badge style">
          ${[1, 2, 3, 4, 5, 6].map((value) => `<option value="${value}" ${value === style ? "selected" : ""}>Style ${value}</option>`).join("")}
        </select>
        <input type="number" data-rank-badge value="${rank.badge ?? rank.position}" min="1" max="25" style="width:62px" aria-label="Rank ${rank.position} badge number">
        <input type="file" accept="image/png,image/webp" data-rank-file data-dz="compact" data-dz-label="Badge" aria-label="Rank ${rank.position} badge picture">
      </div>`;
    })
    .join("");
}

function rankStudioMarkup(data) {
  const modes = [
    ["locked", "Locked template"],
    ["custom", "Clan custom — names + built-in icons"],
    ["full", "Full freedom — custom uploads"],
  ];
  return `
  <div class="grid split-2-1" style="align-items:start">
    <div class="stack">
      <div class="grid cols-2">
        <div class="field"><label>Rank mode</label><select data-rank-mode>${modes
          .map(([value, label]) => `<option value="${value}" ${data.mode === value ? "selected" : ""}>${label}</option>`)
          .join("")}</select><span class="hint">Locked: server-only ladder. Custom: clans rename and pick built-in badges. Full: uploads too.</span></div>
        <div class="field"><label>Server template</label><select data-rank-template>
          ${data.templates.map((template) => `<option value="${template.id}" ${String(data.template) === String(template.id) ? "selected" : ""}>${esc(template.name)} · ${esc(template.theme)}</option>`).join("")}
          <option value="custom" ${data.template === "custom" ? "selected" : ""}>Saved custom ladder</option>
        </select><span class="hint">Applying a template resets server rank names to that pack. Clan overrides are cleared.</span></div>
      </div>
      <div class="hint">${data.requireBadgeApproval ? "Custom badges need owner approval in Discord before they appear." : "Uploads appear immediately in Full Freedom."}</div>
      <label class="row" style="align-items:flex-start;gap:9px;margin-top:11px;cursor:pointer">
        <input type="checkbox" data-rank-role-sync ${data.syncDiscordRoles ? "checked" : ""} style="margin-top:2px">
        <span><strong style="font-size:11.5px">Discord role sync <span class="tag">Optional</span></strong><span class="hint" style="display:block">KOBAbot creates one role per clan rank and updates it on promotion or demotion. Needs Manage Roles. Turning this off leaves existing roles in place.</span><span class="hint" style="display:block" data-rank-sync-status></span></span>
      </label>
    </div>
    <div class="note"><span>${icon("bolt")}</span><span>Permissions are per tier. Turning one off removes it from every rank in that bracket; the rank immediately below the bracket inherits the tier and its permissions.</span></div>
  </div>

  <div class="grid cols-3" style="margin-top:14px">
    ${data.tiers.map((tier) => tierFields(data, tier)).join("")}
  </div>

  <div style="margin-top:16px">
    <div class="row row--between"><h3 style="margin:0;font-size:13px">25-rank ladder</h3><span class="hint">Style + badge chooses any of the 150 built-in icons.</span></div>
    ${data.tiers
      .map(
        (tier) => `<div style="margin-top:10px"><div class="row row--between"><strong style="font-size:12px">Tier ${tier.tier} · ${esc(tier.name)}</strong><span class="tag">${tier.min}-${tier.max}</span></div>${rankRows(data, tier)}</div>`,
      )
      .join("")}
  </div>

  <div class="row row--between" style="margin-top:14px">
    <span class="hint" data-rank-status>Changes save straight into KOBAbot.</span>
    <button class="btn btn--sm btn--primary" type="button" data-rank-save>Save rank ladder</button>
  </div>`;
}

function fileDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read that file."));
    reader.readAsDataURL(file);
  });
}

function bindRankStudio(studio, guild, ctx, data) {
  const updatePreview = (row) => {
    const style = Number(row.querySelector("[data-rank-style]")?.value) || 1;
    const badge = Math.min(25, Math.max(1, Number(row.querySelector("[data-rank-badge]")?.value) || 1));
    const preview = row.querySelector("[data-rank-preview]");
    if (preview) preview.src = `/assets/clan-ranks/style-${style}/${String(badge).padStart(2, "0")}.png`;
  };
  studio.querySelectorAll("[data-rank-row]").forEach((row) => {
    row.querySelector("[data-rank-style]")?.addEventListener("change", () => updatePreview(row));
    row.querySelector("[data-rank-badge]")?.addEventListener("input", () => updatePreview(row));
    row.querySelector("[data-rank-file]")?.addEventListener("change", () => {
      const file = row.querySelector("[data-rank-file]")?.files?.[0];
      if (!file) return;
      const preview = row.querySelector("[data-rank-preview]");
      if (preview) preview.src = URL.createObjectURL(file);
      row.dataset.hasUpload = "1";
    });
  });

  const syncToggle = studio.querySelector("[data-rank-role-sync]");
  const syncStatus = studio.querySelector("[data-rank-sync-status]");
  syncToggle?.addEventListener("change", async () => {
    const enabled = syncToggle.checked;
    syncToggle.disabled = true;
    syncStatus.textContent = enabled ? "Turning sync on…" : "Turning sync off…";
    const res = await bridgeSend(`guilds/${encodeURIComponent(guild)}/clan-ranks`, "PUT", {
      syncDiscordRoles: enabled,
      actor: ctx?.session?.name ?? "dashboard",
    });
    syncToggle.disabled = false;
    if (!res.ok) {
      syncToggle.checked = !enabled;
      syncStatus.textContent = res.error || "Could not change Discord role sync.";
      toast(res.error || "Discord role sync change failed.", "error");
      return;
    }
    syncStatus.textContent = enabled
      ? "On — clan rank changes now update Discord roles automatically."
      : "Off — clan ranks stay in KOBAbot and existing Discord roles are untouched.";
    toast(enabled ? "Discord role sync turned on." : "Discord role sync turned off.", "ok");
  });

  studio.querySelector("[data-rank-save]")?.addEventListener("click", async () => {
    const button = studio.querySelector("[data-rank-save]");
    const status = studio.querySelector("[data-rank-status]");
    const mode = studio.querySelector("[data-rank-mode]")?.value;
    const template = studio.querySelector("[data-rank-template]")?.value;
    const templateChanged = template !== "custom" && String(template) !== String(data.template);
    const permissions = [...studio.querySelectorAll("[data-permission]")].map((input) => ({
      tier: Number(input.dataset.tier),
      key: input.dataset.permission,
      enabled: input.checked,
    }));
    const ranks = [];
    if (!templateChanged) {
      for (const row of studio.querySelectorAll("[data-rank-row]")) {
        const position = Number(row.dataset.position);
        const label = row.querySelector("[data-rank-name]")?.value?.trim() || "";
        const file = row.querySelector("[data-rank-file]")?.files?.[0] ?? null;
        const style = Number(row.querySelector("[data-rank-style]")?.value) || 1;
        const badge = Math.min(25, Math.max(1, Number(row.querySelector("[data-rank-badge]")?.value) || position));
        const icon = `rank-${style}-${String(badge).padStart(2, "0")}`;
        const iconChanged = style !== Number(row.dataset.originalStyle) || badge !== Number(row.dataset.originalBadge);
        const changed = file || label !== row.dataset.originalLabel || iconChanged;
        if (!changed) continue;
        const entry = { position, label };
        if (file) {
          entry.dataUrl = await fileDataUrl(file);
        } else if (iconChanged) {
          entry.icon = icon;
        }
        ranks.push(entry);
      }
    }

    button.disabled = true;
    status.textContent = "Saving…";
    const body = {
      mode,
      permissions,
      ranks,
      syncDiscordRoles: Boolean(studio.querySelector("[data-rank-role-sync]")?.checked),
      actor: ctx?.session?.name ?? "dashboard",
    };
    if (templateChanged) body.template = Number(template);
    const res = await bridgeSend(`guilds/${encodeURIComponent(guild)}/clan-ranks`, "PUT", body);
    button.disabled = false;
    if (!res.ok) {
      status.textContent = res.error || "Save failed.";
      toast(res.error || "Rank ladder save failed.", "error");
      return;
    }
    toast("Clan rank ladder saved.", "ok");
    await loadRankStudio(studio, guild, ctx);
  });
}
