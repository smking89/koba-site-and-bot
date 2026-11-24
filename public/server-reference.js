const QUOTE = (value) => `"${String(value).replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

const MODIFIER_META = {
  collection: { step: "0.1", max: "3", hint: "Amount collected from nodes/plants. Maximum 3×." },
  cookamount: { step: "0.1", hint: "Furnace yield multiplier for this item." },
  cookspeed: { step: "0.1", hint: "Furnace processing speed multiplier for this item." },
  craftspeed: { step: "0.1", hint: "Crafting speed multiplier for this item." },
  crafttime: { step: "1", hint: "Absolute crafting time in seconds. This overrides normal craft time." },
  gather: { step: "0.1", hint: "Direct harvest yield multiplier for this item." },
  loot: { step: "0.1", hint: "Loot container yield multiplier for this item." },
  tool: { step: "0.1", hint: "Resources collected per hit with this tool." },
  workbenchlevel: { step: "1", hint: "Workbench tier required to craft this item." },
};

const RECYCLERS = [
  { id: "dome_recycler", name: "Dome", description: "Recycler at the Dome monument." },
  { id: "fishing_village_large_recycler", name: "Large Fishing Village", description: "Recycler at the large fishing village." },
  { id: "fishing_village_small_recycler", name: "Small Fishing Villages", description: "Recyclers at the small fishing villages." },
  { id: "oilrig_large_recycler", name: "Large Oil Rig", description: "Recycler on the large oil rig." },
  { id: "oilrig_small_recycler", name: "Small Oil Rig", description: "Recycler on the small oil rig." },
  { id: "stables_recycler", name: "Stables and Ranch", description: "Recycler at the Stables (large barn) and Ranch." },
  { id: "cargoship_recycler", name: "Cargo Ship", description: "Recycler on both Cargo Ship variants." },
];

const VEHICLE_COMMANDS = [
  { key: "bike.doplayerdamage", description: "Whether bikes damage players on collision.", arg: "toggle", defaultValue: "1" },
  { key: "bike.motorbikemonumentpopulation", description: "Motorbike population at monuments.", arg: "number", defaultValue: "1" },
  { key: "bike.outsidedecayminutes", description: "Decay time for bikes placed outside, in minutes.", arg: "number", defaultValue: "1440" },
  { key: "bike.pedalmonumentpopulation", description: "Bicycle population at monuments.", arg: "number", defaultValue: "1" },
  { key: "bike.pedalroadsidepopulation", description: "Bicycle population for roadside spawns.", arg: "number", defaultValue: "1" },
  { key: "bike.playerdamageragdolltheshold", description: "Collision damage required to ragdoll a player on a bike.", arg: "number", defaultValue: "10" },
  { key: "traincar.trainturretinaccuratepervelocity", description: "Chance for train turrets to miss per m/s of velocity.", arg: "number", defaultValue: "0.1" },
  { key: "traincouplingcontroller.max_couple_speed", description: "Maximum velocity difference for train cars to couple.", arg: "number", defaultValue: "9" },
  { key: "vehicle.fixcars", description: "Instantly repair all applicable cars on the map.", arg: null, defaultValue: "" },
  { key: "vehicle.killcars", description: "Instantly destroy all applicable cars on the map.", arg: null, defaultValue: "" },
  { key: "vehicle.killmotorbikes", description: "Destroy all spawned motorbikes.", arg: null, defaultValue: "" },
  { key: "vehicle.killpushbikes", description: "Destroy all spawned bicycles.", arg: null, defaultValue: "" },
  { key: "vehicle.killtrains", description: "Kill all train cars in the world.", arg: null, defaultValue: "" },
  { key: "vehicle.trainskeeprunning", description: "Whether trains keep moving when nobody is on them.", arg: "toggle", defaultValue: "0" },
];

const MODERATION_COMMANDS = [
  { key: "construct.nukebuilding", description: "Obliterate a target building. Find the building ID with getbuildinginfo.", arg: "text", placeholder: "Building ID", auth: "Admin" },
  { key: "entity.deleteby", description: "Remove every building created by a player or PSN ID.", arg: "text", placeholder: "Gamertag / PSN ID", auth: "Admin" },
  { key: "global.adminid", description: "Set a target player to Admin.", arg: "text", placeholder: "Gamertag / PSN ID", auth: "Admin" },
  { key: "global.moderatorid", description: "Grant a target player Moderator (tier 2) auth.", arg: "text", placeholder: "Gamertag / PSN ID", auth: "Admin" },
  { key: "global.ownerid", description: "Set a target player to Owner.", arg: "text", placeholder: "Gamertag / PSN ID", auth: "Owner" },
  { key: "vis.damage", description: "Toggle damage debug lines. Set to 1 for damage text to work.", arg: "toggle", defaultValue: "0", auth: "Owner" },
  { key: "vis.damagetext", description: "Toggle the damage debug display.", arg: "toggle", defaultValue: "0", auth: "Owner" },
  { key: "vis.lineofsight", description: "Toggle the line-of-sight debug display.", arg: "toggle", defaultValue: "0", auth: "Owner" },
];

const ZONE_EDIT_SETTINGS = [
  { key: "enabled", label: "enabled · active", placeholder: "0 or 1", value: "1", kind: "toggle" },
  { key: "position", label: "position · centre", placeholder: "(500,35,90)", value: "(500,35,90)" },
  { key: "rotation", label: "rotation · yaw", placeholder: "45", value: "45" },
  { key: "type", label: "type · box or sphere", placeholder: "box", value: "box" },
  { key: "size", label: "size · dimensions or radius", placeholder: "(225,150,150)", value: "(225,150,150)" },
  { key: "allowpvpdamage", label: "allowpvpdamage", placeholder: "0 or 1", value: "1", kind: "toggle" },
  { key: "allownpcdamage", label: "allownpcdamage", placeholder: "0 or 1", value: "0", kind: "toggle" },
  { key: "radiationdamage", label: "radiationdamage · per tick", placeholder: "25", value: "25" },
  { key: "allowbuildingdamage", label: "allowbuildingdamage", placeholder: "0 or 1", value: "1", kind: "toggle" },
  { key: "allowbuilding", label: "allowbuilding", placeholder: "0 or 1", value: "0", kind: "toggle" },
  { key: "showarea", label: "showarea · visible boundary", placeholder: "0 or 1", value: "1", kind: "toggle" },
  { key: "color", label: "color · RGB", placeholder: "(255,0,255)", value: "(255,0,255)" },
  { key: "showchatmessage", label: "showchatmessage", placeholder: "0 or 1", value: "1", kind: "toggle" },
  { key: "entermessage", label: "entermessage", placeholder: "Welcome to the zone!", value: "Welcome to the zone!", kind: "message" },
  { key: "leavemessage", label: "leavemessage", placeholder: "See you later!", value: "See you later!", kind: "message" },
];

const root = document.querySelector(".reference-page");

function readText(node) {
  return node ? node.textContent.trim() : "";
}

function copyFallback(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "absolute";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    copyFallback(text);
  }
}

if (root) {
  const $$ = (selector, parent = root) => parent.querySelector(selector);
  const $$all = (selector, parent = root) => [...parent.querySelectorAll(selector)];
  let feedbackTimer = 0;

  function flash(node, message = "Copied.") {
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    clearTimeout(feedbackTimer);
    feedbackTimer = window.setTimeout(() => {
      node.hidden = true;
    }, 2200);
  }

  // Tabs
  const tabButtons = $$all("[data-ref-tab]");
  const panels = $$all("[data-ref-panel]");
  const tabNames = new Set(tabButtons.map((button) => button.dataset.refTab));

  function activateTab(name, updateHash = true) {
    if (!tabNames.has(name)) return;
    for (const button of tabButtons) {
      const active = button.dataset.refTab === name;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    }
    for (const panel of panels) {
      const active = panel.dataset.refPanel === name;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    }
    if (updateHash) history.replaceState(null, "", `#${name}`);
  }

  for (const button of tabButtons) {
    button.addEventListener("click", () => activateTab(button.dataset.refTab));
    button.addEventListener("keydown", (event) => {
      const index = tabButtons.indexOf(button);
      if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
      event.preventDefault();
      const next = tabButtons[(index + (event.key === "ArrowRight" ? 1 : -1) + tabButtons.length) % tabButtons.length];
      next.focus();
      activateTab(next.dataset.refTab);
    });
  }

  const initialTab = location.hash.replace("#", "");
  if (tabNames.has(initialTab)) activateTab(initialTab, false);
  window.addEventListener("hashchange", () => {
    const name = location.hash.replace("#", "");
    if (tabNames.has(name)) activateTab(name, false);
  });

  // Generic copy buttons used by the static command blocks.
  for (const button of $$all("[data-copy-code]")) {
    button.addEventListener("click", async () => {
      const block = button.closest("[data-code-block]");
      const code = block?.querySelector("code");
      if (!code) return;
      await copy(code.textContent);
      const original = button.textContent;
      button.textContent = "Copied";
      window.setTimeout(() => {
        button.textContent = original;
      }, 1800);
    });
  }

  // Modifiers
  const modItem = $$("[data-mod-item]");
  const modType = $$("[data-mod-type]");
  const modValue = $$("[data-mod-value]");
  const modHint = $$("[data-mod-hint]");
  const modOutput = $$("[data-mod-output]");
  const modCopy = $$("[data-mod-copy]");
  const modCopied = $$("[data-mod-copied]");

  function updateModifier() {
    const meta = MODIFIER_META[modType.value] ?? {};
    modValue.step = meta.step ?? "0.1";
    if (meta.max) modValue.max = meta.max;
    else modValue.removeAttribute("max");
    modHint.textContent = meta.hint ?? "Relative scale for this modifier.";
    const item = modItem.value.trim();
    const value = modValue.value.trim();
    const command = item && value ? `modifiers.setmodifier ${QUOTE(item)} ${modType.value} ${QUOTE(value)}` : "Enter an item and value to build the command.";
    modOutput.textContent = command;
    modCopy.disabled = !item || !value;
  }

  modItem.addEventListener("input", updateModifier);
  modValue.addEventListener("input", updateModifier);
  modType.addEventListener("change", updateModifier);
  modCopy.addEventListener("click", () => {
    if (modCopy.disabled) return;
    copy(modOutput.textContent).then(() => flash(modCopied));
  });
  updateModifier();

  // Recyclers
  const recyclerList = $$("[data-recycler-list]");
  const recyclerOutput = $$("[data-recycler-output]");
  const recyclerCount = $$("[data-recycler-count]");
  const recyclerCopy = $$("[data-recycler-copy]");
  const recyclerCopied = $$("[data-recycler-copied]");

  recyclerList.innerHTML = RECYCLERS.map(({ id, name, description }) => `
    <div class="ref-recycler" data-recycler-row>
      <label class="ref-recycler__check">
        <input type="checkbox" value="${id}" data-recycler-check />
        <span><strong>${name}</strong><small>${description}</small><code>${id}</code></span>
      </label>
      <select data-recycler-action aria-label="Recycler action for ${name}">
        <option value="enable">Enable</option>
        <option value="disable">Disable</option>
        <option value="force">Force now</option>
      </select>
    </div>`).join("");

  function updateRecyclers() {
    const selected = $$all("[data-recycler-check]:checked", recyclerList);
    const lines = selected.map((checkbox) => {
      const row = checkbox.closest("[data-recycler-row]");
      const action = row.querySelector("[data-recycler-action]").value;
      const command = action === "disable" ? "disableconfig" : action === "force" ? "forcespawnconfig" : "enableconfig";
      return `monumentspawns.${command} ${QUOTE(checkbox.value)}`;
    });
    recyclerOutput.textContent = lines.length ? lines.join("\n") : "Select at least one recycler config.";
    recyclerCount.textContent = `${lines.length} selected`;
    recyclerCopy.disabled = !lines.length;
  }

  recyclerList.addEventListener("change", updateRecyclers);
  $$("[data-recycler-all]").addEventListener("click", () => {
    for (const checkbox of $$all("[data-recycler-check]", recyclerList)) checkbox.checked = true;
    updateRecyclers();
  });
  $$("[data-recycler-none]").addEventListener("click", () => {
    for (const checkbox of $$all("[data-recycler-check]", recyclerList)) checkbox.checked = false;
    updateRecyclers();
  });
  recyclerCopy.addEventListener("click", () => {
    if (recyclerCopy.disabled) return;
    copy(recyclerOutput.textContent).then(() => flash(recyclerCopied));
  });
  updateRecyclers();

  // Generic command builders for vehicles and moderation.
  function initCommandSection(prefix, commands) {
    const select = $$(`[data-${prefix}-command]`);
    const value = $$(`[data-${prefix}-value]`);
    const valueLabel = $$(`[data-${prefix}-value-label]`);
    const output = $$(`[data-${prefix}-output]`);
    const copyButton = $$(`[data-${prefix}-copy]`);
    const copied = $$(`[data-${prefix}-copied]`);
    const list = $$(`[data-${prefix}-list]`);
    const search = $$(`[data-${prefix}-search]`);
    const count = $$(`[data-${prefix}-count]`);

    select.innerHTML = commands.map((command) => `<option value="${command.key}">${command.key} · ${command.description}</option>`).join("");

    const current = () => commands.find((command) => command.key === select.value) ?? commands[0];
    const valueLabelFor = (command) => command.arg === "text" ? (command.placeholder || "ID") : command.arg === "toggle" ? "0 or 1" : command.arg === "number" ? "Number" : "No value";

    function format(command, raw) {
      if (!command.arg) return command.key;
      const supplied = String(raw ?? "").trim() || command.placeholder || command.defaultValue || "";
      return command.arg === "text" ? `${command.key} ${QUOTE(supplied)}` : `${command.key} ${supplied}`;
    }

    function update() {
      const command = current();
      const hasArg = Boolean(command.arg);
      value.hidden = !hasArg;
      valueLabel.textContent = valueLabelFor(command);
      value.disabled = !hasArg;
      if (!hasArg) value.value = "";
      const commandText = format(command, value.value);
      output.textContent = commandText;
      copyButton.disabled = !commandText;
    }

    function loadCommand() {
      const command = current();
      value.value = command.defaultValue || "";
      update();
    }

    select.addEventListener("change", loadCommand);
    value.addEventListener("input", update);
    copyButton.addEventListener("click", () => {
      if (copyButton.disabled) return;
      copy(output.textContent).then(() => flash(copied));
    });

    list.innerHTML = commands.map((command) => {
      const meta = command.arg === "text" ? command.placeholder : command.arg === "toggle" ? "0 or 1" : command.arg === "number" ? "Number" : "No value";
      return `<div class="ref-command" data-search="${command.key} ${command.description}" data-command-key="${command.key}">
        <div class="ref-command__main">
          <div class="ref-command__top"><code>${command.key}</code>${command.auth ? `<span class="ref-badge">${command.auth}</span>` : ""}</div>
          <p>${command.description}</p>
          <span class="ref-command__meta">${meta}${command.defaultValue ? ` · default ${command.defaultValue}` : ""}</span>
        </div>
        <button class="ref-copy" type="button" data-command-copy="${command.key}" aria-label="Copy ${command.key}">Copy</button>
      </div>`;
    }).join("");

    for (const button of $$all("[data-command-copy]", list)) {
      button.addEventListener("click", () => {
        const command = commands.find((entry) => entry.key === button.dataset.commandCopy);
        if (!command) return;
        const text = format(command, command.defaultValue || command.placeholder || "");
        copy(text).then(() => {
          button.textContent = "Copied";
          window.setTimeout(() => {
            button.textContent = "Copy";
          }, 1600);
        });
      });
    }

    search.addEventListener("input", () => {
      const query = search.value.trim().toLowerCase();
      let visible = 0;
      for (const row of $$all("[data-command-key]", list)) {
        const match = !query || row.dataset.search.toLowerCase().includes(query);
        row.hidden = !match;
        if (match) visible += 1;
      }
      count.textContent = query ? `${visible} of ${commands.length} commands` : `${commands.length} commands`;
    });

    loadCommand();
    count.textContent = `${commands.length} commands`;
  }

  initCommandSection("vehicle", VEHICLE_COMMANDS);
  initCommandSection("moderation", MODERATION_COMMANDS);

  // Custom zones
  const zoneName = $$("[data-zone-name]");
  const zoneRotation = $$("[data-zone-rotation]");
  const zoneShape = $$("[data-zone-shape]");
  const zoneX = $$("[data-zone-x]");
  const zoneY = $$("[data-zone-y]");
  const zoneZ = $$("[data-zone-z]");
  const zoneSizeX = $$("[data-zone-size-x]");
  const zoneSizeY = $$("[data-zone-size-y]");
  const zoneSizeZ = $$("[data-zone-size-z]");
  const zoneRadius = $$("[data-zone-radius]");
  const zoneBoxFields = $$("[data-zone-box-fields]");
  const zoneSphereFields = $$("[data-zone-sphere-fields]");
  const zoneCreateOutput = $$("[data-zone-create-output]");
  const zoneCreateCopy = $$("[data-zone-create-copy]");
  const zoneCreateCopied = $$("[data-zone-create-copied]");

  function numberValue(node, fallback = 0) {
    const number = Number(node.value);
    return Number.isFinite(number) ? number : fallback;
  }

  function updateZoneCreate() {
    const isBox = zoneShape.value === "Box";
    zoneBoxFields.hidden = !isBox;
    zoneSphereFields.hidden = isBox;
    const name = zoneName.value.trim() || "Zone Name";
    const position = `(${numberValue(zoneX)},${numberValue(zoneY)},${numberValue(zoneZ)})`;
    const size = isBox
      ? `(${numberValue(zoneSizeX, 1)},${numberValue(zoneSizeY, 1)},${numberValue(zoneSizeZ, 1)})`
      : String(Math.max(1, numberValue(zoneRadius, 1)));
    const command = `zones.createcustomzone ${QUOTE(name)} ${position} ${numberValue(zoneRotation)} ${zoneShape.value} ${size} ${$$("[data-zone-pvp]").value} ${$$("[data-zone-npc]").value} ${Math.max(0, numberValue($$("[data-zone-radiation]")))} ${$$("[data-zone-building-damage]").value} ${$$("[data-zone-building]").value}`;
    zoneCreateOutput.textContent = command;
    zoneCreateCopy.disabled = false;
  }

  for (const input of [zoneName, zoneRotation, zoneX, zoneY, zoneZ, zoneSizeX, zoneSizeY, zoneSizeZ, zoneRadius, $$("[data-zone-radiation]")]) {
    input.addEventListener("input", updateZoneCreate);
  }
  for (const select of [zoneShape, $$("[data-zone-pvp]"), $$("[data-zone-npc]"), $$("[data-zone-building-damage]"), $$("[data-zone-building]")]) {
    select.addEventListener("change", updateZoneCreate);
  }
  zoneCreateCopy.addEventListener("click", () => {
    copy(zoneCreateOutput.textContent).then(() => flash(zoneCreateCopied));
  });
  updateZoneCreate();

  const zoneEditName = $$("[data-zone-edit-name]");
  const zoneEditSetting = $$("[data-zone-edit-setting]");
  const zoneEditValue = $$("[data-zone-edit-value]");
  const zoneEditHint = $$("[data-zone-edit-hint]");
  const zoneEditOutput = $$("[data-zone-edit-output]");
  const zoneEditCopy = $$("[data-zone-edit-copy]");
  const zoneEditCopied = $$("[data-zone-edit-copied]");

  zoneEditSetting.innerHTML = ZONE_EDIT_SETTINGS.map((setting) => `<option value="${setting.key}">${setting.label}</option>`).join("");
  zoneEditSetting.value = "showarea";

  function loadZoneEditSetting() {
    const setting = ZONE_EDIT_SETTINGS.find((entry) => entry.key === zoneEditSetting.value) ?? ZONE_EDIT_SETTINGS[0];
    zoneEditValue.value = setting.value;
    zoneEditValue.placeholder = setting.placeholder;
    zoneEditHint.textContent = setting.kind === "toggle" ? "Use 0 to disable or 1 to enable." : setting.key === "color" ? "RGB values from 0 to 255, for example (255,0,255)." : "Enter the value for this setting.";
    updateZoneEdit();
  }

  function updateZoneEdit() {
    const setting = ZONE_EDIT_SETTINGS.find((entry) => entry.key === zoneEditSetting.value) ?? ZONE_EDIT_SETTINGS[0];
    const name = zoneEditName.value.trim() || "Zone Name";
    const raw = zoneEditValue.value.trim() || setting.value;
    const value = setting.kind === "message" ? QUOTE(raw) : raw;
    zoneEditOutput.textContent = `zones.editcustomzone ${QUOTE(name)} ${setting.key} ${value}`;
  }

  zoneEditSetting.addEventListener("change", loadZoneEditSetting);
  zoneEditName.addEventListener("input", updateZoneEdit);
  zoneEditValue.addEventListener("input", updateZoneEdit);
  zoneEditCopy.addEventListener("click", () => copy(zoneEditOutput.textContent).then(() => flash(zoneEditCopied)));
  loadZoneEditSetting();

  // Scheduling
  const scheduleStart = $$("[data-schedule-start]");
  const scheduleEnd = $$("[data-schedule-end]");
  const scheduleRepeat = $$("[data-schedule-repeat]");
  const scheduleAmount = $$("[data-schedule-amount]");
  const scheduleCommand = $$("[data-schedule-command]");
  const scheduleParams = $$("[data-schedule-params]");
  const scheduleError = $$("[data-schedule-error]");
  const scheduleOutput = $$("[data-schedule-output]");
  const scheduleCopy = $$("[data-schedule-copy]");
  const scheduleCopied = $$("[data-schedule-copied]");
  const blockedCommands = new Set(["entity.spawn", "inventory.givedrop", "spawnitem"]);

  function utcStamp(date) {
    const pad = (value) => String(value).padStart(2, "0");
    return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
  }

  const initialStart = new Date();
  initialStart.setUTCMinutes(0, 0, 0);
  initialStart.setUTCHours(initialStart.getUTCHours() + 1);
  const initialEnd = new Date(initialStart);
  initialEnd.setUTCDate(initialEnd.getUTCDate() + 7);
  scheduleStart.value = utcStamp(initialStart);
  scheduleEnd.value = utcStamp(initialEnd);

  function updateSchedule() {
    const command = scheduleCommand.value.trim();
    const amount = Number(scheduleAmount.value);
    const start = scheduleStart.value.trim();
    const end = scheduleEnd.value.trim();
    const repeat = scheduleRepeat.value.trim();
    const datePattern = /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2}$/;
    const timePattern = /^\d{2}:\d{2}:\d{2}$/;
    let error = "";
    if (!datePattern.test(start) || !datePattern.test(end)) error = "Use DD/MM/YYYY HH:MM:SS for the start and end times.";
    else if (!timePattern.test(repeat)) error = "Repeat time must use HH:MM:SS.";
    else if (!Number.isInteger(amount) || amount < 1) error = "Repeat amount must be a positive whole number.";
    else if (!command) error = "Enter the command to schedule.";
    else if (blockedCommands.has(command)) error = `${command} cannot be scheduled.`;
    scheduleError.textContent = error;
    scheduleError.hidden = !error;
    if (error) {
      scheduleOutput.textContent = "Fix the values above to build the action.";
      scheduleCopy.disabled = true;
      return;
    }
    const params = scheduleParams.value.trim();
    scheduleOutput.textContent = `CreateAction ConVarSchedulerAction ${QUOTE(start)} ${QUOTE(end)} ${QUOTE(repeat)} ${amount} ${command}${params ? ` ${QUOTE(params)}` : ""}`;
    scheduleCopy.disabled = false;
  }

  for (const input of [scheduleStart, scheduleEnd, scheduleRepeat, scheduleAmount, scheduleCommand, scheduleParams]) {
    input.addEventListener("input", updateSchedule);
  }
  scheduleCopy.addEventListener("click", () => {
    if (scheduleCopy.disabled) return;
    copy(scheduleOutput.textContent).then(() => flash(scheduleCopied));
  });
  updateSchedule();
}