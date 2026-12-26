// Project data model: defaults, element normalization, type migration and ids.
import { t } from "./i18n.js?v=modules-41";
import { pointRanges, templates, FOLDSTRIP_MAX, multiPartCounts, minPartCounts, squareTypes } from "./data.js?v=modules-41";
import { clamp } from "./util.js?v=modules-41";
import { bookletLeafCount, foldFlapTypes } from "./render.js?v=modules-41";

export const MAX_PARTS = 12;

// Deep copy for plain state.project data. Used instead of structuredClone, which older Safari versions lack.
export function cloneData(value) {
  return JSON.parse(JSON.stringify(value));
}

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_COVER_DATA_LEN = 2 * 1024 * 1024;

export function sanitizeImageDataUrl(value) {
  return typeof value === "string" && value.length <= MAX_COVER_DATA_LEN && DATA_IMAGE_RE.test(value) ? value : null;
}

export function normalizeCover(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const mode = source.mode === "image" ? "image" : "draw";
  const imageFit = source.imageFit === "contain" ? "contain" : "cover";
  return {
    mode: mode,
    drawing: sanitizeImageDataUrl(source.drawing),
    image: sanitizeImageDataUrl(source.image),
    imageFit: imageFit
  };
}

export const defaults = {
  title: t("Mein Lapbook"),
  paper: "#fffdf7",
  guides: true,
  cover: { mode: "draw", drawing: null, image: null, imageFit: "cover" },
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
  const rawSecondary = String(copy.secondary || "").trim();
  const list = Array.isArray(copy.parts) && copy.parts.length
    ? copy.parts.map(String)
    : (rawSecondary ? rawSecondary.split("|").map(function (value) { return value.trim(); }) : []);
  if (copy.type === "accordion") {
    const firstPage = String(copy.text == null ? "" : copy.text).trim();
    if (firstPage) list.unshift(firstPage);
    copy.text = t("Akkordeon");
  }
  copy.parts = list.slice(0, FOLDSTRIP_MAX);
  copy.secondary = copy.parts.join("|");
  copy.dir = copy.type === "accordion" ? "horizontal" : "vertical";
  copy.type = "foldstrip";
  return copy;
}

export function maxPartsFor(type) {
  if (type === "booklet") return 8;
  if (type === "foldstrip") return FOLDSTRIP_MAX;
  if (type === "pocket") return 10;
  if (type === "fan1") return 8;
  if (type === "foldcross") return 4;
  if (type === "hexfold") return 4;
  if (type === "foldheart") return 4;
  if (type === "envelope") return 5;
  if (type === "stepbook") return 7;
  if (type === "pullstrip") return 5;
  return MAX_PARTS;
}

