// Builds the DOM for every element type (folds, cards, shapes, booklets, wheels).
import { setIcon } from "./icons.js?v=modules-48";
import { t } from "./i18n.js?v=modules-48";
import { clamp, makeLabel } from "./util.js?v=modules-48";
import { shadeColor, tintColor, polygonClipPath, makeShape, outlineShapes } from "./shapes.js?v=modules-48";
import { catalogTypes, multiPartCounts, squareTypes, typeName } from "./data.js?v=modules-48";
import { maxPartsFor, defaultPartLabel } from "./model.js?v=modules-48";

const SVG_NS = "http://www.w3.org/2000/svg";

// Hand-moved parts, kept for this session only (not saved or synced).
export const bladeAngles = new Map();
export const pocketCards = new Map();

// Round petal in a 100x100 box; the base spans the full width and sits on a center edge.
// Two cubic Beziers, left open so no line is drawn along the fold.
// On triangles and squares the sides lean inward, so the petal bulges less to stay inside when closed.
export function petalShape(sides) {
  const x = sides >= 5 ? -12 : sides === 4 ? 0 : 12;
  const curves = [
    [[0, 100], [x, 45], [x < 0 ? 10 : x + 8, 0], [50, 0]],
    [[50, 0], [x < 0 ? 90 : 92 - x, 0], [100 - x, 45], [100, 100]]
  ];
  const path = "M " + curves[0][0] + curves.map(function (c) { return " C " + c.slice(1).join(" "); }).join("");
  return { curves: curves, path: path };
}

// Outline of a closed petal (folded over the center) as points in % of the flower.
function closedOutline(curves, petal, width, height) {
  const turn = petal.angle * Math.PI / 180;
  const points = [];
  curves.forEach(function (curve) {
    for (let step = 0; step <= 40; step += 1) {
      const t = step / 40;
      const mix = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
      const u = mix.reduce(function (sum, m, i) { return sum + m * curve[i][0]; }, 0);
      const v = mix.reduce(function (sum, m, i) { return sum + m * curve[i][1]; }, 0);
      const x = (u / 100 - 0.5) * width;
      const y = -petal.edge + (1 - v / 100) * height;
      points.push([50 + x * Math.cos(turn) - y * Math.sin(turn), 50 + x * Math.sin(turn) + y * Math.cos(turn)]);
    }
  });
  return points;
}

// Cuts "line" where it first meets a visible part of another one. All lines end up
// the same length, so "visible" means the meeting point is not further along the other line.
function trimAtCrossing(line, others) {
  for (let i = 5; i < line.length; i += 1) {
    const [ax, ay] = line[i - 1];
    const dx = line[i][0] - ax;
    const dy = line[i][1] - ay;
    let first = 2;
    others.forEach(function (other) {
      for (let j = 1; j <= i; j += 1) {
        const [cx, cy] = other[j - 1];
        const ex = other[j][0] - cx;
        const ey = other[j][1] - cy;
        const cross = dx * ey - dy * ex;
        if (!cross) continue;
        const t = ((cx - ax) * ey - (cy - ay) * ex) / cross;
        const u = ((cx - ax) * dy - (cy - ay) * dx) / cross;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && (j < i || u <= t + 0.01)) first = Math.min(first, t);
      }
    });
    if (first <= 1) return line.slice(0, i).concat([[ax + first * dx, ay + first * dy]]);
  }
  return line;
}

// The closed flower: every petal lies under the next one (a pinwheel). Overlapping
// 3D panels cannot show such a cycle, so it is drawn as its own layer.
function makePinwheel(outlines, color) {
  const svg = makeSvg("flower-pinwheel", "0 0 100 100", "none");
  function draw(tag, points, fill, stroke) {
    const shape = document.createElementNS(SVG_NS, tag);
    shape.setAttribute("points", points.map(function (p) { return p[0].toFixed(2) + "," + p[1].toFixed(2); }).join(" "));
    shape.setAttribute("fill", fill);
    if (stroke) {
      shape.setAttribute("stroke", stroke);
      shape.setAttribute("stroke-width", "1.25");
      shape.setAttribute("stroke-linecap", "round");
      shape.setAttribute("stroke-linejoin", "round");
      shape.setAttribute("vector-effect", "non-scaling-stroke");
    }
    svg.append(shape);
  }
  outlines.forEach(function (outline) { draw("polygon", outline, color); });
  outlines.forEach(function (outline, index) {
    const others = outlines.filter(function (other, j) { return j !== index; });
    draw("polyline", trimAtCrossing(outline, others), "none", "var(--outline, #7a7385)");
  });
  return svg;
}

// Resize a photo element to the picture's proportions so nothing gets cut off.
export function fitPhotoFrame(item, ratio) {
  const height = item.w / ratio;
  item.h = Math.round(clamp(height, 40, 500));
  // Very tall or very wide pictures hit the height limit, so the width follows.
  if (item.h !== Math.round(height)) item.w = Math.round(clamp(item.h * ratio, 45, 600));
}

export const foldFlapTypes = new Set(["flower", "foldcross", "flipflap", "envelope"]);

function makeSvg(className, viewBox, preserveAspectRatio) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", viewBox || "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", preserveAspectRatio || "none");
  svg.setAttribute("aria-hidden", "true");
  return svg;
}

