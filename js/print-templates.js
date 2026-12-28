// Cutting patterns for printing: outlines only, measured in millimetres.
// solid = cut, dashed = fold, hatched = glue. Pure functions, no DOM.
import { t } from "./i18n.js?v=modules-47";
import { squareTypes } from "./data.js?v=modules-47";
import { defaultPartLabel } from "./model.js?v=modules-47";
import { petalShape, HEART_EDGE, HEART_SPOTS } from "./render.js?v=modules-47";
import { shapePoints, shapeTextBox, outlineShapes, HEART_PATH } from "./shapes.js?v=modules-47";

export const MM = 0.6; // 1 lapbook unit in millimetres (the open lapbook is about A2)
export const PAGE = { w: 190, h: 255, head: 16, label: 6, gap: 6 }; // fits A4 even with the larger margins iOS adds

const simpleTypes = new Set(["flap", "circle", "note", "roundrect", "photo"]);
const GLUE_TAB = 10;
const STAPLE_EDGE = 8;

export function hasTemplate(type) {
  return simpleTypes.has(type) || outlineShapes.has(type) || Object.hasOwn(folding, type) || Object.hasOwn(multi, type);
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
  return Object.assign({ name: name, w: w, h: h, cut: [rectPath(w, h)], fold: [], glue: [], marks: [], thin: [], texts: [] }, extra);
}

function textIn(text, x, y, w, h, angle) {
  return { text: String(text || "").trim(), x: x, y: y, w: w, h: h, angle: angle || 0 };
}

// A box of the given size around a centre point, optionally turned.
function textAt(text, cx, cy, w, h, angle) {
  return textIn(text, cx - w / 2, cy - h / 2, w, h, angle);
}

function line(x1, y1, x2, y2) {
  return "M" + num(x1) + " " + num(y1) + "L" + num(x2) + " " + num(y2);
}

function polygonPath(points) {
  return "M" + points.map(function (point) { return num(point[0]) + " " + num(point[1]); }).join("L") + "Z";
}

function partsOf(item) {
  if (Array.isArray(item.parts) && item.parts.length) return item.parts;
  return [0, 1].map(function (index) { return defaultPartLabel(item.type, index); });
}

// A title that belongs on the blank back of a piece is printed as its own label.
function titleLabel(item, w) {
  const width = Math.min(w, 80);
  return piece(t("Titelschild (außen aufkleben)"), width, 16, { texts: [textIn(item.text, 0, 0, width, 16)] });
}

// A row of panels with fold lines. Strips longer than a page are split and joined with glue tabs.
function stripPieces(panels, cross, vertical) {
  const max = PAGE.h - PAGE.head - PAGE.label - 1;
  const chunks = [[]];
  let length = 0;
  panels.forEach(function (panel, index) {
    const tab = index < panels.length - 1 ? GLUE_TAB : 0;
    if (chunks[chunks.length - 1].length && length + panel.length + tab > max) {
      chunks.push([]);
      length = 0;
    }
    chunks[chunks.length - 1].push(panel);
    length += panel.length;
  });
  const across = function (at) { return vertical ? line(0, at, cross, at) : line(at, 0, at, cross); };
  return chunks.map(function (chunk, number) {
    let at = 0;
    const fold = [], texts = [], marks = [], glue = [];
    chunk.forEach(function (panel) {
      if (at) fold.push(across(at));
      const box = vertical ? textIn(panel.text, 0, at, cross, panel.length) : textIn(panel.text, at, 0, panel.length, cross);
      texts.push(box);
      if (panel.staple) marks.push(line(cross * 0.2, at + panel.length / 2, cross * 0.35, at + panel.length / 2), line(cross * 0.65, at + panel.length / 2, cross * 0.8, at + panel.length / 2));
      at += panel.length;
    });
    if (number < chunks.length - 1) {
      fold.push(across(at));
      glue.push(vertical ? { x: 0, y: at, w: cross, h: GLUE_TAB } : { x: at, y: 0, w: GLUE_TAB, h: cross });
      at += GLUE_TAB;
    }
    const name = chunks.length > 1 ? t("Streifen {n} von {total}", { n: number + 1, total: chunks.length }) : t("Streifen");
    return piece(name, vertical ? cross : at, vertical ? at : cross, { fold: fold, texts: texts, marks: marks, glue: glue });
  });
}

