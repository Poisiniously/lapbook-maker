// Builds the DOM for every element type (folds, cards, shapes, booklets, wheels).
import { clamp, makeLabel } from "./util.js?v=modules-7";
import { shadeColor, tintColor, polygonClipPath, makeShape, outlineShapes } from "./shapes.js?v=modules-7";
import { catalogTypes, multiPartCounts, squareTypes, typeName } from "./data.js?v=modules-7";

export const foldFlapTypes = new Set(["flower", "foldcross", "foldheart"]);

export function syncToggleButton(node, item) {
  const button = node && node.querySelector(".fold-toggle");
  if (!button) return;
  button.textContent = item.open ? "↶" : "↗";
  button.title = item.open ? "Zuklappen" : "Aufklappen";
  button.setAttribute("aria-label", button.title);
}

export function syncBookletToggle(button, page, total) {
  if (!button) return;
  if (page <= 0) {
    button.textContent = "↗";
    button.title = "Buch öffnen";
  } else if (page < total) {
    button.textContent = "→";
    button.title = "Weiterblättern";
  } else {
    button.textContent = "↶";
    button.title = "Buch schließen";
  }
  button.setAttribute("aria-label", button.title);
}

function makeToggle(item, label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "fold-toggle";
  button.dataset.action = "toggle";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.textContent = item.open ? "↶" : "↗";
  return button;
}

export function getPanelTexts(item, fallbackCount) {
  const legacy = String(item.secondary || "").split("|").map(function (value) { return value.trim(); });
  const values = Array.isArray(item.parts) && item.parts.length ? item.parts.slice() : legacy;
  const count = Math.max(1, Math.min(12, values.length || fallbackCount));
  while (values.length < count) values.push("Feld " + (values.length + 1));
  return values.slice(0, count);
}

function getDefaultParts(item) {
  const count = multiPartCounts[item.type] || 0;
  const legacy = String(item.secondary || "").split("|").map(function (value) { return value.trim(); });
  while (legacy.length < count) legacy.push("Feld " + (legacy.length + 1));
  return legacy.slice(0, count);
}

export function syncParts(item) {
  if (!Array.isArray(item.parts) || !item.parts.length) item.parts = getDefaultParts(item);
  item.parts = item.parts.slice(0, 12).map(function (part) { return String(part).slice(0, 500); });
  item.secondary = item.parts.join("|");
}

function addConstructionGuide(parent, className) {
  const guide = document.createElement("span");
  guide.className = "construction-guide " + className;
  guide.setAttribute("aria-hidden", "true");
  parent.append(guide);
}

function makeTemplatePanel(item, index, className, text) {
  const panel = document.createElement("button");
  panel.type = "button";
  panel.className = "template-panel " + className;
  panel.dataset.action = "panel-toggle";
  panel.dataset.panelIndex = String(index);
  panel.textContent = text;
  panel.style.backgroundColor = item.bg;
  panel.style.color = item.color;
  panel.style.borderColor = item.color;
  panel.setAttribute("aria-pressed", String((item.openPanels || []).includes(index)));
  if ((item.openPanels || []).includes(index)) panel.classList.add("is-open");
  return panel;
}

// Fan parts have no own state: a tap toggles the whole fan.
function makeFanPart(item, className, text) {
  const part = document.createElement("div");
  part.className = "template-panel " + className;
  part.dataset.tap = "toggle";
  part.textContent = text;
  part.style.backgroundColor = item.bg;
  part.style.color = item.color;
  part.style.borderColor = item.color;
  return part;
}

// Hinged paper flap (flower, fold cross, fold heart): the front carries the text,
// the back is the plain underside. Closed, the flap lies folded over the center.
// Text on a flap that points downwards gets turned by 180° so it stays readable.
function setUprightText(flap, rotation) {
  const turn = ((rotation % 360) + 360) % 360;
  if (turn > 100 && turn < 260) flap.style.setProperty("--text-rot", "180deg");
}

