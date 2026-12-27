// Properties panel: field markup, part editors and the bindings that write changes back.
import { iconMarkup } from "./icons.js?v=modules-46";
import { t, translateDom } from "./i18n.js?v=modules-46";
import { clamp } from "./util.js?v=modules-46";
import { getPanelTexts, syncParts, bookletLeafCount, foldFlapTypes, fitPhotoFrame } from "./render.js?v=modules-46";
import { multiPartCounts, minPartCounts, pointRanges, templates, templateInfo, squareTypes } from "./data.js?v=modules-46";
import { defaultPartLabel } from "./model.js?v=modules-46";
import { openCropDialog } from "./crop.js?v=modules-46";

const app = {};
const inspector = document.getElementById("inspector-content");

// Called once by app.js with the functions this module needs from the rest of the app.
export function setInspectorContext(context) {
  Object.assign(app, context);
}

function renderPartFields(item) {
  const maxParts = app.maxPartsFor(item.type);
  const parts = getPanelTexts(item, multiPartCounts[item.type] || 2).slice(0, maxParts);
  const partNames = {
    foldstrip: t("Seite"), wheel: t("Segment"), flower: t("Blütenblatt"),
    pocket: t("Karte"), fan1: t("Fächerblatt"),
    foldcross: t("Klappe"), foldheart: t("Herz"), envelope: t("Klappe"), stepbook: t("Stufe"), pullstrip: t("Fakt"),
    flipflap: t("Klappe"), booklet: t("Seite")
  };
  const partName = partNames[item.type] || t("Teil");
  // Shapes with a fixed number of parts get no count and no add/remove buttons.
  const fixed = minPartCounts[item.type] === maxParts;
  let html = '<div class="parts-editor' + (fixed ? ' is-fixed' : '') + '"><div class="parts-editor-heading"><strong>Einzelne Felder</strong>' + (fixed ? '' : '<span>' + parts.length + ' / ' + maxParts + '</span>') + '</div>';
  parts.forEach(function (part, index) {
    const label = item.type === "hexfold"
      ? (index === 0 ? t("Innenseite oben") : (parts.length === 2 ? t("Innenseite unten") : t("Innenseite unten {n}", { n: index })))
      : item.type === "booklet"
        ? (index === 0 ? t("Innenseite Deckel") : t("Seite {n}", { n: index }))
        : item.type === "envelope" && index === 4 ? t("Mitte") : (partName + " " + (index + 1));
    html += '<div class="part-field-row"><label class="field"><span class="field-label">' + label + '</span><textarea data-part-index="' + index + '" aria-label="' + label + '" maxlength="500" rows="2">' + app.escapeHtml(part) + '</textarea></label>';
    if (!fixed) html += '<button type="button" class="part-remove" data-part-remove="' + index + '" aria-label="' + t("{label} entfernen", { label: label }) + '" title="Teil entfernen"' + (parts.length <= (minPartCounts[item.type] || 1) ? ' disabled' : '') + '>' + iconMarkup("minus") + '</button>';
    html += '</div>';
  });
  if (!fixed) {
    html += '<button type="button" class="part-add with-plus" data-part-add' + (parts.length >= maxParts ? ' disabled' : '') + '>Teil hinzufügen</button>';
    html += '<p class="field-help">' + t("Jeder Teil hat ein eigenes Textfeld. Du kannst bis zu {n} Teile verwenden.", { n: maxParts }) + '</p>';
  }
  if (item.type === "booklet") html += '<p class="field-help">Das erste Feld ist die Innenseite des Deckels (links beim Öffnen), Seite 1 liegt rechts daneben usw.</p>';
  if (item.type === "stepbook") html += '<p class="field-help">Erste Zeile = Überschrift auf der Stufe. Weitere Zeilen = Text auf dem Blatt.</p>';
  if (item.type === "flipflap") html += '<p class="field-help">Erste Zeile = Vorderseite der Klappe. Weitere Zeilen = Text, der unter der Klappe steht.</p>';
  if (item.type === "hexfold") html += '<p class="field-help">Das erste Feld steht auf der oberen Innenseite, weitere Felder erscheinen nebeneinander unten.</p>';
  html += '</div>';
  return html;
}

