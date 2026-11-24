import { esc, fmt, icon, timeAgo, toast, confirmDialog } from "../ui.js";

export const title = "Bounties";
export function subtitle() {
  return "Place bounties from your wallet, or clear them as staff";
}

export function render(state, ctx) {
  const isOwner = ctx?.session?.role === "owner";
  const me = ctx?.session?.playerId ? state.players.find((player) => player.id === ctx.session.playerId) : null;
  const targets = state.leaderboard ?? state.players ?? [];

  return `
  <div class="grid cols-4">
    <div class="stat stat--accent"><div class="stat__label">${icon("coins")} Open bounties</div><div class="stat__value">${state.bounties.length}</div><div class="stat__foot">paid on the next kill</div></div>
    <div class="stat"><div class="stat__label">${icon("coins")} Total value</div><div class="stat__value">${fmt(state.bounties.reduce((total, bounty) => total + bounty.amount, 0))}</div><div class="stat__foot">coins in the pool</div></div>
    <div class="stat"><div class="stat__label">${icon("players")} Most wanted</div><div class="stat__value" style="font-size:18px">${esc([...state.bounties].sort((a, b) => b.amount - a.amount)[0]?.target ?? "—")}</div><div class="stat__foot">highest active bounty</div></div>
    <div class="stat"><div class="stat__label">${icon("coins")} Your wallet</div><div class="stat__value">${me ? fmt(me.coins) : "—"}</div><div class="stat__foot">${isOwner ? "staff view" : "bounty funds come from here"}</div></div>
  </div>

  <section class="card card--flush">
    <div class="card-head" style="padding:16px 16px 0"><div><h3>Active bounty board</h3><p>Kill the target to collect the whole bounty</p></div><span class="tag tag--green">live</span></div>
    <div class="table-wrap" style="margin-top:10px">
      <table><thead><tr><th>Target</th><th class="num">Bounty</th><th>Placed by</th><th>Placed</th><th></th></tr></thead>
        <tbody>
          ${state.bounties.length
            ? state.bounties.map((bounty) => `<tr>
                <td><div class="cell-player"><div class="pfp">${esc(bounty.target.slice(0, 2).toUpperCase())}</div><div class="cell-player__text"><strong>${esc(bounty.target)}</strong><span>open target</span></div></div></td>
                <td class="num" style="color:var(--accent-text);font-weight:700">${fmt(bounty.amount)}</td>
                <td class="dim">${esc(bounty.placedBy)}</td>
                <td class="dim">${timeAgo(bounty.ts)}</td>
                <td class="cell-actions">${isOwner ? `<button class="btn btn--xs btn--ghost" data-clear="${bounty.id}">Clear</button>` : ""}</td>
              </tr>`).join("")
            : `<tr><td colspan="5"><div class="empty">No active bounties. Place the first one below.</div></td></tr>`}
        </tbody>
      </table>
    </div>
  </section>

  <section class="card">
    <div class="card-head"><div><h3>${isOwner ? "Place a staff bounty" : "Place a bounty"}</h3><p>${isOwner ? "Staff bounties are paid from the server pool" : "The amount is taken from your wallet immediately"}</p></div></div>
    <form class="grid cols-3" data-bounty-form style="align-items:end">
      <div class="field"><label>Target</label><select name="targetId">${targets.filter((player) => player.id !== me?.id).map((player) => `<option value="${esc(player.id)}">${esc(player.gamertag)}${player.online ? " · online" : ""}</option>`).join("")}</select></div>
      <div class="field"><label>Amount (coins)</label><input type="number" name="amount" min="100" step="100" value="1000" required></div>
      <div class="field"><label>&nbsp;</label><button class="btn btn--sm btn--primary" type="submit">${icon("coins")} Place bounty</button></div>
    </form>
    ${me ? `<p class="hint" style="margin-top:10px">Wallet: ${fmt(me.coins)} coins · the bounty pays out automatically on the next valid kill.</p>` : ""}
  </section>`;
}

export function mount(root, ctx) {
  root.querySelector("[data-bounty-form]")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = new FormData(event.target);
    const amount = Number(values.get("amount"));
    const targetId = values.get("targetId");
    if (!targetId) return toast("Choose a target first.", "error");
    if (ctx.session?.role === "owner") ctx.action("bounty", { playerId: targetId, amount, placedBy: "Admin" });
    else ctx.action("playerBounty", { targetId, amount });
  });

  root.querySelectorAll("[data-clear]").forEach((button) =>
    button.addEventListener("click", async () => {
      const yes = await confirmDialog({ title: "Clear bounty?", message: "The target is no longer worth anything.", confirmLabel: "Clear bounty", danger: true });
      if (yes) ctx.action("clearBounty", { bountyId: button.dataset.clear });
    }),
  );
}
