import { esc, fmt, icon, confirmDialog, typedConfirm, formValues, dateTime } from "../ui.js";
import { featureToggle, bindFeatureToggles, featureName } from "./shared.js";

export const title = "Settings";
export const subtitle = "RCON connection, feature switches and wipe controls";

const WIPE_COPY = {
  stats: "Kills, deaths, scientist kills, playtime and the kill feed are cleared for every player.",
  economy: "Wallets, bank balances and XP are reset for every player.",
  battlepass: "Free and VIP claim counters return to zero. Player XP is untouched.",
  all: "Stats, economy, battle pass claims and bounties are reset for every player. Kits, store items, bans and settings are kept.",
};

export function render(state) {
  const s = state;
  const features = Object.keys(s.features);
  return `
  <div class="grid split-1-2">
    <section class="card">
      <div class="card-head"><div><h3>Server connection</h3><p>Found in your Nitrado / GPortal panel</p></div><span class="tag ${s.server.status === "online" ? "tag--green" : "tag--red"}">${esc(s.server.status)}</span></div>
      <form id="server-form" class="stack">
        <div class="field"><label>Server name</label><input type="text" name="name" value="${esc(s.server.name)}"></div>
        <div class="grid cols-2">
          <div class="field"><label>RCON host</label><input type="text" name="host" value="${esc(s.server.host)}"></div>
          <div class="field"><label>RCON port</label><input type="number" name="rconPort" value="${s.server.rconPort}" min="1" max="65535"></div>
        </div>
        <div class="grid cols-2">
          <div class="field"><label>Platform</label>
            <select name="platform">${["PS5 / Xbox", "PS5", "Xbox"].map((p) => `<option ${p === s.server.platform ? "selected" : ""}>${p}</option>`).join("")}</select>
          </div>
          <div class="field"><label>RCON password</label><input type="password" name="password" value="••••••••••" autocomplete="off"></div>
        </div>
        <div class="row">
          <button class="btn btn--sm btn--primary" type="submit">Save connection</button>
          <button class="btn btn--sm btn--ghost" type="button" id="test-rcon">Test RCON</button>
        </div>
      </form>
      <div class="note note--warn" style="margin-top:14px">${icon("bolt")} <span>This build runs a simulated RCON source. Replace <span class="mono">simulateTick()</span> in <span class="mono">server.ts</span> with your Nitrado/GPortal socket to go live — the API and dashboard stay identical.</span></div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>Systems</h3><p>Every feature is independently switchable</p></div><span class="tag">${features.filter((f) => s.features[f]).length} / ${features.length} on</span></div>
      <div class="grid cols-2" style="gap:0 22px">
        ${features.map((key) => featureToggle({ key, label: featureName(key), on: s.features[key] })).join("")}
      </div>
    </section>
  </div>

  <div class="grid split-2-1">
    <section class="card">
      <div class="card-head"><div><h3>Wipe controls</h3><p>Granular resets — config and bans are kept</p></div></div>
      <div class="grid cols-2">
        ${[
          ["stats", "Stats only", "Kills, deaths, scientist kills, playtime and the kill feed."],
          ["economy", "Economy only", "Wallets, bank balances and XP."],
          ["battlepass", "Battle pass", "Claim counters for both tracks."],
          ["all", "Full wipe", "Stats, economy, battle pass and bounties."],
        ]
          .map(
            ([scope, title, desc]) => `<div class="card">
              <strong style="font-size:12.5px">${title}</strong>
              <p class="hint" style="margin:5px 0 10px">${desc}</p>
              <button class="btn btn--xs btn--danger" data-wipe="${scope}">${scope === "all" ? "Run full wipe" : `Wipe ${scope}`}</button>
            </div>`,
          )
          .join("")}
      </div>
      <div class="divider" style="margin:14px 0"></div>
      <div class="row row--between">
        <div><strong style="font-size:12.5px">Reset demo data</strong><p class="hint">Restore the seeded server, players and logs.</p></div>
        <button class="btn btn--sm btn--danger" id="reset-demo">Reset everything</button>
      </div>
    </section>

    <section class="card">
      <div class="card-head"><div><h3>System info</h3><p>Runtime and API</p></div></div>
      <dl class="kv">
        <dt>App version</dt><dd>${esc(s.meta.version)}</dd>
        <dt>Tracked players</dt><dd>${fmt(s.derived.tracked)}</dd>
        <dt>Console buffer</dt><dd>${fmt(s.console.length)} lines</dd>
        <dt>Audit entries</dt><dd>${fmt(s.audit.length)}</dd>
        <dt>Bot</dt><dd>${s.derived.botOnline ? "connected" : "offline"}</dd>
        <dt>API</dt><dd>/api/state</dd>
        <dt>Storage</dt><dd>data/db.json</dd>
        <dt>Wipe cycle</dt><dd>monthly</dd>
      </dl>
      <div class="divider" style="margin:12px 0"></div>
      <div class="card-head" style="margin-bottom:6px"><div><h3 style="font-size:12px">Audit log</h3></div><span class="hint">latest ${Math.min(6, s.audit.length)}</span></div>
      <div class="stack" style="gap:7px">
        ${s.audit
          .slice(0, 6)
          .map(
            (a) => `<div class="row row--between">
              <div class="stack" style="gap:0">
                <span style="font-size:11.5px">${esc(a.action)}</span>
                <span class="hint">${esc(a.actor)} · ${esc(a.detail)}</span>
              </div>
              <span class="hint nowrap">${dateTime(a.ts)}</span>
            </div>`,
          )
          .join("")}
      </div>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  bindFeatureToggles(root, ctx);

  root.querySelector("#server-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const v = formValues(e.target);
    ctx.action("settings", { name: v.name, host: v.host, rconPort: Number(v.rconPort), platform: v.platform });
  });

  root.querySelector("#test-rcon")?.addEventListener("click", () => ctx.action("console", { command: "server.info" }));

  root.querySelectorAll("[data-wipe]").forEach((btn) =>
    btn.addEventListener("click", async () => {
      const scope = btn.dataset.wipe;
      const yes =
        scope === "all"
          ? await typedConfirm({
              title: "Full server wipe",
              message: `${WIPE_COPY.all}<br><br><strong>This cannot be undone.</strong>`,
              word: "WIPE",
              confirmLabel: "Run full wipe",
            })
          : await confirmDialog({
              title: `Wipe ${scope}?`,
              message: `${WIPE_COPY[scope]} This cannot be undone.`,
              confirmLabel: `Wipe ${scope}`,
              danger: true,
            });
      if (yes) ctx.action("wipe", { scope });
    }),
  );

  root.querySelector("#reset-demo")?.addEventListener("click", async () => {
    const yes = await confirmDialog({
      title: "Reset demo data?",
      message: "All players, kits, events, store items and logs return to their seeded state.",
      confirmLabel: "Reset everything",
      danger: true,
    });
    if (yes) ctx.action("resetDemo");
  });
}