// Patterns for the folding books.
const folding = {
  // Each leaf is folded at its outer edge; all leaves are stapled together at the spine.
  booklet: function (item, w, h) {
    const parts = partsOf(item);
    const leaves = [[item.text, parts[0]]];
    for (let index = 1; index < parts.length; index += 2) leaves.push([parts[index], parts[index + 1] || ""]);
    const top = item.spine === "top";
    const half = (top ? h : w) + STAPLE_EDGE;
    return leaves.map(function (leaf, number) {
      const name = number ? t("Blatt {n}##sheet", { n: number }) : t("Deckblatt");
      if (top) {
        return piece(name, w, half * 2, {
          fold: [line(0, half, w, half)],
          marks: [line(w * 0.4, 4, w * 0.6, 4), line(w * 0.4, half * 2 - 4, w * 0.6, half * 2 - 4)],
          texts: [textIn(leaf[0], 0, STAPLE_EDGE, w, h), textIn(leaf[1], 0, half, w, h)]
        });
      }
      return piece(name, half * 2, h, {
        fold: [line(half, 0, half, h)],
        marks: [line(4, h * 0.4, 4, h * 0.6), line(half * 2 - 4, h * 0.4, half * 2 - 4, h * 0.6)],
        texts: [textIn(leaf[0], STAPLE_EDGE, 0, w, h), textIn(leaf[1], half, 0, w, h)]
      });
    });
  },
  foldstrip: function (item, w, h, withText) {
    const vertical = item.dir !== "horizontal";
    // On screen one page is a quarter of the element's length.
    const length = (vertical ? h : w) / 4;
    const panels = partsOf(item).map(function (text) { return { length: length, text: text }; });
    const pieces = stripPieces(panels, vertical ? w : h, vertical);
    if (withText) pieces.push(titleLabel(item, vertical ? w : length));
    return pieces;
  },
  matchbook: function (item, w, h, withText) {
    const pieces = stripPieces([
      { length: h * 0.9, text: "" },
      { length: h, text: item.secondary },
      { length: h * 0.2, text: "", staple: true }
    ], w, true);
    if (withText) pieces.push(titleLabel(item, w));
    return pieces;
  },
  stepbook: function (item, w, h) {
    const parts = partsOf(item);
    const step = Math.min(14, 100 / (parts.length + 2)) / 100 * h;
    const pieces = [];
    for (let index = 0; index <= parts.length; index += 1) {
      const height = h - (parts.length - index) * step;
      const lines = index ? parts[index - 1].split("\n") : [];
      pieces.push(piece(index ? t("Stufe {n}", { n: index }) : t("Deckblatt"), w, height, {
        marks: [line(w * 0.35, 4, w * 0.65, 4)],
        texts: index
          ? [textIn(lines.slice(1).join("\n"), 0, 8, w, height - step - 8), textIn(lines[0], 0, height - step, w, step)]
          : [textIn(item.text, 0, 8, w, height - 8)]
      }));
    }
    return pieces;
  },
  flipflap: function (item, w, h, withText) {
    const parts = partsOf(item);
    const spine = w * 0.22;
    const row = h / parts.length;
    const rows = parts.map(function (part) { return part.split("\n"); });
    const cuts = [rectPath(w, h)];
    for (let index = 1; index < parts.length; index += 1) cuts.push(line(spine, row * index, w, row * index));
    const pieces = [piece(t("Klappen"), w, h, {
      cut: cuts,
      fold: [line(spine, 0, spine, h)],
      texts: [textIn(item.text, 0, 0, spine, h)].concat(rows.map(function (lines, index) { return textIn(lines[0], spine, row * index, w - spine, row); }))
    })];
    if (withText) {
      pieces.push(piece(t("Innenblatt (unter die Klappen)"), w, h, {
        glue: [{ x: 0, y: 0, w: spine, h: h }],
        texts: rows.map(function (lines, index) { return textIn(lines.slice(1).join("\n"), spine, row * index, w - spine, row); })
      }));
    }
    return pieces;
  },
  // A middle square with two to four square flaps.
  foldcross: function (item, w) {
    const parts = partsOf(item).slice(0, 4);
    const third = w / 3;
    const sides = parts.length === 3 ? ["top", "right", "left"] : parts.length === 2 ? ["top", "bottom"] : ["top", "right", "bottom", "left"];
    const has = function (side) { return sides.includes(side); };
    const points = [[third, third]];
    if (has("top")) points.push([third, 0], [2 * third, 0]);
    points.push([2 * third, third]);
    if (has("right")) points.push([3 * third, third], [3 * third, 2 * third]);
    points.push([2 * third, 2 * third]);
    if (has("bottom")) points.push([2 * third, 3 * third], [third, 3 * third]);
    points.push([third, 2 * third]);
    if (has("left")) points.push([0, 2 * third], [0, third]);
    const folds = { top: line(third, third, 2 * third, third), right: line(2 * third, third, 2 * third, 2 * third), bottom: line(third, 2 * third, 2 * third, 2 * third), left: line(third, third, third, 2 * third) };
    const spots = { top: [third, 0], right: [2 * third, third], bottom: [third, 2 * third], left: [0, third] };
    return [piece(t("Kreuz"), w, w, {
      cut: [polygonPath(points)],
      fold: sides.map(function (side) { return folds[side]; }),
      texts: [textIn(item.text, third, third, third, third)].concat(sides.map(function (side, index) { return textIn(parts[index], spots[side][0], spots[side][1], third, third); }))
    })];
  },
  // Two hexagons joined at one edge.
  hexfold: function (item, w, h, withText) {
    const parts = partsOf(item);
    const q = h / 4;
    const lower = parts.slice(1);
    const slot = w * 0.8 / Math.max(1, lower.length);
    const pieces = [piece(t("Sechsecke"), w, h, {
      cut: [polygonPath([[w * 0.25, 0], [w * 0.75, 0], [w, q], [w * 0.75, 2 * q], [w, 3 * q], [w * 0.75, h], [w * 0.25, h], [0, 3 * q], [w * 0.25, 2 * q], [0, q]])],
      fold: [line(w * 0.25, 2 * q, w * 0.75, 2 * q)],
      texts: [textIn(parts[0], w * 0.15, 0, w * 0.7, 2 * q)].concat(lower.map(function (text, index) { return textIn(text, w * 0.1 + slot * index, 2 * q, slot, 2 * q); }))
    })];
    if (withText) pieces.push(titleLabel(item, w));
    return pieces;
  },
  // A middle square with a triangle flap on every side; the fifth text is the middle.
  envelope: function (item, w) {
    const parts = partsOf(item);
    const a = w / 4, b = w * 3 / 4, mid = w / 2;
    const boxes = [[mid - w * 0.12, w * 0.16], [w * 0.74, mid - w * 0.07], [mid - w * 0.12, w * 0.74], [w * 0.02, mid - w * 0.07]];
    return [piece(t("Umschlag"), w, w, {
      cut: [polygonPath([[a, a], [mid, 0], [b, a], [w, mid], [b, b], [mid, w], [a, b], [0, mid]])],
      fold: [polygonPath([[a, a], [b, a], [b, b], [a, b]])],
      texts: [textIn(item.text, mid - w * 0.12, w * 0.09, w * 0.24, w * 0.08), textIn(parts[4], a, a, mid, mid)]
        .concat(boxes.map(function (box, index) { return textIn(parts[index], box[0], box[1], w * 0.24, w * (index ? 0.14 : 0.09)); }))
    })];
  }
};

