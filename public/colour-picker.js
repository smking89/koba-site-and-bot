const HEX_PATTERN = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const root = document.querySelector(".colour-page");
if (root) {
  const colourInput = root.querySelector("[data-colour-input]");
  const alphaInput = root.querySelector("[data-alpha]");
  const alphaValue = root.querySelector("[data-alpha-value]");
  const alphaTag = root.querySelector("[data-alpha-tag]");
  const hexInput = root.querySelector("[data-hex-input]");
  const error = root.querySelector("[data-error]");
  const swatch = root.querySelector("[data-swatch]");
  const swatchHex = root.querySelector("[data-swatch-hex]");
  const swatchAlpha = root.querySelector("[data-swatch-alpha]");
  const copied = root.querySelector("[data-copied]");
  const values = Object.fromEntries([...root.querySelectorAll("[data-value]")].map((node) => [node.dataset.value, node]));
  const state = { hex: "#00B3A6", alpha: 1 };
  let copiedTimer = 0;

  function normalizeHex(raw) {
    const match = HEX_PATTERN.exec(String(raw ?? "").trim());
    if (!match) return null;
    let digits = match[1].toUpperCase();
    let alpha = null;
    if (digits.length === 3) digits = digits.split("").map((digit) => digit + digit).join("");
    if (digits.length === 8) {
      alpha = parseInt(digits.slice(6, 8), 16) / 255;
      digits = digits.slice(0, 6);
    }
    return { hex: `#${digits}`, alpha };
  }

  function rgbOf(hex) {
    const digits = hex.replace("#", "");
    return {
      r: parseInt(digits.slice(0, 2), 16),
      g: parseInt(digits.slice(2, 4), 16),
      b: parseInt(digits.slice(4, 6), 16),
    };
  }

  function alphaHex(alpha) {
    return Math.round(alpha * 255).toString(16).padStart(2, "0").toUpperCase();
  }

  function render({ syncHexInput = true } = {}) {
    const { r, g, b } = rgbOf(state.hex);
    const percent = Math.round(state.alpha * 100);
    const hex = state.hex.toUpperCase();
    const hex8 = `${hex}${alphaHex(state.alpha)}`;
    const rgb = `rgb(${r}, ${g}, ${b})`;
    const rgba = `rgba(${r}, ${g}, ${b}, ${state.alpha.toFixed(2)})`;

    values.hex.textContent = hex;
    values.hex8.textContent = hex8;
    values.zorp.textContent = `${r},${g},${b}`;
    values.rgb.textContent = rgb;
    values.rgba.textContent = rgba;
    swatchHex.textContent = hex;
    swatchAlpha.textContent = `${percent}%`;
    alphaValue.textContent = `${percent}%`;
    alphaTag.textContent = `${percent}% alpha`;
    alphaInput.value = String(percent);
    alphaInput.style.background = `linear-gradient(to right, rgba(${r}, ${g}, ${b}, 0), rgb(${r}, ${g}, ${b}))`;
    swatch.style.setProperty("--swatch-color", `rgba(${r}, ${g}, ${b}, ${state.alpha})`);
    colourInput.value = hex.toLowerCase();
    if (syncHexInput) hexInput.value = state.alpha === 1 ? hex : hex8;
    error.hidden = true;
  }

  function readHexInput({ final = false } = {}) {
    const raw = hexInput.value.trim();
    if (!raw) {
      error.hidden = true;
      return;
    }
    const parsed = normalizeHex(raw);
    if (!parsed) {
      if (final || raw.replace("#", "").length >= 3) {
        error.textContent = "Enter 3, 6 or 8 hex digits, for example #00B3A6 or #00B3A6FF.";
        error.hidden = false;
      }
      return;
    }
    state.hex = parsed.hex;
    if (parsed.alpha !== null) state.alpha = parsed.alpha;
    render({ syncHexInput: final });
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "absolute";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }
    copied.textContent = `Copied ${label}.`;
    copied.hidden = false;
    clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copied.hidden = true;
    }, 2200);
  }

  colourInput.addEventListener("input", () => {
    const parsed = normalizeHex(colourInput.value);
    if (!parsed) return;
    state.hex = parsed.hex;
    render();
  });

  alphaInput.addEventListener("input", () => {
    state.alpha = Number(alphaInput.value) / 100;
    render();
  });

  hexInput.addEventListener("input", () => readHexInput());
  hexInput.addEventListener("blur", () => readHexInput({ final: true }));
  hexInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      readHexInput({ final: true });
      hexInput.blur();
    }
  });

  for (const button of root.querySelectorAll("[data-copy-value]")) {
    button.addEventListener("click", () => {
      const key = button.dataset.copyValue;
      const node = values[key];
      if (node) copyText(node.textContent, key.toUpperCase());
    });
  }

  function shareSetup() {
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("colour", state.hex.replace("#", ""));
    url.searchParams.set("alpha", String(Math.round(state.alpha * 100)));
    history.replaceState(null, "", url);
    copyText(url.toString(), "share link");
  }

  function restoreFromUrl() {
    const params = new URLSearchParams(location.search);
    const colour = normalizeHex(params.get("colour") ?? "");
    if (colour) state.hex = colour.hex;
    const alpha = Number(params.get("alpha"));
    if (Number.isFinite(alpha)) state.alpha = Math.min(1, Math.max(0, alpha / 100));
  }

  root.querySelector("[data-share]")?.addEventListener("click", shareSetup);
  restoreFromUrl();
  render();
}