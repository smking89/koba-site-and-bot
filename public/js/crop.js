// Crop-before-upload: shows a cover-fitted preview, lets the user drag and
// zoom, then exports the exact size the server needs as a WebP data URL.
import { openModal } from "./ui.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

async function decode(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { image: bitmap, width: bitmap.width, height: bitmap.height, dispose: () => bitmap.close?.() };
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { image, width: image.naturalWidth, height: image.naturalHeight, dispose: () => URL.revokeObjectURL(url) };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

function drawCover(ctx, source, width, height, zoom, panX, panY) {
  const scale = Math.max(width / source.width, height / source.height) * zoom;
  const drawW = source.width * scale;
  const drawH = source.height * scale;
  const slackX = Math.max(0, (drawW - width) / 2);
  const slackY = Math.max(0, (drawH - height) / 2);
  const x = (width - drawW) / 2 + panX * slackX;
  const y = (height - drawH) / 2 + panY * slackY;
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, x, y, drawW, drawH);
}

/**
 * Opens the crop dialog. Resolves with a data URL, or null if the user cancels.
 * The output is always exactly `width` × `height` and cropped by cover fit.
 */
export async function cropImage(file, { aspect = 1, width = 512, height = 512, title = "Crop image" } = {}) {
  let decoded;
  try {
    decoded = await decode(file);
  } catch {
    return null;
  }
  const source = decoded.image;

  return new Promise((resolve) => {
    let settled = false;
    let zoom = 1;
    let panX = 0;
    let panY = 0;
    let stage = null;
    let canvas = null;
    let ctx = null;
    let dpr = 1;
    let resizeHandler = null;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (resizeHandler) window.removeEventListener("resize", resizeHandler);
      resizeHandler = null;
      decoded.dispose();
      resolve(value);
    };

    const { modal, close } = openModal({
      title,
      subtitle: `${Math.round(width)} × ${Math.round(height)} · drag to reposition, zoom to fill the frame`,
      body: `
        <div class="crop">
          <div class="crop-stage" data-stage><canvas data-canvas aria-label="Crop preview"></canvas></div>
          <div class="crop-zoom">
            <span class="hint">Zoom</span>
            <input type="range" min="1" max="3" step="0.01" value="1" data-zoom aria-label="Zoom">
            <span class="hint mono" data-zoom-value>1.00×</span>
          </div>
          <p class="hint" style="margin-top:8px">The darker edge outside the frame is discarded. Images are exported as WebP.</p>
        </div>`,
      footer: `<button class="btn btn--ghost" data-cancel type="button">Cancel</button>
               <button class="btn btn--primary" data-save type="button">Save image</button>`,
      onClose: () => finish(null),
      onMount: (modalEl) => {
        stage = modalEl.querySelector("[data-stage]");
        canvas = modalEl.querySelector("[data-canvas]");
        ctx = canvas.getContext("2d");
        const zoomInput = modalEl.querySelector("[data-zoom]");
        const zoomLabel = modalEl.querySelector("[data-zoom-value]");

        const sizeStage = () => {
          if (settled) return;
          const body = modalEl.querySelector(".modal__body");
          const bodyStyle = getComputedStyle(body);
          const bodyWidth = body.clientWidth - parseFloat(bodyStyle.paddingLeft) - parseFloat(bodyStyle.paddingRight);
          const maxHeight = Math.min(window.innerHeight * 0.42, 340);
          let w = Math.max(180, bodyWidth);
          let h = w / aspect;
          if (h > maxHeight) {
            h = maxHeight;
            w = h * aspect;
          }
          stage.style.width = `${Math.round(w)}px`;
          stage.style.height = `${Math.round(h)}px`;
          dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
          canvas.style.width = "100%";
          canvas.style.height = "100%";
          draw();
        };

        const draw = () => {
          if (!ctx || settled) return;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.scale(dpr, dpr);
          drawCover(ctx, source, stage.clientWidth, stage.clientHeight, zoom, panX, panY);
        };

        const slack = () => {
          const scale = Math.max(stage.clientWidth / source.width, stage.clientHeight / source.height) * zoom;
          return {
            x: Math.max(0, (source.width * scale - stage.clientWidth) / 2),
            y: Math.max(0, (source.height * scale - stage.clientHeight) / 2),
          };
        };

        const setZoom = (next) => {
          zoom = clamp(Number(next) || 1, 1, 3);
          zoomInput.value = String(zoom);
          zoomLabel.textContent = `${zoom.toFixed(2)}×`;
          const s = slack();
          panX = clamp(panX, -1, 1);
          panY = clamp(panY, -1, 1);
          if (!s.x) panX = 0;
          if (!s.y) panY = 0;
          draw();
        };

        zoomInput.addEventListener("input", () => setZoom(zoomInput.value));

        let drag = null;
        stage.addEventListener("pointerdown", (e) => {
          drag = { x: e.clientX, y: e.clientY, panX, panY, s: slack() };
          stage.setPointerCapture?.(e.pointerId);
          stage.style.cursor = "grabbing";
        });
        stage.addEventListener("pointermove", (e) => {
          if (!drag) return;
          const s = slack();
          if (s.x) panX = clamp(drag.panX + (e.clientX - drag.x) / (s.x || 1), -1, 1);
          if (s.y) panY = clamp(drag.panY + (e.clientY - drag.y) / (s.y || 1), -1, 1);
          draw();
        });
        const endDrag = () => {
          drag = null;
          stage.style.cursor = "grab";
        };
        stage.addEventListener("pointerup", endDrag);
        stage.addEventListener("pointercancel", endDrag);

        stage.addEventListener(
          "wheel",
          (e) => {
            e.preventDefault();
            setZoom(zoom + (e.deltaY < 0 ? 0.08 : -0.08));
          },
          { passive: false },
        );

        sizeStage();
        resizeHandler = () => sizeStage();
        window.addEventListener("resize", resizeHandler);
      },
    });

    // Bound after openModal returns so `close` is initialised.
    modal.querySelector("[data-cancel]").addEventListener("click", close);
    modal.querySelector("[data-save]").addEventListener("click", (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      const out = document.createElement("canvas");
      out.width = width;
      out.height = height;
      drawCover(out.getContext("2d"), source, width, height, zoom, panX, panY);
      const dataUrl = out.toDataURL("image/webp", 0.9);
      finish(dataUrl);
      close();
    });
  });
}