const elementSwatches = [
  { hex: "#e7dafa", label: t("Lavendel") },
  { hex: "#f8d3df", label: t("Rosé") },
  { hex: "#ffe7ae", label: t("Sonnengelb") },
  { hex: "#d5e9df", label: t("Mintgrün") },
  { hex: "#d9e7f7", label: t("Himmelblau") },
  { hex: "#ff9f43", label: t("Orange") },
  { hex: "#ff6b6b", label: t("Koralle") },
  { hex: "#54a0ff", label: t("Azurblau") }
];

function fieldMarkup(label, id, value, options) {
  options = options || {};
  const kind = options.kind || "text";
  const maxLength = options.maxLength || 100;
  const unit = options.unit || "";
  if (kind === "textarea") {
    return '<label class="field"><span class="field-label">' + label + '</span><textarea id="' + id + '" maxlength="' + maxLength + '">' + app.escapeHtml(value) + '</textarea></label>';
  }
  const bounds = ["range", "number"].includes(kind)
    ? ' min="' + options.min + '" max="' + options.max + '" step="' + (options.step || 1) + '"'
    : '';
  const valueDisplay = kind === "range"
    ? '<output class="field-value' + (options.resetTitle ? ' is-resettable' : '') + '" id="' + id + '-value"' + (options.resetTitle ? ' title="' + app.escapeHtml(options.resetTitle) + '"' : '') + '>' + app.escapeHtml(value) + unit + '</output>'
    : '';
  return '<label class="field"><span class="field-label">' + label + valueDisplay + '</span><input id="' + id + '" type="' + kind + '" value="' + app.escapeHtml(value) + '"' + bounds + '></label>';
}

// Collapsible categories. The open/closed state is kept in memory only, not saved.
const collapsedSections = new Set();

function makeCollapsible(heading) {
  const title = heading.textContent.trim();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "section-toggle";
  button.textContent = title;
  const collapsed = collapsedSections.has(title);
  button.setAttribute("aria-expanded", String(!collapsed));
  heading.textContent = "";
  heading.append(button);
  heading.closest(".tool-section, .inspector-group").classList.toggle("is-collapsed", collapsed);
}

document.addEventListener("click", function (event) {
  const toggle = event.target.closest(".section-toggle");
  if (!toggle) return;
  const title = toggle.textContent.trim();
  const collapsed = toggle.closest(".tool-section, .inspector-group").classList.toggle("is-collapsed");
  toggle.setAttribute("aria-expanded", String(!collapsed));
  if (collapsed) collapsedSections.add(title);
  else collapsedSections.delete(title);
});

document.querySelectorAll(".tool-section h2").forEach(makeCollapsible);


