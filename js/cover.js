// Closed lapbook cover: freehand drawing canvas and picture upload for the front page.
import { t, translateDom } from "./i18n.js?v=modules-39";
import { state } from "./state.js";
import { normalizeCover } from "./model.js?v=modules-39";
import { showToast } from "./ui.js?v=modules-39";
import { persist } from "./storage.js?v=modules-39";
import { encodeWithinLimit, MAX_COVER_IMAGE_LEN } from "./image.js?v=modules-39";

const app = {};
const brush = { tool: "pen", color: "#2b2540", size: 6 };
const coverSwatches = [
  { hex: "#2b2540", label: t("Tinte") },
  { hex: "#7957c8", label: t("Lila") },
  { hex: "#ff6b6b", label: t("Koralle") },
  { hex: "#ff9f43", label: t("Orange") },
  { hex: "#feca57", label: t("Sonnengelb") },
  { hex: "#2ed573", label: t("Grün") },
  { hex: "#54a0ff", label: t("Blau") },
  { hex: "#ffffff", label: t("Weiß") }
];

let drawingStroke = null;
let lastRenderedDrawing = undefined;

export function setCoverContext(context) {
  Object.assign(app, context);
}

function getCover() {
  if (!state.project.cover) state.project.cover = normalizeCover(null);
  return state.project.cover;
}

function isCanvasBlank(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return true;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 0) return false;
  }
  return true;
}

function syncCanvasFromData(canvas, dataUrl) {
  if (dataUrl === lastRenderedDrawing) return;
  lastRenderedDrawing = dataUrl;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!dataUrl) return;
  const img = new Image();
  img.onload = function () {
    // Only paint if the project still expects this drawing.
    if (getCover().drawing !== dataUrl) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  };
  img.src = dataUrl;
}

export function renderCover() {
  const stage = document.getElementById("lapbook-stage");
  const coverNode = document.getElementById("lapbook-cover");
  const openBtn = document.getElementById("view-open");
  const closedBtn = document.getElementById("view-closed");
  const selectionLabel = document.getElementById("selection-label");
  if (!coverNode || !stage) return;

  const isClosed = Boolean(state.closed);
  stage.hidden = isClosed;
  coverNode.hidden = !isClosed;
  if (openBtn) {
    openBtn.classList.toggle("is-active", !isClosed);
    openBtn.setAttribute("aria-pressed", String(!isClosed));
  }
  if (closedBtn) {
    closedBtn.classList.toggle("is-active", isClosed);
    closedBtn.setAttribute("aria-pressed", String(isClosed));
  }

  const cover = getCover();
  coverNode.style.backgroundColor = state.project.paper;
  coverNode.classList.toggle("guides-off", state.project.guides === false);
  coverNode.classList.toggle("mode-draw", cover.mode === "draw");
  coverNode.classList.toggle("mode-image", cover.mode === "image");
  coverNode.classList.toggle("is-erasing", cover.mode === "draw" && brush.tool === "eraser");

  const canvas = document.getElementById("cover-canvas");
  const img = document.getElementById("cover-image");
  const dropzone = document.getElementById("cover-dropzone");
  const drawHint = document.getElementById("cover-draw-hint");

  if (canvas) {
    canvas.hidden = cover.mode !== "draw";
    syncCanvasFromData(canvas, cover.drawing);
  }
  if (drawHint) {
    drawHint.hidden = cover.mode !== "draw" || Boolean(cover.drawing);
  }
  if (img) {
    const hasImage = cover.mode === "image" && Boolean(cover.image);
    img.hidden = !hasImage;
    if (hasImage) {
      if (img.src !== cover.image) img.src = cover.image;
      img.style.objectFit = cover.imageFit === "contain" ? "contain" : "cover";
    } else {
      img.removeAttribute("src");
    }
  }
  if (dropzone) {
    dropzone.hidden = cover.mode !== "image" || Boolean(cover.image);
  }
  if (isClosed && selectionLabel) {
    selectionLabel.textContent = cover.mode === "image" ? t("Titelseite (Bild)") : t("Titelseite (Zeichnen)");
  }
}

export function setClosed(closed, animate) {
  const next = Boolean(closed);
  if (state.closed === next) return;
  state.closed = next;
  if (next) state.project.selectedId = null;
  renderCover();
  if (app.applyZoom) app.applyZoom();
  if (!next && app.renderStage) app.renderStage();
  if (app.renderInspector) app.renderInspector();
  if (animate) {
    const target = document.getElementById(next ? "lapbook-cover" : "lapbook-stage");
    if (target && app.replayClass) app.replayClass(target, next ? "cover-fold-in" : "cover-fold-out");
  }
}

