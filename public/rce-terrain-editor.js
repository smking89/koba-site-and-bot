const GROUPS = [
  {
    title: "Terrain shape & elevation",
    settings: [
      { key: "shapeamplitude", min: 0, max: 2000, step: 10, value: 800, precision: 0, description: "How dramatic the overall height variation is. Higher means taller mountains and deeper dips." },
      { key: "hillelevation", min: 0, max: 2, step: 0.01, value: 0.5, precision: 2, description: "How tall regular hills are." },
      { key: "mountelevation", min: 0, max: 10, step: 0.1, value: 5, precision: 2, description: "How tall mountains are. This is a large multiplier: 5 gives very tall peaks." },
      { key: "plainelevation", min: 0, max: 1, step: 0.001, value: 0.055, precision: 3, description: "Base height of flat land. Lower values make flatter lowlands." },
    ],
  },
  {
    title: "How smoothly terrain changes",
    settings: [
      { key: "hillfade", min: 0, max: 5, step: 0.01, value: 0.75, precision: 2, description: "How gradually hills blend into the terrain around them." },
      { key: "mountfade", min: 0, max: 10, step: 0.01, value: 2.75, precision: 2, description: "How gradually mountains blend down. Higher values create wider mountain bases." },
      { key: "plainfade", min: 0, max: 5, step: 0.01, value: 0.3, precision: 2, description: "How smoothly plains transition into hills." },
    ],
  },
  {
    title: "Water & coastlines",
    settings: [
      { key: "oceanlevel1", min: 0, max: 1, step: 0.01, value: 0.1, precision: 2, description: "Sea level. Higher values flood more coastline and leave less land." },
      { key: "beachslope", min: 0, max: 0.01, step: 0.0001, value: 0.002, precision: 4, description: "How gently beaches slope into the water. Lower values give long shallow beaches." },
    ],
  },
  {
    title: "Map center & border shaping",
    settings: [
      { key: "centerbump", min: 0, max: 5, step: 0.1, value: 1, precision: 2, description: "Raises the land toward the center of the map." },
      { key: "centerfalloff", min: 0, max: 2000, step: 10, value: 800, precision: 0, description: "How gradually land lowers as it moves away from the center." },
      { key: "centerpadding", min: 0, max: 1, step: 0.01, value: 0.1, precision: 2, description: "Flat area around the center before elevation starts changing." },
      { key: "borderfalloff", min: 0, max: 2000, step: 10, value: 600, precision: 0, description: "How quickly terrain drops away near the edge of the world." },
      { key: "borderpadding", min: 0, max: 1, step: 0.01, value: 0, precision: 2, description: "Flat buffer near the map edge before the drop-off begins." },
    ],
  },
  {
    title: "Cliffs & rock formations",
    settings: [
      { key: "placecliffs", kind: "checkbox", value: true, description: "Turns cliff generation on or off." },
      { key: "cliffspawnslope", min: 0, max: 90, step: 1, value: 40, precision: 0, description: "Minimum slope for cliff spawning. Higher values restrict cliffs to very steep areas." },
      { key: "cliffsidespawnradius", min: 0, max: 10, step: 0.1, value: 1, precision: 1, description: "How far from cliff edges cliffside features can spawn." },
      { key: "placerockformations", kind: "checkbox", value: true, description: "Enables large rock formations." },
    ],
  },
  {
    title: "Decoration & terrain noise",
    settings: [
      { key: "decorspawnslope", min: 0, max: 90, step: 1, value: 40, precision: 0, description: "Maximum slope where decorative objects can spawn." },
      { key: "frequencymin", min: 0, max: 0.01, step: 0.0001, value: 0.0009, precision: 4, description: "Minimum terrain noise frequency. Lower values create broader rolling land." },
      { key: "frequencymax", min: 0, max: 0.01, step: 0.0001, value: 0.0012, precision: 4, description: "Maximum terrain noise frequency. Higher values add more frequent ups and downs." },
    ],
  },
];