export function syncToggleButton(node, item) {
  const button = node && node.querySelector(".fold-toggle");
  if (!button) return;
  if (item.type === "stepbook" || item.type === "pullstrip") {
    syncStepToggle(button, item);
    return;
  }
  if (item.type === "wheel") {
    setIcon(button, "rotate");
    button.title = t("Drehscheibe weiterdrehen");
  } else if (item.type === "pocket") {
    setIcon(button, "open");
    button.title = t("Alle Karten ansehen");
  } else {
    setIcon(button, item.open ? "undo" : "open");
    button.title = item.open ? t("Zuklappen") : t("Aufklappen");
  }
  button.setAttribute("aria-label", button.title);
}

export function syncBookletToggle(button, page, total) {
  if (!button) return;
  if (page <= 0) {
    setIcon(button, "open");
    button.title = t("Buch öffnen");
  } else if (page < total) {
    setIcon(button, "next");
    button.title = t("Weiterblättern");
  } else {
    setIcon(button, "undo");
    button.title = t("Buch schließen");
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
  setIcon(button, item.type === "wheel" ? "rotate" : (item.open ? "undo" : "open"));
  return button;
}

export function getPanelTexts(item, fallbackCount) {
  const limit = maxPartsFor(item.type);
  const legacy = String(item.secondary || "").split("|").map(function (value) { return value.trim(); });
  const values = Array.isArray(item.parts) && item.parts.length ? item.parts.slice() : legacy;
  const count = Math.max(1, Math.min(limit, values.length || fallbackCount));
  while (values.length < count) values.push(defaultPartLabel(item.type, values.length));
  return values.slice(0, count);
}

function getDefaultParts(item) {
  const count = multiPartCounts[item.type] || 0;
  const legacy = String(item.secondary || "").split("|").map(function (value) { return value.trim(); });
  while (legacy.length < count) legacy.push(defaultPartLabel(item.type, legacy.length));
  return legacy.slice(0, count);
}

export function syncParts(item) {
  const limit = maxPartsFor(item.type);
  if (!Array.isArray(item.parts) || !item.parts.length) item.parts = getDefaultParts(item);
  item.parts = item.parts.slice(0, limit).map(function (part) { return String(part).slice(0, 500); });
  item.secondary = item.parts.join("|");
}

function addConstructionGuide(parent, className) {
  const guide = document.createElement("span");
  guide.className = "construction-guide " + className;
  guide.setAttribute("aria-hidden", "true");
  parent.append(guide);
  return guide;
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
  return part;
}

// Hinged paper flap (flower, fold cross): the front carries the text,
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

function makePetal(item, index, text, path) {
  const panel = makeTemplatePanel(item, index, "fold-flap flower-petal flower-petal-" + index, "");
  panel.style.backgroundColor = "transparent";
  panel.style.setProperty("--i", String(index));
  ["fold-face", "fold-back"].forEach(function (sideClass) {
    const back = sideClass === "fold-back";
    const side = document.createElement("span");
    side.className = sideClass;
    const svg = makeSvg("petal-svg", "0 0 100 100", "none");
    // The underside is the mirror image of the front.
    const group = document.createElementNS(SVG_NS, "g");
    if (back) group.setAttribute("transform", "matrix(1 0 0 -1 0 100)");
    const shape = document.createElementNS(SVG_NS, "path");
    shape.setAttribute("d", path);
    shape.setAttribute("fill", back ? shadeColor(item.bg, 0.12) : item.bg);
    shape.setAttribute("stroke", "var(--outline, #7a7385)");
    shape.setAttribute("stroke-width", "1.25");
    shape.setAttribute("stroke-linejoin", "round");
    shape.setAttribute("vector-effect", "non-scaling-stroke");
    group.append(shape);
    if (back) {
      const crease = document.createElementNS(SVG_NS, "path");
      crease.setAttribute("d", "M 6,93 Q 50,89 94,93");
      crease.setAttribute("fill", "none");
      crease.setAttribute("stroke", "#00000033");
      crease.setAttribute("vector-effect", "non-scaling-stroke");
      group.append(crease);
    }
    svg.append(group);
    side.append(svg);
    if (!back) {
      const content = document.createElement("span");
      content.className = "petal-content";
      content.style.color = item.color;
      const label = document.createElement("span");
      label.className = "fold-text";
      label.textContent = text;
      content.append(label);
      side.append(content);
    }
    panel.append(side);
  });
  return panel;
}

// Folding heart: four hearts in one piece, tips in the middle. Heart 0 is glued down,
// each further heart hangs on the one before and turns around their shared diagonal.
export const HEART_FILL = "M 50,50 L 26,26 C 19,19 20,3 34,3 C 43,3 49,8 50,14 C 51,8 57,3 66,3 C 80,3 81,19 74,26 Z";
export const HEART_EDGE = "M 26,26 C 19,19 20,3 34,3 C 43,3 49,8 50,14 C 51,8 57,3 66,3 C 80,3 81,19 74,26";
export const HEART_SPOTS = [
  { x: 50, y: 22, turn: 0 }, { x: 78, y: 50, turn: 90 },
  { x: 50, y: 78, turn: 0 }, { x: 22, y: 50, turn: -90 }
];

function heartSvg(color, turn, edgesOnly) {
  const svg = makeSvg("heart-svg", "0 0 100 100", "none");
  const group = document.createElementNS(SVG_NS, "g");
  group.setAttribute("transform", "rotate(" + turn + " 50 50)");
  function path(d, fill, stroke, dash) {
    const shape = document.createElementNS(SVG_NS, "path");
    shape.setAttribute("d", d);
    shape.setAttribute("fill", fill);
    if (stroke) {
      shape.setAttribute("stroke", stroke);
      shape.setAttribute("stroke-width", "1.25");
      shape.setAttribute("stroke-linejoin", "round");
      shape.setAttribute("vector-effect", "non-scaling-stroke");
      if (dash) shape.setAttribute("stroke-dasharray", "4 3");
    }
    group.append(shape);
  }
  if (edgesOnly) {
    path(HEART_FILL, color, "var(--outline, #7a7385)");
  } else {
    path(HEART_FILL, color);
    path(HEART_EDGE, "none", "var(--outline, #7a7385)");
    path("M 26,26 L 50,50 L 74,26", "none", "#655d7099", true);
  }
  svg.append(group);
  return svg;
}

function heartText(item, spot, text) {
  const label = document.createElement("span");
  label.className = "heart-text";
  label.textContent = text;
  label.dataset.tap = "toggle";
  label.style.color = item.color;
  label.style.left = spot.x + "%";
  label.style.top = spot.y + "%";
  label.style.transform = "translate(-50%, -50%) rotate(" + spot.turn + "deg)";
  return label;
}

function renderFoldHeart(layout, item, labels) {
  const chain = document.createElement("div");
  chain.className = "heart-chain";
  let parent = chain;
  HEART_SPOTS.forEach(function (spot, index) {
    const page = document.createElement("div");
    page.className = "heart-page heart-page-" + index;
    const svg = heartSvg(item.bg, index * 90);
    svg.querySelectorAll("path")[0].dataset.tap = "toggle";
    // Written on the front only: the wrapper hides the text once the heart is turned over.
    const front = document.createElement("div");
    front.className = "heart-front";
    front.append(heartText(item, spot, labels[index]));
    page.append(svg, front);
    // The first heart stays put, so it is not the parent of the others.
    (index < 2 ? chain : parent).append(page);
    parent = page;
  });

  // Closed, the four layers lie exactly on top of each other and look like one heart.
  const cover = document.createElement("div");
  cover.className = "heart-cover";
  const coverSvg = heartSvg(item.bg, 0, true);
  coverSvg.querySelector("path").dataset.tap = "toggle";
  cover.append(coverSvg);
  cover.append(heartText(item, HEART_SPOTS[0], item.text));

  layout.append(chain, cover, makeToggle(item, t("Faltherz auf- oder zusammenfalten")));
}

// Step book: sheets stapled at the top, each longer than the one above, so every
// heading stays visible. "item.page" sheets (the cover first) are flipped up.
export function syncStepbook(layout, item) {
  layout.querySelectorAll(".step-sheet").forEach(function (sheet) {
    const index = Number(sheet.dataset.sheet);
    const flipped = index < (item.page || 0);
    sheet.classList.toggle("is-flipped", flipped);
    // The last sheet flipped lies on top, both above and below the staple.
    sheet.style.zIndex = String(flipped ? index + 1 : 20 - index);
  });
}

function renderStepbook(layout, item, labels) {
  const count = labels.length;
  const step = Math.min(14, 100 / (count + 2)); // visible strip of each sheet, in %
  for (let index = 0; index <= count; index += 1) {
    const height = 100 - (count - index) * step;
    const lines = index ? labels[index - 1].split("\n") : [item.text];
    const sheet = document.createElement("div");
    sheet.className = "step-sheet";
    sheet.dataset.sheet = String(index);
    sheet.style.height = height + "%";
    const front = document.createElement("div");
    front.className = "step-face";
    front.dataset.tap = "step-" + Math.max(1, index);
    front.style.color = item.color;
    front.style.backgroundColor = index % 2 ? shadeColor(item.bg, 0.06) : item.bg;
    if (index) {
      const body = document.createElement("span");
      body.className = "step-body";
      body.textContent = lines.slice(1).join("\n");
      body.style.bottom = (step / height * 100) + "%";
      const tab = document.createElement("span");
      tab.className = "step-tab";
      tab.textContent = lines[0];
      tab.style.height = (step / height * 100) + "%";
      front.append(body, tab);
    } else {
      front.classList.add("step-cover");
      front.textContent = lines[0];
    }
    const back = document.createElement("div");
    back.className = "step-face step-back";
    back.dataset.tap = "back-" + index;
    back.style.backgroundColor = shadeColor(item.bg, 0.1);
    sheet.append(front, back);
    layout.append(sheet);
  }
  const staple = document.createElement("span");
  staple.className = "step-staple";
  const toggle = makeToggle(item, t("Umblättern"));
  syncStepToggle(toggle, item);
  layout.append(staple, toggle);
  syncStepbook(layout, item);
}

// The arrow turns one sheet at a time and only points back once the last page is open.
function syncStepToggle(button, item) {
  const done = (item.page || 0) >= getPanelTexts(item, 4).length;
  setIcon(button, done ? "undo" : "open");
  const pull = item.type === "pullstrip";
  button.title = done ? (pull ? t("Zurückschieben") : t("Zuklappen")) : (pull ? t("Weiter ziehen") : t("Umblättern"));
  button.setAttribute("aria-label", button.title);
}

// Matchbook: a cover hinged at the top, tucked under the folded-up bottom strip.
function renderMatchbook(layout, item) {
  const inside = document.createElement("div");
  inside.className = "match-inside";
  inside.dataset.tap = "toggle";
  inside.textContent = item.secondary;

  const cover = document.createElement("div");
  cover.className = "match-cover";
  const front = document.createElement("div");
  front.className = "match-face";
  front.textContent = item.text;
  front.style.backgroundColor = item.bg;
  const back = document.createElement("div");
  back.className = "match-face match-back";
  back.style.backgroundColor = shadeColor(item.bg, 0.08);
  [front, back].forEach(function (face) { face.dataset.tap = "toggle"; });
  cover.append(front, back);

  const strip = document.createElement("div");
  strip.className = "match-strip";
  strip.dataset.tap = "toggle";
  strip.style.backgroundColor = shadeColor(item.bg, 0.16);

  [inside, front].forEach(function (part) { part.style.color = item.color; });
  addConstructionGuide(front, "guide-fold match-crease");
  addConstructionGuide(strip, "guide-fold match-strip-crease");
  layout.append(inside, cover, strip, makeToggle(item, t("Deckel auf- oder zuklappen")));
}

// Pull strip: facts slide out of the sleeve one row at a time; "item.page" rows are out.
export function syncPullstrip(layout, item) {
  const strip = layout.querySelector(".pull-strip");
  const count = strip.querySelectorAll(".pull-row").length;
  strip.style.transform = "translateY(" + -((item.page || 0) * 88 / count) + "%)";
}

function renderPullstrip(layout, item, labels) {
  const strip = document.createElement("div");
  strip.className = "pull-strip";
  strip.dataset.tap = "toggle";
  strip.style.color = item.color;
  const tab = document.createElement("div");
  tab.className = "pull-tab";
  setIcon(tab, "triangle");
  tab.style.backgroundColor = shadeColor(item.bg, 0.14);
  strip.append(tab);
  labels.forEach(function (label) {
    const row = document.createElement("div");
    row.className = "pull-row";
    row.textContent = label;
    strip.append(row);
  });
  const sleeve = document.createElement("div");
  sleeve.className = "pull-sleeve";
  sleeve.dataset.tap = "toggle";
  sleeve.textContent = item.text;
  sleeve.style.color = item.color;
  sleeve.style.backgroundColor = item.bg;
  addConstructionGuide(sleeve, "guide-fold pull-crease-left");
  addConstructionGuide(sleeve, "guide-fold pull-crease-right");
  const toggle = makeToggle(item, t("Streifen ziehen"));
  syncStepToggle(toggle, item);
  layout.append(strip, sleeve, toggle);
  syncPullstrip(layout, item);
}

// Zigzag fold (Faltbuch): closed, the pages lie stacked at the start edge;
// open, they unfold one after another along the creases (down or to the right).
function renderFoldstrip(layout, item, labels, node) {
  const count = labels.length;
  const horizontal = item.dir === "horizontal";
  layout.classList.add(horizontal ? "strip-h" : "strip-v");
  // With an even page count the closed book shows its back cover, which carries the title.
  layout.classList.toggle("has-back-cover", count % 2 === 0);
  layout.style.setProperty("--n", String(count));
  // The selection box follows the book: one page closed, the whole strip open.
  node.style.setProperty("--n", String(count));
  node.classList.toggle("strip-dir-h", horizontal);
  // Each page hangs on the previous one, so it swings around the shared crease.
  let parent = layout;
  labels.forEach(function (label, index) {
    const panel = document.createElement("div");
    panel.className = "strip-panel" + (index === 0 ? " strip-panel-first" : index % 2 ? " strip-odd" : " strip-even");
    const front = document.createElement("div");
    front.className = "strip-face";
    const back = document.createElement("div");
    back.className = "strip-face strip-back";
    [front, back].forEach(function (face) {
      face.dataset.tap = "toggle";
      face.style.color = item.color;
      face.style.backgroundColor = index % 2 ? shadeColor(item.bg, 0.06) : item.bg;
    });
    if (index === 0) addConstructionGuide(front, "guide-glue strip-glue");
    const textNode = document.createElement("span");
    textNode.className = "strip-panel-text";
    textNode.textContent = label;
    front.append(textNode);
    // The back of the last page is the cover of the closed book.
    if (index === count - 1) back.textContent = item.text;
    panel.append(front, back);
    if (index > 0) addConstructionGuide(panel, "guide-fold strip-crease");
    parent.append(panel);
    parent = panel;
  });
  layout.append(makeToggle(item, t("Faltbuch auf- oder zusammenfalten")));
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
  base.dataset.tap = "prev";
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
  const toggleBtn = makeToggle(item, t("Buch öffnen"));
  syncBookletToggle(toggleBtn, page, total);
  node.append(glue, toggleBtn);
}

function renderCatalogElement(item, node) {
  const fallbackCount = multiPartCounts[item.type] || 2;
  const labels = getPanelTexts(item, fallbackCount);
  const count = labels.length;
  // For flap templates "open" means every flap is open; normalizeElement keeps item.open in sync.
  if (foldFlapTypes.has(item.type)) node.classList.toggle("is-open", Boolean(item.open));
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
    const spinStep = clamp(Math.round(Number(item.spin)) || 0, 0, count - 1);
    const spinDeg = -(spinStep * anglePerPart);
    const gradientStops = labels.map(function (_label, index) {
      const start = (index * anglePerPart).toFixed(2);
      const end = ((index + 1) * anglePerPart).toFixed(2);
      const colorIndex = (index === count - 1 && index % wheelColors.length === 0) ? 1 : (index % wheelColors.length);
      return wheelColors[colorIndex] + " " + start + "deg " + end + "deg";
    });
    disc.className = "wheel-disc";
    disc.dataset.tap = "toggle";
    disc.style.transform = "rotate(" + spinDeg + "deg)";
    disc.dataset.spinDeg = String(spinDeg);
    disc.style.background = "conic-gradient(" + gradientStops.join(", ") + ")";

    // SVG radial dividers so sectors stay distinct on light tints and B&W print.
    const dividerSvg = makeSvg("wheel-dividers", "0 0 100 100", "none");
    for (let index = 0; index < count; index += 1) {
      const rad = index * anglePerPart * Math.PI / 180;
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", "50");
      line.setAttribute("y1", "50");
      line.setAttribute("x2", (50 + 50 * Math.sin(rad)).toFixed(2));
      line.setAttribute("y2", (50 - 50 * Math.cos(rad)).toFixed(2));
      line.setAttribute("stroke", "var(--outline, #7a7385)");
      line.setAttribute("stroke-width", "0.9");
      line.setAttribute("stroke-opacity", "0.55");
      line.setAttribute("vector-effect", "non-scaling-stroke");
      dividerSvg.append(line);
    }
    disc.append(dividerSvg);

    labels.forEach(function (label, index) {
      const angle = (-90 + (index + 0.5) * anglePerPart) * Math.PI / 180;
      const sector = document.createElement("div");
      sector.className = "wheel-sector-label";
      sector.textContent = label;
      sector.style.left = (50 + 29 * Math.cos(angle)) + "%";
      sector.style.top = (50 + 29 * Math.sin(angle)) + "%";
      sector.style.width = Math.max(11, Math.min(42, 150 / count - 1)) + "%";
      sector.style.fontSize = Math.max(0.52, 0.76 - count * 0.02) + "em";
      // Glued to the disc: upright only while it sits in the window.
      sector.style.transform = "translate(-50%, -50%) rotate(" + (index * anglePerPart) + "deg)";
      sector.style.color = item.color;
      disc.append(sector);
    });

    // Non-rotating center hub sits cleanly between disc and top cover.
    const hub = document.createElement("div");
    hub.className = "wheel-hub";

    // Static top disc with an SVG stroked segment-wide cutout window.
    const front = document.createElement("div");
    front.className = "wheel-front";
    front.dataset.tap = "toggle";
    const windowAngle = 360 / count;
    // Window runs clockwise from 12 o'clock.
    const radius = 49.2;
    const radEnd = windowAngle * Math.PI / 180;
    const x = (50 + radius * Math.sin(radEnd)).toFixed(2);
    const y = (50 - radius * Math.cos(radEnd)).toFixed(2);
    const largeArc = (360 - windowAngle) > 180 ? 1 : 0;
    const frontSvg = makeSvg("wheel-front-svg", "0 0 100 100", "none");
    const frontPath = document.createElementNS(SVG_NS, "path");
    frontPath.setAttribute("d", "M 50,50 L " + x + "," + y + " A " + radius + "," + radius + " 0 " + largeArc + ",1 50," + (50 - radius).toFixed(2) + " Z");
    frontPath.setAttribute("fill", item.bg);
    frontPath.setAttribute("stroke", "var(--outline, #7a7385)");
    frontPath.setAttribute("stroke-width", "1.25");
    frontPath.setAttribute("stroke-linejoin", "round");
    frontPath.setAttribute("vector-effect", "non-scaling-stroke");
    frontSvg.append(frontPath);
    front.append(frontSvg);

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
    layout.append(disc, hub, front, title, pin, makeToggle(item, t("Drehscheibe weiterdrehen")));
    addConstructionGuide(layout, "guide-cut guide-circle");
  } else if (item.type === "flower") {
    // Petals sit on the edges of the center polygon; the template is square so % values match.
    const sides = clamp(Number(item.centerSides) || count, 3, 12);
    const step = 360 / sides;
    // Center to side, in %. Petals are a bit longer, so closed they reach past the middle.
    const apothem = 23;
    const radius = apothem / Math.cos(Math.PI / sides);
    // Base = one full center edge (narrower if there are more petals than edges).
    const petalWidth = 2 * apothem * Math.tan(Math.PI / Math.max(sides, count));
    const petalHeight = apothem * 1.12;
    const petals = [];
    const shape = petalShape(sides);
    labels.forEach(function (label, index) {
      const petal = makePetal(item, index, label, shape.path);
      // Petals point at the middle of an edge, not at a corner.
      const angle = -90 + (index + 0.5) * 360 / count;
      const radians = angle * Math.PI / 180;
      // Distance from the center to the polygon edge in this direction.
      const offset = (((angle + 90) / step) % 1 - 0.5) * step * Math.PI / 180;
      const edgeDistance = apothem / Math.cos(offset);
      const distance = edgeDistance + petalHeight / 2 - 0.3; // tiny overlap hides the seam
      petal.style.width = petalWidth + "%";
      petal.style.height = petalHeight + "%";
      petal.style.left = (50 + distance * Math.cos(radians) - petalWidth / 2) + "%";
      petal.style.top = (50 + distance * Math.sin(radians) - petalHeight / 2) + "%";
      petal.style.setProperty("--base-rotation", (angle + 90) + "deg");
      setUprightText(petal, angle + 90);
      petals.push({ node: petal, angle: angle + 90, edge: edgeDistance });
      layout.append(petal);
    });
    const outlines = petals.map(function (petal) { return closedOutline(shape.curves, petal, petalWidth, petalHeight); });
    layout.append(makePinwheel(outlines, shadeColor(item.bg, 0.12)));
    layout.append(makeToggle(item, t("Alle Blütenblätter auf- oder zuklappen")));

    center.classList.add("flower-center");
    center.textContent = "";
    const size = radius / 0.49;
    center.style.width = center.style.height = size + "%";
    center.style.left = center.style.top = (50 - size / 2) + "%";
    const centerPoints = [];
    for (let index = 0; index < sides; index += 1) {
      const angle = (-90 + index * 360 / sides) * Math.PI / 180;
      centerPoints.push((50 + 49 * Math.cos(angle)).toFixed(2) + "," + (50 + 49 * Math.sin(angle)).toFixed(2));
    }
    const centerSvg = makeSvg("flower-center-svg", "0 0 100 100", "none");
    const centerPoly = document.createElementNS(SVG_NS, "polygon");
    centerPoly.setAttribute("points", centerPoints.join(" "));
    centerPoly.setAttribute("fill", item.bg);
    // With one petal per side it is one piece of paper: dashed creases, no cut line.
    const onePiece = sides === count;
    centerPoly.setAttribute("stroke", onePiece ? "#655d7099" : "var(--outline, #7a7385)");
    if (onePiece) centerPoly.setAttribute("stroke-dasharray", "4 3");
    centerPoly.setAttribute("stroke-width", "1.25");
    centerPoly.setAttribute("stroke-linejoin", "round");
    centerPoly.setAttribute("vector-effect", "non-scaling-stroke");
    centerSvg.append(centerPoly);

    const glueZone = document.createElement("span");
    glueZone.className = "construction-guide guide-glue flower-center-glue";
    glueZone.style.clipPath = polygonClipPath(sides);
    glueZone.setAttribute("aria-hidden", "true");

    const centerText = document.createElement("span");
    centerText.className = "flower-center-text";
    centerText.textContent = item.text;
    center.append(centerSvg, glueZone, centerText);
    layout.append(center);
  } else if (item.type === "pocket") {
    // The cards sit inside the pocket; only the top card peeks out. The popup shows all of them.
    const cardBg = tintColor(item.bg, 0.72);
    for (let layer = Math.min(count - 1, 3); layer >= 1; layer -= 1) {
      const edge = document.createElement("span");
      edge.className = "pocket-stack-edge";
      edge.style.backgroundColor = cardBg;
      edge.style.setProperty("--layer", String(layer));
      layout.append(edge);
    }
    const top = makeLabel(labels[(pocketCards.get(item.id) || 0) % count], "pocket-card");
    top.style.backgroundColor = cardBg;
    top.style.color = item.color;
    top.dataset.tap = "toggle";

    // Real left, right, and bottom Klebelaschen tinted from item.bg with hatched glue ONLY on tabs.
    const tabBg = shadeColor(item.bg, 0.1);
    const tabs = ["pocket-tab-left", "pocket-tab-right", "pocket-tab-bottom"].map(function (name) {
      const tab = document.createElement("span");
      tab.className = "pocket-tab " + name;
      tab.style.backgroundColor = tabBg;
      addConstructionGuide(tab, "guide-glue pocket-tab-glue");
      return tab;
    });

    const front = document.createElement("div");
    front.className = "pocket-front";
    front.style.color = item.color;
    front.dataset.tap = "toggle";
    const frontSvg = makeSvg("pocket-front-svg", "0 0 100 100", "none");
    const frontPath = document.createElementNS(SVG_NS, "path");
    frontPath.setAttribute("d", "M 0,0 L 50,28 L 100,0 L 100,100 L 0,100 Z");
    frontPath.setAttribute("fill", item.bg);
    frontPath.setAttribute("stroke", "var(--outline, #7a7385)");
    frontPath.setAttribute("stroke-width", "1.25");
    frontPath.setAttribute("stroke-linejoin", "round");
    frontPath.setAttribute("vector-effect", "non-scaling-stroke");
    frontSvg.append(frontPath);
    const frontTitle = document.createElement("span");
    frontTitle.className = "pocket-title";
    frontTitle.textContent = item.text;
    front.append(frontSvg, frontTitle);

    const badge = document.createElement("span");
    badge.className = "pocket-count";
    badge.style.color = item.color;
    badge.textContent = count + (count === 1 ? t(" Karte") : t(" Karten"));
    layout.append(top, ...tabs, front, badge, makeToggle(item, t("Alle Karten ansehen")));
    addConstructionGuide(layout, "guide-fold pocket-fold-left");
    addConstructionGuide(layout, "guide-fold pocket-fold-right");
    addConstructionGuide(layout, "guide-fold pocket-fold-bottom");
  } else if (item.type === "fan1") {
    const totalSpread = count <= 1 ? 0 : Math.min(110, 32 + count * 10);
    labels.forEach(function (label, index) {
      const blade = makeFanPart(item, "fan1-blade fan1-blade-" + index, label);
      const baseAngle = count === 1 ? 0 : -totalSpread / 2 + index * totalSpread / (count - 1);
      // Spread angle for the open fan; Blade 1 stays on top when closed.
      const moved = (bladeAngles.get(item.id) || [])[index];
      blade.dataset.blade = String(index);
      blade.style.setProperty("--fan-angle", (moved === undefined ? baseAngle : moved) + "deg");
      blade.style.setProperty("--i", String(index));
      blade.style.zIndex = String(count - index + 2);
      layout.append(blade);
    });
    const pivot = document.createElement("span");
    pivot.className = "fan-pivot";
    pivot.style.backgroundColor = shadeColor(item.bg, 0.14);
    pivot.dataset.tap = "toggle";
    layout.append(pivot, makeToggle(item, t("Fächer auffächern")));
  } else if (item.type === "envelope") {
    // Middle square = half the box; each triangle flap folds over one of its sides. 5th text = middle.
    labels.slice(0, 4).forEach(function (label, index) {
      const flap = makePetal(item, index, label, "M 0,100 L 50,0 L 100,100");
      flap.classList.replace("flower-petal", "envelope-flap");
      const angle = -90 + index * 90;
      const radians = angle * Math.PI / 180;
      flap.style.left = (50 + 37.3 * Math.cos(radians) - 25) + "%";
      flap.style.top = (50 + 37.3 * Math.sin(radians) - 12.5) + "%";
      flap.style.setProperty("--base-rotation", (angle + 90) + "deg");
      setUprightText(flap, angle + 90);
      layout.append(flap);
    });
    const middle = document.createElement("div");
    middle.className = "envelope-center";
    middle.style.backgroundColor = item.bg;
    middle.style.color = item.color;
    middle.textContent = labels[4];
    const title = document.createElement("div");
    title.className = "envelope-title";
    title.textContent = item.text;
    title.style.color = item.color;
    // Fold lines in their own layer on top, so no flap can cover them.
    const folds = makeSvg("envelope-folds", "0 0 100 100", "none");
    const square = document.createElementNS(SVG_NS, "path");
    square.setAttribute("d", "M 25,25 H 75 V 75 H 25 Z");
    square.setAttribute("vector-effect", "non-scaling-stroke");
    folds.append(square);
    layout.append(middle, folds, title, makeToggle(item, t("Umschlag auf- oder zuklappen")));
  } else if (item.type === "foldheart") {
    renderFoldHeart(layout, item, labels);
  } else if (item.type === "stepbook") {
    renderStepbook(layout, item, labels);
  } else if (item.type === "pullstrip") {
    renderPullstrip(layout, item, labels);
  } else if (item.type === "matchbook") {
    renderMatchbook(layout, item);
  } else if (item.type === "foldstrip") {
    renderFoldstrip(layout, item, labels, node);
  } else if (item.type === "foldcross") {
    // Square arms on a 3x3 grid: center and each arm take one third (clean for 2-4 flaps).
    const flapWidth = 33.33;
    const flapHeight = 33.33;
    labels.forEach(function (label, index) {
      const flap = makeFoldFlap(item, index, "cross-flap cross-flap-" + index, label);
      const angle = count === 3 ? [-90, 0, 180][index] : -90 + index * 360 / count;
      const radians = angle * Math.PI / 180;
      flap.style.width = flapWidth + "%";
      flap.style.height = flapHeight + "%";
      flap.style.left = (50 + flapWidth * Math.cos(radians) - flapWidth / 2) + "%";
      flap.style.top = (50 + flapWidth * Math.sin(radians) - flapHeight / 2) + "%";
      flap.style.setProperty("--base-rotation", (angle + 90) + "deg");
      setUprightText(flap, angle + 90);
      layout.append(flap);
    });
    layout.append(makeToggle(item, t("Alle Klappen auf- oder zuklappen")));
    const middle = document.createElement("div");
    middle.className = "cross-center";
    middle.style.backgroundColor = item.bg;
    middle.style.color = item.color;
    addConstructionGuide(middle, "guide-glue cross-center-glue");
    addConstructionGuide(middle, "guide-fold cross-center-fold");
    const middleText = document.createElement("span");
    middleText.className = "cross-center-text";
    middleText.textContent = item.text;
    middle.append(middleText);
    layout.append(middle);
  } else if (item.type === "hexfold") {
    const lower = document.createElement("div");
    lower.className = "hexfold-part hexfold-lower";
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
      const fill = document.createElement("span");
      fill.className = "hex-fill";
      fill.textContent = entry[1];
      fill.style.backgroundColor = item.bg;
      fill.style.color = item.color;
      face.append(fill);
      upper.append(face);
    });
    layout.append(lower, upper, makeToggle(item, t("Sechseck auf- oder zuklappen")));
    addConstructionGuide(layout, "guide-fold hexfold-crease");
  } else if (item.type === "flipflap") {
    const spine = document.createElement("div");
    spine.className = "flipflap-spine";
    spine.style.backgroundColor = shadeColor(item.bg, 0.04);
    spine.style.color = item.color;
    addConstructionGuide(spine, "guide-glue flipflap-glue");
    const spineLabel = document.createElement("span");
    spineLabel.className = "flipflap-spine-text";
    spineLabel.textContent = item.text;
    spine.append(spineLabel);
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
      layout.append(under);
      const panel = makeTemplatePanel(item, index, "flipflap-panel flipflap-panel-" + index, "");
      const face = document.createElement("span");
      face.className = "flip-face";
      face.textContent = lines[0];
      face.style.backgroundColor = item.bg;
      face.style.color = item.color;
      const back = document.createElement("span");
      back.className = "flip-back";
      back.style.backgroundColor = shadeColor(item.bg, 0.05);
      panel.replaceChildren(face, back);
      panel.style.backgroundColor = "transparent";
      panel.style.borderColor = "transparent";
      panel.style.top = top;
      panel.style.height = height;
      layout.append(panel);
      if (index > 0) {
        const cut = addConstructionGuide(layout, "guide-cut flipflap-strip-cut");
        cut.style.top = top;
      }
    });
    layout.append(makeToggle(item, t("Alle Klappen auf- oder zuklappen")));
    addConstructionGuide(layout, "guide-fold flipflap-crease");

  }

  if (["fan1", "foldstrip"].includes(item.type)) {
    const caption = document.createElement("div");
    caption.className = "template-caption";
    caption.textContent = item.text;
    caption.style.color = item.color;
    caption.setAttribute("aria-hidden", "true");
    layout.append(caption);
  }

  node.append(layout);
}

