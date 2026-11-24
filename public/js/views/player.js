import { esc, fmt, icon, timeAgo, toast, dateTime, kobaIdLabel, clock } from "../ui.js";
import { bridgeGet, bridgeSend, openBusinessAccount } from "../api.js";
import { profileHero, mountProfile } from "../profile.js";
import { regionCode, regionLabel } from "../regions.js";

export const title = "My dashboard";
export function subtitle(state, ctx) {
  return ctx?.session ? `${kobaIdLabel(ctx.session.kobaId)} · your KOBAid, rewards and linked servers` : "Your player dashboard";
}

const STATUS = { queued: "tag--amber", delivered: "tag--green", refunded: "tag--red" };

const ACHIEVEMENTS = [
  { key: "first", label: "First Blood", desc: "Land your first kill", icon: "bolt", rarity: "common", test: (p) => p.kills > 0 },
  { key: "century", label: "Century", desc: "Reach 100 lifetime kills", icon: "fire", rarity: "rare", test: (p) => p.kills >= 100 },
  { key: "survivor", label: "Survivor", desc: "Play for 50 hours", icon: "shield", rarity: "common", test: (p) => p.playtime >= 3000 },
  { key: "streak", label: "On a Roll", desc: "Hold a 5 day streak", icon: "clock", rarity: "rare", test: (p) => p.streak >= 5 },
  { key: "sharpshooter", label: "Sharpshooter", desc: "Take down 50 scientists", icon: "search", rarity: "epic", test: (p) => p.scientistKills >= 50 },
  { key: "trader", label: "Trader", desc: "Complete a shop order", icon: "cart", rarity: "common", test: (_p, orders) => orders.some((order) => order.status === "delivered") },
  { key: "pass", label: "Pass Holder", desc: "Reach battle pass tier 10", icon: "battlepass", rarity: "epic", test: (p, _orders, tier) => tier >= 10 },
  { key: "vip", label: "VIP", desc: "Support the server with VIP", icon: "gift", rarity: "legendary", test: (p) => p.vip },
];

function scoreFor(player) {
  return Math.max(0, Math.round(Number(player?.xp || 0) / 100));
}

function serverPreview(state, me) {
  const online = Number(state.server.previewOnline) || state.derived.online;
  return `<section class="card player-server-card">
    <div class="card-head">
      <div><h3>${esc(state.server.name)}</h3><p>${esc(state.server.platform)} · ${esc(state.server.map)}</p></div>
      <span class="tag tag--green"><span class="dot dot--green"></span> Live</span>
    </div>
    <div class="player-server-metrics">
      <div><span>Players</span><strong>${online}<small>/${state.server.maxPlayers}</small></strong></div>
      <div><span>Wipe</span><strong>${Math.max(0, Math.ceil((state.server.wipeAt - Date.now()) / 86_400_000))}d</strong></div>
      <div><span>Your streak</span><strong>${me ? `${fmt(me.streak)}x` : "—"}</strong></div>
    </div>
    <div class="player-server-actions">
      ${me ? `<button class="btn btn--sm btn--primary" type="button" data-local-daily>${icon("gift")} Claim Daily Reward</button>` : `<a class="btn btn--sm btn--primary" href="#/link">${icon("gamepad")} Link console to claim</a>`}
      <a class="btn btn--sm btn--ghost" href="#/kits">${icon("kits")} Send Kit to Game</a>
    </div>
    <p class="hint">${me ? (me.lastDaily ? `Last daily claimed ${timeAgo(me.lastDaily)}.` : "Your daily reward is ready.") : "Your stats and rewards appear after KOBAbot verifies your console."} Kit delivery opens the console kit list.</p>
  </section>`;
}

