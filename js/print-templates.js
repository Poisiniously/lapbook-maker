// Cutting patterns for printing: outlines only, measured in millimetres.
// solid = cut, dashed = fold, hatched = glue. Pure functions, no DOM.
import { squareTypes } from "./data.js?v=modules-34";
import { shapePoints, shapeTextBox, outlineShapes, HEART_PATH } from "./shapes.js?v=modules-34";

export const MM = 0.6; // 1 lapbook unit in millimetres (the open lapbook is about A2)
export const PAGE = { w: 190, h: 255, head: 16, label: 6, gap: 6 }; // fits A4 even with the larger margins iOS adds

const simpleTypes = new Set(["flap", "circle", "note", "roundrect", "photo"]);

export function hasTemplate(type) {
  return simpleTypes.has(type) || outlineShapes.has(type);
}

const num = function (value) { return Math.round(value * 100) / 100; };

function rectPath(w, h) {
  return "M0 0H" + num(w) + "V" + num(h) + "H0Z";
}

function roundRectPath(w, h, r) {
  return "M" + r + " 0H" + num(w - r) + "Q" + num(w) + " 0 " + num(w) + " " + r + "V" + num(h - r)
    + "Q" + num(w) + " " + num(h) + " " + num(w - r) + " " + num(h) + "H" + r + "Q0 " + num(h) + " 0 " + num(h - r)
    + "V" + r + "Q0 0 " + r + " 0Z";
}

function ellipsePath(w, h) {
  const arc = "A" + num(w / 2) + " " + num(h / 2) + " 0 1 1 ";
  return "M0 " + num(h / 2) + arc + num(w) + " " + num(h / 2) + arc + "0 " + num(h / 2) + "Z";
}

// The heart is drawn in a 0-100 box; numbers alternate between x and y.
function heartPath(w, h) {
  let index = 0;
  return HEART_PATH.replace(/\d+(\.\d+)?/g, function (value) {
    const size = index % 2 ? h : w;
    index += 1;
    return String(num(Number(value) / 100 * size));
  });
}

function piece(name, w, h, extra) {
  return Object.assign({ name: name, w: w, h: h, cut: [rectPath(w, h)], fold: [], glue: [], texts: [] }, extra);
}

function textIn(text, x, y, w, h) {
  return { text: String(text || "").trim(), x: x, y: y, w: w, h: h };
}

// Returns the pieces to cut out for one element.
export function templateFor(item, options) {
  const withText = Boolean(options && options.withText);
  const w = item.w * MM;
  const h = (squareTypes.has(item.type) ? item.w : item.h) * MM;
  let pieces;

  if (item.type === "flap") {
    const glue = Math.min(10, h * 0.2);
    pieces = [piece("Klappe", w, h, {
      fold: ["M0 " + num(glue) + "H" + num(w)],
      glue: [{ x: 0, y: 0, w: w, h: glue }],
      texts: [textIn(item.text, 0, glue, w, h - glue)]
    })];
    // The answer under the flap is only needed when text is printed.
    if (withText && String(item.secondary || "").trim()) {
      pieces.push(piece("Innenblatt (unter die Klappe)", w, h - glue, { texts: [textIn(item.secondary, 0, 0, w, h - glue)] }));
    }
  } else if (outlineShapes.has(item.type)) {
    const box = shapeTextBox(item);
    let path;
    if (item.type === "heart") path = heartPath(w, h);
    else {
      path = "M" + shapePoints(item).map(function (point) { return num(point[0] / 100 * w) + " " + num(point[1] / 100 * h); }).join("L") + "Z";
    }
    pieces = [piece("", w, h, {
      cut: [path],
      texts: [textIn(item.text, w * box.left / 100, h * box.top / 100, w * (100 - box.left - box.right) / 100, h * (100 - box.top - box.bottom) / 100)]
    })];
  } else if (item.type === "circle") {
    pieces = [piece("", w, h, { cut: [ellipsePath(w, h)], texts: [textIn(item.text, w * 0.14, h * 0.14, w * 0.72, h * 0.72)] })];
  } else if (item.type === "roundrect") {
    pieces = [piece("", w, h, { cut: [roundRectPath(w, h, num(Math.min(4, w / 4, h / 4)))], texts: [textIn(item.text, 0, 0, w, h)] })];
  } else if (item.type === "note") {
    const corner = Math.min(10, w / 4, h / 4);
    pieces = [piece("", w, h, { fold: ["M" + num(w - corner) + " 0L" + num(w) + " " + num(corner)], texts: [textIn(item.text, 0, 0, w, h)] })];
  } else if (item.type === "photo") {
    const caption = String(item.text || "").trim();
    pieces = [piece("Rahmen für dein Bild", w, h, { texts: [textIn(caption, 0, 0, w, h)] })];
  } else {
    return [];
  }

  if (!withText) pieces.forEach(function (entry) { entry.texts = []; });
  return pieces;
}

// Splits text into lines of at most "max" characters.
export function wrapLines(text, max) {
  const lines = [];
  String(text).split("\n").forEach(function (paragraph) {
    let line = "";
    paragraph.split(/\s+/).filter(Boolean).forEach(function (word) {
      while (word.length > max) {
        if (line) lines.push(line);
        lines.push(word.slice(0, max - 1) + "-");
        line = "";
        word = word.slice(max - 1);
      }
      if (line && line.length + word.length + 1 > max) {
        lines.push(line);
        line = word;
      } else {
        line = line ? line + " " + word : word;
      }
    });
    if (line) lines.push(line);
  });
  return lines;
}

// Turns or shrinks a piece so it fits on one page.
function fitPiece(entry) {
  const maxH = PAGE.h - PAGE.head - PAGE.label;
  const straight = Math.min(1, PAGE.w / entry.w, maxH / entry.h);
  const turned = Math.min(1, PAGE.w / entry.h, maxH / entry.w);
  const rotate = turned > straight;
  const scale = rotate ? turned : straight;
  return Object.assign({}, entry, { rotate: rotate, scale: scale, boxW: (rotate ? entry.h : entry.w) * scale, boxH: (rotate ? entry.w : entry.h) * scale });
}

// Packs pieces in rows. Each paper colour gets its own pages.
export function layoutPages(elements, options) {
  const groups = new Map();
  elements.forEach(function (item) {
    const paper = item.type === "photo" ? "" : String(item.bg || "").toLowerCase();
    const pieces = templateFor(item, options);
    if (!pieces.length) return;
    if (!groups.has(paper)) groups.set(paper, []);
    pieces.forEach(function (entry) { groups.get(paper).push(fitPiece(Object.assign({ type: item.type }, entry))); });
  });

  const pages = [];
  groups.forEach(function (pieces, paper) {
    let page = null, x = 0, y = 0, rowHeight = 0;
    pieces.slice().sort(function (a, b) { return b.boxH - a.boxH; }).forEach(function (entry) {
      const height = entry.boxH + PAGE.label;
      // Narrow pieces still need room for their label.
      const width = Math.max(entry.boxW, 40);
      if (page && x + width > PAGE.w + 0.01) {
        x = 0;
        y += rowHeight + PAGE.gap;
        rowHeight = 0;
      }
      if (!page || y + height > PAGE.h + 0.01) {
        page = { paper: paper, items: [] };
        pages.push(page);
        x = 0;
        y = PAGE.head;
        rowHeight = 0;
      }
      page.items.push(Object.assign(entry, { x: x, y: y }));
      x += width + PAGE.gap;
      rowHeight = Math.max(rowHeight, height);
    });
  });
  return pages;
}