function makeFoldFlap(item, index, className, text) {
  const panel = makeTemplatePanel(item, index, "fold-flap " + className, "");
  panel.style.backgroundColor = "transparent";
  panel.style.borderColor = "transparent";
  panel.style.setProperty("--i", String(index));
  ["fold-face", "fold-back"].forEach(function (sideClass) {
    const side = document.createElement("span");
    side.className = sideClass;
    side.style.backgroundColor = item.color;
    const fill = document.createElement("span");
    fill.className = "fold-fill";
    fill.style.backgroundColor = item.bg;
    fill.style.color = item.color;
    if (sideClass === "fold-face") {
      // Own text node so upside-down flaps can turn their text around.
      const label = document.createElement("span");
      label.className = "fold-text";
      label.textContent = text;
      fill.append(label);
    }
    side.append(fill);
    panel.append(side);
  });
  return panel;
}

// Zigzag fold (Faltbuch): closed, the pages lie stacked at the start edge;
// open, they unfold one after another along the creases (down or to the right).
function renderFoldstrip(layout, item, labels) {
  const count = labels.length;
  const horizontal = item.dir === "horizontal";
  layout.classList.add(horizontal ? "strip-h" : "strip-v");
  labels.forEach(function (label, index) {
    const panel = document.createElement("div");
    panel.className = "strip-panel";
    panel.textContent = label;
    panel.dataset.tap = "toggle";
    panel.style.setProperty("--i", String(index));
    panel.style.setProperty("--n", String(count));
    panel.style.zIndex = String(count - index);
    panel.style.backgroundColor = index % 2 ? shadeColor(item.bg, 0.06) : item.bg;
    panel.style.color = item.color;
    layout.append(panel);
    if (index < count - 1) {
      const crease = document.createElement("span");
      crease.className = "construction-guide guide-fold strip-crease";
      crease.style[horizontal ? "left" : "top"] = ((index + 1) * 100 / count) + "%";
      layout.append(crease);
    }
  });
  layout.append(makeToggle(item, "Faltbuch auf- oder zusammenfalten"));
  addConstructionGuide(layout, "guide-cut strip-cut");
}

// Real mini book: leaf 0 is the cover, every later leaf carries two inside pages;
// for even page counts, the final page sits on the fixed base so no blank spread appears.
function renderBooklet(item, node) {
  const parts = getPanelTexts(item, 2);
  const total = bookletLeafCount(parts.length);
  const page = clamp(item.page || 0, 0, total);
  node.classList.add("spine-" + (item.spine === "top" ? "top" : "left"));
  node.dataset.page = String(page);
  const baseText = parts.length % 2 === 0 ? (parts[parts.length - 1] || "") : "";
  const base = makeLabel(baseText, "booklet-page booklet-base");
  base.style.backgroundColor = shadeColor(item.bg, 0.05);
  base.style.color = item.color;
  node.append(base);
  for (let index = 0; index < total; index += 1) {
    const leaf = document.createElement("div");
    leaf.className = "booklet-leaf" + (index < page ? " is-turned" : "");
    leaf.style.zIndex = String(index < page ? 10 + index : 10 + total - index);
    const front = index === 0 ? makeLabel(item.text, "booklet-page booklet-front booklet-cover-face") : makeLabel(parts[2 * index - 1] || "", "booklet-page booklet-front");
    const back = makeLabel(parts[2 * index] || "", "booklet-page booklet-rear" + (index === 0 ? " booklet-cover-face" : ""));
    front.dataset.tap = "next";
    back.dataset.tap = "prev";
    if (index === 0) {
      front.style.backgroundColor = item.bg;
      back.style.backgroundColor = shadeColor(item.bg, 0.05);
    }
    front.style.color = item.color;
    back.style.color = item.color;
    leaf.append(front, back);
    node.append(leaf);
  }
  const glue = document.createElement("span");
  glue.className = "construction-guide guide-fold booklet-glue";
  glue.setAttribute("aria-hidden", "true");
  const toggleBtn = makeToggle(item, "Buch öffnen");
  syncBookletToggle(toggleBtn, page, total);
  node.append(glue, toggleBtn);
}

