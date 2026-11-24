// Rust Console Edition accepts positive map seeds up to 2,147,484,000.
const MAX_SEED = 2_147_484_000;

const root = document.querySelector(".seed-page");
if (root) {
  const generateButton = root.querySelector("[data-generate]");
  const copyButton = root.querySelector("[data-copy]");
  const shareButton = root.querySelector("[data-share]");
  const result = root.querySelector("[data-result]");
  const value = root.querySelector("[data-seed]");
  const hint = root.querySelector("[data-hint]");
  const copied = root.querySelector("[data-copied]");
  let currentSeed = "";
  let copiedTimer = 0;

  function randomSeed() {
    if (globalThis.crypto?.getRandomValues) {
      const buffer = new Uint32Array(1);
      const limit = Math.floor(0x1_0000_0000 / MAX_SEED) * MAX_SEED;
      do {
        crypto.getRandomValues(buffer);
      } while (buffer[0] >= limit);
      return (buffer[0] % MAX_SEED) + 1;
    }
    return Math.floor(Math.random() * MAX_SEED) + 1;
  }

  function setSeed(seed, message) {
    currentSeed = String(seed);
    value.textContent = currentSeed;
    hint.textContent = message;
    result.classList.add("has-value");
    copyButton.disabled = false;
    if (shareButton) shareButton.disabled = false;
    copied.hidden = true;
    clearTimeout(copiedTimer);
  }

  function generate() {
    setSeed(randomSeed(), "Valid Rust Console map seed. Copy it and keep it with the wipe notes.");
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

  function showCopied(message) {
    copied.textContent = message;
    copied.hidden = false;
    clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => {
      copied.hidden = true;
    }, 2400);
  }

  async function copySeed() {
    if (!currentSeed) return;
    const ok = await copyText(currentSeed);
    showCopied(ok ? "Copied seed." : "Could not copy the seed.");
  }

  async function shareSeed() {
    if (!currentSeed) return;
    const url = new URL(location.href);
    url.search = "";
    url.searchParams.set("seed", currentSeed);
    history.replaceState(null, "", url);
    const ok = await copyText(url.toString());
    showCopied(ok ? "Share link copied." : "Could not copy the link — select it from the address bar.");
  }

  function restoreSeed() {
    const raw = Number(new URLSearchParams(location.search).get("seed"));
    if (!Number.isFinite(raw) || raw < 1 || raw > MAX_SEED) return;
    setSeed(Math.trunc(raw), "Shared Rust Console map seed. Copy it and keep it with the wipe notes.");
  }

  generateButton.addEventListener("click", generate);
  copyButton.addEventListener("click", copySeed);
  shareButton?.addEventListener("click", shareSeed);
  restoreSeed();
}