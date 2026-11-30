import { esc, fmt, compact, timeAgo, icon, toast } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

// Economy: the real KOBAbot economy for the connected Discord. Each server owner sets what players earn and lose
// (playtime pay and how often, booster multiplier, kill rewards, death penalty…), sees the coins in circulation, and
// can give or take coins from one member.

export const title = "Economy";
export const subtitle = "What players earn and lose, and the coins in circulation";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

const GROUPS = [
  ["playtime", "Time played", "Coins for online players with a linked console account"],
  ["kills", "Kills and deaths", "Rewards for kills, and how much of the wallet a death costs"],
  ["other", "Daily, transfers and bounties", ""],
];

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">The economy is set by the server owner.</p></section>`;
  if (!ctx.session.guildId) return `<section class="card"><div class="empty">Connect your Discord server in <a href="#/owner">Plan &amp; billing</a> to set your economy.</div></section>`;
  return `<div class="econ" data-econ>
    <div class="grid cols-4" data-stats>
      ${["Players with coins", "In wallets", "In banks", "In circulation"].map((label) => `<div class="stat"><div class="stat__label">${label}</div><div class="stat__value">…</div></div>`).join("")}
    </div>
    <form class="card econ__rates" data-rates novalidate>
      <div class="card-head">
        <div><h3>Earn and penalty rates</h3><p>Your server only. KOBAbot uses the new values within a minute.</p></div>
        <span class="tag" data-currency>coins</span>
      </div>
      <div data-fields><p class="hint">Loading your rates…</p></div>
      <div class="auto__foot"><button class="btn btn--primary btn--sm" type="submit" disabled>Save rates</button></div>
    </form>
    <div class="grid split-2-1">
      <section class="card card--flush">
        <div class="card-head" style="padding:16px 16px 0"><div><h3>Richest players</h3><p>Wallet and bank · top 8</p></div></div>
        <div class="table-wrap" data-top><p class="hint" style="padding:16px">Loading…</p></div>
      </section>
      <section class="card">
        <div class="card-head"><div><h3>Give or take coins</h3><p>From one Discord member</p></div></div>
        <form class="stack" data-award novalidate>
          <div class="field"><label for="ec-who">Member</label><input id="ec-who" data-who placeholder="Type 2+ letters of their name" autocomplete="off" list="ec-members"><datalist id="ec-members"></datalist></div>
          <div class="grid cols-2">
            <div class="field"><label for="ec-amount">Amount</label><input id="ec-amount" name="amount" type="number" min="1" step="1" value="500"></div>
            <div class="field"><label for="ec-reason">Reason (optional)</label><input id="ec-reason" name="reason" maxlength="100"></div>
          </div>
          <p class="hint" data-balance></p>
          <div class="row"><button class="btn btn--primary btn--sm" type="submit" data-mode="give">Give</button><button class="btn btn--ghost btn--sm" type="button" data-mode="take">Take</button></div>
        </form>
      </section>
    </div>
    <section class="card">
      <div class="card-head"><div><h3>Where coins came from</h3><p>Last 30 days</p></div></div>
      <div data-flows><p class="hint">Loading…</p></div>
    </section>
  </div>`;
}

function fieldMarkup(field) {
  const id = `ec-${field.path.replace(/\W/g, "-")}`;
  if (field.type === "boolean") {
    return `<label class="toggle-row auto__toggle"><span class="toggle-row__text"><strong>${esc(field.label)}</strong><span>Off stops playtime pay on this server</span></span><span class="switch"><input type="checkbox" data-path="${esc(field.path)}" ${field.value ? "checked" : ""}><span></span></span></label>`;
  }
  return `<div class="field"><label for="${id}">${esc(field.label)}</label><input id="${id}" type="number" step="1" min="${field.min}" max="${field.max}" value="${esc(field.value)}" data-path="${esc(field.path)}"></div>`;
}

function drawRates(form, view) {
  form.querySelector("[data-currency]").textContent = view.currency || "coins";
  const toggle = view.fields.find((field) => field.type === "boolean");
  form.querySelector("[data-fields]").innerHTML = GROUPS.map(([group, label, hint]) => {
    const fields = view.fields.filter((field) => field.group === group);
    return `<fieldset class="econ__group"><legend>${esc(label)}</legend>${hint ? `<p class="hint">${esc(hint)}</p>` : ""}
      ${group === "playtime" && toggle ? fieldMarkup(toggle) : ""}
      <div class="auto__grid">${fields.map(fieldMarkup).join("")}</div></fieldset>`;
  }).join("");
  form.querySelector("[type=submit]").disabled = false;
}

