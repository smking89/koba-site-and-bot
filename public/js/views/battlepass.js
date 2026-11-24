import { bridgeGet, bridgeSend } from "../api.js";
import { esc, fmt, icon, toast } from "../ui.js";

export const title = "Battle Pass";
export const subtitle = "Shared ranks · regular + VIP rewards · pools and scheduled drops";

const BADGE_STYLES = [
  [1, "Style 1 · Tactical"],
  [2, "Style 2 · Minimal"],
  [3, "Style 3 · Classic"],
  [4, "Style 4 · Naval"],
  [5, "Style 5 · Heavy"],
  [6, "Style 6 · Royal"],
];

const rewardLines = (rewards = []) =>
  rewards
    .map((reward) => {
      if (reward.type === "coins") return `coins:${reward.amount}${reward.minted ? ":minted" : ""}`;
      if (reward.type === "role") return `role:${reward.roleId}`;
      if (reward.type === "command") return `command:${reward.command}`;
      return `${reward.type}:${reward.name}${Number(reward.quantity) > 1 ? `:${reward.quantity}` : ""}`;
    })
    .join("\n");

const requirementLines = (requirements = []) =>
  requirements
    .map((requirement) => {
      if (requirement.type === "currency") return `currency:${requirement.amount}`;
      if (requirement.type === "level") return `level:${requirement.amount}`;
      if (requirement.type === "role") return `role:${requirement.roleId}`;
      return `${requirement.type}:${requirement.name}`;
    })
    .join("\n");

