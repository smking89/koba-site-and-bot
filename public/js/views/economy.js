import { esc, fmt, compact, timeAgo, icon, openModal, confirmDialog, formValues } from "../ui.js";
import { playerSelect } from "./shared.js";

export const title = "Economy & Bounty";
export const subtitle = "Coins, XP, earn rates, banking and player-placed bounties";

const RATES = [
  ["passivePerHour", "Coins per hour played", 1],
  ["killReward", "Coins per PvP kill", 5],
  ["scientistReward", "Coins per scientist kill", 1],
  ["deathPenalty", "Coins lost on death", 5],
  ["xpPerHour", "XP per hour played", 10],
  ["xpPerKill", "XP per PvP kill", 5],
  ["boost", "Global earn boost (×)", 0.25],
  ["vipMultiplier", "VIP earn multiplier (×)", 0.05],
];

export function render(state) {
  const s = state;
  const top = [...s.players].sort((a, b) => b.coins - a.coins).slice(0, 8);
  const totalCoins = s.players.reduce((n, p) => n + p.coins, 0);
  const totalBank = s.players.reduce((n, p) => n + p.bank, 0);
  const hourly = Math.round(s.players.filter((p) => p.online).reduce((n, p) => n + s.economy.passivePerHour * s.economy.boost, 0));

  return `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("coins")} Wallet total</div><div class="stat__value">${compact(totalCoins)}</div><div class="stat__foot">across ${s.players.length} accounts</div></div>
    <div class="stat"><div class="stat__label">Banked</div><div class="stat__value">${compact(totalBank)}</div><div class="stat__foot">safe from death penalties</div></div>
    <div class="stat"><div class="stat__label">Earning now</div><div class="stat__value">${fmt(hourly)}<small>/hr</small></div><div class="stat__foot">online players · boost ×${s.economy.boost}</div></div>
    <div class="stat"><div class="stat__label">Kill payout</div><div class="stat__value">${fmt(s.economy.killReward)}</div><div class="stat__foot">VIP ×${s.economy.vipMultiplier} · death −${fmt(s.economy.deathPenalty)}</div></div>
  </div>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head">
        <div><h3>Earn rates</h3><p>Applies to every tracked player instantly</p></div>
        <span class="tag tag--mono">live</span>
      </div>
      <form id="rates-form">
        <div class="grid cols-4">
          ${RATES.map(
            ([key, label, step]) => `<div class="field">
              <label>${esc(label)}</label>
              <input type="number" name="${key}" value="${s.economy[key]}" min="0" step="${step}">
            </div>`,
          ).join("")}
        </div>
        <div class="row" style="margin-top:14px">
          <button class="btn btn--primary btn--sm" type="submit">Save rates</button>
          <button class="btn btn--ghost btn--sm" type="button" id="wipe-economy">Wipe economy</button>
          <span class="hint">Boost applies to passive + kill rewards. VIP multiplier stacks on top.</span>
        </div>
      </form>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Manual award</h3><p>Grant or remove from one player or everyone</p></div></div>
      <form id="award-form" class="stack">
        <div class="field"><label>Player</label>${playerSelect("playerId", s.players)}</div>
        <div class="grid cols-2">
          <div class="field"><label>Amount</label><input type="number" name="amount" value="2500" step="100"></div>
          <div class="field"><label>Currency</label>
            <select name="kind"><option value="coins">Coins</option><option value="xp">XP</option></select>
          </div>
        </div>
        <div class="row">
          <button class="btn btn--sm btn--primary" type="submit" data-mode="one">Apply</button>
          <button class="btn btn--sm" type="button" data-mode="all" id="award-all">Award everyone</button>
        </div>
      </form>
      <div class="divider"></div>
      <div class="row row--between">
        <span class="hint">Leaderboard card can be posted to Discord from the KOBAbot page.</span>
        <a class="btn btn--xs btn--ghost" href="#/discord">Discord →</a>
      </div>
    </section>
  </div>

  <div class="grid split-2-1">
    <section class="card card--flush">
      <div class="card-head" style="padding:16px 16px 0">
        <div><h3>Richest players</h3><p>Wallet balance · top 8</p></div>
        <span class="tag">${fmt(s.economy.passivePerHour)} coins/hr passive</span>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Player</th><th class="num">Wallet</th><th class="num">Bank</th><th class="num">XP</th><th class="num">K/D</th><th></th></tr></thead>
          <tbody>
            ${top
              .map(
                (p) => `<tr>
                  <td>
                    <div class="cell-player">
                      <div class="pfp${p.vip ? " pfp--vip" : ""}">${esc(p.gamertag.slice(0, 2).toUpperCase())}</div>
                      <div class="cell-player__text"><strong>${esc(p.gamertag)}</strong><span>${esc(p.team)}${p.online ? " · online" : ""}</span></div>
                    </div>
                  </td>
                  <td class="num">${fmt(p.coins)}</td>
                  <td class="num dim">${fmt(p.bank)}</td>
                  <td class="num dim">${fmt(p.xp)}</td>
                  <td class="num dim">${(p.kills / Math.max(1, p.deaths)).toFixed(2)}</td>
                  <td class="cell-actions"><button class="btn btn--xs btn--ghost" data-bounty="${p.id}">Bounty</button></td>
                </tr>`,
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <div><h3>Active bounties</h3><p>Paid automatically to the killer</p></div>
        <span class="tag tag--accent-text">${s.bounties.length} live</span>
      </div>
      ${
        s.bounties.length
          ? `<div class="stack">
              ${s.bounties
                .map(
                  (b) => `<div class="row row--between" style="padding:8px 0;border-bottom:1px solid var(--line-soft)">
                    <div class="stack" style="gap:1px">
                      <strong style="font-size:12.5px">${esc(b.target)}</strong>
                      <span class="hint">placed by ${esc(b.placedBy)} · ${timeAgo(b.ts)}</span>
                    </div>
                    <div class="row">
                      <span class="price">${fmt(b.amount)}</span>
                      <button class="btn btn--xs btn--ghost" data-clear="${b.id}">Clear</button>
                    </div>
                  </div>`,
                )
                .join("")}
            </div>`
          : '<div class="empty">No active bounties.</div>'
      }
      <form id="bounty-form" class="stack" style="margin-top:12px">
        <div class="grid cols-2">
          <div class="field"><label>Target</label>${playerSelect("playerId", s.players)}</div>
          <div class="field"><label>Amount</label><input type="number" name="amount" value="2500" step="250" min="100"></div>
        </div>
        <button class="btn btn--sm" type="submit">Place bounty</button>
      </form>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  root.querySelector("#rates-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const values = formValues(e.target);
    const patch = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, Number(v)]));
    ctx.action("economySave", { patch });
  });

  root.querySelector("#wipe-economy")?.addEventListener("click", async () => {
    const yes = await confirmDialog({
      title: "Wipe economy?",
      message: "Coins, XP and bank balances are reset for every player. Stats and kits are untouched.",
      confirmLabel: "Wipe economy",
      danger: true,
    });
    if (yes) ctx.action("wipe", { scope: "economy" });
  });

  root.querySelector("#award-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = formValues(e.target);
    if (v.kind === "xp") ctx.action("giveXp", { playerId: v.playerId, amount: Number(v.amount) });
    else ctx.action("giveCoins", { playerId: v.playerId, amount: Number(v.amount) });
  });

  root.querySelector("#award-all")?.addEventListener("click", () => {
    const form = root.querySelector("#award-form");
    const v = formValues(form);
    openModal({
      title: "Award every player",
      body: `<p class="hint">This adds <strong>${fmt(Number(v.amount))} ${esc(v.kind)}</strong> to all ${ctx.state.players.length} tracked players.</p>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button><button class="btn btn--primary" data-ok type="button">Award everyone</button>`,
      onMount(modal, close) {
        modal.querySelector("[data-cancel]").addEventListener("click", close);
        modal.querySelector("[data-ok]").addEventListener("click", () => {
          close();
          ctx.action("awardAll", { amount: Number(v.amount), kind: v.kind });
        });
      },
    });
  });

  root.querySelectorAll("[data-bounty]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const target = ctx.state.players.find((p) => p.id === btn.dataset.bounty);
      if (!target) return;
      openModal({
        title: `Place bounty on ${target.gamertag}`,
        body: `<div class="field"><label>Bounty amount (coins)</label><input type="number" id="bounty-amount" value="2500" step="250" min="100"></div>
               <p class="hint">The full amount is paid to whoever kills them next. Players can bond out from the player dashboard.</p>`,
        footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button><button class="btn btn--primary" data-ok type="button">Place bounty</button>`,
        onMount(modal, close) {
          modal.querySelector("[data-cancel]").addEventListener("click", close);
          modal.querySelector("[data-ok]").addEventListener("click", () => {
            const amount = Number(modal.querySelector("#bounty-amount").value);
            close();
            ctx.action("bounty", { playerId: target.id, amount, placedBy: "Admin" });
          });
        },
      });
    }),
  );

  root.querySelectorAll("[data-clear]").forEach((btn) =>
    btn.addEventListener("click", () => ctx.action("clearBounty", { bountyId: btn.dataset.clear })),
  );

  root.querySelector("#bounty-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = formValues(e.target);
    ctx.action("bounty", { playerId: v.playerId, amount: Number(v.amount), placedBy: "Admin" });
    e.target.reset();
  });
}
