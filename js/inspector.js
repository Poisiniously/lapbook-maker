// Properties panel: field markup, part editors and the bindings that write changes back.
import { clamp } from "./util.js?v=modules-7";
import { getPanelTexts, syncParts, bookletLeafCount, foldFlapTypes } from "./render.js?v=modules-7";
import { multiPartCounts, minPartCounts, pointRanges, templates, templateInfo, squareTypes } from "./data.js?v=modules-7";

const app = {};
const inspector = document.getElementById("inspector-content");

// Called once by app.js with the functions this module needs from the rest of the app.
export function setInspectorContext(context) {
  Object.assign(app, context);
}

export function renderPartFields(item) {
  const maxParts = app.maxPartsFor(item.type);
  const parts = getPanelTexts(item, multiPartCounts[item.type] || 2).slice(0, maxParts);
  const partNames = {
    foldstrip: "Seite", wheel: "Segment", flower: "Blütenblatt",
    pocket: "Karte", fan1: "Fächerblatt", fan2: "Fächerteil",
    foldcross: "Klappe",
    hexfold: "Innenseite",
    flipflap: "Klappe", foldheart: "Herzblatt", booklet: "Seite"
  };
  const partName = partNames[item.type] || "Teil";
  let html = '<div class="parts-editor"><div class="parts-editor-heading"><strong>Einzelne Felder</strong><span>' + parts.length + ' / ' + maxParts + '</span></div>';
  parts.forEach(function (part, index) {
    const label = item.type === "hexfold"
      ? (index === 0 ? "Innenseite oben" : (parts.length === 2 ? "Innenseite unten" : "Innenseite unten " + index))
      : (partName + " " + (index + 1));
    html += '<div class="part-field-row"><label class="field"><span class="field-label">' + label + '</span><textarea data-part-index="' + index + '" aria-label="' + label + '" maxlength="500" rows="2">' + app.escapeHtml(part) + '</textarea></label>';
    html += '<button type="button" class="part-remove" data-part-remove="' + index + '" aria-label="' + label + ' entfernen" title="Teil entfernen"' + (parts.length <= (minPartCounts[item.type] || 1) ? ' disabled' : '') + '>−</button></div>';
  });
  html += '<button type="button" class="part-add" data-part-add' + (parts.length >= maxParts ? ' disabled' : '') + '>＋ Teil hinzufügen</button>';
  html += '<p class="field-help">Jeder Teil hat ein eigenes Textfeld. Du kannst bis zu ' + maxParts + ' Teile verwenden.</p>';
  if (item.type === "booklet") html += '<p class="field-help">Seite 1 ist die Innenseite des Deckels (links beim Öffnen), Seite 2 liegt rechts daneben usw.</p>';
  if (item.type === "flipflap") html += '<p class="field-help">Erste Zeile = Vorderseite der Klappe. Weitere Zeilen = Text, der unter der Klappe steht.</p>';
  if (item.type === "hexfold") html += '<p class="field-help">Das erste Feld steht auf der oberen Innenseite, weitere Felder erscheinen nebeneinander unten.</p>';
  html += '</div>';
  return html;
}


export function fieldMarkup(label, id, value, options) {
  options = options || {};
  const kind = options.kind || "text";
  const maxLength = options.maxLength || 100;
  if (kind === "textarea") {
    return '<label class="field"><span class="field-label">' + label + '</span><textarea id="' + id + '" maxlength="' + maxLength + '">' + app.escapeHtml(value) + '</textarea></label>';
  }
  const bounds = ["range", "number"].includes(kind)
    ? ' min="' + options.min + '" max="' + options.max + '" step="' + (options.step || 1) + '"'
    : '';
  const valueDisplay = kind === "range"
    ? '<output class="field-value" id="' + id + '-value">' + app.escapeHtml(value) + '</output>'
    : '';
  return '<label class="field"><span class="field-label">' + label + valueDisplay + '</span><input id="' + id + '" type="' + kind + '" value="' + app.escapeHtml(value) + '"' + bounds + '></label>';
}

// Collapsible categories. The open/closed state is kept in memory only, not saved.
export const collapsedSections = new Set();