export function renderInspector() {
  if (app.updateQuickActions) app.updateQuickActions();
  const coverNode = document.getElementById("lapbook-cover");
  if (coverNode && !coverNode.hidden && app.renderCoverInspector) {
    app.renderCoverInspector(inspector);
    return;
  }
  const item = app.getSelected();
  if (!item) {
    inspector.innerHTML = '<div class="inspector-empty"><div class="empty-selection-icon">' + iconMarkup("plus") + '</div><strong>Wähle ein Element aus</strong><p>Klicke auf ein Element auf der Arbeitsfläche, um Text, Größe, Farbe und Form anzupassen.</p></div>';
    translateDom(inspector);
    return;
  }

  const primaryLabels = {
    flap: t("Vorderseite (Klappe)"), booklet: t("Titel (Deckel)"), banner: t("Überschrift"),
    foldstrip: t("Titel"), wheel: t("Titel"), flower: t("Text in der Mitte"),
    pocket: t("Beschriftung der Tasche"), fan1: t("Titel"),
    foldcross: t("Text in der Mitte"), foldheart: t("Titel (geschlossenes Herz)"), envelope: t("Titel (geschlossen)"), stepbook: t("Titel (Deckblatt)"), matchbook: t("Titel (Deckel)"), pullstrip: t("Titel (Hülle)"),
    hexfold: t("Text auf der Oberseite"),
    flipflap: t("Titel (Rücken)"),
    photo: t("Bildunterschrift (optional)")
  };
  const secondaryLabels = {
    flap: t("Text auf der Innenseite"), matchbook: t("Text auf der Innenseite")
  };

  let html = '<section class="inspector-group"><div class="group-heading"><h3>Inhalt</h3><span class="element-kind">' + app.typeName(item.type) + '</span>' + (templateInfo[item.type] ? '<button type="button" class="info-button" data-info-type="' + item.type + '" aria-label="Info und Bastelanleitung" title="Info und Bastelanleitung">' + iconMarkup("info") + '</button>' : '') + '</div>';

  if (item.type === "photo") {
    html += '<div class="photo-actions">';
    html += '<button type="button" class="button cover-upload-btn" id="photo-pick-image">' + (item.image ? t('Bild ersetzen …') : t('Bild hochladen …')) + '</button>';
    html += '<button type="button" class="button cover-upload-btn" id="photo-crop-image"' + (!item.image ? ' disabled' : '') + '>Zuschneiden</button>';
    html += '<button type="button" class="button button-danger cover-clear-btn" id="photo-remove-image"' + (!item.image ? ' disabled' : '') + '>Bild entfernen</button></div>';
  }

  html += fieldMarkup(primaryLabels[item.type] || t("Text"), "element-text", item.text, { kind: "textarea", maxLength: 500 });

  if (secondaryLabels[item.type]) {
    html += fieldMarkup(secondaryLabels[item.type], "element-secondary", item.secondary, { kind: "textarea", maxLength: 500 });
  }

  if (item.type === "foldstrip") {
    html += '<label class="field"><span class="field-label">Aufklappen</span><select id="strip-dir"><option value="vertical"' + (item.dir !== "horizontal" ? ' selected' : '') + '>Vertikal (nach unten)</option><option value="horizontal"' + (item.dir === "horizontal" ? ' selected' : '') + '>Horizontal (zur Seite)</option></select></label>';
  }

  if (item.type === "booklet") {
    html += '<label class="field"><span class="field-label">Buchrücken</span><select id="booklet-spine"><option value="left"' + (item.spine !== "top" ? ' selected' : '') + '>Links (Buch)</option><option value="top"' + (item.spine === "top" ? ' selected' : '') + '>Oben (Notizblock)</option></select></label>';
  }

  if (pointRanges[item.type]) {
    html += fieldMarkup(item.type === "star" ? t("Zacken") : t("Ecken"), "shape-points", item.points, { kind: "range", min: pointRanges[item.type][0], max: pointRanges[item.type][1], step: 1 });
  }

  if (item.type === "flower") {
    html += '<label class="field flower-auto-field"><input id="flower-center-auto" type="checkbox"' + (item.centerSidesAuto !== false ? ' checked' : '') + '> <span>Seitenzahl an Blütenblätter koppeln</span></label>';
    html += '<label class="field"><span class="field-label">Ecken des Mittelteils</span><input id="flower-center-sides" type="number" min="3" max="' + app.MAX_PARTS + '" step="1" value="' + clamp(Number(item.centerSides) || 5, 3, app.MAX_PARTS) + '"' + (item.centerSidesAuto !== false ? ' disabled' : '') + '></label>';
    html += '<p class="field-help">Standardmäßig entspricht die Zahl der Ecken der Zahl der Blütenblätter.</p>';
  }

  if (multiPartCounts[item.type]) {
    syncParts(item);
    html += renderPartFields(item);
  }
  html += '</section>';
  html += '<section class="inspector-group"><div class="group-heading"><h3>Größe & Position</h3></div>';
  if (["banner", "note", "roundrect", "flap", "pocket"].includes(item.type)) {
    html += fieldMarkup(t("Breite"), "element-width", item.w, { kind: "range", min: 45, max: 600, step: 5 }) + fieldMarkup(t("Höhe"), "element-height", item.h, { kind: "range", min: 40, max: 500, step: 5 });
  } else {
    const spec = sizeSpecFor(item);
    html += fieldMarkup(t("Größe"), "element-size", spec.currentPct, { kind: "range", min: spec.minPct, max: spec.maxPct, step: 5, unit: "%", resetTitle: t("Klicken, um auf 100 % zurückzusetzen") });
  }
  html += '<div class="inline-fields position-fields">' + fieldMarkup(t("X-Position"), "element-x", item.x, { kind: "number", min: -1000, max: 999, step: 1 }) + fieldMarkup(t("Y-Position"), "element-y", item.y, { kind: "number", min: -700, max: 699, step: 1 }) + '</div>';
  html += fieldMarkup(t("Drehung"), "element-rotation", item.rotation, { kind: "range", min: -360, max: 360, step: 5, unit: "°", resetTitle: t("Klicken, um auf 0° zurückzusetzen") });
  html += '</section>';
  const swatchesHtml = elementSwatches.map(function (swatch) {
    const active = swatch.hex.toLowerCase() === String(item.bg || "").toLowerCase() ? " is-active" : "";
    return '<button type="button" class="color-swatch' + active + '" data-element-swatch="' + swatch.hex + '" style="background:' + swatch.hex + '" title="' + swatch.label + '" aria-label="' + t("Papierfarbe {name}", { name: swatch.label }) + '"></button>';
  }).join("");
  html += '<section class="inspector-group"><div class="group-heading"><h3>Farben</h3></div><div class="color-controls' + (item.type === "photo" ? " no-paper" : "") + '"><label class="color-control">Papierfarbe<input id="element-bg" type="color" value="' + app.escapeHtml(item.bg) + '"></label><label class="color-control">Schriftfarbe<input id="element-color" type="color" value="' + app.escapeHtml(item.color) + '"></label></div><div class="swatch-row element-swatches" role="group" aria-label="Schnellauswahl Papierfarbe">' + swatchesHtml + '</div></section>';
  inspector.innerHTML = html;
  translateDom(inspector);
  inspector.querySelectorAll(".inspector-group .group-heading h3").forEach(makeCollapsible);
  bindInspector(item);
}