// How far an open shape reaches above itself, as a share of its height.
function reachAbove(item) {
  const page = item.page || 0;
  if (item.type === "booklet") return item.spine === "top" && page > 0 ? 1 : 0;
  if (item.type === "pullstrip") return 0.88 * page / getPanelTexts(item, 4).length;
  if (item.type === "stepbook") {
    if (!page) return 0;
    // The tallest flipped sheet counts, same sizes as in renderStepbook.
    const count = getPanelTexts(item, 4).length;
    return (100 - (count - page + 1) * Math.min(14, 100 / (count + 2))) / 100;
  }
  if (!item.open) return 0;
  if (item.type === "matchbook") return 0.9;
  if (item.type === "flap") return 0.72;
  return 0;
}

// Slides an open shape down while it would stick out at the top. The saved position stays.
export function applyReach(node, item) {
  const shift = Math.max(0, reachAbove(item) * item.h - item.y);
  node.style.translate = shift ? "0 " + (shift / item.h * 100) + "%" : "";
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
  applyReach(node, item);
  node.style.width = (item.w / 10) + "%";
  // Square templates keep width and height equal.
  node.style.height = ((squareTypes.has(item.type) ? item.w : item.h) / 7) + "%";
  node.style.transform = "rotate(" + item.rotation + "deg)";
  node.style.zIndex = String(3 + index);
  node.style.color = item.color;

  if (catalogTypes.has(item.type) || outlineShapes.has(item.type) || ["flap", "booklet", "photo"].includes(item.type)) {
    node.style.background = "transparent";
  } else {
    node.style.backgroundColor = item.bg;
  }

  if (catalogTypes.has(item.type)) {
    renderCatalogElement(item, node);
  } else if (item.type === "flap") {
    const tab = document.createElement("div");
    tab.className = "flap-tab";
    tab.style.backgroundColor = shadeColor(item.bg, 0.06);
    addConstructionGuide(tab, "guide-glue flap-glue");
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
    face.style.backgroundColor = item.bg;
    face.style.color = item.color;
    back.style.backgroundColor = item.bg;
    front.append(face, back);
    body.append(inside, front);
    node.append(tab, body);
    addConstructionGuide(node, "guide-fold flap-fold");
    node.append(makeToggle(item, item.open ? t("Klappe schließen") : t("Klappe öffnen")));
  } else if (item.type === "booklet") {
    renderBooklet(item, node);
  } else if (item.type === "photo") {
    const frame = document.createElement("div");
    frame.className = "photo-frame";
    if (item.image) {
      const img = document.createElement("img");
      img.className = "photo-img";
      img.src = item.image;
      img.alt = item.text || t("Hochgeladenes Bild");
      img.draggable = false;
      img.style.objectFit = "contain";
      frame.append(img);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "photo-placeholder";
      const uploadBtn = document.createElement("button");
      uploadBtn.type = "button";
      uploadBtn.className = "photo-upload-btn";
      uploadBtn.dataset.action = "photo-upload";
      uploadBtn.textContent = t("Bild hochladen");
      uploadBtn.classList.add("with-plus");
      placeholder.append(uploadBtn);
      frame.append(placeholder);
    }
    node.append(frame);
    if (item.text) {
      const caption = makeLabel(item.text, "photo-caption");
      caption.style.color = item.color;
      node.append(caption);
    }
  } else if (outlineShapes.has(item.type)) {
    node.append.apply(node, makeShape(item));
  } else {
    node.append(makeLabel(item.text));
    if (item.type === "note") {
      node.style.setProperty("--fold", shadeColor(item.bg, 0.12));
    }
  }
  // Hover hint on everything that reacts to a click.
  node.querySelectorAll("[data-tap], [data-action='panel-toggle']").forEach(function (target) {
    if (!target.title) {
      target.title = item.type === "booklet"
        ? (target.dataset.tap === "prev" ? t("Klicken zum Zurückblättern") : t("Klicken zum Umblättern"))
        : item.type === "pocket"
          ? t("Klicken, um eine Karte herauszuziehen")
          : item.type === "wheel"
            ? t("Klicken zum Weiterdrehen")
            : t("Klicken zum Auf- und Zuklappen");
    }
  });
  if (selected) node.classList.add("selected");
  return node;
}

// Turnable leaves: the cover plus one leaf per pair of inside pages; an even final page sits on the fixed base.
export function bookletLeafCount(partCount) {
  return Math.ceil(Math.max(1, partCount) / 2);
}
