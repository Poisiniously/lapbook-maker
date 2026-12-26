// Print view for the cutting patterns: a preview on screen, A4 pages on paper.
import { t, translateDom } from "./i18n.js?v=modules-40";
import { state } from "./state.js";
import { typeName } from "./data.js?v=modules-40";
import { layoutPages, hasTemplate, wrapLines, PAGE } from "./print-templates.js?v=modules-40";

const SVG_NS = "http://www.w3.org/2000/svg";
const paperNames = {
  "#ff6b6b": t("Koralle"),
  "#ff9f43": t("Orange"),
  "#feca57": t("Sonnengelb"),
  "#9be15d": t("Hellgrün"),
  "#2ed573": t("Grün"),
  "#1dd1a1": t("Smaragd"),
  "#00d2d3": t("Türkis"),
  "#48dbfb": t("Hellblau"),
  "#54a0ff": t("Azurblau"),
  "#5f7cff": t("Blau"),
  "#8c7ae6": t("Violett"),
  "#c56cf0": t("Lila"),
  "#f368e0": t("Pink"),
  "#ff6b9d": t("Rosa"),
  "#ff5e57": t("Rot"),
  "#ffa502": t("Dunkelorange"),
  "#badc58": t("Limette"),
  "#00cec9": t("Petrol"),
  "#74b9ff": t("Himmelblau"),
  "#fd79a8": t("Altrosa"),
  "#e7dafa": t("Lavendel"),
  "#f8d3df": t("Rosé"),
  "#ffe7ae": t("Pastellgelb"),
  "#d5e9df": t("Mintgrün"),
  "#d9e7f7": t("Pastellblau"),
  "#fff3cf": t("Creme"),
  "#ffffff": t("Weiß")
};

let view = null;
let current = [];
let returnFocus = null;
// The lapbook itself prints in landscape; the patterns need portrait while this view is open.
const pageStyle = document.createElement("style");
pageStyle.textContent = "@page { size: A4 portrait; margin: 10mm; }";

export function isPrintOpen() {
  return Boolean(view && !view.hidden);
}

export function printViewNode() {
  return view;
}

export function closePrint() {
  if (!isPrintOpen()) return;
  view.hidden = true;
  pageStyle.remove();
  document.body.classList.remove("is-printing-templates");
  if (returnFocus && typeof returnFocus.focus === "function") returnFocus.focus();
}

function svgNode(tag, attributes, parent) {
  const node = document.createElementNS(SVG_NS, tag);
  Object.keys(attributes).forEach(function (key) { node.setAttribute(key, String(attributes[key])); });
  if (parent) parent.append(node);
  return node;
}

function drawText(group, box) {
  if (!box.text) return;
  if (box.angle) {
    group = svgNode("g", { transform: "rotate(" + box.angle + " " + (box.x + box.w / 2) + " " + (box.y + box.h / 2) + ")" }, group);
  }
  const size = 4, leading = 4.8;
  const max = Math.max(4, Math.floor((box.w - 4) / (size * 0.55)));
  const lines = wrapLines(box.text, max).slice(0, Math.max(1, Math.floor(box.h / leading)));
  const start = box.y + box.h / 2 - (lines.length - 1) * leading / 2;
  lines.forEach(function (line, index) {
    const text = svgNode("text", { x: box.x + box.w / 2, y: start + index * leading, "font-size": size, "text-anchor": "middle", "dominant-baseline": "middle", fill: "#000" }, group);
    text.textContent = line;
  });
}

function drawPiece(svg, entry) {
  const label = svgNode("text", { x: entry.x, y: entry.y + 4, "font-size": 3.2, fill: "#000" }, svg);
  const parts = [typeName(entry.type)];
  if (entry.name && entry.name !== parts[0]) parts.push(entry.name);
  if (entry.scale < 0.999) parts.push(t("verkleinert auf {n} %", { n: Math.round(entry.scale * 100) }));
  label.textContent = parts.join(" · ");

  const place = "translate(" + entry.x + " " + (entry.y + PAGE.label) + ") "
    + (entry.rotate ? "translate(" + entry.boxW + " 0) rotate(90) " : "")
    + "scale(" + entry.scale + ")";
  const group = svgNode("g", { transform: place }, svg);
  entry.glue.forEach(function (area) {
    svgNode("rect", { x: area.x, y: area.y, width: area.w, height: area.h, fill: "url(#glue-hatch)" }, group);
  });
  const line = { fill: "none", stroke: "#000", "vector-effect": "non-scaling-stroke" };
  entry.cut.forEach(function (d) { svgNode("path", Object.assign({ d: d, "stroke-width": 1.2 }, line), group); });
  entry.fold.forEach(function (d) { svgNode("path", Object.assign({ d: d, "stroke-width": 0.9, "stroke-dasharray": "6 4" }, line), group); });
  entry.thin.forEach(function (d) { svgNode("path", Object.assign({ d: d, "stroke-width": 0.5 }, line, { stroke: "#aaa" }), group); });
  entry.marks.forEach(function (d) { svgNode("path", Object.assign({ d: d, "stroke-width": 3 }, line), group); });
  entry.texts.forEach(function (box) { drawText(group, box); });
}

