import { esc, icon } from "../ui.js";

export const title = "Achievements";
export const subtitle = "Yearly and gameplay badges earned across your console servers";

const ACHIEVEMENTS = [
  { key: "first", label: "First Blood", desc: "Land your first kill", icon: "bolt", rarity: "common", test: (p) => p.kills > 0 },
  { key: "century", label: "Century", desc: "Reach 100 lifetime kills", icon: "fire", rarity: "rare", test: (p) => p.kills >= 100 },
  { key: "survivor", label: "Survivor", desc: "Play for 50 hours", icon: "shield", rarity: "common", test: (p) => p.playtime >= 3000 },
  { key: "streak", label: "On a Roll", desc: "Hold a 5 day streak", icon: "clock", rarity: "rare", test: (p) => p.streak >= 5 },
  { key: "sharpshooter", label: "Sharpshooter", desc: "Take down 50 scientists", icon: "search", rarity: "epic", test: (p) => p.scientistKills >= 50 },
  { key: "trader", label: "Trader", desc: "Complete a shop order", icon: "cart", rarity: "common", test: (_p, orders) => orders.some((order) => order.status === "delivered") },
  { key: "pass", label: "Pass Holder", desc: "Reach battle pass tier 10", icon: "battlepass", rarity: "epic", test: (_p, _orders, tier) => tier >= 10 },
  { key: "vip", label: "VIP", desc: "Support the server with VIP", icon: "gift", rarity: "legendary", test: (p) => p.vip },
];

function itemsFor(state, session) {
  const me = session?.playerId ? state.players.find((player) => player.id === session.playerId) : null;
  const orders = me ? state.orders.filter((order) => order.player === me.gamertag) : [];
  const xpPerLevel = Math.max(1, Number(state.battlepass?.xpPerLevel) || 2500);
  const tier = me && state.battlepass ? Math.min(state.battlepass.levels?.length ?? 20, Math.floor(me.xp / xpPerLevel) + 1) : 0;
  return {
    me,
    tier,
    items: ACHIEVEMENTS.map((achievement) => ({ ...achievement, unlocked: Boolean(me && achievement.test(me, orders, tier)) })),
  };
}

export function render(state, ctx) {
  const { items } = itemsFor(state, ctx.session);
  const earned = items.filter((item) => item.unlocked).length;
  return `
  <section class="card">
    <div class="card-head">
      <div><h3>Achievements</h3><p>Grey badges stay locked until you earn them; earned badges keep their rarity colour.</p></div>
      <span class="tag tag--red">${earned} / ${items.length}</span>
    </div>
    <div class="achievement-grid">
      ${items.map((achievement) => `<article class="achievement achievement--${achievement.rarity}${achievement.unlocked ? " is-unlocked" : " is-locked"}" title="${esc(achievement.desc)}">
        <span class="achievement__icon">${icon(achievement.icon)}</span>
        <div><strong>${esc(achievement.label)}</strong><span>${esc(achievement.desc)}</span></div>
        ${achievement.unlocked ? '<span class="achievement__state">Earned</span>' : '<span class="achievement__state">Locked</span>'}
      </article>`).join("")}
    </div>
  </section>
  <div class="row" style="margin-top:14px"><a class="btn btn--sm btn--ghost" href="#/player">${icon("arrow")} Back to overview</a><a class="btn btn--sm btn--ghost" href="#/battlepass">Battle pass</a></div>`;
}

export function mount() {}