inspector.addEventListener("click", function (event) {
  const add = event.target.closest("[data-part-add]");
  const remove = event.target.closest("[data-part-remove]");
  const item = app.getSelected();
  if (!item || (!add && !remove)) return;
  syncParts(item);
  if (add && item.parts.length < app.maxPartsFor(item.type)) {
    item.parts.push(defaultPartLabel(item.type, item.parts.length));
    if (foldFlapTypes.has(item.type)) {
      item.open = (item.openPanels || []).length >= item.parts.length;
    }
    if (item.type === "flower" && item.centerSidesAuto !== false) item.centerSides = clamp(item.parts.length, 3, app.MAX_PARTS);
  } else if (remove && Number.isInteger(Number(remove.dataset.partRemove)) && Number(remove.dataset.partRemove) >= 0 && Number(remove.dataset.partRemove) < item.parts.length && item.parts.length > (minPartCounts[item.type] || 1)) {
    const removeIndex = Number(remove.dataset.partRemove);
    item.parts.splice(removeIndex, 1);
    if (Array.isArray(item.openPanels)) {
      item.openPanels = item.openPanels
        .filter(function (idx) { return idx !== removeIndex; })
        .map(function (idx) { return idx > removeIndex ? idx - 1 : idx; })
        .filter(function (idx) { return idx >= 0 && idx < item.parts.length; });
    }
    if (foldFlapTypes.has(item.type)) {
      item.open = (item.openPanels || []).length >= item.parts.length;
    }
    if (["booklet", "stepbook", "pullstrip"].includes(item.type)) {
      const maxPage = item.type === "booklet" ? bookletLeafCount(item.parts.length) : item.parts.length;
      item.page = clamp(item.page || 0, 0, maxPage);
      item.open = item.page > 0;
    }
    if (item.type === "wheel") {
      item.spin = clamp(Math.round(Number(item.spin)) || 0, 0, Math.max(0, item.parts.length - 1));
    }
    if (item.type === "flower" && item.centerSidesAuto !== false) item.centerSides = clamp(item.parts.length, 3, app.MAX_PARTS);
  } else {
    return;
  }
  item.secondary = item.parts.join("|");
  app.renderElementById(item.id);
  renderInspector();
  app.persist(true);
});