function drawPage(page, index, total) {
  const wrap = document.createElement("section");
  wrap.className = "print-page";
  if (page.paper) {
    const hint = document.createElement("p");
    hint.className = "print-paper-hint";
    const swatch = document.createElement("span");
    swatch.style.background = page.paper;
    hint.append(swatch, " " + t("Seite {n}: {color} einlegen", { n: index + 1, color: paperNames[page.paper] || page.paper }));
    wrap.append(hint);
  }
  const svg = svgNode("svg", { viewBox: "0 0 " + PAGE.w + " " + PAGE.h, width: PAGE.w + "mm", height: PAGE.h + "mm" });
  const defs = svgNode("defs", {}, svg);
  const hatch = svgNode("pattern", { id: "glue-hatch", width: 2.5, height: 2.5, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
  svgNode("line", { x1: 0, y1: 0, x2: 0, y2: 2.5, stroke: "#999", "stroke-width": 0.3 }, hatch);

  const head = svgNode("text", { x: 0, y: 4, "font-size": 3.5, fill: "#000" }, svg);
  const paper = page.paper ? t("Papier: {color}", { color: paperNames[page.paper] || page.paper }) : t("beliebiges Papier");
  head.textContent = t("Seite {n}/{total}", { n: index + 1, total: total }) + " · " + paper;
  const legend = svgNode("text", { x: 0, y: 9.5, "font-size": 3, fill: "#000" }, svg);
  legend.textContent = t("durchgezogen = schneiden · gestrichelt = falten · schraffiert = kleben · dicker Strich = heften");
  // A ruler to check that the printer did not resize the page.
  svgNode("path", { d: "M140 5H190M140 3V7M190 3V7", stroke: "#000", "stroke-width": 0.3, fill: "none" }, svg);
  const ruler = svgNode("text", { x: 165, y: 11, "font-size": 3, "text-anchor": "middle", fill: "#000" }, svg);
  ruler.textContent = t("Kontrolle: 50 mm");

  page.items.forEach(function (entry) { drawPiece(svg, entry); });
  wrap.append(svg);
  return wrap;
}

function render() {
  const withText = view.querySelector("#print-with-text").checked;
  const pages = layoutPages(current, { withText: withText });
  const holder = view.querySelector(".print-pages");
  holder.replaceChildren.apply(holder, pages.map(function (page, index) { return drawPage(page, index, pages.length); }));
  const missing = Array.from(new Set(current.filter(function (item) { return !hasTemplate(item.type); }).map(function (item) { return typeName(item.type); })));
  const note = view.querySelector(".print-missing");
  note.hidden = !missing.length;
  note.textContent = missing.length ? t("Noch ohne Schnittmuster: ") + missing.join(", ") : "";
  view.querySelector("#print-now").disabled = !pages.length;
}

function buildView() {
  view = document.createElement("div");
  view.className = "print-view";
  view.setAttribute("role", "dialog");
  view.setAttribute("aria-modal", "true");
  view.setAttribute("aria-label", t("Schnittmuster drucken"));
  view.innerHTML = '<header class="print-bar"><strong>Schnittmuster</strong>'
    + '<label><input type="checkbox" id="print-with-text"> Mit Text</label>'
    + '<button type="button" class="button button-accent" id="print-now">Drucken</button>'
    + '<button type="button" class="button" id="print-close">Schließen</button>'
    + '<p class="print-tip">A4, Skalierung 100 % (nicht „an Seite anpassen“).</p>'
    + '<p class="print-missing" hidden></p></header><div class="print-pages"></div>';
  view.hidden = true;
  translateDom(view);
  document.body.append(view);
  view.querySelector("#print-with-text").addEventListener("change", render);
  view.querySelector("#print-now").addEventListener("click", function () { window.print(); });
  view.querySelector("#print-close").addEventListener("click", closePrint);
}

export function openPrint(elements) {
  if (!view) buildView();
  current = elements;
  returnFocus = document.activeElement;
  view.hidden = false;
  document.head.append(pageStyle);
  document.body.classList.add("is-printing-templates");
  render();
  view.querySelector("#print-close").focus();
}

// Wires the sidebar buttons. Called once by app.js.
export function initPrintButtons(getSelected) {
  document.getElementById("print-selected").addEventListener("click", function () {
    const item = getSelected();
    if (item) openPrint([item]);
  });
  document.getElementById("print-all").addEventListener("click", function () { openPrint(state.project.elements); });
}