// Point at "radius" from the centre; 0 degrees is 12 o'clock, clockwise.
function polar(cx, cy, radius, degrees) {
  const angle = degrees * Math.PI / 180;
  return [cx + radius * Math.sin(angle), cy - radius * Math.cos(angle)];
}

function rotatePoint(point, cx, cy, degrees) {
  const angle = degrees * Math.PI / 180;
  const x = point[0] - cx, y = point[1] - cy;
  return [cx + x * Math.cos(angle) - y * Math.sin(angle), cy + x * Math.sin(angle) + y * Math.cos(angle)];
}

const pair = function (point) { return num(point[0]) + " " + num(point[1]); };

// Small hole for the split pin.
function holePath(cx, cy) {
  const r = 1.8;
  return "M" + num(cx - r) + " " + num(cy) + "a" + r + " " + r + " 0 1 0 " + r * 2 + " 0a" + r + " " + r + " 0 1 0 " + -r * 2 + " 0Z";
}

// One petal of the flower as Bezier curves, pointing away from the centre at (0, 0).
function petalCurves(curves, turn, edge, width, height) {
  return curves.map(function (curve) {
    return curve.map(function (point) {
      return rotatePoint([(point[0] / 100 - 0.5) * width, -edge - (1 - point[1] / 100) * height], 0, 0, turn);
    });
  });
}

