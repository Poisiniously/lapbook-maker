// Crop dialog for photo elements: drag the box or its corners, then keep only that part.
import { translateDom } from "./i18n.js?v=modules-49";
import { encodeWithinLimit, MAX_PHOTO_IMAGE_LEN } from "./image.js?v=modules-49";

const MIN = 0.08; // smallest box side, as a fraction of the picture

export function openCropDialog(src, onDone) {
  const modal = document.createElement("div");
  modal.className = "pocket-modal crop-modal";
  modal.innerHTML = '<div class="pocket-modal-dialog" role="dialog" aria-modal="true" aria-label="Bild zuschneiden">' +
    '<header class="pocket-modal-head"><h2>Zuschneiden</h2></header>' +
    '<div class="crop-area"><div class="crop-picture"><img alt="" draggable="false"><div class="crop-box">' +
    ["nw", "ne", "sw", "se"].map(function (corner) { return '<span class="crop-handle" data-corner="' + corner + '"></span>'; }).join("") +
    '</div></div></div><div class="crop-actions"><button type="button" class="button" data-crop="cancel">Abbrechen</button>' +
    '<button type="button" class="button button-accent" data-crop="done">Fertig</button></div></div>';
  translateDom(modal);
  const img = modal.querySelector("img");
  const box = modal.querySelector(".crop-box");
  const area = { left: 0, top: 0, right: 1, bottom: 1 };
  let drag = null;

  function draw() {
    box.style.left = (area.left * 100) + "%";
    box.style.top = (area.top * 100) + "%";
    box.style.width = ((area.right - area.left) * 100) + "%";
    box.style.height = ((area.bottom - area.top) * 100) + "%";
  }

  function limit(value, min, max) { return Math.min(max, Math.max(min, value)); }

  box.addEventListener("pointerdown", function (event) {
    event.preventDefault();
    box.setPointerCapture(event.pointerId);
    drag = { x: event.clientX, y: event.clientY, corner: event.target.dataset.corner, start: Object.assign({}, area) };
  });
  box.addEventListener("pointermove", function (event) {
    if (!drag) return;
    const size = img.getBoundingClientRect();
    const dx = (event.clientX - drag.x) / size.width;
    const dy = (event.clientY - drag.y) / size.height;
    const s = drag.start;
    if (!drag.corner) {
      const moveX = limit(dx, -s.left, 1 - s.right);
      const moveY = limit(dy, -s.top, 1 - s.bottom);
      Object.assign(area, { left: s.left + moveX, right: s.right + moveX, top: s.top + moveY, bottom: s.bottom + moveY });
    } else {
      if (drag.corner.includes("w")) area.left = limit(s.left + dx, 0, s.right - MIN);
      if (drag.corner.includes("e")) area.right = limit(s.right + dx, s.left + MIN, 1);
      if (drag.corner.includes("n")) area.top = limit(s.top + dy, 0, s.bottom - MIN);
      if (drag.corner.includes("s")) area.bottom = limit(s.bottom + dy, s.top + MIN, 1);
    }
    draw();
  });
  function endDrag() { drag = null; }
  box.addEventListener("pointerup", endDrag);
  box.addEventListener("pointercancel", endDrag);

  // Keep the app's shortcuts (delete, undo, ...) from acting behind the dialog.
  function onKey(event) {
    event.stopPropagation();
    if (event.key === "Escape") close();
  }
  function close() {
    document.removeEventListener("keydown", onKey, true);
    modal.remove();
  }

  modal.addEventListener("click", function (event) {
    const button = event.target.closest("[data-crop]");
    if (!button) return;
    if (button.dataset.crop === "done") {
      const x = Math.round(area.left * img.naturalWidth);
      const y = Math.round(area.top * img.naturalHeight);
      const width = Math.max(1, Math.round((area.right - area.left) * img.naturalWidth));
      const height = Math.max(1, Math.round((area.bottom - area.top) * img.naturalHeight));
      if (width < img.naturalWidth || height < img.naturalHeight) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, x, y, width, height, 0, 0, width, height);
        const dataUrl = encodeWithinLimit(canvas, MAX_PHOTO_IMAGE_LEN);
        if (dataUrl) onDone(dataUrl, width / height);
      }
    }
    close();
  });

  img.src = src;
  draw();
  document.addEventListener("keydown", onKey, true);
  document.body.append(modal);
}