// A photo's size is its width; the height follows the picture.
function photoRatio(item) {
  const img = document.querySelector('.element[data-id="' + item.id + '"] .photo-img');
  if (img && img.naturalWidth) return img.naturalWidth / img.naturalHeight;
  return item.w / item.h;
}

function sizeSpecFor(item) {
  const base = templates[item.type];
  if (item.type === "photo") {
    const widest = Math.min(600, 500 * photoRatio(item));
    const maxPct = Math.max(30, Math.floor(widest / base.w * 20) * 5);
    return { baseW: base.w, minPct: 30, maxPct: maxPct, currentPct: clamp(Math.round(item.w / base.w * 100), 30, maxPct) };
  }
  const horizontalStrip = item.type === "foldstrip" && item.dir === "horizontal";
  const baseW = horizontalStrip ? base.h : base.w;
  const baseH = horizontalStrip ? base.w : base.h;
  const maxW = squareTypes.has(item.type) ? 500 : 600;
  const maxH = 500;
  const minPct = Math.ceil(Math.max(45 / baseW, 40 / baseH) * 100 / 5) * 5;
  const maxPct = Math.floor(Math.min(maxW / baseW, maxH / baseH) * 100 / 5) * 5;
  const rawPct = Math.round(((item.w / baseW + item.h / baseH) / 2) * 100);
  return { baseW: baseW, baseH: baseH, maxW: maxW, maxH: maxH, minPct: minPct, maxPct: maxPct, currentPct: clamp(rawPct, minPct, maxPct) };
}

