import { esc, icon, toast, timeAgo } from "../ui.js";
import { bridgeGet, bridgeSend } from "../api.js";

// Home teleports: players save where they stand as home and teleport back from Discord, /home or in-game chat.

export const title = "Home teleports";
export const subtitle = "Set home, go home, team homes, cooldowns and the combat lock";
/** Loads its own data from KOBAbot, so the dashboard's 5-second refresh leaves it alone. */
export const ownData = true;

export function render(state, ctx) {
  if (ctx.session?.role !== "owner") return `<section class="card"><p class="hint">Home teleports are set up from the Business dashboard.</p></section>`;
  if (!ctx.session?.guildId) return `<section class="card"><p class="hint">Connect your Discord server in <a href="#/owner">Plan &amp; billing</a> first.</p></section>`;
  return `<div class="homes" data-homes>
    <div data-homes-status></div>
    <form class="card homes__form" data-homes-form novalidate>
      <div class="card-head"><div><h3>Home teleports</h3><p>Players stand where they want their home, save it, and teleport back later. Works from the Discord <span class="mono">/home</span> panel, in-game chat commands, or a quick-chat phrase you choose.</p></div>
        <label class="switch"><input type="checkbox" name="enabled" aria-label="Home teleports on or off"><span></span></label></div>

      <h4 class="homes__h">Limits</h4>
      <div class="homes__grid">
        <div class="field"><label for="hm-cd">Cooldown between teleports (minutes)</label><input id="hm-cd" name="cooldownMinutes" type="number" min="0" max="1440" inputmode="numeric"></div>
        <div class="field"><label for="hm-cl">Combat lock (minutes)</label><input id="hm-cl" name="combatLockMinutes" type="number" min="0" max="120" inputmode="numeric"></div>
        <label class="toggle-row homes__toggle"><span class="toggle-row__text"><strong>Combat lock</strong><span>No teleports right after a fight</span></span><span class="switch"><input type="checkbox" name="combatLockEnabled"><span></span></span></label>
      </div>
      <p class="hint">The game server does not report damage to players, so the combat lock starts when KOBAbot sees the player in a fight: killing someone, or hitting something in a damage line your server logs.</p>

      <h4 class="homes__h">Team homes</h4>
      <div class="homes__grid">
        <label class="toggle-row homes__toggle"><span class="toggle-row__text"><strong>Team homes</strong><span>One shared home per team on each server</span></span><span class="switch"><input type="checkbox" name="teamHomes"><span></span></span></label>
        <div class="field"><label for="hm-who">Who can set the team home</label><select id="hm-who" name="teamHomeSetters"><option value="leader">Team leader only</option><option value="officers">Leader and officers</option><option value="everyone">Every team member</option></select></div>
      </div>

      <h4 class="homes__h">In-game chat</h4>
      <div class="homes__grid">
        <label class="toggle-row homes__toggle"><span class="toggle-row__text"><strong>Chat commands</strong><span>Players type these in game chat</span></span><span class="switch"><input type="checkbox" name="chatCommands"><span></span></span></label>
        <div class="field"><label for="hm-set">Set home</label><input id="hm-set" name="setCommand" maxlength="40" spellcheck="false"></div>
        <div class="field"><label for="hm-home">Go home</label><input id="hm-home" name="homeCommand" maxlength="40" spellcheck="false"></div>
        <div class="field"><label for="hm-tset">Set team home</label><input id="hm-tset" name="teamSetCommand" maxlength="40" spellcheck="false"></div>
        <div class="field"><label for="hm-team">Team home</label><input id="hm-team" name="teamHomeCommand" maxlength="40" spellcheck="false"></div>
      </div>
      <h4 class="homes__h">Quick-chat phrases <span class="hint">(optional)</span></h4>
      <div class="homes__grid">
        <div class="field"><label for="hm-qset">Set home</label><input id="hm-qset" name="quickChatSetHome" maxlength="80" spellcheck="false" placeholder="d11_quick_chat_…"></div>
        <div class="field"><label for="hm-qhome">Go home</label><input id="hm-qhome" name="quickChatHome" maxlength="80" spellcheck="false" placeholder="d11_quick_chat_…"></div>
        <div class="field"><label for="hm-qteam">Team home</label><input id="hm-qteam" name="quickChatTeamHome" maxlength="80" spellcheck="false" placeholder="d11_quick_chat_…"></div>
      </div>
      <p class="hint">A quick-chat phrase shows in the <a href="#/live">Live console</a> as a code like <span class="mono">d11_quick_chat_location_slot_2</span>. Copy the one you want here.</p>
      <div class="homes__foot"><button class="btn btn--primary" type="submit">Save home settings</button></div>
    </form>
    <section class="card">
      <div class="card-head"><div><h3>Saved homes</h3><p>Every home your players and teams have saved.</p></div><span class="tag" data-homes-count>…</span></div>
      <div class="homes__list" data-homes-list></div>
    </section>
  </div>`;
}

