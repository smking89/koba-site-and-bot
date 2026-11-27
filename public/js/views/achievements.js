import { esc, icon } from "../ui.js";
import { ACHIEVEMENTS, badgeSrc } from "../achievements-data.js";

export const title = "Achievements";
export const subtitle = "Yearly and gameplay badges earned across your console servers";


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
        <span class="achievement__icon"><img class="achievement__badge" src="${badgeSrc(achievement.key)}" alt="" loading="lazy" decoding="async"></span>
        <div><strong>${esc(achievement.label)}</strong><span>${esc(achievement.desc)}</span></div>
        ${achievement.unlocked ? '<span class="achievement__state">Earned</span>' : '<span class="achievement__state">Locked</span>'}
      </article>`).join("")}
    </div>
  </section>
  <div class="row" style="margin-top:14px"><a class="btn btn--sm btn--ghost" href="#/player">${icon("arrow")} Back to overview</a><a class="btn btn--sm btn--ghost" href="#/battlepass">Battle pass</a></div>`;
}

export function mount() {}