function renderCatalogElement(item, node) {
  const fallbackCount = multiPartCounts[item.type] || 2;
  const labels = getPanelTexts(item, fallbackCount);
  const count = labels.length;
  // For flap templates "open" means every flap is open (drives the toggle-all button).
  if (foldFlapTypes.has(item.type)) {
    const validOpen = (item.openPanels || []).filter(function (i) { return i >= 0 && i < count; });
    item.open = validOpen.length >= count;
    node.classList.toggle("is-open", item.open);
  }
  const layout = document.createElement("div");
  layout.className = "catalog-layout " + item.type + "-layout" + (item.open ? " is-open" : "");
  const center = document.createElement("div");
  center.className = "template-center";
  center.textContent = item.text;
  center.style.color = item.color;

  if (item.type === "wheel") {
    const disc = document.createElement("div");
    const wheelColors = [item.bg, tintColor(item.bg, 0.5), tintColor(item.bg, 0.75)];
    const anglePerPart = 360 / count;
    const gradientStops = labels.map(function (_label, index) {
      const start = (index * anglePerPart).toFixed(2);
      const end = ((index + 1) * anglePerPart).toFixed(2);
      const colorIndex = (index === count - 1 && index % wheelColors.length === 0) ? 1 : (index % wheelColors.length);
      return wheelColors[colorIndex] + " " + start + "deg " + end + "deg";
    });
    disc.className = "wheel-disc";
    disc.style.transform = "rotate(" + item.rotation + "deg)";
    disc.dataset.spin = String(item.rotation);
    disc.style.setProperty("--spin", item.rotation + "deg");
    disc.style.background = "conic-gradient(" + gradientStops.join(", ") + ")";
    labels.forEach(function (label, index) {
      const angle = (-90 + (index + 0.5) * anglePerPart) * Math.PI / 180;
      const sector = document.createElement("div");
      sector.className = "wheel-sector-label";
      sector.textContent = label;
      sector.style.left = (50 + 29 * Math.cos(angle)) + "%";
      sector.style.top = (50 + 29 * Math.sin(angle)) + "%";
      sector.style.width = Math.max(11, Math.min(42, 150 / count - 1)) + "%";
      sector.style.fontSize = Math.max(0.52, 0.76 - count * 0.02) + "em";
      // Counter-rotate against the disc so the visible text always stays upright.
      sector.style.transform = "translate(-50%, -50%) rotate(calc(var(--spin, 0deg) * -1))";
      sector.style.color = item.color;
      disc.append(sector);
    });
    const hub = document.createElement("div");
    hub.className = "wheel-hub";
    disc.append(hub);
    // Static top disc with a segment-wide window: the rotating disc shows through it.
    const front = document.createElement("div");
    front.className = "wheel-front";
    front.style.backgroundColor = item.bg;
    // Polygon from the center around the circle, leaving out one segment-wide window at the top.
    const windowAngle = 360 / count;
    const frontPoints = ["50% 50%"];
    for (let deg = windowAngle; deg < 360 + 3; deg += 3) {
      // The last step lands exactly on 360° so no sliver of the window is left open.
      const rad = Math.min(deg, 360) * Math.PI / 180;
      frontPoints.push((50 + 50 * Math.sin(rad)).toFixed(2) + "% " + (50 - 50 * Math.cos(rad)).toFixed(2) + "%");
    }
    front.style.clipPath = "polygon(" + frontPoints.join(", ") + ")";
    const pin = document.createElement("span");
    pin.className = "wheel-pin";
    // Title sits on the static top disc, centered directly opposite the open window.
    const title = document.createElement("div");
    title.className = "wheel-title";
    title.textContent = item.text;
    title.style.color = item.color;
    const titleAngle = (180 + windowAngle / 2) * Math.PI / 180;
    title.style.left = (50 + 27 * Math.sin(titleAngle)).toFixed(2) + "%";
    title.style.top = (50 - 27 * Math.cos(titleAngle)).toFixed(2) + "%";
    if (count === 2) title.style.width = "40%";
    layout.append(disc, front, title, pin, makeToggle(item, "Drehscheibe weiterdrehen"));
    addConstructionGuide(layout, "guide-cut guide-circle");
  } else if (item.type === "flower") {
    // Petals sit on the edges of the center polygon; the polygon has the same number of sides.
    // The template is square, so % values in both directions match and the polygon stays regular.
    const sides = clamp(Number(item.centerSides) || count, 3, 12);
    const step = 360 / sides;
    const apothem = 20.6 * Math.cos(Math.PI / sides); // polygon radius is 49% of the 42% box
    const petalWidth = clamp(2 * apothem * Math.tan(Math.PI / sides) * 1.25, 16, 36);
    const petalHeight = 30;
    labels.forEach(function (label, index) {
      const petal = makeFoldFlap(item, index, "flower-petal flower-petal-" + index, label);
      // Petals point at the middle of an edge, not at a corner.
      const angle = -90 + (index + 0.5) * 360 / count;
      const radians = angle * Math.PI / 180;
      // Distance from the center to the polygon edge in this direction.
      const offset = (((angle + 90) / step) % 1 - 0.5) * step * Math.PI / 180;
      const edgeDistance = apothem / Math.cos(offset);
      const distance = edgeDistance + petalHeight / 2 - 3; // overlap is hidden under the center
      petal.style.width = petalWidth + "%";
      petal.style.height = petalHeight + "%";
      petal.style.left = (50 + distance * Math.cos(radians) - petalWidth / 2) + "%";
      petal.style.top = (50 + distance * Math.sin(radians) - petalHeight / 2) + "%";
      petal.style.setProperty("--base-rotation", (angle + 90) + "deg");
      setUprightText(petal, angle + 90);
      layout.append(petal);
    });
    layout.append(makeToggle(item, "Alle Blütenblätter auf- oder zuklappen"));
    center.classList.add("flower-center");
    center.style.left = "29%";
    center.style.top = "29%";
    center.style.width = "42%";
    center.style.height = "42%";
    center.style.backgroundColor = item.bg;
    center.style.borderColor = item.color;
    const centerPolygon = polygonClipPath(clamp(Number(item.centerSides) || count, 3, 12));
    // The clip-path cuts off borders, so the outline is a slightly larger shape behind the center.
    const outline = document.createElement("div");
    outline.className = "flower-center-outline";
    outline.style.position = "absolute";
    outline.style.left = "27%";
    outline.style.top = "27%";
    outline.style.width = "46%";
    outline.style.height = "46%";
    outline.style.backgroundColor = item.color;
    outline.style.clipPath = centerPolygon;
    layout.append(outline);
    center.style.clipPath = centerPolygon;
    layout.append(center);
    addConstructionGuide(layout, "guide-fold flower-fold flower-fold-a");
    addConstructionGuide(layout, "guide-fold flower-fold flower-fold-b");
    addConstructionGuide(layout, "guide-glue flower-glue");
  } else if (item.type === "pocket") {
    // The cards sit inside the pocket; only the top card peeks out. The popup shows all of them.
    for (let layer = Math.min(count - 1, 3); layer >= 1; layer -= 1) {
      const edge = document.createElement("span");
      edge.className = "pocket-stack-edge";
      edge.style.setProperty("--layer", String(layer));
      layout.append(edge);
    }
    const top = makeLabel(labels[0], "pocket-card");
    top.style.color = item.color;
    top.dataset.tap = "toggle";
    const front = makeLabel(item.text, "pocket-front");
    front.style.backgroundColor = item.bg;
    front.style.color = item.color;
    front.dataset.tap = "toggle";
    const tabs = ["pocket-tab-left", "pocket-tab-right"].map(function (name) {
      const tab = document.createElement("span");
      tab.className = "pocket-tab " + name;
      return tab;
    });
    const badge = document.createElement("span");
    badge.className = "pocket-count";
    badge.textContent = count + (count === 1 ? " Karte" : " Karten");
    layout.append(top, ...tabs, front, badge, makeToggle(item, "Tasche öffnen und Karten ansehen"));
    addConstructionGuide(layout, "guide-cut pocket-cut");
    addConstructionGuide(layout, "guide-fold pocket-fold");
    addConstructionGuide(layout, "guide-glue pocket-glue");
  } else if (item.type === "fan1") {
    labels.forEach(function (label, index) {
      const blade = makeFanPart(item, "fan1-blade fan1-blade-" + index, label);
      const baseAngle = count === 1 ? 0 : -27 + index * 54 / (count - 1);
      // Spread angle for the open fan.
      blade.style.setProperty("--fan-angle", baseAngle + "deg");
      blade.style.setProperty("--i", String(index));
      blade.style.zIndex = String(index + 2);
      layout.append(blade);
    });
    const pivot = document.createElement("span");
    pivot.className = "fan-pivot";
    pivot.dataset.tap = "toggle";
    layout.append(pivot, makeToggle(item, "Fächer auffächern"));
    addConstructionGuide(layout, "guide-cut fan-cut");
    addConstructionGuide(layout, "guide-fold fan-pivot-line");
  } else if (item.type === "fan2") {
    const glue = document.createElement("span");
    glue.className = "fan2-glue";
    glue.textContent = "Kleben";
    layout.append(glue);
    // Open, strip i slides right by i steps; the last strip ends at the stage's right edge.
    // translateX uses % of the strip's own width, so the step is converted to that unit.
    const stripWidth = 60;
    const stairStep = (83 - stripWidth) / Math.max(1, count - 1);
    labels.forEach(function (label, index) {
      const strip = makeFanPart(item, "fan2-strip fan2-strip-" + index, label);
      strip.style.top = (index * 100 / count) + "%";
      strip.style.height = (100 / count) + "%";
      strip.style.width = stripWidth + "%";
      strip.style.zIndex = String(index + 1);
      strip.style.setProperty("--i", String(index));
      strip.style.setProperty("--step", (stairStep / stripWidth * 100).toFixed(2) + "%");
      layout.append(strip);
    });
    layout.append(makeToggle(item, "Treppenfächer auf- oder zuklappen"));
    addConstructionGuide(layout, "guide-fold fan2-fold");
    addConstructionGuide(layout, "guide-glue fan2-glue-guide");
  } else if (item.type === "foldstrip") {
    renderFoldstrip(layout, item, labels);
  } else if (item.type === "foldcross") {
    // Square arms on a 3x3 grid: center and each arm take one third.
    const flapWidth = clamp(33.33 - (count - 4) * 2, 18, 33.33);
    const flapHeight = flapWidth;
    labels.forEach(function (label, index) {
      const flap = makeFoldFlap(item, index, "cross-flap cross-flap-" + index, label);
      const angle = -90 + index * 360 / count;
      const radians = angle * Math.PI / 180;
      flap.style.width = flapWidth + "%";
      flap.style.height = flapHeight + "%";
      flap.style.left = (50 + flapWidth * Math.cos(radians) - flapWidth / 2) + "%";
      flap.style.top = (50 + flapWidth * Math.sin(radians) - flapHeight / 2) + "%";
      flap.style.setProperty("--base-rotation", (angle + 90) + "deg");
      setUprightText(flap, angle + 90);
      layout.append(flap);
    });
    layout.append(makeToggle(item, "Alle Klappen auf- oder zuklappen"));
    const middle = document.createElement("div");
    middle.className = "cross-center";
    middle.textContent = item.text;
    middle.style.backgroundColor = item.bg;
    middle.style.color = item.color;
    layout.append(middle);
    addConstructionGuide(layout, "guide-fold cross-fold-v");
    addConstructionGuide(layout, "guide-fold cross-fold-h");
  } else if (item.type === "hexfold") {
    const lower = document.createElement("div");
    lower.className = "hexfold-part hexfold-lower";
    lower.style.setProperty("--outline", item.color);
    const lowerFill = document.createElement("div");
    lowerFill.className = "hex-fill hexfold-lower-fill";
    lowerFill.style.backgroundColor = item.bg;
    lowerFill.style.color = item.color;
    const lowerLabels = labels.length > 1 ? labels.slice(1) : [""];
    lowerLabels.forEach(function (label) {
      const part = document.createElement("span");
      part.className = "hexfold-inner-panel";
      part.textContent = label;
      part.style.flex = "1 1 0%";
      lowerFill.append(part);
    });
    lower.append(lowerFill);
    // The top hexagon folds down onto the lower one: its inside (part 1) faces up when open,
    // its outside (the title) faces up when closed.
    const upper = document.createElement("div");
    upper.className = "hexfold-upper";
    upper.dataset.tap = "toggle";
    [["hex-face-front", labels[0] || ""], ["hex-face-back", item.text]].forEach(function (entry) {
      const face = document.createElement("div");
      face.className = "hex-face " + entry[0];
      face.style.setProperty("--outline", item.color);
      const fill = document.createElement("span");
      fill.className = "hex-fill";
      fill.textContent = entry[1];
      fill.style.backgroundColor = item.bg;
      fill.style.color = item.color;
      face.append(fill);
      upper.append(face);
    });
    layout.append(lower, upper, makeToggle(item, "Sechseck auf- oder zuklappen"));
    addConstructionGuide(layout, "guide-fold hexfold-crease");
    addConstructionGuide(layout, "guide-cut hexfold-cut");
  } else if (item.type === "flipflap") {
    const spine = document.createElement("div");
    spine.className = "flipflap-spine";
    const spineLabel = document.createElement("span");
    spineLabel.className = "flipflap-spine-text";
    spineLabel.textContent = item.text;
    spine.append(spineLabel);
    spine.style.backgroundColor = shadeColor(item.bg, 0.04);
    spine.style.color = item.color;
    spine.style.borderColor = item.color;
    layout.append(spine);
    labels.forEach(function (label, index) {
      // First line = front of the flap, further lines = text underneath the flap.
      const lines = label.split("\n");
      const top = (index * (100 / count)) + "%";
      const height = (100 / count) + "%";
      const under = document.createElement("div");
      under.className = "flipflap-under";
      under.textContent = lines.slice(1).join("\n");
      under.style.top = top;
      under.style.height = height;
      under.style.color = item.color;
      under.style.borderColor = item.color;
      layout.append(under);
      const panel = makeTemplatePanel(item, index, "flipflap-panel flipflap-panel-" + index, "");
      const face = document.createElement("span");
      face.className = "flip-face";
      face.textContent = lines[0];
      face.style.backgroundColor = item.bg;
      face.style.color = item.color;
      face.style.borderColor = item.color;
      const back = document.createElement("span");
      back.className = "flip-back";
      back.style.backgroundColor = shadeColor(item.bg, 0.05);
      back.style.borderColor = item.color;
      panel.replaceChildren(face, back);
      panel.style.backgroundColor = "transparent";
      panel.style.borderColor = "transparent";
      panel.style.top = top;
      panel.style.height = height;
      layout.append(panel);
    });
    addConstructionGuide(layout, "guide-fold flipflap-crease");
    addConstructionGuide(layout, "guide-cut flipflap-cut");
    addConstructionGuide(layout, "guide-glue flipflap-glue");
  } else if (item.type === "foldheart") {
    // Each heart's tip sits in the center; the hearts radiate outward from it.
    const heartWidth = clamp(47 - (count - 4) * 2.8, 24, 47);
    const heartHeight = clamp(48 - (count - 4) * 2.7, 25, 48);
    labels.forEach(function (label, index) {
      // Each heart = a fixed lower V part plus an upper flap that folds down over it.
      // First line = text on the flap, further lines = text under the flap.
      const lines = label.split("\n");
      const unit = document.createElement("div");
      unit.className = "heart-unit";
      unit.style.width = heartWidth + "%";
      unit.style.height = heartHeight + "%";
      unit.style.left = (50 - heartWidth / 2) + "%";
      unit.style.top = (50 - heartHeight) + "%";
      unit.style.transform = "rotate(" + (index * 360 / count) + "deg)";
      const base = document.createElement("div");
      base.className = "heart-base";
      base.style.backgroundColor = item.color;
      const baseFill = document.createElement("span");
      baseFill.className = "fold-fill";
      baseFill.style.backgroundColor = item.bg;
      baseFill.style.color = item.color;
      const baseText = document.createElement("span");
      baseText.className = "fold-text";
      baseText.textContent = lines.slice(1).join("\n");
      baseFill.append(baseText);
      setUprightText(baseFill, index * 360 / count);
      base.append(baseFill);
      const heartFlap = makeFoldFlap(item, index, "heart-flap heart-flap-" + index, lines[0]);
      setUprightText(heartFlap, index * 360 / count);
      unit.append(base, heartFlap);
      layout.append(unit);
    });
    layout.append(makeToggle(item, "Alle Herzen auf- oder zuklappen"));
    center.classList.add("heart-center");
    center.style.backgroundColor = item.bg;
    center.style.borderColor = item.color;
    layout.append(center);
    addConstructionGuide(layout, "guide-fold heart-fold heart-fold-a");
    addConstructionGuide(layout, "guide-fold heart-fold heart-fold-b");
  }

  if (["fan1", "fan2", "foldstrip"].includes(item.type)) {
    const caption = document.createElement("div");
    caption.className = "template-caption";
    caption.textContent = item.text;
    caption.setAttribute("aria-hidden", "true");
    layout.append(caption);
  }

  node.append(layout);
}