export function makeCollapsible(heading) {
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
  const item = app.getSelected();
  if (!item) {
    inspector.innerHTML = '<div class="inspector-empty"><div class="empty-selection-icon">＋</div><strong>Wähle ein Element aus</strong><p>Klicke auf ein Element auf der Arbeitsfläche, um Text, Größe, Farbe und Form anzupassen.</p></div>';
    return;
  }

  const selectedIndex = app.getProject().elements.indexOf(item);
  const primaryLabels = {
    foldstrip: "Titel", wheel: "Titel", flower: "Text in der Mitte",
    pocket: "Beschriftung der Tasche", fan1: "Titel", fan2: "Titel",
    foldcross: "Text in der Mitte",
    hexfold: "Text auf der Oberseite",
    flipflap: "Text auf der Rückseite", foldheart: "Text in der Mitte"
  };
  const secondaryLabels = {
    flap: "Text auf der Innenseite"
  };

  let html = '<section class="inspector-group"><div class="group-heading"><h3>Inhalt</h3><span class="element-kind">' + app.typeName(item.type) + '</span>' + (templateInfo[item.type] ? '<button type="button" class="info-button" data-info-type="' + item.type + '" aria-label="Info und Bastelanleitung" title="Info und Bastelanleitung">ⓘ</button>' : '') + '</div>';
  html += fieldMarkup(primaryLabels[item.type] || "Text", "element-text", item.text, { kind: "textarea", maxLength: 500 });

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
    html += fieldMarkup(item.type === "star" ? "Zacken" : "Ecken", "shape-points", item.points, { kind: "range", min: pointRanges[item.type][0], max: pointRanges[item.type][1], step: 1 });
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
  if (squareTypes.has(item.type)) {
    html += fieldMarkup("Größe", "element-size", item.w, { kind: "range", min: 45, max: 500, step: 5 });
  } else {
    html += '<div class="inline-fields">' + fieldMarkup("Breite", "element-width", item.w, { kind: "range", min: 45, max: 600, step: 5 }) + fieldMarkup("Höhe", "element-height", item.h, { kind: "range", min: 40, max: 500, step: 5 }) + '</div>';
  }
  html += '<div class="inline-fields position-fields">' + fieldMarkup("X-Position", "element-x", item.x, { kind: "number", min: 0, max: 1000, step: 1 }) + fieldMarkup("Y-Position", "element-y", item.y, { kind: "number", min: 0, max: 700, step: 1 }) + '</div>';
  html += fieldMarkup("Drehung", "element-rotation", item.rotation, { kind: "range", min: -360, max: 360, step: 5 });
  html += '</section>';
  html += '<section class="inspector-group"><div class="group-heading"><h3>Farben</h3></div><div class="color-controls"><label class="color-control">Papierfarbe<input id="element-bg" type="color" value="' + app.escapeHtml(item.bg) + '"></label><label class="color-control">Schriftfarbe<input id="element-color" type="color" value="' + app.escapeHtml(item.color) + '"></label></div></section>';
  html += '<section class="inspector-group"><div class="group-heading"><h3>Anordnen</h3></div><div class="layer-actions"><button type="button" class="small-action" data-inspector-action="duplicate">⧉ Duplizieren</button><button type="button" class="small-action" data-inspector-action="front"' + (selectedIndex >= app.getProject().elements.length - 1 ? ' disabled' : '') + '>Ebene hoch</button><button type="button" class="small-action" data-inspector-action="back"' + (selectedIndex <= 0 ? ' disabled' : '') + '>Ebene runter</button><button type="button" class="small-action delete-action" data-inspector-action="delete">Entfernen</button></div></section>';
  inspector.innerHTML = html;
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
    item.parts.push("Neues Teil " + (item.parts.length + 1));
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
    if (item.type === "booklet") {
      const maxPage = bookletLeafCount(item.parts.length);
      item.page = clamp(item.page || 0, 0, maxPage);
      item.open = item.page > 0;
    }
    if (item.type === "flower" && item.centerSidesAuto !== false) item.centerSides = clamp(item.parts.length, 3, app.MAX_PARTS);
  } else {
    return;
  }
  item.secondary = item.parts.join("|");
  app.renderStage();
  renderInspector();
  app.persist(true);
});