const root = document.querySelector(".terrain-page");
if (root) {
  const groupsHost = root.querySelector("[data-terra-groups]");
  const output = root.querySelector("[data-output]");
  const count = root.querySelector("[data-count]");
  const copyButton = root.querySelector("[data-copy]");
  const resetButton = root.querySelector("[data-reset]");
  const shareButton = root.querySelector("[data-share]");
  const copied = root.querySelector("[data-copied]");
  const allSettings = GROUPS.flatMap((group) => group.settings);
  let copiedTimer = 0;

  const inputFor = (setting) => groupsHost.querySelector(`[data-setting="${setting.key}"]`);
  const valueFor = (setting) => groupsHost.querySelector(`[data-value="${setting.key}"]`);

  function showStatus(message) {
    if (!copied) return;
    copied.textContent = message;
    copied.hidden = false;
    clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copied.hidden = true;
    }, 2600);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "absolute";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      textarea.remove();
      return ok;
    }
  }

  function currentSetup() {
    return allSettings
      .map((setting) => {
        const input = inputFor(setting);
        if (!input) return null;
        const value = setting.kind === "checkbox" ? (input.checked ? "1" : "0") : input.value;
        return `${setting.key}:${value}`;
      })
      .filter(Boolean)
      .join(",");
  }

  function restoreFromUrl() {
    const params = new URLSearchParams(location.search);
    const code = params.get("terrain");
    if (!code) return;
    for (const part of code.split(",")) {
      const separator = part.indexOf(":");
      if (separator < 1) continue;
      const key = part.slice(0, separator);
      const raw = part.slice(separator + 1);
      const setting = allSettings.find((entry) => entry.key === key);
      const input = setting ? inputFor(setting) : null;
      if (!setting || !input) continue;
      if (setting.kind === "checkbox") {
        input.checked = raw === "1" || raw === "true";
        continue;
      }
      const number = Number(raw);
      if (!Number.isFinite(number)) continue;
      input.value = String(Math.min(setting.max, Math.max(setting.min, number)));
    }
  }

  async function shareSetup() {
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("terrain", currentSetup());
    history.replaceState(null, "", url);
    const ok = await copyText(url.toString());
    showStatus(ok ? "Share link copied." : "Could not copy the link — select it from the address bar.");
  }

  function format(setting, raw) {
    if (setting.kind === "checkbox") return inputFor(setting)?.checked ? "True" : "False";
    const number = Number(raw);
    return setting.precision === 0 ? String(Math.round(number)) : number.toFixed(setting.precision);
  }

  function update() {
    const lines = [];
    for (const setting of allSettings) {
      const input = inputFor(setting);
      if (!input) continue;
      const display = format(setting, input.value);
      const label = valueFor(setting);
      if (label) label.textContent = display;
      lines.push(`generation.${setting.key} ${display}`);
    }
    output.textContent = lines.join("\n");
    count.textContent = `${allSettings.length} values`;
  }

  function build() {
    groupsHost.innerHTML = "";
    GROUPS.forEach((group, groupIndex) => {
      const section = document.createElement("section");
      section.className = "terra-group";

      const header = document.createElement("div");
      header.className = "terra-group__head";
      header.innerHTML = `<span>${String(groupIndex + 1).padStart(2, "0")}</span><h2>${group.title}</h2>`;
      section.appendChild(header);

      for (const setting of group.settings) {
        const row = document.createElement("div");
        row.className = "terra-setting";
        const inputId = `terra-${setting.key}`;
        if (setting.kind === "checkbox") {
          row.innerHTML = `
            <div class="terra-setting__head">
              <label class="terra-setting__name" for="${inputId}">generation.${setting.key}</label>
              <output class="terra-setting__value" data-value="${setting.key}"></output>
            </div>
            <p>${setting.description}</p>
            <label class="terra-check">
              <input id="${inputId}" type="checkbox" data-setting="${setting.key}" ${setting.value ? "checked" : ""} />
              <span>Enable ${setting.key === "placecliffs" ? "cliff generation" : "rock formations"}</span>
            </label>`;
        } else {
          row.innerHTML = `
            <div class="terra-setting__head">
              <label class="terra-setting__name" for="${inputId}">generation.${setting.key}</label>
              <output class="terra-setting__value" data-value="${setting.key}"></output>
            </div>
            <p>${setting.description}</p>
            <input id="${inputId}" type="range" min="${setting.min}" max="${setting.max}" step="${setting.step}" value="${setting.value}" data-setting="${setting.key}" />`;
        }
        section.appendChild(row);
      }
      groupsHost.appendChild(section);
    });

    for (const input of groupsHost.querySelectorAll("[data-setting]")) {
      input.addEventListener("input", update);
      input.addEventListener("change", update);
    }
    update();
  }

  function reset() {
    for (const setting of allSettings) {
      const input = inputFor(setting);
      if (!input) continue;
      if (setting.kind === "checkbox") input.checked = Boolean(setting.value);
      else input.value = setting.value;
    }
    history.replaceState(null, "", location.pathname);
    update();
  }

  async function copyCommands() {
    const text = output.textContent;
    if (!text) return;
    const ok = await copyText(text);
    showStatus(ok ? "Copied commands." : "Could not copy automatically — select the commands and copy them.");
  }

  build();
  restoreFromUrl();
  update();
  resetButton.addEventListener("click", reset);
  copyButton.addEventListener("click", copyCommands);
  shareButton?.addEventListener("click", shareSetup);
}