export function renderElement(item, index, selected) {
  const node = document.createElement("div");
  node.className = "element type-" + item.type + (item.open ? " is-open" : "");
  node.dataset.id = item.id;
  node.tabIndex = 0;
  const snippet = String(item.text || "").replace(/\s+/g, " ").trim().slice(0, 40);
  node.setAttribute("aria-label", snippet ? typeName(item.type) + ": " + snippet : typeName(item.type));
  node.style.left = (item.x / 10) + "%";
  node.style.top = (item.y / 7) + "%";
  node.style.width = (item.w / 10) + "%";
  // Square templates (flower, wheel) keep width and height equal.
  node.style.height = ((squareTypes.has(item.type) ? item.w : item.h) / 7) + "%";
  node.style.transform = item.type === "wheel" ? "rotate(0deg)" : "rotate(" + item.rotation + "deg)";
  node.style.zIndex = String(3 + index);
  node.style.color = item.color;

  if (catalogTypes.has(item.type) || outlineShapes.has(item.type) || ["flap", "booklet"].includes(item.type)) {
    node.style.background = "transparent";
  } else {
    node.style.backgroundColor = item.bg;
  }

  if (catalogTypes.has(item.type)) {
    renderCatalogElement(item, node);
  } else if (item.type === "flap") {
    const body = document.createElement("div");
    body.className = "flap-body";
    const inside = makeLabel(item.secondary, "flap-inside");
    // The flap has two faces: the printed front and the plain back that shows when it is lifted.
    const front = document.createElement("div");
    front.className = "flap-front";
    const face = makeLabel(item.text, "flap-face");
    const back = document.createElement("div");
    back.className = "flap-back";
    face.dataset.tap = "toggle";
    back.dataset.tap = "toggle";
    inside.style.color = item.color;
    inside.style.borderColor = item.bg;
    face.style.backgroundColor = item.bg;
    face.style.color = item.color;
    back.style.backgroundColor = item.bg;
    front.append(face, back);
    body.append(inside, front);
    node.append(body, makeToggle(item, item.open ? "Klappe schließen" : "Klappe öffnen"));
  } else if (item.type === "booklet") {
    renderBooklet(item, node);
  } else if (outlineShapes.has(item.type)) {
    node.append.apply(node, makeShape(item));
  } else {
    node.append(makeLabel(item.text));
    if (["note", "circle", "roundrect"].includes(item.type)) {
      node.style.setProperty("--shade", shadeColor(item.bg, 0.2));
      node.style.setProperty("--fold", shadeColor(item.bg, 0.08));
    }
  }
  // Hover hint on everything that reacts to a click.
  node.querySelectorAll("[data-tap], [data-action='panel-toggle']").forEach(function (target) {
    if (!target.title) target.title = item.type === "booklet" ? (target.dataset.tap === "prev" ? "Klicken zum Zurückblättern" : "Klicken zum Umblättern") : item.type === "pocket" ? "Klicken, um die Karten anzusehen" : "Klicken zum Auf- und Zuklappen";
  });
  if (selected) node.classList.add("selected");
  return node;
}

// Turnable leaves: the cover plus one leaf per pair of inside pages; an even final page sits on the fixed base.
export function bookletLeafCount(partCount) {
  return Math.ceil(Math.max(1, partCount) / 2);
}