function flowerPieces(item, size) {
  const parts = partsOf(item);
  const count = parts.length;
  const sides = Math.max(3, Math.min(12, Number(item.centerSides) || count));
  const apothem = 0.23 * size;
  const radius = apothem / Math.cos(Math.PI / sides);
  const width = 2 * apothem * Math.tan(Math.PI / Math.max(sides, count));
  const height = apothem * 1.12;
  const shape = petalShape(sides);
  const corners = [];
  for (let index = 0; index < sides; index += 1) corners.push(polar(0, 0, radius, index * 360 / sides));

  if (sides === count) {
    // One piece: petals on every edge of the middle, joined by creases.
    const petals = parts.map(function (_part, index) {
      return petalCurves(shape.curves, (index + 0.5) * 360 / count, apothem, width, height);
    });
    const points = petals.flat(2);
    const minX = Math.min.apply(null, points.map(function (p) { return p[0]; }));
    const minY = Math.min.apply(null, points.map(function (p) { return p[1]; }));
    const maxX = Math.max.apply(null, points.map(function (p) { return p[0]; }));
    const maxY = Math.max.apply(null, points.map(function (p) { return p[1]; }));
    const move = function (p) { return [p[0] - minX, p[1] - minY]; };
    let path = "M" + pair(move(petals[0][0][0]));
    petals.forEach(function (curves) {
      curves.forEach(function (curve) { path += "C" + curve.slice(1).map(function (p) { return pair(move(p)); }).join(" "); });
    });
    const centre = move([0, 0]);
    return [piece(t("Blüte"), maxX - minX, maxY - minY, {
      cut: [path + "Z"],
      fold: [polygonPath(corners.map(move))],
      texts: [textAt(item.text, centre[0], centre[1], apothem * 1.5, apothem * 1.2)].concat(parts.map(function (part, index) {
        const at = move(polar(0, 0, apothem + height * 0.45, (index + 0.5) * 360 / count));
        return textAt(part, at[0], at[1], width * 0.8, height * 0.55);
      }))
    })];
  }

  // Otherwise the petals are separate pieces with a glue tab.
  const xs = corners.map(function (p) { return p[0]; }), ys = corners.map(function (p) { return p[1]; });
  const minX = Math.min.apply(null, xs), minY = Math.min.apply(null, ys);
  const centreW = Math.max.apply(null, xs) - minX, centreH = Math.max.apply(null, ys) - minY;
  const pieces = [piece(t("Mitte"), centreW, centreH, {
    cut: [polygonPath(corners.map(function (p) { return [p[0] - minX, p[1] - minY]; }))],
    texts: [textAt(item.text, -minX, -minY, apothem * 1.5, apothem * 1.2)]
  })];
  parts.forEach(function (part, index) {
    const curves = petalCurves(shape.curves, 0, 0, width, height);
    const left = Math.min.apply(null, curves.flat().map(function (p) { return p[0]; }));
    const right = Math.max.apply(null, curves.flat().map(function (p) { return p[0]; }));
    const move = function (p) { return [p[0] - left, p[1] + height]; };
    let path = "M" + pair(move(curves[0][0]));
    curves.forEach(function (curve) { path += "C" + curve.slice(1).map(function (p) { return pair(move(p)); }).join(" "); });
    const end = move(curves[1][3]), start = move(curves[0][0]);
    path += "L" + pair([end[0] - 2, end[1] + GLUE_TAB]) + "L" + pair([start[0] + 2, start[1] + GLUE_TAB]) + "Z";
    pieces.push(piece(t("Blatt {n}##petal", { n: index + 1 }), right - left, height + GLUE_TAB, {
      cut: [path],
      fold: [line(start[0], start[1], end[0], end[1])],
      glue: [{ x: start[0] + 2, y: height, w: width - 4, h: GLUE_TAB }],
      texts: [textAt(part, -left, height * 0.55, width * 0.8, height * 0.6)]
    }));
  });
  return pieces;
}