export function render(state, ctx) {
  const session = ctx.session;
  const me = session?.playerId ? state.players.find((p) => p.id === session.playerId) : null;
  const orders = me ? state.orders.filter((o) => o.player === me.gamertag) : [];
  const kd = me ? (me.kills / Math.max(1, me.deaths)).toFixed(2) : "—";
  const score = me ? scoreFor(me) : 0;
  const ranked = [...state.players].sort((a, b) => scoreFor(b) - scoreFor(a));
  const rank = me ? ranked.findIndex((player) => player.id === me.id) + 1 : 0;
  const xpPerLevel = Math.max(1, Number(state.battlepass?.xpPerLevel) || 2500);
  const bpTier = me && state.battlepass ? Math.min(state.battlepass.levels?.length ?? 20, Math.floor(me.xp / xpPerLevel) + 1) : 0;
  const xpInTier = me ? me.xp % xpPerLevel : 0;
  const consoleLinks = Object.values(session?.consoles ?? {}).filter(Boolean);
  const consoleLink = consoleLinks[0] ?? session?.console;
  const consoleLabel = consoleLink?.platform === "playstation" ? "PlayStation" : "Xbox";
  const consoleNames = consoleLinks.map((link) => link.platform === "playstation" ? "PlayStation" : "Xbox");
  const displayName = me?.gamertag ?? consoleLink?.gamertag ?? session?.name ?? "Player";
  const achievements = ACHIEVEMENTS.map((achievement) => ({
    ...achievement,
    unlocked: Boolean(me && achievement.test(me, orders, bpTier)),
  }));
  const myKills = state.kills.filter((kill) => kill.killer === displayName || kill.victim === displayName);
  const activity = [
    ...myKills.map((kill) => ({
      ts: kill.ts,
      icon: kill.killer === displayName ? "bolt" : "shield",
      text: kill.killer === displayName ? `Eliminated ${kill.victim} with ${kill.weapon} · ${kill.distance}m` : `Eliminated by ${kill.killer} · ${kill.weapon}`,
      tone: kill.killer === displayName ? "good" : "bad",
    })),
    ...orders.map((order) => ({ ts: order.at, icon: "cart", text: `${order.status === "delivered" ? "Delivered" : "Order"} ${order.items.map((item) => item.name).join(", ")} · ${fmt(order.total)} coins`, tone: "neutral" })),
  ].sort((a, b) => b.ts - a.ts).slice(0, 6);

  const hero = profileHero({
    session,
    displayName,
    tags: `<span class="tag ${consoleLinks.length ? "tag--green" : "tag--amber"}">${consoleLinks.length === 2 ? "Xbox + PlayStation verified" : consoleLink ? `${esc(consoleLabel)} verified` : "Console not linked"}</span><span class="tag">${session?.discordId ? "Discord linked" : "Discord not linked"}</span>`,
    subtitle: `KOBAid <button class="koba-copy-chip" type="button" data-copy-kobaid title="Copy KOBAid"><span class="mono">${esc(kobaIdLabel(session?.kobaId))}</span>${icon("copy")}</button>${consoleNames.length ? ` · ${consoleNames.map(esc).join(" · ")}` : ""}`,
    actions: `<a class="btn btn--sm btn--ghost" href="#/link">${consoleLink ? "Manage console link" : "Link console"} ${icon("gamepad")}</a><button class="btn btn--sm btn--ghost" type="button" data-open-business>Business account ${icon("arrow")}</button>`,
  });

  return `
  ${hero}

  <div class="grid cols-4 player-stat-grid">
    <div class="stat stat--accent"><div class="stat__label">${icon("fire")} KOBA Score &amp; Rank</div><div class="stat__value">${me ? fmt(score) : "—"}${me ? `<small> · #${rank}</small>` : ""}</div><div class="stat__foot">gameplay score this season</div></div>
    <div class="stat"><div class="stat__label">${icon("battlepass")} Active Streak &amp; K/D</div><div class="stat__value">${me ? `${fmt(me.streak)}x` : "—"}</div><div class="stat__foot">${me ? `${kd} K/D · ${fmt(me.kills)} kills` : "no stats linked"}</div></div>
    <div class="stat"><div class="stat__label">${icon("gift")} Battle Pass Tier</div><div class="stat__value">${me ? `Tier ${bpTier}` : "—"}</div><div class="stat__foot">${me ? `${fmt(xpInTier)} / ${fmt(xpPerLevel)} XP` : "link your console"}</div></div>
    <div class="stat"><div class="stat__label">${icon("coins")} Wallet Balance</div><div class="stat__value" data-live="wallet">${me ? fmt(me.coins) : "—"}</div><div class="stat__foot">${esc(session?.currency || "server coins")}</div></div>
  </div>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head"><div><h3>Connected servers &amp; quick claim</h3><p>Every console server linked to your KOBAid</p></div><span class="tag" data-linked-count>loading</span></div>
      <div class="stack" data-linked>${serverPreview(state, me)}</div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Personal activity</h3><p>Your latest kills, deliveries and rewards</p></div><span class="tag tag--mono">${esc(session?.timezone || "UTC")}</span></div>
      <div class="player-feed">
        ${
          activity.length
            ? activity.map((entry) => `<div class="player-feed__row player-feed__row--${entry.tone}"><span class="player-feed__icon">${icon(entry.icon)}</span><div><strong>${esc(entry.text)}</strong><time>${dateTime(entry.ts)}</time></div></div>`).join("")
            : '<div class="empty">Play a round or open the shop to start your personal feed.</div>'
        }
      </div>
    </section>
  </div>

  <section class="card">
    <div class="card-head"><div><h3>Achievements</h3><p>Yearly and gameplay badges · earned in full colour</p></div><span class="tag">${achievements.filter((item) => item.unlocked).length} / ${achievements.length}</span></div>
    <div class="achievement-grid">
      ${achievements.map((achievement) => `<article class="achievement achievement--${achievement.rarity}${achievement.unlocked ? " is-unlocked" : " is-locked"}" title="${esc(achievement.desc)}">
        <span class="achievement__icon">${icon(achievement.icon)}</span>
        <div><strong>${esc(achievement.label)}</strong><span>${esc(achievement.desc)}</span></div>
        ${achievement.unlocked ? '<span class="achievement__state">Earned</span>' : '<span class="achievement__state">Locked</span>'}
      </article>`).join("")}
    </div>
  </section>

  <div class="grid cols-2">
    <section class="card card--flush">
      <div class="card-head" style="padding:16px 16px 0"><div><h3>Your orders</h3><p>Purchases from the marketplace and store</p></div><a class="hint" href="#/orders">All orders</a></div>
      <div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Order</th><th>Items</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>
        ${
          orders.length
            ? orders.slice(0, 6).map((order) => `<tr><td class="mono">${esc(order.id)}</td><td class="dim">${order.items.map((item) => `${esc(item.name)} ×${item.qty}`).join(", ")}</td><td class="num">${fmt(order.total)}</td><td><span class="tag ${STATUS[order.status] ?? ""}">${esc(order.status)}</span></td></tr>`).join("")
            : `<tr><td colspan="4"><div class="empty">${me ? "No orders yet — the shop is one tap away." : "Link your console to see orders."}</div></td></tr>`
        }
      </tbody></table></div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Profile</h3><p>Your local time and account links</p></div><a class="hint" href="#/account">Settings</a></div>
      <dl class="kv">
        <dt>Timezone</dt><dd>${esc(session?.timezone || "UTC")}</dd>
        <dt>Clock</dt><dd>${session?.clockFormat === "12h" ? "12-hour" : "24-hour"}</dd>
        <dt>Consoles</dt><dd>${consoleLinks.length ? consoleLinks.map((link) => `${esc(link.platform === "playstation" ? "PlayStation" : "Xbox")} · ${esc(link.gamertag)}`).join("<br>") : "Not linked"}</dd>
        <dt>Discord</dt><dd>${session?.discordId ? "Linked" : "Not linked"}</dd>
        <dt>Region</dt><dd>${session?.region ? `${esc(regionCode(session.region))} · ${esc(regionLabel(session.region))}` : "Not set"}</dd>
      </dl>
      <div class="row row--wrap" style="margin-top:14px"><a class="btn btn--sm btn--ghost" href="#/battlepass">Open battle pass ${icon("arrow")}</a><a class="btn btn--sm btn--ghost" href="#/account">Time settings ${icon("clock")}</a></div>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  mountProfile(root, ctx);

  root.querySelector("[data-copy-kobaid]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(kobaIdLabel(ctx.session?.kobaId));
      toast("KOBAid copied.", "ok");
    } catch {
      toast("Could not copy the KOBAid.", "error");
    }
  });

  root.querySelector("[data-open-business]")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const result = await openBusinessAccount();
    if (!result.ok) {
      button.disabled = false;
      return toast(result.error || "Could not open a Business account.", "error");
    }
    location.reload();
  });

  root.querySelector("[data-local-daily]")?.addEventListener("click", () => ctx.action("claimDaily"));

  const target = root.querySelector("[data-linked]");
  const count = root.querySelector("[data-linked-count]");
  const kobaId = ctx.session?.kobaId;
  if (!target) return;

  if (!kobaId) {
    target.innerHTML = `<div class="empty">Your KOBAid is created with your account. Reload the page to pick it up.</div>`;
    if (count) count.textContent = "KOBAid pending";
    return;
  }

  const load = async () => {
    const result = await bridgeGet(`players/${encodeURIComponent(kobaId)}`);
    if (!result.ok) {
      if (count) count.textContent = "preview";
      return;
    }
    const servers = Array.isArray(result.servers) ? result.servers : [];
    if (count) count.textContent = `${servers.length} server${servers.length === 1 ? "" : "s"}`;
    const first = servers[0];
    if (first) {
      const live = (key, html) => {
        const el = root.querySelector(`[data-live="${key}"]`);
        if (el) el.innerHTML = html;
      };
      live("wallet", fmt(first.wallet));
    }
    if (!servers.length) {
      target.innerHTML = `<div class="empty">No server has this KOBAid yet. <a href="#/link">Link your console</a> to verify it, then refresh.</div>`;
      return;
    }
    target.innerHTML = servers.map(serverCard).join("");
    target.querySelectorAll("[data-claim]").forEach((button) =>
      button.addEventListener("click", async () => {
        button.disabled = true;
        button.textContent = "Claiming…";
        const res = await bridgeSend(`players/${encodeURIComponent(kobaId)}/daily/${button.dataset.claim}`, "POST", {});
        toast(res.ok ? res.message || "Daily reward claimed." : res.error || "Could not claim the daily reward.", res.ok ? "ok" : "error");
        await load();
      }),
    );
  };

  const serverCard = (server) => {
    const pct = server.battlePass ? Math.min(100, Math.round(((server.battlePass.tier ?? 0) / Math.max(1, server.battlePass.tiers ?? 20)) * 100)) : 0;
    return `<section class="card player-server-card">
      <div class="card-head"><div><h3>${esc(server.guildName)}</h3><p>${esc(server.gamertag ?? "linked")}${server.platform ? ` · ${esc(server.platform)}` : ""}</p></div><span class="tag ${server.canClaim ? "tag--green" : ""}">${server.canClaim ? "daily ready" : server.streakEnabled ? "streak active" : "streak off"}</span></div>
      <div class="player-server-metrics">
        <div><span>Wallet</span><strong>${fmt(server.wallet)}</strong></div>
        <div><span>Bank</span><strong>${fmt(server.bank)}</strong></div>
        <div><span>Level</span><strong>${fmt(server.level)}</strong></div>
      </div>
      ${server.battlePass ? `<div style="margin-top:12px"><div class="row row--between"><span class="hint">Battle pass · tier ${server.battlePass.tier}/${server.battlePass.tiers}</span><span class="hint">${pct}%</span></div><div class="bar" style="margin-top:6px"><i style="width:${pct}%"></i></div></div>` : ""}
      <div class="player-server-actions">
        ${server.canClaim ? `<button class="btn btn--sm btn--primary" data-claim="${esc(server.guildId)}">${icon("gift")} Claim Daily Reward</button>` : `<span class="hint">Daily already claimed</span>`}
        <a class="btn btn--sm btn--ghost" href="#/kits">${icon("kits")} Send Kit to Game</a>
      </div>
    </section>`;
  };

  load();
}