export function updateItem(property, value) {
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
    if (property === "size") {
      const size = clamp(numericValue, 45, 500);
      item.w = size;
      item.h = size;
      item.x = clamp(item.x, 0, 1000 - size);
      item.y = clamp(item.y, 0, 700 - size);
    } else if (property === "w") {
      item.w = clamp(numericValue, 45, 600);
      item.x = clamp(item.x, 0, 1000 - item.w);
    } else if (property === "h") {
      item.h = clamp(numericValue, 40, 500);
      item.y = clamp(item.y, 0, 700 - item.h);
    } else if (property === "x") {
      item.x = Math.round(clamp(numericValue, 0, 1000 - item.w));
    } else if (property === "y") {
      item.y = Math.round(clamp(numericValue, 0, 700 - item.h));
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
      if (output) output.textContent = String(property === "size" ? item.w : item[property]);
    }
  } else {
    item[property] = value;
  }

  app.renderStage();
  app.persist();
}

export function bindInspector(item) {
  const textInput = document.getElementById("element-text");
  if (textInput) textInput.addEventListener("input", function () { updateItem("text", textInput.value); });

  const secondaryInput = document.getElementById("element-secondary");
  if (secondaryInput) secondaryInput.addEventListener("input", function () { updateItem("secondary", secondaryInput.value); });

  const shapePointsInput = document.getElementById("shape-points");
  if (shapePointsInput) shapePointsInput.addEventListener("input", function () {
    item.points = clamp(Math.round(Number(shapePointsInput.value)) || templates[item.type].points, pointRanges[item.type][0], pointRanges[item.type][1]);
    document.getElementById("shape-points-value").textContent = String(item.points);
    app.renderStage();
    app.persist();
  });

  const dirSelect = document.getElementById("strip-dir");
  if (dirSelect) dirSelect.addEventListener("change", function () {
    const next = dirSelect.value === "horizontal" ? "horizontal" : "vertical";
    if (next === item.dir) return;
    item.dir = next;
    // Swap width and height so the strip keeps its proportions.
    const width = item.w;
    item.w = clamp(item.h, 45, 600);
    item.h = clamp(width, 40, 500);
    item.x = clamp(item.x, 0, 1000 - item.w);
    item.y = clamp(item.y, 0, 700 - item.h);
    app.renderStage();
    renderInspector();
    app.persist(true);
  });

  const spineSelect = document.getElementById("booklet-spine");
  if (spineSelect) spineSelect.addEventListener("change", function () {
    item.spine = spineSelect.value === "top" ? "top" : "left";
    app.renderStage();
    app.persist(true);
  });

  const centerAuto = document.getElementById("flower-center-auto");
  if (centerAuto) centerAuto.addEventListener("change", function () {
    item.centerSidesAuto = centerAuto.checked;
    if (item.centerSidesAuto) {
      syncParts(item);
      item.centerSides = clamp(item.parts.length, 3, app.MAX_PARTS);
    }
    app.renderStage();
    renderInspector();
    app.persist();
  });

  const centerSides = document.getElementById("flower-center-sides");
  if (centerSides) centerSides.addEventListener("input", function () {
    item.centerSides = clamp(Math.round(Number(centerSides.value)) || 5, 3, app.MAX_PARTS);
    item.centerSidesAuto = false;
    app.renderStage();
    app.persist();
  });
  inspector.querySelectorAll("[data-part-index]").forEach(function (input) {
    input.addEventListener("input", function () {
      const index = Number(input.dataset.partIndex);
      syncParts(item);
      item.parts[index] = input.value.slice(0, 500);
      item.secondary = item.parts.join("|");
      app.renderStage();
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
  if (bg) bg.addEventListener("input", function () { updateItem("bg", bg.value); });
  if (color) color.addEventListener("input", function () { updateItem("color", color.value); });
  if (size) size.addEventListener("input", function () { updateItem("size", size.value); });
  if (width) width.addEventListener("input", function () { updateItem("w", width.value); });
  if (height) height.addEventListener("input", function () { updateItem("h", height.value); });
  if (x) x.addEventListener("change", function () { updateItem("x", x.value); });
  if (y) y.addEventListener("change", function () { updateItem("y", y.value); });
  if (rotation) rotation.addEventListener("input", function () { updateItem("rotation", rotation.value); });
}