// Shapes made of several pieces or with a special outline.
const multi = {
  // Pocket with three glue tabs, plus one card per text.
  pocket: function (item, w, h) {
    const width = w * 0.84, height = h * 0.6, tab = GLUE_TAB;
    const notch = height * 0.28;
    const pocket = piece(t("Tasche"), width + tab * 2, height + tab, {
      cut: [polygonPath([[tab, 0], [tab + width / 2, notch], [tab + width, 0], [tab + width + tab, 3], [tab + width + tab, height - 3], [tab + width, height], [tab + width - 3, height + tab], [tab + 3, height + tab], [tab, height], [0, height - 3], [0, 3]])],
      fold: [line(tab, 0, tab, height), line(tab + width, 0, tab + width, height), line(tab, height, tab + width, height)],
      glue: [{ x: 0, y: 3, w: tab, h: height - 6 }, { x: tab + width, y: 3, w: tab, h: height - 6 }, { x: tab + 3, y: height, w: width - 6, h: tab }],
      texts: [textIn(item.text, tab, notch, width, height - notch)]
    });
    const cards = partsOf(item).map(function (part, index) {
      return piece(t("Karte {n}", { n: index + 1 }), w * 0.74, h * 0.64, { texts: [textIn(part, 0, 0, w * 0.74, h * 0.64)] });
    });
    return [pocket].concat(cards);
  },
  // Lower disc with the topics, upper disc with a window, held by a split pin.
  wheel: function (item, size) {
    const parts = partsOf(item);
    const count = parts.length;
    const step = 360 / count;
    const r = size / 2;
    const disc = ellipsePath(size, size);
    const dividers = parts.map(function (_part, index) {
      const end = polar(r, r, r, index * step);
      return line(r, r, end[0], end[1]);
    });
    const lower = piece(t("Scheibe unten"), size, size, {
      cut: [disc, holePath(r, r)],
      // Helper lines only; nothing to fold here.
      thin: dividers,
      texts: parts.map(function (part, index) {
        const at = polar(r, r, r * 0.58, (index + 0.5) * step);
        return textAt(part, at[0], at[1], Math.min(r * 0.75, r * 3 / count), r * 0.3, index * step);
      })
    });
    const inner = r * 0.22, outer = r * 0.9;
    const a = polar(r, r, inner, 0), b = polar(r, r, outer, 0), c = polar(r, r, outer, step), d = polar(r, r, inner, step);
    const large = step > 180 ? 1 : 0;
    const window = "M" + pair(a) + "L" + pair(b) + "A" + num(outer) + " " + num(outer) + " 0 " + large + " 1 " + pair(c)
      + "L" + pair(d) + "A" + num(inner) + " " + num(inner) + " 0 " + large + " 0 " + pair(a) + "Z";
    const title = polar(r, r, r * 0.54, 180 + step / 2);
    const upper = piece(t("Deckscheibe mit Fenster"), size, size, {
      cut: [disc, window, holePath(r, r)],
      texts: [textAt(item.text, title[0], title[1], r * 0.8, r * 0.3)]
    });
    return [lower, upper];
  },
  // One strip per blade, joined at the hole.
  fan1: function (item, w, h) {
    const length = w * 0.84, height = h * 0.26;
    const radius = num(Math.min(6, height / 3));
    return partsOf(item).map(function (part, index) {
      return piece(t("Blatt {n}##blade", { n: index + 1 }), length, height, {
        cut: [roundRectPath(length, height, radius), holePath(length * 0.07, height / 2)],
        texts: [textIn(part, length * 0.18, 0, length * 0.8, height)]
      });
    });
  },
  flower: flowerPieces,
  // Four hearts in one piece, tips together.
  foldheart: function (item, size, h, withText) {
    const s = size / 100;
    const numbers = HEART_EDGE.match(/\d+(\.\d+)?/g).map(Number);
    const points = [];
    for (let index = 0; index < numbers.length; index += 2) points.push([numbers[index], numbers[index + 1]]);
    const turned = function (point, quarter) {
      const at = rotatePoint(point, 50, 50, quarter * 90);
      return pair([(at[0] - 3) * s, (at[1] - 3) * s]);
    };
    let path = "M" + turned(points[0], 0);
    for (let quarter = 0; quarter < 4; quarter += 1) {
      // Each heart edge: a start point followed by cubic curves.
      for (let index = 1; index < points.length; index += 3) {
        path += "C" + points.slice(index, index + 3).map(function (point) { return turned(point, quarter); }).join(" ");
      }
    }
    const side = 94 * s;
    const centre = 47 * s;
    const folds = [0, 1, 2, 3].map(function (quarter) { return "M" + num(centre) + " " + num(centre) + "L" + turned(points[0], quarter); });
    const parts = partsOf(item);
    const pieces = [piece(t("Herzen"), side, side, {
      cut: [path + "Z"],
      fold: folds,
      texts: HEART_SPOTS.map(function (spot, index) {
        return textAt(parts[index] || "", (spot.x - 3) * s, (spot.y - 3) * s, 30 * s, 18 * s, spot.turn);
      })
    })];
    if (withText) pieces.push(titleLabel(item, size));
    return pieces;
  },
  // A sleeve (front and back in one) and the strip that slides inside.
  pullstrip: function (item, w, h) {
    const sleeve = h * 0.88, tab = GLUE_TAB;
    const width = w * 2 + tab;
    const parts = partsOf(item);
    const stripW = w * 0.84, row = sleeve / parts.length, top = h * 0.12;
    const strip = piece(t("Streifen"), stripW, h, {
      texts: parts.map(function (part, index) { return textIn(part, 0, top + row * index, stripW, row); })
    });
    // Very wide sleeves do not fit on a page in one piece.
    if (width > PAGE.h - PAGE.head - PAGE.label) {
      return [
        piece(t("Hülle vorne"), w, sleeve, { texts: [textIn(item.text, 0, 0, w, sleeve)] }),
        piece(t("Hülle hinten mit Klebelaschen"), w + tab * 2, sleeve, {
          fold: [line(tab, 0, tab, sleeve), line(tab + w, 0, tab + w, sleeve)],
          glue: [{ x: 0, y: 0, w: tab, h: sleeve }, { x: tab + w, y: 0, w: tab, h: sleeve }]
        }),
        strip
      ];
    }
    return [piece(t("Hülle"), width, sleeve, {
      fold: [line(w, 0, w, sleeve), line(w * 2, 0, w * 2, sleeve)],
      glue: [{ x: w * 2, y: 0, w: tab, h: sleeve }],
      texts: [textIn(item.text, 0, 0, w, sleeve)]
    }), strip];
  }
};

// Returns the pieces to cut out for one element.
export function templateFor(item, options) {
  const withText = Boolean(options && options.withText);
  const w = item.w * MM;
  const h = (squareTypes.has(item.type) ? item.w : item.h) * MM;
  let pieces;

  if (item.type === "flap") {
    const glue = Math.min(10, h * 0.2);
    pieces = [piece(t("Klappe"), w, h, {
      fold: ["M0 " + num(glue) + "H" + num(w)],
      glue: [{ x: 0, y: 0, w: w, h: glue }],
      texts: [textIn(item.text, 0, glue, w, h - glue)]
    })];
    // The answer under the flap is only needed when text is printed.
    if (withText && String(item.secondary || "").trim()) {
      pieces.push(piece(t("Innenblatt (unter die Klappe)"), w, h - glue, { texts: [textIn(item.secondary, 0, 0, w, h - glue)] }));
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
    pieces = [piece(t("Rahmen für dein Bild"), w, h, { texts: [textIn(caption, 0, 0, w, h)] })];
  } else if (Object.hasOwn(folding, item.type)) {
    pieces = folding[item.type](item, w, h, withText);
  } else if (Object.hasOwn(multi, item.type)) {
    pieces = multi[item.type](item, w, h, withText);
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