function updateItem(property, value, forceStep) {
  const item = app.getSelected();
  if (!item) return;

  if (["w", "h", "size", "x", "y", "rotation"].includes(property)) {
    if (String(value).trim() === "") {
      const xInput = document.getElementById("element-x");
      const yInput = document.getElementById("element-y");
      if (xInput) xInput.value = String(item.x);
      if (yInput) yInput.value = String(item.y);
      return;
    }
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) return;
    let displayValue = null;
    if (property === "size" && item.type === "photo") {
      const spec = sizeSpecFor(item);
      const pct = clamp(numericValue, spec.minPct, spec.maxPct);
      const ratio = photoRatio(item);
      item.w = Math.round(spec.baseW * pct / 100);
      fitPhotoFrame(item, ratio);
      item.x = clamp(item.x, -item.w + 1, 999);
      item.y = clamp(item.y, -item.h + 1, 699);
      displayValue = Math.round(pct) + "%";
    } else if (property === "size") {
      const spec = sizeSpecFor(item);
      const pct = clamp(numericValue, spec.minPct, spec.maxPct);
      const nextW = clamp(Math.round(spec.baseW * pct / 100), 45, spec.maxW);
      const nextH = squareTypes.has(item.type) ? nextW : clamp(Math.round(spec.baseH * pct / 100), 40, spec.maxH);
      item.w = nextW;
      item.h = nextH;
      item.x = clamp(item.x, -item.w + 1, 999);
      item.y = clamp(item.y, -item.h + 1, 699);
      displayValue = Math.round(pct) + "%";
    } else if (property === "w") {
      item.w = clamp(numericValue, 45, 600);
      item.x = clamp(item.x, -item.w + 1, 999);
    } else if (property === "h") {
      item.h = clamp(numericValue, 40, 500);
      item.y = clamp(item.y, -item.h + 1, 699);
    } else if (property === "x") {
      item.x = Math.round(clamp(numericValue, -item.w + 1, 999));
    } else if (property === "y") {
      item.y = Math.round(clamp(numericValue, -item.h + 1, 699));
    } else {
      item.rotation = clamp(numericValue, -360, 360);
    }
    const xInput = document.getElementById("element-x");
    const yInput = document.getElementById("element-y");
    if (xInput) xInput.value = String(item.x);
    if (yInput) yInput.value = String(item.y);
    const rangeIds = { size: "element-size-value", w: "element-width-value", h: "element-height-value", rotation: "element-rotation-value" };
    if (rangeIds[property]) {
      const output = document.getElementById(rangeIds[property]);
      const suffix = property === "rotation" ? "°" : "";
      if (output) output.textContent = displayValue !== null ? displayValue : String(item[property]) + suffix;
    }
  } else {
    item[property] = value;
  }

  app.renderElementById(item.id);
  app.persist(forceStep === true);
}