function parseRewards(text) {
  const out = [];
  for (const raw of String(text ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const [kind, ...parts] = line.split(":");
    const type = kind.toLowerCase();
    if (type === "coins") {
      const amount = Math.max(0, Math.trunc(Number(parts[0]) || 0));
      if (amount) out.push({ type, amount, minted: parts.includes("minted") });
    } else if (type === "role") {
      if (/^\d{17,20}$/.test(parts[0] ?? "")) out.push({ type, roleId: parts[0] });
    } else if (type === "kit" || type === "item") {
      const name = parts.join(":").trim();
      if (name) out.push({ type, name });
    } else if (type === "command") {
      const command = parts.join(":").trim();
      if (command) out.push({ type, command });
    }
  }
  return out;
}

function parseRequirements(text) {
  const out = [];
  for (const raw of String(text ?? "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const [kind, ...parts] = line.split(":");
    const type = kind.toLowerCase();
    if (type === "currency" || type === "level") {
      const amount = Math.max(0, Math.trunc(Number(parts[0]) || 0));
      if (amount) out.push({ type, amount });
    } else if (type === "role") {
      if (/^\d{17,20}$/.test(parts[0] ?? "")) out.push({ type, roleId: parts[0] });
    } else if (type === "kit" || type === "item") {
      const name = parts.join(":").trim();
      if (name) out.push({ type, name });
    }
  }
  return out;
}

const toLocalInput = (ms) => {
  if (!ms) return "";
  const date = new Date(Number(ms));
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const fromLocalInput = (value) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};

function fallback(state) {
  const bp = state?.battlepass;
  if (!bp) return `<p class="hint">Battle pass data is not available yet.</p>`;
  return `<div class="note"><span>${icon("bolt")}</span><span>KOBAbot is not reachable, so this is the saved dashboard snapshot. Connect the bot to edit the shared ladder and claim real rewards.</span></div>
  <div class="grid cols-3" style="margin-top:14px">
    <div class="stat"><div class="stat__label">Ranks</div><div class="stat__value">${bp.levels.length}</div></div>
    <div class="stat"><div class="stat__label">XP per rank</div><div class="stat__value">${fmt(bp.xpPerLevel)}</div></div>
    <div class="stat"><div class="stat__label">Season</div><div class="stat__value" style="font-size:18px">${esc(bp.seasonName)}</div></div>
  </div>`;
}

export function render(state, ctx) {
  const isOwner = ctx?.session?.role === "owner";
  return `
  <section class="card card--accent">
    <div class="row row--between row--wrap" style="align-items:flex-start;gap:12px">
      <div>
        <div class="row" style="gap:8px"><span class="tag tag--accent-text">SHARED</span><span class="tag">Dashboard + KOBAbot</span></div>
        <h2 style="margin:8px 0 2px;font-size:22px;letter-spacing:-.01em">Battle pass ranks</h2>
        <p class="hint">One ladder for both surfaces. Regular and VIP tracks, multiple rewards per rank, requirements, pools and scheduled drops.</p>
      </div>
      <div class="row" style="gap:8px">
        <button class="btn btn--sm btn--ghost" id="bp-reload">Refresh</button>
      </div>
    </div>
  </section>
  <div data-bp-app>
    <section class="card"><p class="hint">Loading the shared battle pass…</p></section>
  </div>
  ${!isOwner ? `<p class="hint">Players claim ranks and live drops here. Ask a Business account or admin to edit the ladder in the Rank studio.</p>` : ""}`;
}

export function mount(root, ctx) {
  const app = root.querySelector("[data-bp-app]");
  const reload = root.querySelector("#bp-reload");
  const guild = ctx?.session?.guildId;
  const isOwner = ctx?.session?.role === "owner";

  const load = async () => {
    app.innerHTML = `<section class="card"><p class="hint">Loading the shared battle pass…</p></section>`;
    if (!guild) {
      app.innerHTML = `<section class="card"><p class="hint">Connect your Discord server on the Business dashboard first.</p></section>`;
      return;
    }
    if (isOwner) {
      const res = await bridgeGet(`guilds/${encodeURIComponent(guild)}/battle-pass`);
      if (!res.ok) {
        app.innerHTML = `<section class="card">${fallback(ctx.state)}<p class="hint" style="margin-top:10px">${esc(res.error || "KOBAbot did not return a battle pass.")}</p></section>`;
        return;
      }
      renderStudio(app, res, ctx);
      return;
    }
    const kobaId = ctx?.session?.kobaId;
    if (!kobaId) {
      app.innerHTML = `<section class="card"><p class="hint">Link your console and KOBAid in Discord before claiming battle pass rewards.</p></section>`;
      return;
    }
    const res = await bridgeGet(`players/${encodeURIComponent(kobaId)}/pass/${encodeURIComponent(guild)}`);
    if (!res.ok) {
      app.innerHTML = `<section class="card">${fallback(ctx.state)}<p class="hint" style="margin-top:10px">${esc(res.error || "KOBAbot did not return your battle pass.")}</p></section>`;
      return;
    }
    renderPlayer(app, res, ctx);
  };

  reload?.addEventListener("click", load);
  load();
}

function renderStudio(app, data, ctx) {
  const ranks = data.ranks ?? [];
  const pools = data.pools ?? [];
  const drops = data.drops ?? [];
  const stats = data.stats ?? {};
  const templates = data.templates ?? [];
  const templateOptions = templates.map((template) => `<option value="${template.id}">${esc(template.name)} · ${esc(template.theme)}</option>`).join("");

  app.innerHTML = `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">Ranks</div><div class="stat__value">${ranks.length}<span style="font-size:12px;color:var(--dim)"> / 25</span></div><div class="stat__foot">regular + VIP tracks</div></div>
    <div class="stat"><div class="stat__label">Claims</div><div class="stat__value">${fmt(stats.total || 0)}</div><div class="stat__foot">${fmt(stats.free || 0)} regular · ${fmt(stats.vip || 0)} VIP</div></div>
    <div class="stat"><div class="stat__label">Pools</div><div class="stat__value">${pools.length}</div><div class="stat__foot">shared random reward tables</div></div>
    <div class="stat"><div class="stat__label">Drops</div><div class="stat__value">${drops.length}</div><div class="stat__foot">${drops.filter((drop) => drop.status === "live").length} live now</div></div>
  </div>

  <section class="card">
    <div class="card-head"><div><h3>Rank studio</h3><p>Names, XP, badges and both reward tracks save to KOBAbot</p></div><span class="tag">${ranks.length} ranks</span></div>
    <div class="toolbar" style="align-items:flex-end">
      <div class="field field--tight"><label>XP per rank</label><input type="number" data-bp-xp value="${data.xpPerTier ?? 1000}" min="10" max="100000"></div>
      <div class="field field--tight"><label>VIP role</label><select data-bp-viprole><option value="">Premium only</option>${data.vipRoleId && !(data.roles ?? []).some((role) => role.id === data.vipRoleId) ? `<option value="${esc(data.vipRoleId)}" selected>Current VIP role</option>` : ""}${(data.roles ?? []).map((role) => `<option value="${esc(role.id)}" ${role.id === data.vipRoleId ? "selected" : ""}>${esc(role.name)}</option>`).join("")}</select></div>
      <div class="field field--tight"><label>Battle pass</label><label class="row tiny" style="gap:5px;text-transform:none;letter-spacing:0"><input type="checkbox" data-bp-enabled ${data.enabled !== false ? "checked" : ""}>Enabled</label></div>
      <div class="field"><label>Apply badge pack</label><select data-bp-template>${templateOptions}</select></div>
      <button class="btn btn--sm btn--ghost" type="button" data-bp-apply-template>Use template icons</button>
      <button class="btn btn--sm btn--ghost" type="button" data-bp-add-rank>Add rank</button>
    </div>
    <div class="note" style="margin-top:10px"><span>${icon("bolt")}</span><span>Reward lines: <span class="mono">coins:1000</span>, <span class="mono">coins:1000:minted</span>, <span class="mono">kit:Kit Name</span>, <span class="mono">item:Item Shortname</span>, <span class="mono">role:123456789012345678</span>. Requirements use <span class="mono">currency:1000</span>, <span class="mono">level:10</span>, <span class="mono">kit:Name</span>, <span class="mono">item:Name</span> or <span class="mono">role:ID</span>. Requirements are checked, never consumed.</span></div>
    <div class="bp-rank-head"><span>#</span><span>Badge</span><span>Name</span><span>XP</span><span>Regular rewards</span><span>Requirements</span><span>VIP rewards</span><span></span></div>
    <div data-bp-ranks>${ranks.map((rank) => rankRow(rank, data)).join("")}</div>
    <div class="row row--between row--wrap" style="margin-top:12px">
      <span class="hint" data-bp-status>Saving writes the same ladder KOBAbot uses.</span>
      <div class="row" style="gap:8px"><button class="btn btn--sm btn--ghost" type="button" data-bp-add-rank>Add rank</button><button class="btn btn--sm btn--primary" type="button" data-bp-save>Save battle pass</button></div>
    </div>
  </section>

  <section class="card">
    <div class="card-head"><div><h3>Reward pools</h3><p>Random one reward, or pay the whole pool. Target specific ranks or every rank.</p></div><button class="btn btn--sm btn--ghost" type="button" data-bp-add-pool>Add pool</button></div>
    <div data-bp-pools>${pools.map(poolCard).join("") || `<p class="hint">No pools yet. A rank set to “pool” mode can use one, and a pool can target every rank.</p>`}</div>
  </section>

  <section class="card">
    <div class="card-head"><div><h3>Scheduled drops</h3><p>Online players can claim while the window is open. Prize drops pay one random pool reward to the first eligible claimant.</p></div><button class="btn btn--sm btn--ghost" type="button" data-bp-add-drop>Add drop</button></div>
    <div data-bp-drops>${drops.map(dropCard).join("") || `<p class="hint">No drops scheduled. Add one with a start time and optional end time.</p>`}</div>
  </section>`;

  const update = (row) => {
    const style = Number(row.querySelector("[data-style]")?.value) || 1;
    const badge = Math.min(25, Math.max(1, Number(row.querySelector("[data-badge]")?.value) || 1));
    const img = row.querySelector("[data-preview]");
    if (img) img.src = `/assets/clan-ranks/style-${style}/${String(badge).padStart(2, "0")}.png`;
  };

  const bind = () => {
    app.querySelectorAll("[data-rank]").forEach((row) => {
      update(row);
      row.querySelector("[data-style]").onchange = () => update(row);
      row.querySelector("[data-badge]").onchange = () => update(row);
      row.querySelector("[data-remove]").onclick = () => {
        if (app.querySelectorAll("[data-rank]").length <= 1) {
          toast("Keep at least one rank.", "error");
          return;
        }
        row.remove();
        renumber();
      };
    });
    app.querySelectorAll("[data-pool] [data-remove-pool]").forEach((button) => {
      button.onclick = () => button.closest("[data-pool]").remove();
    });
    app.querySelectorAll("[data-drop] [data-remove-drop]").forEach((button) => {
      button.onclick = () => button.closest("[data-drop]").remove();
    });
  };

  const renumber = () => {
    app.querySelectorAll("[data-rank]").forEach((row, index) => {
      const label = row.querySelector("[data-position]");
      if (label) label.textContent = `#${index + 1}`;
      row.dataset.position = String(index + 1);
    });
  };

  const addRank = () => {
    const rows = app.querySelectorAll("[data-rank]").length;
    if (rows >= 25) {
      toast("A battle pass can have at most 25 ranks.", "error");
      return;
    }
    const template = templates.find((entry) => String(entry.id) === app.querySelector("[data-bp-template]")?.value) ?? templates[0];
    const style = template?.style ?? 2;
    const position = rows + 1;
    const rank = {
      position,
      name: template?.ranks?.[position - 1] ?? `Rank ${position}`,
      icon: `rank-${style}-${String(position).padStart(2, "0")}`,
      xp: (Number(app.querySelector("[data-bp-xp]")?.value) || 1000) * position,
      vipOnly: false,
      freeMode: "fixed",
      freeRewards: [],
      requirements: [],
      vipMode: "fixed",
      vipRewards: [],
    };
    app.querySelector("[data-bp-ranks]").insertAdjacentHTML("beforeend", rankRow(rank, data));
    bind();
    renumber();
  };

  app.querySelectorAll("[data-bp-add-rank]").forEach((button) => button.addEventListener("click", addRank));

  app.querySelector("[data-bp-apply-template]")?.addEventListener("click", () => {
    const template = templates.find((entry) => String(entry.id) === app.querySelector("[data-bp-template]")?.value) ?? templates[0];
    if (!template) return;
    app.querySelectorAll("[data-rank]").forEach((row, index) => {
      const badge = Math.min(25, index + 1);
      row.querySelector("[data-style]").value = String(template.style);
      row.querySelector("[data-badge]").value = String(badge);
      if (template.ranks[index]) row.querySelector("[data-name]").value = template.ranks[index];
      update(row);
    });
    toast(`Applied ${template.name} icons and names.`, "ok");
  });

  app.querySelector("[data-bp-add-pool]")?.addEventListener("click", () => {
    if (app.querySelectorAll("[data-pool]").length >= 20) {
      toast("At most 20 reward pools.", "error");
      return;
    }
    const id = `pool-${app.querySelectorAll("[data-pool]").length + 1}`;
    app.querySelector("[data-bp-pools]").insertAdjacentHTML("beforeend", poolCard({ id, name: `Reward pool ${app.querySelectorAll("[data-pool]").length + 1}`, mode: "random", allRanks: false, ranks: [], rewards: [] }));
    bind();
  });

  app.querySelector("[data-bp-add-drop]")?.addEventListener("click", () => {
    if (app.querySelectorAll("[data-drop]").length >= 30) {
      toast("At most 30 scheduled drops.", "error");
      return;
    }
    const id = `drop-${app.querySelectorAll("[data-drop]").length + 1}`;
    app.querySelector("[data-bp-drops]").insertAdjacentHTML("beforeend", dropCard({ id, name: `Drop ${app.querySelectorAll("[data-drop]").length + 1}`, mode: "drop", onlineOnly: true, maxClaims: 10000, rewards: [], status: "scheduled" }));
    bind();
  });

  app.querySelector("[data-bp-save]")?.addEventListener("click", async () => {
    const button = app.querySelector("[data-bp-save]");
    const status = app.querySelector("[data-bp-status]");
    button.disabled = true;
    if (status) status.textContent = "Saving…";
    const body = {
      enabled: Boolean(app.querySelector("[data-bp-enabled]")?.checked),
      xpPerTier: Number(app.querySelector("[data-bp-xp]")?.value) || 1000,
      vipRoleId: app.querySelector("[data-bp-viprole]")?.value?.trim() || null,
      ranks: [...app.querySelectorAll("[data-rank]")].map((row, index) => ({
        position: index + 1,
        name: row.querySelector("[data-name]")?.value?.trim() || `Rank ${index + 1}`,
        xp: Math.max(0, Number(row.querySelector("[data-xp]")?.value) || 0),
        icon: `rank-${Number(row.querySelector("[data-style]")?.value) || 1}-${String(Math.min(25, Math.max(1, Number(row.querySelector("[data-badge]")?.value) || 1))).padStart(2, "0")}`,
        vipOnly: Boolean(row.querySelector("[data-vip-only]")?.checked),
        freeMode: row.querySelector("[data-free-mode]")?.value || "fixed",
        freePoolId: row.querySelector("[data-free-pool]")?.value?.trim() || null,
        freeRewards: parseRewards(row.querySelector("[data-free-rewards]")?.value),
        vipMode: row.querySelector("[data-vip-mode]")?.value || "fixed",
        vipPoolId: row.querySelector("[data-vip-pool]")?.value?.trim() || null,
        vipRewards: parseRewards(row.querySelector("[data-vip-rewards]")?.value),
        requirements: parseRequirements(row.querySelector("[data-requirements]")?.value),
      })),
      pools: [...app.querySelectorAll("[data-pool]")].map((pool) => ({
        id: pool.querySelector("[data-pool-id]")?.value?.trim() || pool.dataset.id,
        name: pool.querySelector("[data-pool-name]")?.value?.trim() || "Reward pool",
        mode: pool.querySelector("[data-pool-mode]")?.value || "random",
        allRanks: Boolean(pool.querySelector("[data-pool-all]")?.checked),
        ranks: String(pool.querySelector("[data-pool-ranks]")?.value || "")
          .split(",")
          .map((value) => Math.trunc(Number(value.trim())))
          .filter((value) => value >= 1 && value <= 25),
        rewards: parseRewards(pool.querySelector("[data-pool-rewards]")?.value),
      })),
      drops: [...app.querySelectorAll("[data-drop]")].map((drop) => ({
        id: drop.querySelector("[data-drop-id]")?.value?.trim() || drop.dataset.id,
        name: drop.querySelector("[data-drop-name]")?.value?.trim() || "Drop",
        enabled: Boolean(drop.querySelector("[data-drop-enabled]")?.checked),
        startsAt: fromLocalInput(drop.querySelector("[data-drop-start]")?.value) ?? Date.now(),
        endsAt: fromLocalInput(drop.querySelector("[data-drop-end]")?.value),
        onlineOnly: Boolean(drop.querySelector("[data-drop-online]")?.checked),
        mode: drop.querySelector("[data-drop-mode]")?.value || "drop",
        maxClaims: Math.max(1, Number(drop.querySelector("[data-drop-max]")?.value) || 1),
        poolId: drop.querySelector("[data-drop-pool]")?.value?.trim() || null,
        rewards: parseRewards(drop.querySelector("[data-drop-rewards]")?.value),
      })),
    };
    const res = await bridgeSend(`guilds/${encodeURIComponent(ctx.session.guildId)}/battle-pass`, "PUT", body);
    button.disabled = false;
    if (!res.ok) {
      if (status) status.textContent = res.error || "Save failed.";
      toast(res.error || "Could not save the battle pass.", "error");
      return;
    }
    toast("Battle pass saved to KOBAbot.", "ok");
    renderStudio(app, res, ctx);
  });

  bind();
}

function rankRow(rank, data) {
  const style = Number(/^rank-([1-6])-/.exec(rank.icon ?? "")?.[1]) || 2;
  const badge = Math.min(25, Math.max(1, Number(/^rank-[1-6]-(\d{2})$/.exec(rank.icon ?? "")?.[1]) || rank.position));
  return `<div class="bp-rank-row" data-rank data-position="${rank.position}">
    <span class="mono tiny dim" data-position>#${rank.position}</span>
    <div class="bp-rank-badge">
      <img data-preview src="/assets/clan-ranks/style-${style}/${String(badge).padStart(2, "0")}.png" alt="" width="34" height="34">
      <select data-style aria-label="Badge style">${BADGE_STYLES.map(([value, label]) => `<option value="${value}" ${value === style ? "selected" : ""}>${label}</option>`).join("")}</select>
      <input type="number" data-badge value="${badge}" min="1" max="25" aria-label="Badge number">
    </div>
    <div class="field"><label>Name</label><input data-name value="${esc(rank.name)}" maxlength="40" aria-label="Rank ${rank.position} name"></div>
    <div class="field"><label>XP</label><input type="number" data-xp value="${rank.xp}" min="0" aria-label="Rank ${rank.position} XP"></div>
    <div class="field"><label>Regular <select data-free-mode>${["fixed", "random", "pool"].map((mode) => `<option value="${mode}" ${rank.freeMode === mode ? "selected" : ""}>${mode}</option>`).join("")}</select></label><textarea data-free-rewards rows="2" placeholder="coins:1000">${esc(rewardLines(rank.freeRewards))}</textarea><input data-free-pool value="${esc(rank.freePoolId ?? "")}" placeholder="Pool ID (optional)"></div>
    <div class="field"><label>Requirements</label><textarea data-requirements rows="2" placeholder="level:10">${esc(requirementLines(rank.requirements))}</textarea></div>
    <div class="field bp-vip"><label>VIP <select data-vip-mode>${["fixed", "random", "pool"].map((mode) => `<option value="${mode}" ${rank.vipMode === mode ? "selected" : ""}>${mode}</option>`).join("")}</select></label><label class="row tiny" style="gap:4px;text-transform:none;letter-spacing:0"><input type="checkbox" data-vip-only ${rank.vipOnly ? "checked" : ""}>VIP only</label><textarea data-vip-rewards rows="2" placeholder="coins:2000">${esc(rewardLines(rank.vipRewards))}</textarea><input data-vip-pool value="${esc(rank.vipPoolId ?? "")}" placeholder="Pool ID (optional)"></div>
    <button class="btn btn--xs btn--ghost" type="button" data-remove aria-label="Remove rank">✕</button>
  </div>`;
}

function poolCard(pool) {
  return `<div class="bp-pool" data-pool data-id="${esc(pool.id)}">
    <div class="row row--wrap" style="gap:8px">
      <input data-pool-id value="${esc(pool.id)}" aria-label="Pool ID" style="width:130px" readonly>
      <input data-pool-name value="${esc(pool.name)}" aria-label="Pool name" style="flex:1 1 180px">
      <select data-pool-mode aria-label="Pool payout"><option value="random" ${pool.mode === "random" ? "selected" : ""}>One random</option><option value="all" ${pool.mode === "all" ? "selected" : ""}>All rewards</option></select>
      <label class="row tiny" style="gap:5px"><input type="checkbox" data-pool-all ${pool.allRanks ? "checked" : ""}>All ranks</label>
      <input data-pool-ranks value="${esc((pool.ranks ?? []).join(","))}" placeholder="Ranks 1,4,7" aria-label="Pool ranks" style="width:120px">
      <button class="btn btn--xs btn--ghost" type="button" data-remove-pool>Remove</button>
    </div>
    <textarea data-pool-rewards rows="2" placeholder="coins:5000">${esc(rewardLines(pool.rewards))}</textarea>
  </div>`;
}

function dropCard(drop) {
  return `<div class="bp-pool" data-drop data-id="${esc(drop.id)}">
    <div class="row row--wrap" style="gap:8px">
      <input data-drop-id value="${esc(drop.id)}" aria-label="Drop ID" style="width:130px" readonly>
      <input data-drop-name value="${esc(drop.name)}" aria-label="Drop name" style="flex:1 1 150px">
      <select data-drop-mode aria-label="Drop mode"><option value="drop" ${drop.mode === "drop" ? "selected" : ""}>Drop</option><option value="prize" ${drop.mode === "prize" ? "selected" : ""}>Prize pool</option></select>
      <label class="row tiny" style="gap:5px"><input type="checkbox" data-drop-enabled ${drop.enabled !== false ? "checked" : ""}>Enabled</label>
      <label class="row tiny" style="gap:5px"><input type="checkbox" data-drop-online ${drop.onlineOnly ? "checked" : ""}>Online only</label>
      <button class="btn btn--xs btn--ghost" type="button" data-remove-drop>Remove</button>
    </div>
    <div class="row row--wrap" style="gap:8px;margin-top:6px">
      <div class="field"><label>Starts</label><input type="datetime-local" data-drop-start value="${toLocalInput(drop.startsAt)}"></div>
      <div class="field"><label>Ends</label><input type="datetime-local" data-drop-end value="${toLocalInput(drop.endsAt)}"></div>
      <div class="field"><label>Max claims</label><input type="number" data-drop-max value="${drop.maxClaims ?? 1}" min="1"></div>
      <div class="field"><label>Pool ID</label><input data-drop-pool value="${esc(drop.poolId ?? "")}" placeholder="Optional"></div>
      <span class="tag ${drop.status === "live" ? "tag--green" : ""}">${esc(drop.status ?? "scheduled")}</span>
    </div>
    <textarea data-drop-rewards rows="2" placeholder="coins:2500">${esc(rewardLines(drop.rewards))}</textarea>
  </div>`;
}

function renderPlayer(app, data, ctx) {
  const pct = data.next ? Math.max(0, Math.min(100, Math.round(((data.xp - (data.rank ? (data.ranks.find((rank) => rank.position === data.rank.position)?.xp ?? 0) : 0)) / Math.max(1, data.next.xp - (data.rank ? (data.ranks.find((rank) => rank.position === data.rank.position)?.xp ?? 0) : 0))) * 100))) : 100;
  const unclaimed = data.ranks.filter((rank) => rank.unlocked && ((!rank.vipOnly && rank.freeLabels?.length && !rank.claimedFree) || (data.vip && rank.vipLabels?.length && !rank.claimedVip))).length;
  app.innerHTML = `
  <section class="card card--accent">
    <div class="row row--between row--wrap" style="align-items:flex-start;gap:12px">
      <div>
        <div class="row" style="gap:8px"><span class="tag tag--accent-text">${data.vip ? "REGULAR + VIP" : "REGULAR"}</span><span class="tag">${data.tier} / ${data.totalRanks}</span></div>
        <h2 style="margin:8px 0 2px;font-size:22px">${esc(data.rank?.name ?? "Not started")}</h2>
        <p class="hint">${fmt(data.xp)} XP${data.next ? ` · ${fmt(Math.max(0, data.next.xp - data.xp))} to ${esc(data.next.name)}` : " · ladder complete"}</p>
      </div>
      <button class="btn btn--sm btn--primary" data-claim-pass ${unclaimed ? "" : "disabled"}>Claim unlocked ranks</button>
    </div>
    <div class="bar" style="margin-top:14px"><i style="width:${pct}%"></i></div>
  </section>
  ${data.drops?.length ? `<section class="card"><div class="card-head"><div><h3>Live drops</h3><p>Claim while the window is open</p></div></div>${data.drops.map((drop) => `<div class="row row--between" style="padding:8px 0;border-bottom:1px solid var(--line-soft)"><span><strong>${esc(drop.name)}</strong><span class="hint" style="display:block">${drop.onlineOnly ? "Linked and in game" : "Everyone"} · ${drop.mode === "prize" ? "prize pool" : "drop"}</span></span><button class="btn btn--xs btn--ghost" data-claim-drop="${esc(drop.id)}" ${drop.canClaim ? "" : "disabled title=\"Link your gamertag and go online in game to claim.\""}>${drop.canClaim ? "Claim" : "Offline"}</button></div>`).join("")}</section>` : ""}
  <section class="card">
    <div class="card-head"><div><h3>Rank tracks</h3><p>Regular is always available. VIP needs the VIP role or premium.</p></div></div>
    <div data-bp-player-ranks>${data.ranks.map((rank) => `<div class="bp-player-rank ${rank.unlocked ? "" : "is-locked"} ${data.vip ? "" : "is-novip"}">
      <img src="/assets/clan-ranks/style-${Number(/^rank-([1-6])-/.exec(rank.icon ?? "")?.[1]) || 2}/${String(Number(/^rank-[1-6]-(\d{2})$/.exec(rank.icon ?? "")?.[1]) || rank.position).padStart(2, "0")}.png" alt="" width="30" height="30">
      <span class="mono tiny dim">#${rank.position}</span>
      <div><strong>${esc(rank.name)}</strong><span class="hint" style="display:block">${fmt(rank.xp)} XP${rank.requirementLabels?.length ? ` · needs ${esc(rank.requirementLabels.join(", "))}` : ""}</span></div>
      <div class="bp-player-rewards"><span class="tag ${rank.claimedFree ? "tag--green" : ""}">${rank.vipOnly ? "VIP only" : rank.claimedFree ? "Regular claimed" : esc(rank.freeLabels?.join(" + ") || "No regular reward")}</span><span class="tag tag--amber ${rank.claimedVip ? "tag--green" : ""}">${rank.claimedVip ? "VIP claimed" : esc(rank.vipLabels?.join(" + ") || "No VIP reward")}</span></div>
    </div>`).join("")}</div>
  </section>`;

  app.querySelector("[data-claim-pass]")?.addEventListener("click", async () => {
    const res = await bridgeSend(`players/${encodeURIComponent(ctx.session.kobaId)}/pass/${encodeURIComponent(ctx.session.guildId)}/claim`, "POST", {});
    if (!res.ok) return toast(res.error || "Could not claim.", "error");
    toast(`Claimed ${res.claimed?.length ?? 0} rank(s).`, "ok");
    location.reload();
  });
  app.querySelectorAll("[data-claim-drop]").forEach((button) =>
    button.addEventListener("click", async () => {
      if (button.disabled) return;
      const res = await bridgeSend(`players/${encodeURIComponent(ctx.session.kobaId)}/pass/${encodeURIComponent(ctx.session.guildId)}/claim`, "POST", { dropId: button.dataset.claimDrop });
      if (!res.ok) return toast(res.error || "Could not claim that drop.", "error");
      toast(`${res.drop ?? "Drop"} claimed.`, "ok");
      location.reload();
    }),
  );
}