export function compressImageFile(file, maxLength, onSuccess) {
  const looksLikeImage = file && ((file.type && file.type.startsWith("image/")) || /\.(png|jpe?g|jfif|webp|gif|bmp|avif|svg)$/i.test(file.name || ""));
  if (!looksLikeImage) {
    showToast(t("Bitte wähle eine Bilddatei aus (PNG, JPG, WebP)."));
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = function () {
    URL.revokeObjectURL(url);
    const maxDim = 1000;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
    const offscreen = document.createElement("canvas");
    offscreen.width = w;
    offscreen.height = h;
    const ctx = offscreen.getContext("2d");
    if (!ctx) {
      showToast(t("Bild konnte nicht verarbeitet werden."));
      return;
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    const dataUrl = encodeWithinLimit(offscreen, maxLength);
    if (!dataUrl) {
      showToast(t("Bild konnte nicht verarbeitet werden."));
      return;
    }
    onSuccess(dataUrl);
  };
  img.onerror = function () {
    URL.revokeObjectURL(url);
    showToast(t("Bild konnte nicht geladen werden. Bitte nutze PNG, JPG oder WebP (HEIC wird nicht unterstützt)."));
  };
  img.src = url;
}

function handleImageFile(file) {
  compressImageFile(file, MAX_COVER_IMAGE_LEN, function (dataUrl) {
    const cover = getCover();
    cover.mode = "image";
    cover.image = dataUrl;
    renderCover();
    if (app.renderInspector) app.renderInspector();
    persist(true);
    showToast(t("Titelseitenbild hochgeladen"));
  });
}

export function renderCoverInspector(container) {
  const cover = getCover();
  const isDraw = cover.mode === "draw";
  const swatchesHtml = coverSwatches.map(function (swatch) {
    const active = swatch.hex.toLowerCase() === brush.color.toLowerCase() && brush.tool === "pen" ? " is-active" : "";
    return '<button type="button" class="color-swatch' + active + '" data-cover-swatch="' + swatch.hex + '" style="background:' + swatch.hex + '" title="' + swatch.label + '" aria-label="' + t("Stiftfarbe {name}", { name: swatch.label }) + '"></button>';
  }).join("");

  let html = '<section class="inspector-group"><div class="group-heading"><h3>Titelseite</h3><span class="element-kind">Geschlossen</span></div>';
  html += '<div class="cover-mode-switch" role="group" aria-label="Modus der Titelseite">';
  html += '<button type="button" class="button cover-mode-btn' + (isDraw ? ' is-active' : '') + '" data-cover-mode="draw" aria-pressed="' + String(isDraw) + '">Zeichnen</button>';
  html += '<button type="button" class="button cover-mode-btn' + (!isDraw ? ' is-active' : '') + '" data-cover-mode="image" aria-pressed="' + String(!isDraw) + '">Bild</button>';
  html += '</div>';

  if (isDraw) {
    html += '<div class="cover-tool-row" role="group" aria-label="Zeichenwerkzeug">';
    html += '<button type="button" class="button cover-tool-btn' + (brush.tool === "pen" ? ' is-active' : '') + '" data-cover-tool="pen" aria-pressed="' + String(brush.tool === "pen") + '">✎ Stift</button>';
    html += '<button type="button" class="button cover-tool-btn' + (brush.tool === "eraser" ? ' is-active' : '') + '" data-cover-tool="eraser" aria-pressed="' + String(brush.tool === "eraser") + '">⌫ Radierer</button>';
    html += '</div>';
    html += '<label class="field"><span class="field-label">Strichstärke<output class="field-value" id="cover-size-value">' + brush.size + ' px</output></span><input id="cover-brush-size" type="range" min="2" max="32" step="1" value="' + brush.size + '"></label>';
    html += '<div class="color-controls"><label class="color-control">Stiftfarbe<input id="cover-brush-color" type="color" value="' + brush.color + '"></label></div>';
    html += '<div class="swatch-row element-swatches" role="group" aria-label="Schnellauswahl Stiftfarbe">' + swatchesHtml + '</div>';
    html += '<button type="button" class="button button-danger cover-clear-btn" id="cover-clear-drawing"' + (!cover.drawing ? ' disabled' : '') + '>Zeichnung löschen</button>';
    html += '<p class="field-help">Zeichne direkt auf die geschlossene Titelseite. Mit Strg+Z kannst du einzelne Striche rückgängig machen.</p>';
  } else {
    html += '<button type="button" class="button cover-upload-btn" id="cover-pick-image">Bild hochladen …</button>';
    html += '<div class="cover-tool-row" role="group" aria-label="Bildanpassung">';
    html += '<button type="button" class="button cover-tool-btn' + (cover.imageFit !== "contain" ? ' is-active' : '') + '" data-cover-fit="cover" aria-pressed="' + String(cover.imageFit !== "contain") + '">Ausfüllen</button>';
    html += '<button type="button" class="button cover-tool-btn' + (cover.imageFit === "contain" ? ' is-active' : '') + '" data-cover-fit="contain" aria-pressed="' + String(cover.imageFit === "contain") + '">Einpassen</button>';
    html += '</div>';
    html += '<button type="button" class="button button-danger cover-clear-btn" id="cover-remove-image"' + (!cover.image ? ' disabled' : '') + '>Bild entfernen</button>';
    html += '<p class="field-help">Lade ein Foto oder eine Zeichnung hoch, oder ziehe ein Bild direkt auf die Titelseite.</p>';
  }

  html += '<button type="button" class="button cover-open-btn" id="cover-open-lapbook">Lapbook aufklappen</button>';
  html += '</section>';
  container.innerHTML = html;
  translateDom(container);

  container.querySelectorAll("[data-cover-mode]").forEach(function (button) {
    button.addEventListener("click", function () {
      const nextMode = button.dataset.coverMode === "image" ? "image" : "draw";
      if (cover.mode === nextMode) return;
      cover.mode = nextMode;
      renderCover();
      renderCoverInspector(container);
      persist(true);
    });
  });

  container.querySelectorAll("[data-cover-tool]").forEach(function (button) {
    button.addEventListener("click", function () {
      brush.tool = button.dataset.coverTool === "eraser" ? "eraser" : "pen";
      renderCover();
      renderCoverInspector(container);
    });
  });

  const sizeInput = container.querySelector("#cover-brush-size");
  if (sizeInput) {
    sizeInput.addEventListener("input", function () {
      brush.size = Math.max(2, Math.min(32, Number(sizeInput.value) || 6));
      const out = container.querySelector("#cover-size-value");
      if (out) out.textContent = brush.size + " px";
    });
  }

  const colorInput = container.querySelector("#cover-brush-color");
  if (colorInput) {
    colorInput.addEventListener("input", function () {
      brush.color = colorInput.value;
      brush.tool = "pen";
      renderCover();
      container.querySelectorAll("[data-cover-swatch]").forEach(function (swatch) {
        swatch.classList.toggle("is-active", swatch.dataset.coverSwatch.toLowerCase() === brush.color.toLowerCase());
      });
    });
  }

  container.querySelectorAll("[data-cover-swatch]").forEach(function (button) {
    button.addEventListener("click", function () {
      brush.color = button.dataset.coverSwatch;
      brush.tool = "pen";
      renderCover();
      renderCoverInspector(container);
    });
  });

  const clearDrawingBtn = container.querySelector("#cover-clear-drawing");
  if (clearDrawingBtn) {
    clearDrawingBtn.addEventListener("click", function () {
      if (!cover.drawing) return;
      cover.drawing = null;
      renderCover();
      renderCoverInspector(container);
      persist(true);
      showToast(t("Zeichnung gelöscht"));
    });
  }

  const pickImageBtn = container.querySelector("#cover-pick-image");
  if (pickImageBtn) {
    pickImageBtn.addEventListener("click", function () {
      const fileInput = document.getElementById("cover-image-input");
      if (fileInput) fileInput.click();
    });
  }

  container.querySelectorAll("[data-cover-fit]").forEach(function (button) {
    button.addEventListener("click", function () {
      const nextFit = button.dataset.coverFit === "contain" ? "contain" : "cover";
      if (cover.imageFit === nextFit) return;
      cover.imageFit = nextFit;
      renderCover();
      renderCoverInspector(container);
      persist(true);
    });
  });

  const removeImageBtn = container.querySelector("#cover-remove-image");
  if (removeImageBtn) {
    removeImageBtn.addEventListener("click", function () {
      if (!cover.image) return;
      cover.image = null;
      renderCover();
      renderCoverInspector(container);
      persist(true);
      showToast(t("Titelseitenbild entfernt"));
    });
  }

  const openLapbookBtn = container.querySelector("#cover-open-lapbook");
  if (openLapbookBtn) {
    openLapbookBtn.addEventListener("click", function () { setClosed(false, true); });
  }
}

export function initCover() {
  const openBtn = document.getElementById("view-open");
  const closedBtn = document.getElementById("view-closed");
  const coverNode = document.getElementById("lapbook-cover");
  const canvas = document.getElementById("cover-canvas");
  const fileInput = document.getElementById("cover-image-input");
  const uploadCta = document.getElementById("cover-upload-cta");

  if (openBtn) openBtn.addEventListener("click", function () { setClosed(false, true); });
  if (closedBtn) closedBtn.addEventListener("click", function () { setClosed(true, true); });
  if (uploadCta && fileInput) {
    uploadCta.addEventListener("click", function () { fileInput.click(); });
  }
  if (fileInput) {
    fileInput.addEventListener("change", function () {
      const file = fileInput.files && fileInput.files[0];
      if (file) handleImageFile(file);
      fileInput.value = "";
    });
  }

  if (coverNode) {
    coverNode.addEventListener("dragover", function (event) {
      if (getCover().mode !== "image") return;
      event.preventDefault();
      coverNode.classList.add("is-dragover");
    });
    coverNode.addEventListener("dragleave", function () {
      coverNode.classList.remove("is-dragover");
    });
    coverNode.addEventListener("drop", function (event) {
      coverNode.classList.remove("is-dragover");
      if (getCover().mode !== "image") return;
      event.preventDefault();
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) handleImageFile(file);
    });
  }

  if (canvas) {
    const toPoint = function (event) {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (event.clientX - rect.left) * (canvas.width / Math.max(1, rect.width)),
        y: (event.clientY - rect.top) * (canvas.height / Math.max(1, rect.height))
      };
    };

    canvas.addEventListener("pointerdown", function (event) {
      if (event.button !== 0 || event.isPrimary === false) return;
      if (getCover().mode !== "draw") return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const pt = toPoint(event);
      drawingStroke = { pointerId: event.pointerId, last: pt, mid: pt };
      canvas.setPointerCapture(event.pointerId);
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = brush.size;
      if (brush.tool === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "#000000";
        ctx.fillStyle = "#000000";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = brush.color;
        ctx.fillStyle = brush.color;
      }
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, brush.size / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      const hint = document.getElementById("cover-draw-hint");
      if (hint) hint.hidden = true;
      event.preventDefault();
    });

    canvas.addEventListener("pointermove", function (event) {
      if (!drawingStroke || drawingStroke.pointerId !== event.pointerId) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const pt = toPoint(event);
      const nextMid = { x: (drawingStroke.last.x + pt.x) / 2, y: (drawingStroke.last.y + pt.y) / 2 };
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.lineWidth = brush.size;
      if (brush.tool === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
        ctx.strokeStyle = "#000000";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = brush.color;
      }
      ctx.beginPath();
      ctx.moveTo(drawingStroke.mid.x, drawingStroke.mid.y);
      ctx.quadraticCurveTo(drawingStroke.last.x, drawingStroke.last.y, nextMid.x, nextMid.y);
      ctx.stroke();
      ctx.restore();
      drawingStroke.last = pt;
      drawingStroke.mid = nextMid;
    });

    const finishStroke = function (event) {
      if (!drawingStroke || (event && drawingStroke.pointerId !== event.pointerId)) return;
      drawingStroke = null;
      const cover = getCover();
      let nextData = null;
      if (!isCanvasBlank(canvas)) {
        nextData = canvas.toDataURL("image/png");
        if (nextData.length > MAX_COVER_IMAGE_LEN) nextData = encodeWithinLimit(canvas, MAX_COVER_IMAGE_LEN, true) || nextData;
      }
      cover.drawing = nextData;
      lastRenderedDrawing = nextData;
      const clearBtn = document.getElementById("cover-clear-drawing");
      if (clearBtn) clearBtn.disabled = !nextData;
      const hint = document.getElementById("cover-draw-hint");
      if (hint) hint.hidden = Boolean(nextData);
      persist(true);
    };

    canvas.addEventListener("pointerup", finishStroke);
    canvas.addEventListener("pointercancel", finishStroke);
  }
}