export function defaultPartLabel(type, index) {
  const n = index + 1;
  const label = function (text, value) { return t(text, { n: value === undefined ? n : value }); };
  if (type === "flipflap") return label(t("Klappe {n}\nText {n}"));
  if (type === "booklet") return index === 0 ? t("Innenseite Deckel") : label(t("Seite {n}"), index);
  if (type === "foldstrip") return label(t("Seite {n}"));
  if (type === "hexfold") return index === 0 ? t("Innenseite oben") : (index === 1 ? t("Innenseite unten") : label(t("Innenseite unten {n}"), index));
  if (type === "pocket") return label(t("Karte {n}"));
  if (type === "flower") return label(t("Blatt {n}##petal"));
  if (type === "wheel" || type === "fan1") return label(t("Thema {n}"));
  if (type === "foldcross") return label(t("Klappe {n}"));
  if (type === "foldheart") return label(t("Herz {n}"));
  if (type === "stepbook") return label(t("Thema {n}\nText {n}"));
  if (type === "pullstrip") return label(t("Fakt {n}"));
  if (type === "envelope") return index === 4 ? t("Mitte") : label(t("Klappe {n}"));
  return label(t("Teil {n}"));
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
  const migratedType = migrateType(source && source.type);
  const base = Object.prototype.hasOwnProperty.call(templates, migratedType) ? templates[migratedType] : null;
  if (!base) throw new Error(t("Unbekannter Elementtyp: {type}", { type: String(source && source.type) }));
  const item = Object.assign({}, upgradeLegacy(source), { type: migratedType });
  const maxParts = maxPartsFor(item.type);
  const secondary = String(item.secondary == null ? base.secondary : item.secondary).slice(0, 500);
  const legacyParts = secondary.trim() ? secondary.split("|").map(function (value) { return value.trim(); }).slice(0, maxParts) : [];
  let parts = null;

  if (multiPartCounts[item.type]) {
    const sourceParts = Array.isArray(item.parts) ? item.parts : legacyParts;
    parts = sourceParts.map(function (part) { return String(part).slice(0, 500); }).slice(0, maxParts);
    if (!parts.length) parts = legacyParts.slice();
  }

  const minParts = minPartCounts[item.type] || 0;
  if (parts && minParts > 0) {
    while (parts.length < minParts) parts.push(defaultPartLabel(item.type, parts.length));
  }
  const spine = item.spine === "top" ? "top" : "left";
  const leafTotal = item.type === "booklet" && parts ? bookletLeafCount(parts.length) : 0;
  // Step book: "page" counts flipped sheets (cover first). Pull strip: facts pulled out.
  const pageTotal = (item.type === "stepbook" || item.type === "pullstrip") && parts ? parts.length : leafTotal;
  const isPaged = ["booklet", "stepbook", "pullstrip"].includes(item.type);
  const page = isPaged ? clamp(Math.round(Number(item.page)) || (item.open ? 1 : 0), 0, pageTotal) : 0;

  let centerSides;
  let centerSidesAuto;
  if (item.type === "flower") {
    centerSidesAuto = item.centerSidesAuto !== false;
    const requestedSides = Math.round(Number(item.centerSides));
    const defaultSides = parts && parts.length ? parts.length : 5;
    centerSides = centerSidesAuto
      ? clamp(defaultSides, 3, MAX_PARTS)
      : clamp(Number.isFinite(requestedSides) && requestedSides ? requestedSides : defaultSides, 3, MAX_PARTS);
  }

  const dir = item.type === "foldstrip" ? (item.dir === "horizontal" ? "horizontal" : "vertical") : undefined;
  const horizontalStrip = item.type === "foldstrip" && dir === "horizontal";
  const baseW = horizontalStrip ? base.h : base.w;
  const baseH = horizontalStrip ? base.w : base.h;

  const isSquare = squareTypes.has(item.type);
  const width = clamp(Number(item.w) || baseW, 45, isSquare ? 500 : 600);
  const height = isSquare ? width : clamp(Number(item.h) || baseH, 40, 500);
  const maxOpenIndex = parts ? parts.length : MAX_PARTS;

  let spin;
  if (item.type === "wheel") {
    const spinCount = Math.max(2, parts ? parts.length : 4);
    const parsedSpin = Number(item.spin);
    const rawSpin = Number.isFinite(parsedSpin) ? Math.round(parsedSpin) : 0;
    spin = ((rawSpin % spinCount) + spinCount) % spinCount;
  }

  const openPanels = Array.isArray(item.openPanels)
    ? Array.from(new Set(item.openPanels.filter(function (index) { return Number.isInteger(index) && index >= 0 && index < maxOpenIndex; }))).sort(function (a, b) { return a - b; })
    : [];
  // Flap types count as open only when every flap is open; the stage renders from this value.
  let open = Boolean(item.open);
  if (isPaged) open = page > 0;
  else if (foldFlapTypes.has(item.type) && parts) open = openPanels.length >= (item.type === "envelope" ? 4 : parts.length); // the 5th field is the middle

  return {
    id: regenerateId ? uid() : (typeof item.id === "string" && item.id ? item.id : uid()),
    type: item.type,
    x: Math.round(clamp(Number(item.x) || 0, -Math.floor(width) + 1, 999)),
    y: Math.round(clamp(Number(item.y) || 0, -Math.floor(height) + 1, 699)),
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
    open: open,
    spine: item.type === "booklet" ? spine : undefined,
    dir: dir,
    page: isPaged ? page : undefined,
    spin: spin,
    image: item.type === "photo" ? sanitizeImageDataUrl(item.image) : undefined,
    imageFit: item.type === "photo" ? (item.imageFit === "contain" ? "contain" : "cover") : undefined,
    openPanels: openPanels
  };
}

// Open/closed state, booklet page, and wheel spin alone are not worth an undo step.
export function historySignature(json) {
  return String(json)
    .replace(/,?"open":(true|false)/g, "")
    .replace(/,?"openPanels":\[[^\]]*\]/g, "")
    .replace(/,?"page":\d+/g, "")
    .replace(/,?"spin":\d+/g, "");
}

// True when an element has no overlap at all with the 1000 x 700 lapbook area.
export function isOutsideStage(item) {
  return item.x + item.w <= 0 || item.x >= 1000 || item.y + item.h <= 0 || item.y >= 700;
}
