// Cut-paper outlines (SVG shapes), star/polygon point maths and text placement inside shapes.
import { clamp, makeLabel } from "./util.js?v=modules-33";
import { pointRanges, templates } from "./data.js?v=modules-33";

// Cut-paper shapes are drawn as SVG so the outline keeps the same width at every size.
const SVG_NS = "http://www.w3.org/2000/svg";
export const outlineShapes = new Set(["triangle", "star", "hexagon", "banner", "heart"]);
export const HEART_PATH = "M50 94 C8 62 0 36 11 19 C22 3 44 8 50 27 C56 8 78 3 89 19 C100 36 92 62 50 94 Z";

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

// Mixes a color with white (amount 0..1).
export function tintColor(hex, amount) {
  if (typeof hex !== "string" || !HEX_COLOR_RE.test(hex)) return "#000000";
  const ratio = clamp(Number(amount) || 0, 0, 1);
  return "#" + [1, 3, 5].map(function (offset) {
    const value = parseInt(hex.slice(offset, offset + 2), 16);
    return Math.round(value + (255 - value) * ratio).toString(16).padStart(2, "0");
  }).join("");
}

export function shadeColor(hex, amount) {
  if (typeof hex !== "string" || !HEX_COLOR_RE.test(hex)) return "#000000";
  const ratio = clamp(Number(amount) || 0, 0, 1);
  return "#" + [1, 3, 5].map(function (offset) {
    return Math.round(parseInt(hex.slice(offset, offset + 2), 16) * (1 - ratio)).toString(16).padStart(2, "0");
  }).join("");
}

// Scale a point list uniformly so it fits cleanly inside the 0-100 box without distortion.
export function fitPoints(points) {
  const xs = points.map(function (point) { return point[0]; });
  const ys = points.map(function (point) { return point[1]; });
  const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
  const minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const offsetX = (span - (maxX - minX)) / 2;
  const offsetY = (span - (maxY - minY)) / 2;
  return points.map(function (point) {
    return [
      ((point[0] - minX + offsetX) / span) * 100,
      ((point[1] - minY + offsetY) / span) * 100
    ];
  });
}

export function shapePoints(item) {
  if (item.type === "triangle") return [[50, 0], [100, 100], [0, 100]];
  if (item.type === "banner") {
    // The notch depth stays the same in absolute size, whatever the width.
    const notch = Math.min(20, item.w * 0.25) / item.w * 100;
    return [[0, 0], [100, 0], [100 - notch, 50], [100, 100], [0, 100], [notch, 50]];
  }
  const range = pointRanges[item.type];
  const count = clamp(Math.round(Number(item.points)) || templates[item.type].points, range[0], range[1]);
  const points = [];
  if (item.type === "star") {
    const inner = clamp(0.6 - count * 0.04, 0.3, 0.46);
    for (let index = 0; index < count * 2; index += 1) {
      const radius = index % 2 ? inner : 1;
      const angle = -Math.PI / 2 + index * Math.PI / count;
      points.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
    }
  } else {
    // Even counts get a flat top edge, odd counts a point on top.
    const start = -Math.PI / 2 + (count % 2 === 0 ? Math.PI / count : 0);
    for (let index = 0; index < count; index += 1) {
      const angle = start + index * 2 * Math.PI / count;
      points.push([Math.cos(angle), Math.sin(angle)]);
    }
  }
  return fitPoints(points);
}

// Area (in %) where the text of a shape may sit without touching the outline.
export function shapeTextBox(item) {
  if (item.type === "triangle" || (item.type === "hexagon" && Number(item.points) === 3)) return { top: 40, right: 22, bottom: 6, left: 22 };
  if (item.type === "star") return { top: 32, right: 28, bottom: 26, left: 28 };
  if (item.type === "heart") return { top: 20, right: 16, bottom: 26, left: 16 };
  if (item.type === "banner") {
    const pad = Math.min(20, item.w * 0.25) / item.w * 100 + 3;
    return { top: 0, right: pad, bottom: 0, left: pad };
  }
  return { top: 14, right: 14, bottom: 14, left: 14 };
}

export function makeShape(item) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "shape-outline");
  svg.setAttribute("viewBox", "0 0 100 100");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const shape = document.createElementNS(SVG_NS, item.type === "heart" ? "path" : "polygon");
  if (item.type === "heart") shape.setAttribute("d", HEART_PATH);
  else shape.setAttribute("points", shapePoints(item).map(function (point) { return point[0].toFixed(2) + "," + point[1].toFixed(2); }).join(" "));
  shape.setAttribute("fill", item.bg);
  shape.setAttribute("stroke", "var(--outline, #7a7385)");
  shape.setAttribute("stroke-width", "1.25");
  shape.setAttribute("stroke-linejoin", "round");
  shape.setAttribute("vector-effect", "non-scaling-stroke");
  svg.append(shape);
  const box = shapeTextBox(item);
  const text = makeLabel(item.text, "shape-text");
  text.style.inset = box.top + "% " + box.right + "% " + box.bottom + "% " + box.left + "%";
  // The star core is narrow, so its text is a bit smaller.
  if (item.type === "star") text.style.fontSize = "0.82em";
  return [svg, text];
}

export function polygonClipPath(sides) {
  const points = [];
  for (let index = 0; index < sides; index += 1) {
    const angle = (-90 + index * 360 / sides) * Math.PI / 180;
    const x = 50 + 49 * Math.cos(angle);
    const y = 50 + 49 * Math.sin(angle);
    points.push(x.toFixed(2) + "% " + y.toFixed(2) + "%");
  }
  return "polygon(" + points.join(",") + ")";
}
