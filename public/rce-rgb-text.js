// RCE gradient text generator. Produces one <#RRGGBB> tag per character and
// wraps the result in the selected Rust Console formatting tags.

const root = document.querySelector(".rgb-layout");
if (root) {
  const input = root.querySelector("#rgb-input");
  const sizeInput = root.querySelector("#rgb-size");
  const stopsRoot = root.querySelector("[data-stops]");
  const preview = root.querySelector("[data-preview]");
  const output = root.querySelector("[data-output]");
  const copied = root.querySelector("[data-copied]");
  const count = root.querySelector("[data-character-count]");
  const format = { b: false, i: false, u: false, size: false };
  let stops = ["#6DD49F", "#7BD3BE"];
  let say = false;
  let copiedTimer = null;

  const parseColor = (hex) => {
    const value = String(hex ?? "").replace("#", "").padEnd(6, "0").slice(0, 6);
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
  };

  const toHex = (rgb) =>
    rgb
      .map((channel) => Math.round(Math.max(0, Math.min(255, channel))).toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();

  const rgbAt = (t) => {
    if (stops.length === 1) return parseColor(stops[0]);
    const scaled = t * (stops.length - 1);
    const index = Math.min(Math.floor(scaled), stops.length - 2);
    const fraction = scaled - index;
    const from = parseColor(stops[index]);
    const to = parseColor(stops[index + 1]);
    return from.map((channel, i) => channel + (to[i] - channel) * fraction);
  };

  const size = () => Math.min(64, Math.max(8, Math.round(Number(sizeInput.value) || 20)));

  function renderStops() {
    if (!stopsRoot) return;
    stopsRoot.innerHTML = "";
    stops.forEach((color, index) => {
      const row = document.createElement("div");
      row.className = "rgb-stop";
      row.innerHTML = `
        <input type="color" value="${color}" data-stop-color="${index}" aria-label="Gradient colour ${index + 1}" />
        <input class="rgb-hex" type="text" value="${color.replace("#", "").toUpperCase()}" maxlength="7" spellcheck="false" aria-label="Gradient hex ${index + 1}" data-stop-hex="${index}" />
        <button class="rgb-remove" type="button" data-remove-stop="${index}" ${stops.length <= 2 ? "disabled" : ""} aria-label="Remove colour segment ${index + 1}">Remove</button>`;
      stopsRoot.appendChild(row);
    });
  }

  function renderPreview(chars, colors) {
    if (!preview) return;
    preview.innerHTML = "";
    if (!chars.length) {
      const empty = document.createElement("span");
      empty.className = "rgb-preview__empty";
      empty.textContent = "Enter text to preview the gradient.";
      preview.appendChild(empty);
      return;
    }
    chars.forEach((character, index) => {
      const span = document.createElement("span");
      const [r, g, b] = colors[index];
      span.style.color = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
      if (format.b) span.style.fontWeight = "800";
      if (format.i) span.style.fontStyle = "italic";
      if (format.u) span.style.textDecoration = "underline";
      if (format.size) span.style.fontSize = `${size()}px`;
      span.textContent = character === " " ? "\u00A0" : character;
      preview.appendChild(span);
    });
  }

  function render() {
    const text = input?.value ?? "";
    const chars = Array.from(text);
    if (count) count.textContent = `${chars.length} ${chars.length === 1 ? "character" : "characters"}`;
    if (!chars.length) {
      renderPreview([], []);
      if (output) output.textContent = "";
      return;
    }
    const colors = chars.map((_, index) => rgbAt(chars.length === 1 ? 0 : index / (chars.length - 1)));
    renderPreview(chars, colors);
    let command = chars.map((character, index) => `<#${toHex(colors[index])}>${character}`).join("");
    if (format.size) command = `<size=${size()}>${command}</size>`;
    if (format.u) command = `<u>${command}</u>`;
    if (format.i) command = `<i>${command}</i>`;
    if (format.b) command = `<b>${command}</b>`;
    if (say) command = `say ${command}`;
    if (output) output.textContent = command;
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
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    }
  }

  function showCopied(message) {
    if (!copied) return;
    copied.textContent = message;
    copied.hidden = false;
    clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copied.hidden = true;
    }, 2400);
  }

  async function copyOutput() {
    const text = output?.textContent ?? "";
    if (!text) return;
    const ok = await copyText(text);
    showCopied(ok ? "Copied." : "Select the output and copy it.");
  }

  async function shareSetup() {
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("text", input?.value ?? "");
    url.searchParams.set("stops", stops.map((color) => color.replace("#", "")).join("-"));
    url.searchParams.set("size", String(size()));
    const active = Object.keys(format).filter((key) => format[key]).join(",");
    if (active) url.searchParams.set("fmt", active);
    if (say) url.searchParams.set("say", "1");
    history.replaceState(null, "", url);
    const ok = await copyText(url.toString());
    showCopied(ok ? "Share link copied." : "Could not copy the link — select it from the address bar.");
  }

  function restoreFromUrl() {
    const params = new URLSearchParams(location.search);
    const text = params.get("text");
    if (text !== null && input) input.value = text.slice(0, 160);

    const rawStops = params.get("stops");
    if (rawStops) {
      const next = rawStops
        .split("-")
        .map((value) => `#${value.replace("#", "")}`)
        .filter((value) => /^#[0-9a-fA-F]{6}$/.test(value))
        .slice(0, 8);
      if (next.length >= 2) stops = next.map((value) => value.toLowerCase());
    }

    const rawSize = Number(params.get("size"));
    if (sizeInput && Number.isFinite(rawSize)) sizeInput.value = String(Math.min(64, Math.max(8, Math.round(rawSize))));

    const active = params.get("fmt") ?? "";
    const flags = active.includes(",")
      ? active.split(",").filter(Boolean)
      : active === "size"
        ? ["size"]
        : active.split("");
    for (const key of Object.keys(format)) format[key] = flags.includes(key);
    say = params.get("say") === "1";

    root.querySelectorAll("[data-format]").forEach((button) => {
      const on = Boolean(format[button.dataset.format]);
      button.classList.toggle("is-active", on);
      button.setAttribute("aria-pressed", String(on));
    });
    const sayButton = root.querySelector("[data-say]");
    if (sayButton) {
      sayButton.classList.toggle("is-active", say);
      sayButton.setAttribute("aria-pressed", String(say));
    }
  }

  function toggleFormat(key) {
    format[key] = !format[key];
    root.querySelectorAll(`[data-format="${key}"]`).forEach((button) => {
      button.classList.toggle("is-active", format[key]);
      button.setAttribute("aria-pressed", String(format[key]));
    });
    if (key === "size" && format.size) sizeInput?.focus();
    render();
  }

  root.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.matches("[data-stop-color]")) {
      const index = Number(target.dataset.stopColor);
      if (!Number.isInteger(index) || !stops[index]) return;
      stops[index] = target.value;
      const hex = root.querySelector(`[data-stop-hex="${index}"]`);
      if (hex) hex.value = target.value.replace("#", "").toUpperCase();
      render();
      return;
    }
    if (target.matches("[data-stop-hex]")) {
      const index = Number(target.dataset.stopHex);
      const value = `#${target.value.replace("#", "")}`;
      if (!Number.isInteger(index) || !stops[index] || !/^#[0-9a-fA-F]{6}$/.test(value)) return;
      stops[index] = value.toLowerCase();
      const picker = root.querySelector(`[data-stop-color="${index}"]`);
      if (picker) picker.value = value.toLowerCase();
      render();
      return;
    }
    if (target === input || target === sizeInput) render();
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !root.contains(button)) return;
    if (button.matches("[data-add-segment]")) {
      const color = `#${toHex(rgbAt(0.5))}`;
      stops.splice(Math.floor(stops.length / 2), 0, color);
      renderStops();
      render();
      return;
    }
    if (button.matches("[data-remove-stop]")) {
      if (stops.length <= 2) return;
      stops.splice(Number(button.dataset.removeStop), 1);
      renderStops();
      render();
      return;
    }
    if (button.matches("[data-format]")) {
      toggleFormat(button.dataset.format);
      return;
    }
    if (button.matches("[data-say]")) {
      say = !say;
      button.classList.toggle("is-active", say);
      button.setAttribute("aria-pressed", String(say));
      render();
      return;
    }
    if (button.matches("[data-share]")) {
      shareSetup();
      return;
    }
    if (button.matches("[data-copy], [data-output]")) copyOutput();
  });

  restoreFromUrl();
  renderStops();
  render();
}