function bindInspector(item) {
  const photoPickBtn = document.getElementById("photo-pick-image");
  if (photoPickBtn) {
    photoPickBtn.addEventListener("click", function () {
      const input = document.getElementById("element-image-input");
      if (input) input.click();
    });
  }
  const photoCropBtn = document.getElementById("photo-crop-image");
  if (photoCropBtn) {
    photoCropBtn.addEventListener("click", function () {
      if (!item.image) return;
      openCropDialog(item.image, function (dataUrl, ratio) {
        item.image = dataUrl;
        fitPhotoFrame(item, ratio);
        app.renderElementById(item.id);
        renderInspector();
        app.persist(true);
      });
    });
  }
  const photoRemoveBtn = document.getElementById("photo-remove-image");
  if (photoRemoveBtn) {
    photoRemoveBtn.addEventListener("click", function () {
      if (!item.image) return;
      item.image = null;
      app.renderElementById(item.id);
      renderInspector();
      app.persist(true);
    });
  }

  const textInput = document.getElementById("element-text");
  if (textInput) textInput.addEventListener("input", function () { updateItem("text", textInput.value); });

  const secondaryInput = document.getElementById("element-secondary");
  if (secondaryInput) secondaryInput.addEventListener("input", function () { updateItem("secondary", secondaryInput.value); });

  const shapePointsInput = document.getElementById("shape-points");
  if (shapePointsInput) shapePointsInput.addEventListener("input", function () {
    item.points = clamp(Math.round(Number(shapePointsInput.value)) || templates[item.type].points, pointRanges[item.type][0], pointRanges[item.type][1]);
    document.getElementById("shape-points-value").textContent = String(item.points);
    app.renderElementById(item.id);
    app.persist();
  });

  const dirSelect = document.getElementById("strip-dir");
  if (dirSelect) dirSelect.addEventListener("change", function () {
    const next = dirSelect.value === "horizontal" ? "horizontal" : "vertical";
    if (next === item.dir) return;
    item.dir = next;
    // Swap width and height proportionally while staying within stage bounds.
    const nextW = item.h;
    const nextH = item.w;
    const fit = Math.min(1, 600 / nextW, 500 / nextH);
    item.w = clamp(Math.round(nextW * fit), 45, 600);
    item.h = clamp(Math.round(nextH * fit), 40, 500);
    item.x = clamp(item.x, -item.w + 1, 999);
    item.y = clamp(item.y, -item.h + 1, 699);
    app.renderElementById(item.id);
    renderInspector();
    app.persist(true);
  });

  const spineSelect = document.getElementById("booklet-spine");
  if (spineSelect) spineSelect.addEventListener("change", function () {
    item.spine = spineSelect.value === "top" ? "top" : "left";
    app.renderElementById(item.id);
    app.persist(true);
  });

  const centerAuto = document.getElementById("flower-center-auto");
  if (centerAuto) centerAuto.addEventListener("change", function () {
    item.centerSidesAuto = centerAuto.checked;
    if (item.centerSidesAuto) {
      syncParts(item);
      item.centerSides = clamp(item.parts.length, 3, app.MAX_PARTS);
    }
    app.renderElementById(item.id);
    renderInspector();
    app.persist(true);
  });

  const centerSides = document.getElementById("flower-center-sides");
  if (centerSides) centerSides.addEventListener("input", function () {
    item.centerSides = clamp(Math.round(Number(centerSides.value)) || 5, 3, app.MAX_PARTS);
    item.centerSidesAuto = false;
    app.renderElementById(item.id);
    app.persist();
  });
  inspector.querySelectorAll("[data-part-index]").forEach(function (input) {
    input.addEventListener("input", function () {
      const index = Number(input.dataset.partIndex);
      syncParts(item);
      item.parts[index] = input.value.slice(0, 500);
      item.secondary = item.parts.join("|");
      app.renderElementById(item.id);
      app.persist();
    });
  });
  const bg = document.getElementById("element-bg");
  const color = document.getElementById("element-color");
  const size = document.getElementById("element-size");
  const width = document.getElementById("element-width");
  const height = document.getElementById("element-height");
  const x = document.getElementById("element-x");
  const y = document.getElementById("element-y");
  const rotation = document.getElementById("element-rotation");
  if (bg) bg.addEventListener("input", function () {
    updateItem("bg", bg.value);
    inspector.querySelectorAll("[data-element-swatch]").forEach(function (button) {
      button.classList.toggle("is-active", button.dataset.elementSwatch.toLowerCase() === bg.value.toLowerCase());
    });
  });
  inspector.querySelectorAll("[data-element-swatch]").forEach(function (button) {
    button.addEventListener("click", function () {
      const hex = button.dataset.elementSwatch;
      if (bg) bg.value = hex;
      item.bg = hex;
      inspector.querySelectorAll("[data-element-swatch]").forEach(function (swatch) {
        swatch.classList.toggle("is-active", swatch === button);
      });
      app.renderElementById(item.id);
      app.persist(true);
    });
  });
  if (color) color.addEventListener("input", function () { updateItem("color", color.value); });
  if (size) {
    size.addEventListener("input", function () { updateItem("size", size.value); });
    const resetSize = function (event) {
      event.preventDefault();
      size.value = "100";
      updateItem("size", 100, true);
    };
    size.addEventListener("dblclick", resetSize);
    const sizeOutput = document.getElementById("element-size-value");
    if (sizeOutput) sizeOutput.addEventListener("click", resetSize);
  }
  if (width) width.addEventListener("input", function () { updateItem("w", width.value); });
  if (height) height.addEventListener("input", function () { updateItem("h", height.value); });
  if (x) x.addEventListener("change", function () { updateItem("x", x.value); });
  if (y) y.addEventListener("change", function () { updateItem("y", y.value); });
  if (rotation) {
    rotation.addEventListener("input", function () { updateItem("rotation", rotation.value); });
    const resetRotation = function (event) {
      event.preventDefault();
      rotation.value = "0";
      updateItem("rotation", 0, true);
    };
    rotation.addEventListener("dblclick", resetRotation);
    const rotOutput = document.getElementById("element-rotation-value");
    if (rotOutput) rotOutput.addEventListener("click", resetRotation);
  }
}
