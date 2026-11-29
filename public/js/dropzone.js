// Upload boxes: every <input type="file"> becomes a drag-and-drop box ("Drag & drop or Browse", with the
// accepted formats and size limit underneath) instead of a plain button. The input itself is kept and moved
// inside the box, so the page's own change handlers keep working; a dropped file is handed to it as if it had
// been browsed for. New inputs (dialogs, re-rendered pages) are picked up automatically.
//
// Options on the input:
//   data-dz="compact"   one-line box, for rows and tight spaces (default: the full box)
//   data-dz-label       the title shown in the box, e.g. "Upload banner"
//   data-dz-max         the size limit to show, e.g. "2 MB"
//
// The staff site has an identical copy at admin-ui/dropzone.js. Change both together.

const FORMAT_NAMES = {
  "image/png": "PNG", "image/jpeg": "JPG", "image/webp": "WebP", "image/gif": "GIF",
  "application/json": "JSON", ".json": "JSON", "text/csv": "CSV", ".csv": "CSV",
};
const SVG = "http://www.w3.org/2000/svg";
/** The cloud-upload icon, built from DOM nodes (no HTML strings). */
function cloudIcon() {
  const svg = document.createElementNS(SVG, "svg");
  for (const [key, value] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(key, value);
  for (const d of ["M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 8.5a4 4 0 0 1-.5 9.5", "M12 12v8M8.8 15.2 12 12l3.2 3.2"]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

const text = (tag, className, value) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (value) el.textContent = value;
  return el;
};

/** "PNG, JPG or WebP" from an accept attribute. */
export function formatsOf(accept) {
  const names = [...new Set(String(accept || "").split(",").map((part) => FORMAT_NAMES[part.trim().toLowerCase()]).filter(Boolean))];
  if (names.length < 2) return names[0] || "";
  return `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
}

/** True when a dropped file matches the input's accept list (or there is none). */
function accepted(file, accept) {
  const rules = String(accept || "").split(",").map((part) => part.trim().toLowerCase()).filter(Boolean);
  if (!rules.length) return true;
  const name = file.name.toLowerCase();
  return rules.some((rule) => (rule.startsWith(".") ? name.endsWith(rule) : rule.endsWith("/*") ? file.type.startsWith(rule.slice(0, -1)) : file.type === rule));
}

function enhance(input) {
  input.dataset.dzReady = "1";
  const compact = input.dataset.dz === "compact";
  const oldLabel = input.closest("label");
  const title = input.dataset.dzLabel || (oldLabel ? oldLabel.textContent.trim() : "") || (input.multiple ? "Upload files" : "Upload a file");
  const formats = formatsOf(input.accept);
  const max = input.dataset.dzMax || "";

  const box = document.createElement("label");
  box.className = `dropzone${compact ? " dropzone--compact" : ""}`;
  const drop = text("span", "dropzone__area");
  const iconWrap = text("span", "dropzone__icon");
  iconWrap.append(cloudIcon());
  drop.append(iconWrap);
  const copy = text("span", "dropzone__copy");
  if (compact) copy.append(text("strong", "", title), text("span", "dropzone__hint", "Drop here or "), text("span", "dropzone__browse", "browse"));
  else copy.append(text("strong", "", title), text("span", "dropzone__hint", `Drag & drop ${input.multiple ? "your files" : "a file"} here or `), text("span", "dropzone__browse", "Browse"));
  const chosen = text("span", "dropzone__chosen");
  chosen.setAttribute("aria-live", "polite");
  drop.append(copy, chosen);
  box.append(drop);
  if (!compact && (formats || max)) {
    const meta = text("span", "dropzone__meta");
    meta.append(text("span", "", formats ? `Supported formats: ${formats}` : ""), text("span", "", max ? `Maximum size: ${max}` : ""));
    box.append(meta);
  }
  if (compact && (formats || max)) box.title = [formats, max && `up to ${max}`].filter(Boolean).join(", ");

  // The input stays in the page (visually hidden but focusable), so keyboard and screen-reader users can still use it.
  if (oldLabel) oldLabel.replaceWith(box);
  else input.replaceWith(box);
  input.hidden = false;
  input.classList.add("dropzone__input");
  box.prepend(input);

  const showChosen = () => {
    const files = [...(input.files ?? [])];
    chosen.textContent = files.length > 1 ? `${files.length} files chosen` : files[0]?.name ?? "";
    box.classList.toggle("has-file", files.length > 0);
  };
  input.addEventListener("change", showChosen);
  input.addEventListener("focus", () => box.classList.add("is-focus"));
  input.addEventListener("blur", () => box.classList.remove("is-focus"));

  let depth = 0;
  box.addEventListener("dragenter", (event) => {
    if (input.disabled || !event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    depth += 1;
    box.classList.add("is-drag");
  });
  box.addEventListener("dragover", (event) => {
    if (input.disabled || !event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  box.addEventListener("dragleave", () => {
    depth = Math.max(0, depth - 1);
    if (!depth) box.classList.remove("is-drag");
  });
  box.addEventListener("drop", (event) => {
    depth = 0;
    box.classList.remove("is-drag");
    if (input.disabled || !event.dataTransfer?.files?.length) return;
    event.preventDefault();
    const files = [...event.dataTransfer.files].filter((file) => accepted(file, input.accept));
    if (!files.length) {
      box.classList.add("is-wrong");
      chosen.textContent = formats ? `Use ${formats}.` : "That file type is not accepted here.";
      setTimeout(() => box.classList.remove("is-wrong"), 1600);
      return;
    }
    const transfer = new DataTransfer();
    for (const file of input.multiple ? files : files.slice(0, 1)) transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

/** Turns every file input under `root` into an upload box, now and whenever new ones appear. */
export function initDropzones(root = document.body) {
  const run = (scope) => scope.querySelectorAll?.('input[type="file"]:not([data-dz-ready])').forEach(enhance);
  run(root);
  new MutationObserver((changes) => {
    for (const change of changes) for (const node of change.addedNodes) if (node.nodeType === 1) {
      if (node.matches?.('input[type="file"]:not([data-dz-ready])')) enhance(node);
      else run(node);
    }
  }).observe(root, { childList: true, subtree: true });
}