export function mount(root, ctx) {
  const page = root.querySelector("[data-homes]");
  if (!page) return;
  const guild = encodeURIComponent(ctx.session.guildId);
  const form = page.querySelector("[data-homes-form]");
  const list = page.querySelector("[data-homes-list]");

  const fill = (settings) => {
    for (const [name, value] of Object.entries(settings)) {
      const input = form.elements[name];
      if (!input) continue;
      if (input.type === "checkbox") input.checked = Boolean(value);
      else input.value = value ?? "";
    }
  };

  const renderHomes = (homes) => {
    page.querySelector("[data-homes-count]").textContent = `${homes.length} saved`;
    list.innerHTML = homes.length
      ? homes
          .map(
            (home) => `<div class="homes-row">
              <span class="tag ${home.ownerType === "team" ? "tag--amber" : ""}">${home.ownerType === "team" ? "Team" : "Player"}</span>
              <strong>${esc(home.label)}</strong>
              <span class="hint">${esc(home.server)} · ${esc(timeAgo(home.setAt))}</span>
              <span class="mono homes-row__pos">${Math.round(home.position.x)}, ${Math.round(home.position.z)}</span>
              <button class="btn btn--ghost btn--xs" type="button" data-remove='${esc(JSON.stringify({ serverId: home.serverId, ownerType: home.ownerType, ownerId: home.ownerId }))}'>Remove</button>
            </div>`,
          )
          .join("")
      : `<div class="empty">No homes saved yet.</div>`;
  };

  const load = async () => {
    const res = await bridgeGet(`guilds/${guild}/homes`);
    if (!res.ok) {
      page.querySelector("[data-homes-status]").innerHTML = `<div class="note note--warn"><span>${icon("bolt")}</span><div><strong>KOBAbot did not answer</strong><p class="hint" style="margin-top:4px">${esc(res.error || "Check that it is online.")}</p></div></div>`;
      return;
    }
    fill(res.settings);
    renderHomes(res.homes);
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = {};
    for (const input of form.elements) {
      if (!input.name) continue;
      body[input.name] = input.type === "checkbox" ? input.checked : input.type === "number" ? Number(input.value) : input.value.trim();
    }
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/homes`, "PUT", body);
    button.disabled = false;
    if (!res.ok) return toast(res.error || "The settings could not be saved.", "error");
    fill(res.settings);
    renderHomes(res.homes);
    ctx.reloadTools?.();
    toast(res.message || "Saved.");
  });

  list.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-remove]");
    if (!button) return;
    button.disabled = true;
    const res = await bridgeSend(`guilds/${guild}/homes/delete`, "POST", JSON.parse(button.dataset.remove));
    if (!res.ok) {
      button.disabled = false;
      return toast(res.error || "That home could not be removed.", "error");
    }
    renderHomes(res.homes);
    toast(res.message || "Removed.");
  });

  load();
}
