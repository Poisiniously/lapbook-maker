// Project data model: defaults, element normalization, type migration and ids.
import { pointRanges, templates, FOLDSTRIP_MAX, multiPartCounts, minPartCounts, squareTypes } from "./data.js?v=modules-7";
import { clamp } from "./util.js?v=modules-7";
import { bookletLeafCount } from "./render.js?v=modules-7";

export const MAX_PARTS = 12;

// Deep copy for plain state.project data. Used instead of structuredClone, which older Safari versions lack.
export function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

export const defaults = {
  title: "Mein Lapbook",
  paper: "#fffdf7",
  guides: true,
  elements: [],
  selectedId: null
};

// Old saved pocket4 elements become pocket elements; fan2 becomes flipflap; accordion/leporello/foldsheet become foldstrip.
export function migrateType(type) {
  if (type === "pocket4") return "pocket";
  if (type === "fan2") return "flipflap";
  return ["accordion", "leporello", "foldsheet"].includes(type) ? "foldstrip" : type;
}

// Old accordion, Leporello and Faltblatt elements become one "foldstrip"; the accordion's
// first field moves into the page list.
function upgradeLegacy(source) {
  if (!["accordion", "leporello", "foldsheet"].includes(source.type)) return source;
  const copy = Object.assign({}, source);
  const list = Array.isArray(copy.parts) && copy.parts.length ? copy.parts.map(String) : String(copy.secondary || "").split("|").map(function (value) { return value.trim(); });
  if (copy.type === "accordion") {
    list.unshift(String(copy.text == null ? "" : copy.text));
    copy.text = "Akkordeon";
  }
  copy.parts = list.slice(0, FOLDSTRIP_MAX);
  copy.secondary = copy.parts.join("|");
  copy.dir = copy.type === "accordion" ? "horizontal" : "vertical";
  copy.type = "foldstrip";
  return copy;
}

export function maxPartsFor(type) {
  if (type === "booklet") return 7;
  if (type === "foldstrip") return FOLDSTRIP_MAX;
  return type === "pocket" ? 10 : MAX_PARTS;
}

export function uid() {
  return "el-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

export function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char];
  });
}

export function normalizeElement(source, regenerateId) {
  const item = Object.assign({}, upgradeLegacy(source), { type: migrateType(source.type) });
  const base = templates[item.type];
  const secondary = String(item.secondary == null ? base.secondary : item.secondary).slice(0, 500);
  const legacyParts = secondary.split("|").map(function (value) { return value.trim(); }).slice(0, maxPartsFor(item.type));
  let parts = null;

  if (multiPartCounts[item.type]) {
    const sourceParts = Array.isArray(item.parts) ? item.parts : legacyParts;
    parts = sourceParts.map(function (part) { return String(part).slice(0, 500); }).slice(0, maxPartsFor(item.type));
    if (!parts.length) parts = legacyParts.slice();
  }

  const minParts = minPartCounts[item.type] || 0;
  if (parts && minParts > 0) {
    const fallbackLabel = (item.type === "booklet" || item.type === "foldstrip")
      ? "Seite "
      : item.type === "hexfold"
        ? "Innenseite "
        : "Teil ";
    while (parts.length < minParts) parts.push(fallbackLabel + (parts.length + 1));
  }
  const spine = item.spine === "top" ? "top" : "left";
  const leafTotal = item.type === "booklet" && parts ? bookletLeafCount(parts.length) : 0;
  const page = item.type === "booklet" ? clamp(Math.round(Number(item.page)) || (item.open ? 1 : 0), 0, leafTotal) : 0;

  const centerSidesAuto = item.centerSidesAuto !== false;
  const requestedSides = Math.round(Number(item.centerSides));
  const defaultSides = item.type === "flower" && parts && parts.length ? parts.length : 5;
  const centerSides = centerSidesAuto
    ? clamp(defaultSides, 3, MAX_PARTS)
    : clamp(Number.isFinite(requestedSides) && requestedSides ? requestedSides : defaultSides, 3, MAX_PARTS);
  const isSquare = squareTypes.has(item.type);
  const width = clamp(Number(item.w) || base.w, 45, isSquare ? 500 : 600);
  const height = isSquare ? width : clamp(Number(item.h) || base.h, 40, 500);
  const maxOpenIndex = parts ? parts.length : MAX_PARTS;

  return {
    id: regenerateId ? uid() : (typeof item.id === "string" && item.id ? item.id : uid()),
    type: item.type,
    x: Math.round(clamp(Number(item.x) || 0, 0, 1000 - width)),
    y: Math.round(clamp(Number(item.y) || 0, 0, 700 - height)),
    w: width,
    h: height,
    rotation: clamp(Number(item.rotation) || 0, -360, 360),
    text: String(item.text == null ? base.text : item.text).slice(0, 500),
    secondary: parts ? parts.join("|") : secondary,
    parts: parts,
    centerSides: centerSides,
    centerSidesAuto: centerSidesAuto,
    points: pointRanges[item.type] ? clamp(Math.round(Number(item.points)) || base.points, pointRanges[item.type][0], pointRanges[item.type][1]) : undefined,
    bg: /^#[0-9a-f]{6}$/i.test(item.bg) ? item.bg : base.bg,
    color: /^#[0-9a-f]{6}$/i.test(item.color) ? item.color : base.color,
    open: item.type === "booklet" ? page > 0 : Boolean(item.open),
    spine: item.type === "booklet" ? spine : undefined,
    dir: item.type === "foldstrip" ? (item.dir === "horizontal" ? "horizontal" : "vertical") : undefined,
    page: item.type === "booklet" ? page : undefined,
    openPanels: Array.isArray(item.openPanels)
      ? Array.from(new Set(item.openPanels.filter(function (index) { return Number.isInteger(index) && index >= 0 && index < maxOpenIndex; }))).sort(function (a, b) { return a - b; })
      : []
  };
}

// Open/closed state and booklet page alone are not worth an undo step.
export function historySignature(json) {
  return String(json)
    .replace(/,?"open":(true|false)/g, "")
    .replace(/,?"openPanels":\[[^\]]*\]/g, "")
    .replace(/,?"page":\d+/g, "");
}
