// Public log-parser command generator. The format mirrors the common
// `[TAG][ADD][<@{discord_id}>][server]=[ACTION]` parser syntax, with a
// configurable tag so it can be pointed at the parser a server actually runs.

const root = document.querySelector(".pgen");
if (root) {
  const ACTION_LABELS = {
    "vip-add": "Grant VIP",
    "vip-remove": "Revoke VIP",
    "add-list": "Add to list",
    "remove-list": "Remove from list",
    "one-time": "One-time grant",
    "claim-wipe": "Wipe claims",
    fallout: "Fallout (Nuke)",
  };
  const CLAIM_LABELS = { kit: "Kit claims", dar: "DAR claims", recycler: "Recycler claims", all: "All claims" };
  const ONE_TIME_LABELS = {
    item: "Items",
    kit: "Kits",
    points: "Points / currency",
    recycler: "Recycler uses",
    teleport: "Teleport uses",
  };
  const LIST_LABELS = {
    zorplist: "Zorp list",
    kitlist: "Kit list",
    dar: "DAR lists",
    rider: "Rider list",
    pilot: "Pilot list",
    driver: "Driver list",
    "dar-individual": "Individual DAR list",
    tplist: "TP list",
    recyclerlist: "Recycler list",
  };
  const DAR_VEHICLES = [
    { id: "dar_horse", label: "Horse", command: "HORSE" },
    { id: "dar_rhib", label: "RHIB", command: "RHIB" },
    { id: "dar_mini", label: "Mini", command: "MINI" },
    { id: "dar_transport", label: "Transport", command: "SCRAPPY" },
    { id: "dar_modular", label: "Modular", command: "MODULAR" },
    { id: "dar_bike", label: "Bike", command: "BIKE" },
    { id: "dar_trike", label: "Trike", command: "TRIKE" },
    { id: "dar_motor", label: "Motor", command: "MOTOR" },
    { id: "dar_attack", label: "Attack", command: "ATTACK" },
  ];
  const TP_LOCATIONS = [
    ["TPNW", "NW"],
    ["TPN", "N"],
    ["TPNE", "NE"],
    ["TPW", "W"],
    ["TPHOME", "HOME"],
    ["TPE", "E"],
    ["TPSW", "SW"],
    ["TPS", "S"],
    ["TPSE", "SE"],
    ["TP_OUTPOST", "OUTPOST"],
    ["TP_EVENT", "EVENT"],
  ];
  const MESSAGE_ACTIONS = new Set(["vip-add", "add-list", "one-time", "claim-wipe", "fallout"]);

  const state = {
    action: null,
    claim: null,
    oneTime: null,
    list: null,
    darGroup: null,
    darMode: "claim",
    darPreset: null,
    darCommand: null,
    selectedVehicles: [],
    kitMode: "claim",
    kitPreset: null,
    kitTarget: "",
    tp: null,
    tpMode: "list",
    claimTarget: "",
  };
  let currentPanel = "action";
  let history = ["action"];
  let copiedTimer = null;

  const $ = (selector, scope = root) => scope.querySelector(selector);
  const $$ = (selector, scope = root) => [...scope.querySelectorAll(selector)];
  const panels = () => $$("[data-panel]");
  const panelFor = (name) => $(`[data-panel="${name}"]`);

  function clearErrors() {
    $$("[data-error]").forEach((error) => {
      error.hidden = true;
      error.textContent = "";
    });
  }

  function showError(message) {
    const panel = panelFor(currentPanel);
    const error = panel?.querySelector("[data-error]");
    if (!error) return;
    error.hidden = false;
    error.textContent = message;
    error.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function markSelected(selector, selected) {
    $$(selector, panelFor(currentPanel)).forEach((button) => button.classList.toggle("is-selected", Boolean(selected(button))));
  }

  function setStep(stage) {
    const order = ["action", "configure", "details", "result"];
    const index = Math.max(0, order.indexOf(stage));
    $$("[data-step]").forEach((step) => {
      const stepIndex = order.indexOf(step.dataset.step);
      step.classList.toggle("is-active", step.dataset.step === stage);
      step.classList.toggle("is-done", stepIndex < index);
    });
  }

  function renderContext() {
    const parts = [];
    if (state.action) parts.push(ACTION_LABELS[state.action]);
    if (state.claim) parts.push(CLAIM_LABELS[state.claim]);
    if (state.oneTime) parts.push(ONE_TIME_LABELS[state.oneTime]);
    if (state.list) parts.push(LIST_LABELS[state.list]);
    if (state.darGroup && state.list === "dar") parts.push(LIST_LABELS[state.darGroup]);
    if (state.kitTarget && state.kitMode === "claim") parts.push(state.kitTarget === "kits_all" ? "All kit claims" : state.kitTarget === "elitekits_all" ? "All elite kits" : state.kitTarget);
    if (state.kitTarget && state.kitMode === "kitlist") parts.push(`${state.kitTarget} kit list`);
    if (state.darCommand) parts.push(state.darCommand);
    if (state.selectedVehicles.length && state.darMode === "claim") parts.push(`${state.selectedVehicles.length} vehicles`);
    if (state.tp) parts.push(state.tp);
    const context = $("[data-context]");
    const value = $("[data-context-value]");
    if (!context || !value) return;
    context.hidden = parts.length === 0;
    value.textContent = parts.join(" · ");
  }

  function scrollToCard() {
    const card = $(".pgen-card");
    card?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  function showPanel(name, { push = true, scroll = true } = {}) {
    const panel = panelFor(name);
    if (!panel) return;
    if (push && history[history.length - 1] !== name) history.push(name);
    currentPanel = name;
    panels().forEach((entry) => entry.classList.toggle("is-active", entry === panel));
    clearErrors();
    setStep(panel.dataset.stage ?? "action");
    if (name === "details") prepareDetails();
    if (name === "dar") renderDar();
    if (name === "kit") renderKit();
    if (name === "tp") renderTp();
    if (name === "result") renderResult();
    renderContext();
    if (scroll) window.setTimeout(scrollToCard, 20);
  }

  function goBack() {
    if (history.length < 2) return;
    history.pop();
    const previous = history[history.length - 1];
    showPanel(previous, { push: false });
  }

  function resetState() {
    Object.assign(state, {
      action: null,
      claim: null,
      oneTime: null,
      list: null,
      darGroup: null,
      darMode: "claim",
      darPreset: null,
      darCommand: null,
      selectedVehicles: [],
      kitMode: "claim",
      kitPreset: null,
      kitTarget: "",
      tp: null,
      tpMode: "list",
      claimTarget: "",
    });
    history = ["action"];
  }

  function selectAction(action) {
    resetState();
    state.action = action;
    $$("[data-action]").forEach((button) => button.classList.toggle("is-selected", button.dataset.action === action));
    if (action === "one-time") showPanel("onetime");
    else if (action === "add-list" || action === "remove-list") showPanel("list");
    else if (action === "claim-wipe") showPanel("claim");
    else showPanel("details");
  }

  function selectClaim(claim) {
    state.claim = claim;
    if (claim !== "kit") {
      state.kitPreset = null;
      state.kitTarget = "";
    }
    if (claim !== "dar") {
      state.darPreset = null;
      state.darCommand = null;
      state.selectedVehicles = [];
    }
    markSelected("[data-claim]", (button) => button.dataset.claim === claim);
    if (claim === "kit") {
      state.kitMode = "claim";
      state.kitPreset = null;
      state.kitTarget = "";
      showPanel("kit");
    } else if (claim === "dar") {
      state.darMode = "claim";
      state.darPreset = null;
      state.selectedVehicles = [];
      showPanel("dar");
    } else {
      state.claimTarget = claim === "recycler" ? "recyclers" : "ALL";
      showPanel("details");
    }
  }

  function selectOneTime(type) {
    state.oneTime = type;
    if (type !== "teleport") {
      state.tp = null;
      state.tpMode = "list";
    }
    markSelected("[data-onetime]", (button) => button.dataset.onetime === type);
    if (type === "teleport") {
      state.tpMode = "onetime";
      showPanel("tp");
    } else {
      showPanel("details");
    }
  }

  function selectList(type) {
    state.list = type;
    state.tpMode = "list";
    if (type !== "tplist") state.tp = null;
    if (type !== "dar") {
      state.darGroup = null;
      state.darCommand = null;
      state.selectedVehicles = [];
    }
    markSelected("[data-list]", (button) => button.dataset.list === type);
    if (type === "kitlist") {
      state.kitMode = "kitlist";
      state.kitPreset = null;
      state.kitTarget = "";
      showPanel("kit");
    } else if (type === "dar") {
      showPanel("dar-type");
    } else if (type === "tplist") {
      showPanel("tp");
    } else {
      showPanel("details");
    }
  }

  function selectDarGroup(group) {
    state.darGroup = group;
    state.darCommand = null;
    state.selectedVehicles = [];
    markSelected("[data-dar-group]", (button) => button.dataset.darGroup === group);
    if (group === "individual") {
      state.list = "dar-individual";
      state.darMode = "individual";
      state.darCommand = null;
      state.selectedVehicles = [];
      showPanel("dar");
    } else {
      state.list = group;
      showPanel("details");
    }
  }

  function renderDar() {
    const claimMode = state.darMode === "claim";
    const title = $("[data-dar-title]");
    const sub = $("[data-dar-sub]");
    const presetWrap = $("[data-dar-preset-wrap]");
    if (title) title.textContent = claimMode ? "Select DAR vehicle(s)" : "Select DAR vehicle list";
    if (sub) {
      sub.textContent = claimMode
        ? "Pick individual vehicles or wipe all DAR claims at once."
        : "Pick the individual vehicle list to add or remove.";
    }
    if (presetWrap) presetWrap.hidden = !claimMode;
    $$("[data-vehicle]").forEach((button) => {
      const vehicle = DAR_VEHICLES.find((entry) => entry.id === button.dataset.vehicle);
      const selected = claimMode ? state.selectedVehicles.includes(button.dataset.vehicle) : state.darCommand === vehicle?.command;
      button.classList.toggle("is-selected", Boolean(selected));
    });
    $("[data-dar-preset]")?.classList.toggle("is-selected", claimMode && state.darPreset === "dar_all");
  }

  function chooseVehicle(id) {
    const vehicle = DAR_VEHICLES.find((entry) => entry.id === id);
    if (!vehicle) return;
    if (state.darMode === "individual") {
      state.darCommand = vehicle.command;
      renderDar();
      return;
    }
    state.darPreset = null;
    const index = state.selectedVehicles.indexOf(id);
    if (index >= 0) state.selectedVehicles.splice(index, 1);
    else state.selectedVehicles.push(id);
    renderDar();
  }

  function chooseDarPreset(preset) {
    state.darPreset = preset;
    state.selectedVehicles = [];
    renderDar();
  }

  function renderKit() {
    const claimMode = state.kitMode === "claim";
    const title = $("[data-kit-title]");
    const sub = $("[data-kit-sub]");
    const label = $("[data-kit-label]");
    const presets = $("[data-kit-presets]");
    const input = $("[data-kit-input]");
    if (title) title.textContent = claimMode ? "Select kit claims" : "Kit list entries";
    if (sub) {
      sub.textContent = claimMode
        ? "Use a preset or enter the kit names to wipe."
        : "Enter the kit list names to add or remove.";
    }
    if (label) label.textContent = claimMode ? "Kit names to wipe" : "Kit list names";
    if (presets) presets.hidden = !claimMode;
    if (input) input.value = state.kitPreset ? "" : state.kitTarget;
    $$("[data-kit-preset]").forEach((button) => button.classList.toggle("is-selected", claimMode && button.dataset.kitPreset === state.kitPreset));
  }

  function chooseKitPreset(preset) {
    state.kitPreset = preset;
    state.kitTarget = preset;
    renderKit();
  }

  function renderTp() {
    const oneTime = state.tpMode === "onetime";
    const title = $("[data-tp-title]");
    const sub = $("[data-tp-sub]");
    if (title) title.textContent = oneTime ? "Select teleport type" : "Select a teleport location";
    if (sub) {
      sub.textContent = oneTime
        ? "Choose the one-time teleport credit to add to the player's bank."
        : "Choose the teleport entry for the TP list command.";
    }
    $$("[data-tp]").forEach((button) => button.classList.toggle("is-selected", button.dataset.tp === state.tp));
  }

  function prepareDetails() {
    const fields = {
      item: $("[data-field='item']"),
      kit: $("[data-field='kit']"),
      quantity: $("[data-field='quantity']"),
      fallout: $("[data-field='fallout']"),
      server: $("[data-field='server']"),
      single: $("[data-field='single']"),
      multi: $("[data-field='multi']"),
      message: $("[data-field='message']"),
      messageText: $("[data-field='message-text']"),
      tag: $("[data-field='tag']"),
    };
    Object.values(fields).forEach((field) => {
      if (field) field.hidden = true;
    });
    const quantityLabel = $("[data-quantity-label]");
    const detailsSub = $("[data-details-sub]");
    if (detailsSub) detailsSub.textContent = "Fill in the values for your selection.";

    if (state.action === "one-time") {
      if (state.oneTime === "item") {
        fields.item.hidden = false;
        fields.quantity.hidden = false;
        if (quantityLabel) quantityLabel.textContent = "Quantity";
      } else if (state.oneTime === "kit") {
        fields.kit.hidden = false;
        fields.quantity.hidden = false;
        if (quantityLabel) quantityLabel.textContent = "Quantity";
      } else if (state.oneTime === "points") {
        fields.quantity.hidden = false;
        if (quantityLabel) quantityLabel.textContent = "Points / currency";
      } else if (state.oneTime === "recycler") {
        fields.quantity.hidden = false;
        if (quantityLabel) quantityLabel.textContent = "Recycler uses";
      } else if (state.oneTime === "teleport") {
        fields.quantity.hidden = false;
        if (quantityLabel) quantityLabel.textContent = "Teleport uses";
      }
    } else if (state.action === "fallout") {
      fields.fallout.hidden = false;
    }

    const needsServer = state.action !== "fallout";
    if (fields.server) fields.server.hidden = !needsServer;
    const serverType = $("[data-detail='server']")?.value ?? "single";
    if (fields.single) fields.single.hidden = !needsServer || serverType !== "single";
    if (fields.multi) fields.multi.hidden = !needsServer || serverType !== "multi";

    const needsMessage = MESSAGE_ACTIONS.has(state.action);
    if (fields.message) fields.message.hidden = !needsMessage;
    const sayType = $("[data-detail='say']")?.value ?? "";
    if (fields.messageText) fields.messageText.hidden = !needsMessage || !sayType;
    if (fields.tag) fields.tag.hidden = false;
  }

  function fieldError(message) {
    showError(message);
    return false;
  }

  function integer(value, label, min = 1, max = 999999) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < min || number > max || !Number.isInteger(number)) {
      fieldError(`${label} must be a whole number between ${min} and ${max}.`);
      return null;
    }
    return number;
  }

  function serverTarget() {
    const type = $("[data-detail='server']")?.value ?? "single";
    if (type === "global") return "0";
    if (type === "all") return "ALL";
    if (type === "multi") {
      const list = String($("[data-detail='multi']")?.value ?? "").trim();
      if (!list) {
        fieldError("Enter at least one server number.");
        return null;
      }
      if (!/^\d+(\s*,\s*\d+)*$/.test(list)) {
        fieldError("Server list must be comma-separated numbers, such as 1,2,3,6.");
        return null;
      }
      return list;
    }
    const single = integer($("[data-detail='single']")?.value, "Server number", 1, 25);
    return single === null ? null : String(single);
  }

  function commandTag() {
    const input = $("[data-detail='tag']");
    const tag = String(input?.value ?? "").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 16) || "KOBA";
    if (input) input.value = tag;
    return tag;
  }

  function messageSuffix() {
    if (!MESSAGE_ACTIONS.has(state.action)) return "";
    const type = $("[data-detail='say']")?.value ?? "";
    if (!type) return "";
    const message = String($("[data-detail='message']")?.value ?? "").trim();
    if (!message) {
      fieldError("Add a message or set the in-game message to None.");
      return null;
    }
    return `[${type === "says" ? "SAYS" : "SAY"}=${message}]`;
  }

  function validateDar() {
    if (state.darMode === "individual") {
      if (!state.darCommand) {
        fieldError("Select an individual vehicle list.");
        return false;
      }
      return true;
    }
    if (state.darPreset) {
      state.claimTarget = state.darPreset;
      return true;
    }
    if (!state.selectedVehicles.length) {
      fieldError("Select at least one vehicle or choose All DAR Claims.");
      return false;
    }
    state.claimTarget = state.selectedVehicles.join(", ");
    return true;
  }

  function validateKit() {
    if (state.kitPreset) {
      state.kitTarget = state.kitPreset;
      return true;
    }
    const value = String($("[data-kit-input]")?.value ?? "").trim();
    if (!value) {
      fieldError(state.kitMode === "claim" ? "Choose a preset or enter at least one kit name." : "Enter at least one kit list name.");
      return false;
    }
    state.kitTarget = value;
    return true;
  }

  function validateTp() {
    if (!state.tp) {
      fieldError(state.tpMode === "onetime" ? "Select a teleport type." : "Select a teleport location.");
      return false;
    }
    return true;
  }

  function buildCommand() {
    const tag = commandTag();
    const suffix = messageSuffix();
    if (suffix === null) return null;
    const server = state.action === "fallout" ? null : serverTarget();
    if (state.action !== "fallout" && !server) return null;

    let payload = "";
    switch (state.action) {
      case "vip-add":
        payload = "=[VIP]";
        break;
      case "vip-remove":
        payload = "=[VIP]";
        break;
      case "one-time": {
        const quantity = integer($("[data-detail='quantity']")?.value, "Quantity");
        if (quantity === null) return null;
        if (state.oneTime === "item") {
          const item = String($("[data-detail='item']")?.value ?? "").trim();
          if (!item) {
            fieldError("Enter an item name.");
            return null;
          }
          payload = `=[ITEM][${item}][${quantity}]`;
        } else if (state.oneTime === "kit") {
          const kit = String($("[data-detail='kit']")?.value ?? "").trim();
          if (!kit) {
            fieldError("Enter a kit name.");
            return null;
          }
          payload = `=[KIT][${kit}][${quantity}]`;
        } else if (state.oneTime === "points") {
          payload = `=[POINTS][${quantity}]`;
        } else if (state.oneTime === "recycler") {
          payload = `=[RECYCLER][${quantity}]`;
        } else if (state.oneTime === "teleport") {
          if (!state.tp) {
            fieldError("Select a teleport type.");
            return null;
          }
          payload = `=[TP][${state.tp}][${quantity}]`;
        }
        break;
      }
      case "add-list":
      case "remove-list": {
        const code = state.action === "add-list" ? "ADD" : "DEL";
        if (state.list === "zorplist") payload = "=[ZORPLIST]";
        else if (state.list === "kitlist") {
          if (!validateKit()) return null;
          payload = `=[KITLIST][${state.kitTarget}]`;
        } else if (state.list === "rider" || state.list === "pilot" || state.list === "driver") {
          payload = `=[${state.list.toUpperCase()}]`;
        } else if (state.list === "dar-individual") {
          if (!state.darCommand) {
            fieldError("Select an individual vehicle list.");
            return null;
          }
          payload = `=[${state.darCommand}]`;
        } else if (state.list === "tplist") {
          if (!state.tp) {
            fieldError("Select a teleport location.");
            return null;
          }
          payload = `=[TPLIST][${state.tp}]`;
        } else if (state.list === "recyclerlist") {
          payload = "=[RECYCLERLIST]";
        }
        return `[${tag}][${code}][<@{discord_id}>][${server}]${payload}${suffix}`;
      }
      case "claim-wipe": {
        if (state.claim === "kit") {
          if (!validateKit()) return null;
          payload = `=[CLAIMWIPE][${state.kitTarget}]`;
        } else if (state.claim === "dar") {
          if (!validateDar()) return null;
          payload = `=[CLAIMWIPE][${state.claimTarget}]`;
        } else if (state.claim === "recycler") {
          payload = "=[CLAIMWIPE][recyclers]";
        } else if (state.claim === "all") {
          payload = "=[CLAIMWIPE][ALL]";
        }
        break;
      }
      case "fallout": {
        const points = integer($("[data-detail='fallout']")?.value, "Fallout points");
        if (points === null) return null;
        return `[${tag}][ADD][<@{discord_id}>][FALLOUT][${points}]${suffix}`;
      }
      default:
        fieldError("Choose an action first.");
        return null;
    }
    return `[${tag}][${state.action === "vip-remove" ? "DEL" : "ADD"}][<@{discord_id}>][${server}]${payload}${suffix}`;
  }

  function renderResult() {
    const output = $("[data-command-output]");
    if (output) output.textContent = output.dataset.value ?? "";
    const copied = $("[data-copied]");
    if (copied) copied.hidden = true;
  }

  function generate() {
    clearErrors();
    const command = buildCommand();
    if (!command) return;
    const output = $("[data-command-output]");
    if (output) {
      output.dataset.value = command;
      output.textContent = command;
    }
    showPanel("result");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      return copied;
    }
  }

  async function shareCommand() {
    const output = $("[data-command-output]");
    const command = output?.dataset.value ?? output?.textContent ?? "";
    if (!command) return;
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("command", command);
    history.replaceState(null, "", url);
    const ok = await copyText(url.toString());
    const copied = $("[data-copied]");
    if (!copied) return;
    copied.textContent = ok ? "Share link copied." : "Could not copy the link — select it from the address bar.";
    copied.hidden = false;
    clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copied.hidden = true;
    }, 2600);
  }

  function restoreSharedCommand() {
    const command = new URLSearchParams(location.search).get("command");
    if (!command) return false;
    const output = $("[data-command-output]");
    if (!output) return false;
    output.dataset.value = command;
    output.textContent = command;
    return true;
  }

  function startOver() {
    resetState();
    $$("[data-action], [data-claim], [data-onetime], [data-list], [data-dar-group], [data-kit-preset], [data-dar-preset], [data-vehicle], [data-tp]").forEach((button) =>
      button.classList.remove("is-selected"),
    );
    const details = $$("[data-detail]");
    details.forEach((field) => {
      if (field.matches("select")) field.value = field.dataset.detail === "server" ? "single" : "";
      else if (field.dataset.detail === "tag") field.value = "KOBA";
      else if (field.dataset.detail === "fallout") field.value = "1000";
      else if (field.dataset.detail === "single") field.value = "1";
      else field.value = "";
    });
    $("[data-kit-input]").value = "";
    const output = $("[data-command-output]");
    if (output) {
      output.textContent = "";
      delete output.dataset.value;
    }
    history.replaceState(null, "", location.pathname);
    showPanel("action", { push: false, scroll: false });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function initDar() {
    const grid = $("[data-dar-grid]");
    if (!grid) return;
    grid.innerHTML = DAR_VEHICLES.map(
      (vehicle) => `<button class="choice choice--compact" type="button" data-vehicle="${vehicle.id}"><span class="choice__title">${vehicle.label}</span></button>`,
    ).join("");
  }

  function initTp() {
    const grid = $("[data-tp-grid]");
    if (!grid) return;
    grid.innerHTML = TP_LOCATIONS.map(
      ([id, label]) => `<button class="tp-choice" type="button" data-tp="${id}"><span aria-hidden="true">${id.startsWith("TP_") ? "◆" : "↗"}</span>${label}</button>`,
    ).join("");
  }

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !root.contains(button)) return;
    if (button.matches("[data-back]")) return goBack();
    if (button.matches("[data-start-over]")) return startOver();
    if (button.matches("[data-generate]")) return generate();
    if (button.matches("[data-copy]")) {
      const output = $("[data-command-output]");
      const command = output?.dataset.value ?? output?.textContent ?? "";
      if (!command) return;
      copyText(command).then((ok) => {
        const copied = $("[data-copied]");
        if (!copied) return;
        copied.textContent = ok ? "Copied to clipboard." : "Could not copy automatically — select the command and copy it.";
        copied.hidden = false;
        clearTimeout(copiedTimer);
        copiedTimer = window.setTimeout(() => {
          copied.hidden = true;
        }, 2400);
      });
      return;
    }
    if (button.matches("[data-share]")) return shareCommand();
    if (button.matches("[data-next]")) {
      if (currentPanel === "dar" && !validateDar()) return;
      if (currentPanel === "kit" && !validateKit()) return;
      if (currentPanel === "tp" && !validateTp()) return;
      return showPanel(button.dataset.next);
    }
    if (button.dataset.action) return selectAction(button.dataset.action);
    if (button.dataset.claim) return selectClaim(button.dataset.claim);
    if (button.dataset.onetime) return selectOneTime(button.dataset.onetime);
    if (button.dataset.list) return selectList(button.dataset.list);
    if (button.dataset.darGroup) return selectDarGroup(button.dataset.darGroup);
    if (button.dataset.vehicle) return chooseVehicle(button.dataset.vehicle);
    if (button.dataset.darPreset) return chooseDarPreset(button.dataset.darPreset);
    if (button.dataset.kitPreset) return chooseKitPreset(button.dataset.kitPreset);
    if (button.dataset.tp) {
      state.tp = button.dataset.tp;
      renderTp();
      renderContext();
      return;
    }
  });

  root.addEventListener("input", (event) => {
    if (event.target.matches("[data-kit-input]")) {
      state.kitPreset = null;
      state.kitTarget = event.target.value;
      $$("[data-kit-preset]").forEach((button) => button.classList.remove("is-selected"));
      renderContext();
    }
  });

  root.addEventListener("change", (event) => {
    if (event.target.matches("[data-detail='server']")) prepareDetails();
    if (event.target.matches("[data-detail='say']")) prepareDetails();
  });

  initDar();
  initTp();
  if (restoreSharedCommand()) showPanel("result", { scroll: false });
  else showPanel("action", { push: false, scroll: false });
}