function drawOverview(page, data) {
  const t = data.totals;
  page.querySelector("[data-stats]").innerHTML = [
    ["Players with coins", fmt(t.players), data.scopeLabel || ""],
    ["In wallets", compact(t.wallet), "at risk from the death penalty"],
    ["In banks", compact(t.bank), "safe from death"],
    ["In circulation", compact(t.circulation), `wallet cap ${compact(data.walletCap)}`],
  ].map(([label, value, foot], index) => `<div class="stat${index === 3 ? " stat--accent" : ""}"><div class="stat__label">${index === 3 ? icon("coins") + " " : ""}${label}</div><div class="stat__value">${value}</div><div class="stat__foot">${esc(foot)}</div></div>`).join("");
  page.querySelector("[data-top]").innerHTML = data.top.length
    ? `<table><thead><tr><th>Player</th><th class="num">Wallet</th><th class="num">Bank</th><th class="num">Level</th></tr></thead><tbody>${data.top.map((row) => `<tr><td><strong>${esc(row.name || `Member ${row.userId}`)}</strong></td><td class="num">${fmt(row.wallet)}</td><td class="num dim">${fmt(row.bank)}</td><td class="num dim">${fmt(row.level)}</td></tr>`).join("")}</tbody></table>`
    : `<div class="empty" style="margin:16px">Nobody has earned coins yet.</div>`;
  page.querySelector("[data-flows]").innerHTML = data.flows30d.length
    ? `<div class="table-wrap"><table><thead><tr><th>Source</th><th class="num">Earned</th><th class="num">Spent</th><th class="num">Times</th></tr></thead><tbody>${data.flows30d.map((row) => `<tr><td>${esc(row.label)}</td><td class="num">${fmt(row.earned)}</td><td class="num dim">${fmt(row.spent)}</td><td class="num dim">${fmt(row.count)}</td></tr>`).join("")}</tbody></table></div>
       ${data.recent.length ? `<p class="hint" style="margin-top:10px">Latest: ${data.recent.slice(0, 4).map((row) => `${esc(row.name || "a member")} ${row.amount > 0 ? "+" : ""}${fmt(row.amount)} (${esc(row.label)}, ${timeAgo(row.at)})`).join(" · ")}</p>` : ""}`
    : `<div class="empty">No coins have moved in the last 30 days.</div>`;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-econ]");
  if (!page) return;
  const guild = encodeURIComponent(ctx.session.guildId);
  const form = page.querySelector("[data-rates]");
  const award = page.querySelector("[data-award]");
  let members = [];
  let chosen = null;

  const loadOverview = () => bridgeGet(`guilds/${guild}/economy`).then((res) => res.ok && drawOverview(page, res));
  bridgeGet(`guilds/${guild}/economy/rates`).then((res) => {
    if (!res.ok) return (form.querySelector("[data-fields]").innerHTML = `<p class="hint">${esc(res.error || "KOBAbot did not answer. Check Bot setup.")}</p>`);
    drawRates(form, res);
  });
  loadOverview();

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = Object.fromEntries([...form.querySelectorAll("[data-path]")].map((input) => [input.dataset.path, input.type === "checkbox" ? input.checked : Number(input.value)]));
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/economy/rates`, "PUT", { values });
    button.disabled = false;
    if (!res.ok) return toast(res.error || "Those rates could not be saved.", "error");
    drawRates(form, res);
    toast("Rates saved. KOBAbot uses them within a minute.");
  });

  const who = award.querySelector("[data-who]");
  let searchTimer = 0;
  const pick = async () => {
    chosen = members.find((member) => member.name === who.value || member.username === who.value || member.id === who.value.trim()) ?? null;
    const balance = award.querySelector("[data-balance]");
    if (!chosen) return (balance.textContent = "");
    const res = await bridgeGet(`guilds/${guild}/coins/${encodeURIComponent(chosen.id)}`);
    balance.textContent = res.ok ? `${chosen.name}: ${fmt(res.wallet)} in wallet, ${fmt(res.bank)} in bank.` : "";
  };
  who.addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = who.value.trim();
    if (members.some((member) => member.name === who.value)) return pick();
    chosen = null;
    award.querySelector("[data-balance]").textContent = "";
    if (q.length < 2) return;
    searchTimer = setTimeout(async () => {
      const res = await bridgeGet(`guilds/${guild}/moderation/members?q=${encodeURIComponent(q)}`);
      members = (res.ok ? res.members : []).filter((member) => !member.bot);
      award.querySelector("#ec-members").innerHTML = members.map((member) => `<option value="${esc(member.name)}">@${esc(member.username || "")}</option>`).join("");
    }, 250);
  });
  who.addEventListener("change", pick);

  const send = async (mode) => {
    if (!chosen) return toast("Choose a member from the list first.", "error");
    const amount = Number(award.elements.amount.value);
    if (!Number.isInteger(amount) || amount < 1) return toast("Enter a whole number of coins.", "error");
    const res = await bridgeSend(`guilds/${guild}/coins/${mode}`, "POST", { userId: chosen.id, amount, reason: award.elements.reason.value });
    if (!res.ok) return toast(res.error || "That did not work.", "error");
    award.querySelector("[data-balance]").textContent = `${chosen.name}: ${fmt(res.wallet)} in wallet, ${fmt(res.bank)} in bank.`;
    toast(`${mode === "give" ? "Gave" : "Took"} ${fmt(amount)} ${mode === "give" ? "to" : "from"} ${chosen.name}.`);
    loadOverview();
  };
  award.addEventListener("submit", (event) => {
    event.preventDefault();
    send("give");
  });
  award.querySelector('[data-mode="take"]').addEventListener("click", () => send("take"));
}
