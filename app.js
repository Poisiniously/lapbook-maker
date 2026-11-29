(() => {
  "use strict";

  const STORAGE_KEY = "lapbook-maker-project-v1";
  const stage = document.getElementById("lapbook-stage");
  const stageElements = document.getElementById("stage-elements");
  const stageEmpty = document.getElementById("stage-empty");
  const inspector = document.getElementById("inspector-content");
  const projectTitle = document.getElementById("project-title");
  const saveState = document.getElementById("save-state");
  const elementCount = document.getElementById("element-count");
  const selectionLabel = document.getElementById("selection-label");
  const scaler = document.getElementById("canvas-scaler");
  const zoomLabel = document.getElementById("zoom-label");
  const paperColor = document.getElementById("paper-color");
  const toast = document.getElementById("toast");

  const MAX_PARTS = 12;

  // Star spikes / polygon corners per type: [min, max].
  const pointRanges = { star: [4, 12], hexagon: [3, 12] };

  // Deep copy for plain project data. Used instead of structuredClone, which older Safari versions lack.
  function cloneData(value) {
    return JSON.parse(JSON.stringify(value));
  }

  const defaults = {
    title: "Mein Lapbook",
    paper: "#fffdf7",
    guides: true,
    elements: [],
    selectedId: null
  };

  const templates = {
    flap: { type: "flap", w: 190, h: 150, text: "Hier öffnen", secondary: "Deine geheime Info steht hier.", bg: "#e7dafa", color: "#63517e" },
    foldstrip: { type: "foldstrip", w: 200, h: 320, text: "Faltbuch", secondary: "Seite 1|Seite 2|Seite 3|Seite 4", bg: "#e5dafa", color: "#5f4b87", dir: "vertical" },
    booklet: { type: "booklet", w: 155, h: 180, text: "Mini-Buch", secondary: "Innenseite des Deckels|Seite 1|Seite 2|Seite 3", bg: "#d9cdf2", color: "#5f4b87" },
    pocket: { type: "pocket", w: 190, h: 150, text: "Wissens-Tasche", secondary: "Karte 1", bg: "#e6dafa", color: "#62517f" },
    wheel: { type: "wheel", w: 200, h: 200, text: "Drehen", secondary: "Thema 1|Thema 2|Thema 3|Thema 4", bg: "#e7dcf8", color: "#7055a4" },
    note: { type: "note", w: 180, h: 120, text: "Schreibe hier deine Notiz.", secondary: "", bg: "#fff3cf", color: "#725a32" },
    circle: { type: "circle", w: 125, h: 125, text: "Kreis", secondary: "", bg: "#e9defa", color: "#594b72" },
    triangle: { type: "triangle", w: 145, h: 130, text: "Dreieck", secondary: "", bg: "#f5d9e5", color: "#87566f" },
    star: { type: "star", w: 140, h: 140, text: "Stern", secondary: "", bg: "#ffe7ae", color: "#8c6d35", points: 5 },
    hexagon: { type: "hexagon", w: 160, h: 125, text: "Vieleck", secondary: "", bg: "#d5e9df", color: "#4f7560", points: 6 },
    heart: { type: "heart", w: 140, h: 125, text: "Herz", secondary: "", bg: "#f8d3df", color: "#8a4d68" },
    roundrect: { type: "roundrect", w: 190, h: 115, text: "Rechteck", secondary: "", bg: "#d9e7f7", color: "#4d6485" },
    banner: { type: "banner", w: 270, h: 75, text: "Mein Thema", secondary: "", bg: "#f3cddd", color: "#87536e" },
    flower: { type: "flower", w: 220, h: 220, text: "Blütenmitte", secondary: "Blatt 1|Blatt 2|Blatt 3|Blatt 4|Blatt 5", bg: "#f4d7e5", color: "#80516b" },
    fan1: { type: "fan1", w: 250, h: 200, text: "Fächer", secondary: "Thema 1|Thema 2|Thema 3|Thema 4", bg: "#e8def8", color: "#62517f" },
    fan2: { type: "fan2", w: 250, h: 210, text: "Fächer 2", secondary: "Teil 1|Teil 2|Teil 3|Teil 4", bg: "#e8def8", color: "#62517f" },
    foldcross: { type: "foldcross", w: 230, h: 230, text: "Mitte", secondary: "Oben|Rechts|Unten|Links", bg: "#e7dafa", color: "#63517e" },
    hexfold: { type: "hexfold", w: 200, h: 350, text: "Sechseck", secondary: "Innenseite", bg: "#d8e9df", color: "#4f7560" },
    flipflap: { type: "flipflap", w: 275, h: 215, text: "Flip-Flap", secondary: "Klappe 1\nText 1|Klappe 2\nText 2|Klappe 3\nText 3|Klappe 4\nText 4|Klappe 5\nText 5", bg: "#e7dafa", color: "#63517e" },
    foldheart: { type: "foldheart", w: 235, h: 220, text: "Faltherz", secondary: "Herz 1|Herz 2|Herz 3|Herz 4", bg: "#f4d7e5", color: "#80516b" }
  };

  // Vibrant spawn colors; text stays dark ink so it reads on every one of them.
  const vibrantColors = [
    "#ff6b6b", "#ff9f43", "#feca57", "#9be15d", "#2ed573",
    "#1dd1a1", "#00d2d3", "#48dbfb", "#54a0ff", "#5f7cff",
    "#8c7ae6", "#c56cf0", "#f368e0", "#ff6b9d", "#ff5e57",
    "#ffa502", "#badc58", "#00cec9", "#74b9ff", "#fd79a8"
  ];
  const INK_COLOR = "#2b2540";

  const FOLDSTRIP_MAX = 10;

  const catalogTypes = new Set([
    "wheel", "flower", "pocket", "fan1", "fan2", "foldstrip", "foldcross",
    "hexfold", "flipflap", "foldheart"
  ]);
  const multiPartCounts = {
    foldstrip: 4, wheel: 4, flower: 5, pocket: 1,
    fan1: 4, fan2: 4, foldcross: 4,
    hexfold: 2, flipflap: 5, foldheart: 4, booklet: 4
  };
  const minPartCounts = { flower: 3, wheel: 2, pocket: 1, fan1: 2, fan2: 2, foldstrip: 2, foldcross: 2, flipflap: 2, foldheart: 2, booklet: 2 };

  // Raw text of the last save or load in this tab; used to detect changes from other tabs.
  let lastStored = null;

  let project = loadProject();
  let pocketView = null; // { id, index, returnFocus } while the card popup is open
  let zoom = 1;
  let drag = null;
  let toastTimer = null;

  // Old saved pocket4 elements become pocket elements; their cards are kept as parts.
  function migrateType(type) {
    if (type === "pocket4") return "pocket";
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

  function maxPartsFor(type) {
    if (type === "booklet") return 7;
    if (type === "foldstrip") return FOLDSTRIP_MAX;
    return type === "pocket" ? 10 : MAX_PARTS;
  }

  // Leaves that can turn: the cover plus one leaf per two inside pages after the cover inside.
  function bookletLeafCount(partCount) {
    return 1 + Math.ceil((partCount - 1) / 2);
  }

  function uid() {
    return "el-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char];
    });
  }

  function normalizeElement(source, regenerateId) {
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

    if ((item.type === "booklet" || item.type === "foldstrip") && parts) {
      while (parts.length < 2) parts.push("Seite " + (parts.length + 1));
    }
    const spine = item.spine === "top" ? "top" : "left";
    const leafTotal = item.type === "booklet" && parts ? bookletLeafCount(parts.length) : 0;
    const page = item.type === "booklet" ? clamp(Math.round(Number(item.page)) || (item.open ? 1 : 0), 0, leafTotal) : 0;

    const centerSidesAuto = item.centerSidesAuto !== false;
    const requestedSides = Number(item.centerSides);
    const defaultSides = item.type === "flower" && parts && parts.length ? parts.length : 5;
    const centerSides = centerSidesAuto
      ? clamp(defaultSides, 3, MAX_PARTS)
      : clamp(Number.isFinite(requestedSides) && requestedSides ? requestedSides : defaultSides, 3, MAX_PARTS);
    const width = clamp(Number(item.w) || base.w, 45, 600);
    const height = clamp(Number(item.h) || base.h, 40, 500);

    return {
      id: regenerateId ? uid() : (typeof item.id === "string" && item.id ? item.id : uid()),
      type: item.type,
      x: clamp(Number(item.x) || 0, 0, 1000 - width),
      y: clamp(Number(item.y) || 0, 0, 700 - height),
      w: width,
      h: height,
      rotation: clamp(Number(item.rotation) || 0, -360, 360),
      text: String(item.text == null ? base.text : item.text).slice(0, 500),
      secondary: secondary,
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
        ? item.openPanels.filter(function (index) { return Number.isInteger(index) && index >= 0 && index < MAX_PARTS; })
        : []
    };
  }

  function readStored() {
    try { return localStorage.getItem(STORAGE_KEY); } catch (error) { return null; }
  }

  function loadProject() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      lastStored = stored;
      if (!stored) return cloneData(defaults);
      const parsed = JSON.parse(stored);
      if (!parsed || !Array.isArray(parsed.elements)) return cloneData(defaults);

      const usedIds = new Set();
      const elements = parsed.elements
        .filter(function (item) { return item && Object.hasOwn(templates, migrateType(item.type)) && typeof item.id === "string" && item.id; })
        .map(function (item) {
          const normalized = normalizeElement(item, false);
          if (usedIds.has(normalized.id)) normalized.id = uid();
          usedIds.add(normalized.id);
          return normalized;
        });

      return {
        title: String(parsed.title || defaults.title).slice(0, 60),
        paper: /^#[0-9a-f]{6}$/i.test(parsed.paper) ? parsed.paper : defaults.paper,
        guides: parsed.guides !== false,
        elements: elements,
        selectedId: null
      };
    } catch (error) {
      console.warn("Could not load saved lapbook:", error);
      return cloneData(defaults);
    }
  }

  // Undo/redo: snapshots of the project, taken whenever it is saved.
  const MAX_ELEMENTS = 500;
  const history = { undo: [], redo: [], last: null, lastTime: 0, restoring: false };

  function projectSnapshot() {
    return JSON.stringify({ title: project.title, paper: project.paper, guides: project.guides !== false, elements: project.elements });
  }

  // Open/closed state alone is not worth an undo step.
  function historySignature(json) {
    return json.replace(/"open":(true|false),?/g, "").replace(/"openPanels":\[[^\]]*\],?/g, "");
  }

  function trackHistory(state, forceStep) {
    if (history.restoring) return;
    if (history.last === null) { history.last = state; return; }
    if (historySignature(state) === historySignature(history.last)) { history.last = state; return; }
    const now = Date.now();
    // Changes in quick succession (typing, sliders) share one undo step.
    if (forceStep || now - history.lastTime > 700 || history.undo.length === 0) {
      history.undo.push(history.last);
      if (history.undo.length > 60) history.undo.shift();
    }
    history.lastTime = now;
    history.redo.length = 0;
    history.last = state;
  }

  function updateHistoryButtons() {
    const undoButton = document.getElementById("undo");
    const redoButton = document.getElementById("redo");
    if (undoButton) undoButton.disabled = history.undo.length === 0;
    if (redoButton) redoButton.disabled = history.redo.length === 0;
  }

  function stepHistory(from, to, emptyMessage) {
    if (!from.length) { showToast(emptyMessage); return; }
    const target = from.pop();
    to.push(history.last);
    const parsed = JSON.parse(target);
    const selectedId = project.selectedId;
    project = loadFromImport({ title: parsed.title, paper: parsed.paper, guides: parsed.guides, elements: parsed.elements });
    // Keep ids stable so the selection survives.
    project.elements.forEach(function (item, index) { item.id = parsed.elements[index].id; });
    project.selectedId = project.elements.some(function (item) { return item.id === selectedId; }) ? selectedId : null;
    projectTitle.value = project.title;
    history.last = target;
    history.lastTime = 0;
    history.restoring = true;
    renderStage();
    renderInspector();
    persist();
    history.restoring = false;
  }

  function undo() { stepHistory(history.undo, history.redo, "Nichts zum Rückgängigmachen"); }
  function redo() { stepHistory(history.redo, history.undo, "Nichts zum Wiederholen"); }

  // forceStep = true: this change is its own undo step (add, delete, drag, ...).
  function persist(forceStep) {
    const state = projectSnapshot();
    trackHistory(state, forceStep === true);
    updateHistoryButtons();
    // Another tab saved in the meantime: keep the work in memory and ask instead of overwriting.
    const current = readStored();
    if (current !== lastStored) {
      saveState.innerHTML = '<span class="save-dot" style="background:#d59c52"></span> Nicht gespeichert';
      showSyncBanner();
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, state);
      lastStored = state;
      saveState.innerHTML = '<span class="save-dot"></span> Lokal gespeichert';
    } catch (error) {
      saveState.innerHTML = '<span class="save-dot" style="background:#d59c52"></span> Speicher voll';
      console.warn("Could not save lapbook:", error);
      showToast("Speichern nicht möglich – exportiere dein Lapbook als Datei.");
    }
  }

  const syncBanner = document.getElementById("sync-banner");

  function showSyncBanner() {
    if (syncBanner) syncBanner.hidden = false;
  }

  if (syncBanner) {
    document.getElementById("sync-reload").addEventListener("click", function () {
      // Load the other tab's version from storage.
      location.reload();
    });
    document.getElementById("sync-overwrite").addEventListener("click", function () {
      // Accept the other tab's version as the base and save this tab's work on top of it.
      lastStored = readStored();
      syncBanner.hidden = true;
      persist();
    });
  }

  // Changes from other tabs arrive as storage events; show the banner right away.
  window.addEventListener("storage", function (event) {
    if (event.key !== STORAGE_KEY || event.newValue === lastStored) return;
    showSyncBanner();
  });

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("visible"); }, 2300);
  }

  function getSelected() {
    return project.elements.find(function (item) { return item.id === project.selectedId; }) || null;
  }

  function selectElement(id) {
    project.selectedId = id;
    stageElements.querySelectorAll(".element").forEach(function (node) {
      node.classList.toggle("selected", node.dataset.id === id);
    });
    const selected = getSelected();
    selectionLabel.textContent = selected ? (templates[selected.type] ? typeName(selected.type) : "Element") : "Nichts ausgewählt";
    renderInspector();
  }

  function typeName(type) {
    const names = {
      flap: "Klappe", foldstrip: "Faltbuch", booklet: "Mini-Buch", pocket: "Tasche",
      wheel: "Drehscheibe", note: "Notizkarte", circle: "Kreis",
      triangle: "Dreieck", star: "Stern", hexagon: "Vieleck", banner: "Banner", heart: "Herz", roundrect: "Rechteck",
      flower: "Blume", fan1: "Fächer 1", fan2: "Fächer 2",
      foldcross: "Faltkreuz", hexfold: "Falt-Sechseck",
      flipflap: "Flip-Flap", foldheart: "Faltherz"
    };
    return names[type] || "Element";
  }

  // Cut-paper shapes are drawn as SVG so the outline keeps the same width at every size.
  const SVG_NS = "http://www.w3.org/2000/svg";
  const outlineShapes = new Set(["triangle", "star", "hexagon", "banner", "heart"]);
  const HEART_PATH = "M50 94 C8 62 0 36 11 19 C22 3 44 8 50 27 C56 8 78 3 89 19 C100 36 92 62 50 94 Z";

  // Mixes a color with white (amount 0..1).
  function tintColor(hex, amount) {
    return "#" + [1, 3, 5].map(function (offset) {
      const value = parseInt(hex.slice(offset, offset + 2), 16);
      return Math.round(value + (255 - value) * amount).toString(16).padStart(2, "0");
    }).join("");
  }

  function shadeColor(hex, amount) {
    return "#" + [1, 3, 5].map(function (offset) {
      return Math.round(parseInt(hex.slice(offset, offset + 2), 16) * (1 - amount)).toString(16).padStart(2, "0");
    }).join("");
  }

  // Scale a point list so it fills the whole 0-100 box.
  function fitPoints(points) {
    const xs = points.map(function (point) { return point[0]; });
    const ys = points.map(function (point) { return point[1]; });
    const minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs);
    const minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    return points.map(function (point) {
      return [(point[0] - minX) / (maxX - minX) * 100, (point[1] - minY) / (maxY - minY) * 100];
    });
  }

  function shapePoints(item) {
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
  function shapeTextBox(item) {
    if (item.type === "triangle" || (item.type === "hexagon" && Number(item.points) === 3)) return { top: 40, right: 22, bottom: 6, left: 22 };
    if (item.type === "star") return { top: 32, right: 28, bottom: 26, left: 28 };
    if (item.type === "heart") return { top: 20, right: 16, bottom: 26, left: 16 };
    if (item.type === "banner") {
      const pad = Math.min(20, item.w * 0.25) / item.w * 100 + 3;
      return { top: 0, right: pad, bottom: 0, left: pad };
    }
    return { top: 14, right: 14, bottom: 14, left: 14 };
  }

  function makeShape(item) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "shape-outline");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS(SVG_NS, item.type === "heart" ? "path" : "polygon");
    if (item.type === "heart") shape.setAttribute("d", HEART_PATH);
    else shape.setAttribute("points", shapePoints(item).map(function (point) { return point[0].toFixed(2) + "," + point[1].toFixed(2); }).join(" "));
    shape.setAttribute("fill", item.bg);
    shape.setAttribute("stroke", "#7a7385");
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

  function makeLabel(text, className) {
    const label = document.createElement("div");
    label.className = className || "element-label";
    label.textContent = text;
    return label;
  }

  const foldFlapTypes = new Set(["flower", "foldcross", "foldheart"]);

  function syncToggleButton(node, item) {
    const button = node && node.querySelector(".fold-toggle");
    if (!button) return;
    button.textContent = item.open ? "↶" : "↗";
    button.title = item.open ? "Zuklappen" : "Aufklappen";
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

  function getPanelTexts(item, fallbackCount) {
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

  function syncParts(item) {
    if (!Array.isArray(item.parts) || !item.parts.length) item.parts = getDefaultParts(item);
    item.parts = item.parts.slice(0, 12).map(function (part) { return String(part).slice(0, 500); });
    item.secondary = item.parts.join("|");
  }

  function polygonClipPath(sides) {
    const points = [];
    for (let index = 0; index < sides; index += 1) {
      const angle = (-90 + index * 360 / sides) * Math.PI / 180;
      const x = 50 + 49 * Math.cos(angle);
      const y = 50 + 49 * Math.sin(angle);
      points.push(x.toFixed(2) + "% " + y.toFixed(2) + "%");
    }
    return "polygon(" + points.join(",") + ")";
  }

  function renderPartFields(item) {
    const maxParts = maxPartsFor(item.type);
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
      const label = partName + " " + (index + 1);
      html += '<div class="part-field-row"><label class="field"><span class="field-label">' + label + '</span><textarea data-part-index="' + index + '" aria-label="' + label + '" maxlength="500" rows="2">' + escapeHtml(part) + '</textarea></label>';
      html += '<button type="button" class="part-remove" data-part-remove="' + index + '" aria-label="' + label + ' entfernen" title="Teil entfernen"' + (parts.length <= (minPartCounts[item.type] || 1) ? ' disabled' : '') + '>−</button></div>';
    });
    html += '<button type="button" class="part-add" data-part-add' + (parts.length >= maxParts ? ' disabled' : '') + '>＋ Teil hinzufügen</button>';
    html += '<p class="field-help">Jeder Teil hat ein eigenes Textfeld. Du kannst bis zu ' + maxParts + ' Teile verwenden.</p>';
    if (item.type === "booklet") html += '<p class="field-help">Seite 1 ist die Innenseite des Deckels (links beim Öffnen), Seite 2 liegt rechts daneben usw.</p>';
    if (item.type === "flipflap") html += '<p class="field-help">Erste Zeile = Vorderseite der Klappe. Weitere Zeilen = Text, der unter der Klappe steht.</p>';
    html += '</div>';
    return html;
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

  // Real mini book: leaf 0 is the cover, every later leaf carries two inside pages.
  function renderBooklet(item, node) {
    const parts = getPanelTexts(item, 2);
    const total = bookletLeafCount(parts.length);
    const page = clamp(item.page || 0, 0, total);
    node.classList.add("spine-" + (item.spine === "top" ? "top" : "left"));
    node.dataset.page = String(page);
    const base = makeLabel("", "booklet-page booklet-base");
    base.style.backgroundColor = shadeColor(item.bg, 0.05);
    base.dataset.tap = "next";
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
    node.append(glue, makeToggle(item, page > 0 ? "Zurückblättern" : "Buch öffnen"));
  }

  function renderCatalogElement(item, node) {
    const layout = document.createElement("div");
    layout.className = "catalog-layout " + item.type + "-layout" + (item.open ? " is-open" : "");
    const fallbackCount = multiPartCounts[item.type] || 2;
    const labels = getPanelTexts(item, fallbackCount);
    const count = labels.length;
    // For flap templates "open" means every flap is open (drives the toggle-all button).
    if (foldFlapTypes.has(item.type)) item.open = (item.openPanels || []).length >= count;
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
        return wheelColors[index % wheelColors.length] + " " + start + "deg " + end + "deg";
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
      // Static top disc with a 90° window: the rotating disc shows through it.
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
      // Title sits on the static top disc, opposite the window.
      const title = document.createElement("div");
      title.className = "wheel-title";
      title.textContent = item.text;
      title.style.color = item.color;
      layout.append(disc, front, title, pin, makeToggle(item, "Drehscheibe um 90 Grad drehen"));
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
      const front = makeLabel(item.text, "pocket-front");
      front.style.backgroundColor = item.bg;
      front.style.color = item.color;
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
        const blade = makeTemplatePanel(item, index, "fan1-blade fan1-blade-" + index, label);
        const baseAngle = count === 1 ? 0 : -27 + index * 54 / (count - 1);
        // Spread angle for the open fan; a clicked blade nudges a bit further out.
        blade.style.setProperty("--fan-angle", baseAngle + "deg");
        blade.style.setProperty("--fan-nudge", (index < count / 2 ? -6 : 6) + "deg");
        blade.style.setProperty("--i", String(index));
        blade.style.zIndex = String(index + 2);
        layout.append(blade);
      });
      const pivot = document.createElement("span");
      pivot.className = "fan-pivot";
      layout.append(pivot, makeToggle(item, "Fächer auffächern"));
      addConstructionGuide(layout, "guide-cut fan-cut");
      addConstructionGuide(layout, "guide-fold fan-pivot-line");
    } else if (item.type === "fan2") {
      const glue = document.createElement("span");
      glue.className = "fan2-glue";
      glue.textContent = "Kleben";
      layout.append(glue);
      labels.forEach(function (label, index) {
        const strip = makeTemplatePanel(item, index, "fan2-strip fan2-strip-" + index, label);
        strip.style.top = (index * (100 / count)) + "%";
        strip.style.height = (100 / count) + "%";
        strip.style.width = (83 * (1 - index * 0.42 / count)) + "%";
        strip.style.zIndex = String(index + 1);
        if ((item.openPanels || []).includes(index)) strip.classList.add("is-expanded");
        layout.append(strip);
      });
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
      lower.style.backgroundColor = item.bg;
      lower.style.color = item.color;
      labels.forEach(function (label, index) {
        const part = document.createElement("span");
        part.className = "hexfold-inner-panel";
        part.textContent = label;
        part.style.flex = "1 1 " + (100 / count) + "%";
        lower.append(part);
      });
      // The top hexagon folds down onto the lower one: its inside faces up when open,
      // its outside (the title) faces up when closed.
      const upper = document.createElement("div");
      upper.className = "hexfold-upper";
      upper.dataset.tap = "toggle";
      [["hex-face-front", labels[0] || "Innenseite"], ["hex-face-back", item.text]].forEach(function (entry) {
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
      const backing = document.createElement("div");
      backing.className = "flipflap-backing";
      backing.textContent = item.text;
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
        face.style.borderColor = item.color;
        const back = document.createElement("span");
        back.className = "flip-back";
        back.style.backgroundColor = item.bg;
        back.style.borderColor = item.color;
        panel.replaceChildren(face, back);
        panel.style.backgroundColor = "transparent";
        panel.style.borderColor = "transparent";
        panel.style.top = top;
        panel.style.height = height;
        layout.append(panel);
      });
      backing.style.backgroundColor = item.bg;
      backing.style.color = item.color;
      layout.append(backing);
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
        baseFill.textContent = lines.slice(1).join("\n");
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

  function renderElement(item) {
    const node = document.createElement("div");
    node.className = "element type-" + item.type + (item.open ? " is-open" : "");
    node.dataset.id = item.id;
    node.style.left = (item.x / 10) + "%";
    node.style.top = (item.y / 7) + "%";
    node.style.width = (item.w / 10) + "%";
    // Flowers are always square: the height follows the width, also for older saved flowers.
    node.style.height = ((item.type === "flower" ? item.w : item.h) / 7) + "%";
    node.style.transform = item.type === "wheel" ? "rotate(0deg)" : "rotate(" + item.rotation + "deg)";
    node.style.zIndex = String(3 + project.elements.indexOf(item));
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
    if (!catalogTypes.has(item.type) && !outlineShapes.has(item.type) && item.type !== "flap" && item.type !== "booklet") {
      node.style.backgroundColor = item.bg;
    }
    // Hover hint on everything that reacts to a click.
    node.querySelectorAll("[data-tap], [data-action='panel-toggle']").forEach(function (target) {
      if (!target.title) target.title = item.type === "booklet" ? (target.dataset.tap === "prev" ? "Klicken zum Zurückblättern" : "Klicken zum Umblättern") : item.type === "pocket" ? "Klicken, um die Karten anzusehen" : "Klicken zum Auf- und Zuklappen";
    });
    if (project.selectedId === item.id) node.classList.add("selected");
    return node;
  }

  // Restarts a one-shot CSS animation class; it removes itself when the animation ends.
  function replayClass(node, className) {
    if (!node) return;
    node.classList.remove(className);
    void node.offsetWidth;
    node.classList.add(className);
    node.addEventListener("animationend", function done() {
      node.classList.remove(className);
      node.removeEventListener("animationend", done);
    });
  }

  function renderStage() {
    stageElements.replaceChildren();
    project.elements.forEach(function (item) {
      stageElements.append(renderElement(item));
    });
    stageEmpty.hidden = project.elements.length > 0;
    elementCount.textContent = String(project.elements.length);
    stage.style.backgroundColor = project.paper;
    stage.classList.toggle("guides-off", project.guides === false);
    const guideButton = document.getElementById("toggle-guides");
    if (guideButton) {
      guideButton.textContent = project.guides === false ? "Linien: Aus" : "Linien: An";
      guideButton.setAttribute("aria-pressed", String(project.guides !== false));
    }
    paperColor.value = project.paper;
    selectionLabel.textContent = getSelected() ? typeName(getSelected().type) : "Nichts ausgewählt";
  }

  function fieldMarkup(label, id, value, options) {
    options = options || {};
    const kind = options.kind || "text";
    const maxLength = options.maxLength || 100;
    if (kind === "textarea") {
      return '<label class="field"><span class="field-label">' + label + '</span><textarea id="' + id + '" maxlength="' + maxLength + '">' + escapeHtml(value) + '</textarea></label>';
    }
    const bounds = ["range", "number"].includes(kind)
      ? ' min="' + options.min + '" max="' + options.max + '" step="' + (options.step || 1) + '"'
      : '';
    const valueDisplay = kind === "range"
      ? '<output class="field-value" id="' + id + '-value">' + escapeHtml(value) + '</output>'
      : '';
    return '<label class="field"><span class="field-label">' + label + valueDisplay + '</span><input id="' + id + '" type="' + kind + '" value="' + escapeHtml(value) + '"' + bounds + '></label>';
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

  // Short craft guides shown in the info popup: what it is, how to build it, a tip.
  const templateInfo = {
    flap: {
      what: "Eine Klappe versteckt Text oder Bilder unter einem Deckblatt, das sich nach oben aufklappen lässt.",
      steps: ["Rechteck ausschneiden, an der oberen Kante einen Klebestreifen von ca. 1 cm lassen.", "Den Streifen falten und nur diesen Streifen aufkleben, nicht die ganze Klappe.", "Unter der Klappe den Text oder das Bild aufschreiben oder aufkleben."],
      tip: "Beschrifte die Vorderseite mit einer Frage und verstecke die Antwort darunter."
    },
    foldstrip: {
      what: "Das Faltbuch ist ein Papierstreifen, der im Zickzack gefaltet wird (Leporello, Akkordeon). Er lässt sich nach unten oder zur Seite aufziehen und zeigt alle Seiten nebeneinander.",
      steps: ["Einen langen Papierstreifen in gleich große Seiten einteilen.", "Die Seiten abwechselnd nach vorne und nach hinten falten (Zickzack).", "Die erste Seite auf das Lapbook kleben, die anderen bleiben frei beweglich."],
      tip: "Mit Falzbein oder Lineal falzen. Senkrecht eignet sich für Zeitleisten, waagerecht für Vergleiche."
    },
    booklet: {
      what: "Das Mini-Buch ist ein kleines Heft: Der Deckel und jedes Blatt lassen sich umblättern, sodass links und rechts je eine Seite sichtbar ist.",
      steps: ["Mehrere Blätter in der Mitte falten und ineinanderlegen (ein Blatt = 4 Seiten), die Falz ist der Buchrücken.", "Entlang der gestrichelten Linie den Rücken des Hefts nur an der Rückseite mit Kleber auf das Lapbook kleben.", "Auf den Deckel den Titel schreiben, innen jede Seite beschriften."],
      tip: "Klebe das Buch mit dem Rücken nach oben, dann blätterst du wie bei einem Notizblock."
    },
    pocket: {
      what: "Die Tasche nimmt Kärtchen auf, die man herausziehen und wieder zurückstecken kann.",
      steps: ["Rechteck ausschneiden und das untere Drittel nach oben falten.", "Die Seitenränder (Klebelaschen) mit Kleber fixieren, oben bleibt die Tasche offen.", "Kärtchen in passender Größe ausschneiden und beschriften."],
      tip: "Tippe auf die Tasche, um die Karten im Popup einzeln anzusehen."
    },
    wheel: {
      what: "Die Drehscheibe zeigt durch ein Fenster immer nur einen Abschnitt, den man durch Drehen wechselt.",
      steps: ["Zwei gleich große Kreise ausschneiden.", "Den oberen Kreis mit einem Fenster in Segmentgröße versehen (ein Viertel bei 4 Teilen).", "Beide in der Mitte mit einer Musterbeutelklammer verbinden und den unteren Kreis in Segmente einteilen."],
      tip: "Die Beschriftung steht im unteren Kreis jeweils in der Mitte jedes Segments."
    },
    flower: {
      what: "Die Blume hat ein Mittelteil und Blütenblätter, die über der Mitte zusammengeklappt werden.",
      steps: ["Mittelteil und Blütenblätter in einem Stück ausschneiden.", "Jedes Blatt entlang der Kante zum Mittelteil falten.", "Das Mittelteil aufkleben, die Blätter bleiben frei und werden nach innen geklappt."],
      tip: "Mit dem Pfeil unten rechts klappst du alle Blätter nacheinander auf."
    },
    fan1: {
      what: "Der Fächer besteht aus mehreren Streifen, die an einem Ende drehbar befestigt sind.",
      steps: ["Gleich lange Streifen mit abgerundeten Enden ausschneiden.", "Am unteren Ende ein Loch stanzen und alle Streifen mit einer Musterbeutelklammer verbinden.", "Jeden Streifen beschriften und auffächern."],
      tip: "Klammer nicht zu fest anziehen, sonst lassen sich die Streifen schlecht drehen."
    },
    fan2: {
      what: "Beim Treppenfächer liegen die Streifen versetzt übereinander, jeder zeigt einen eigenen Text.",
      steps: ["Streifen in abgestuften Längen schneiden.", "Die Streifen mit einem gemeinsamen Klebestreifen links übereinanderkleben.", "Jeden Streifen am Ende beschriften."],
      tip: "Der kürzeste Streifen kommt nach unten, so sind alle Beschriftungen sichtbar."
    },
    foldcross: {
      what: "Das Faltkreuz hat vier Klappen, die über der Mitte zusammentreffen und wie ein Briefumschlag schließen.",
      steps: ["Ein Quadrat ausschneiden und in neun gleiche Felder einteilen.", "Die vier Eckfelder wegschneiden, sodass ein Kreuz entsteht.", "Die Arme zur Mitte falten und die Mitte aufkleben."],
      tip: "Innen steht der Text, außen kann ein Titel auf die Klappen."
    },
    hexfold: {
      what: "Das Falt-Sechseck besteht aus zwei Hälften, die sich wie ein Buch öffnen und eine verborgene Fläche zeigen.",
      steps: ["Zwei gleiche Sechsecke ausschneiden.", "Das obere Sechseck an einer Kante mit dem unteren verkleben.", "Innen beschriften, außen den Titel notieren."],
      tip: "Ein Sechseck lässt sich leichter zeichnen, wenn du einen Kreis in sechs Teile teilst."
    },
    flipflap: {
      what: "Beim Flip-Flap hat jede Karte zwei Seiten und lässt sich umklappen, um die Rückseite zu zeigen.",
      steps: ["Karten gleich groß ausschneiden.", "Jede Karte an der Außenkante mit einer Klebelasche am Lapbook befestigen.", "Vorderseite und Rückseite beschriften."],
      tip: "Klappe die Karten nacheinander um, um Frage und Antwort zu trennen."
    },
    foldheart: {
      what: "Das Faltherz hat zwei Klappen, die sich in der Mitte treffen und ein Herz bilden.",
      steps: ["Ein Herz ausschneiden und mittig falten.", "Die beiden Hälften wie Türen öffnen und schließen.", "Innen schreiben, außen gestalten."],
      tip: "Zuerst eine halbe Herzform auf gefaltetes Papier zeichnen, dann ist es symmetrisch."
    },
    note: { what: "Eine Notizkarte für kurze Texte.", steps: ["Karte ausschneiden.", "Beschriften.", "Aufkleben."], tip: "Stichworte statt ganzer Sätze passen besser auf kleine Karten." },
    circle: { what: "Ein Kreis als Schmuck oder Textfeld.", steps: ["Mit einem Zirkel oder einer Schablone aufzeichnen.", "Ausschneiden.", "Aufkleben."], tip: "Ein Glas als Schablone funktioniert gut." },
    triangle: { what: "Ein Dreieck als Schmuck oder Textfeld.", steps: ["Mit dem Geodreieck aufzeichnen.", "Ausschneiden.", "Aufkleben."], tip: "Gleichseitige Dreiecke wirken besonders ordentlich." },
    star: { what: "Ein Stern mit 4 bis 12 Zacken als Schmuck oder Textfeld.", steps: ["Zackenzahl wählen und eine Schablone aufzeichnen.", "Ausschneiden.", "Aufkleben."], tip: "Falte das Papier vor dem Schneiden, so wird der Stern gleichmäßig." },
    hexagon: { what: "Ein Vieleck mit 3 bis 12 Ecken als Schmuck oder Textfeld (Standard: Sechseck).", steps: ["Einen Kreis in gleich große Teile teilen und die Punkte verbinden.", "Ausschneiden.", "Aufkleben."], tip: "Sechsecke lassen sich lückenlos aneinanderlegen." },
    heart: { what: "Ein Herz als Schmuck oder Textfeld.", steps: ["Eine Herzhälfte auf gefaltetes Papier zeichnen.", "Ausschneiden und aufklappen.", "Beschriften und aufkleben."], tip: "Durch das Falten wird das Herz auf beiden Seiten gleich." },
    roundrect: { what: "Ein Rechteck mit runden Ecken für Karten und Textfelder.", steps: ["Rechteck zeichnen und ausschneiden.", "Die Ecken mit der Schere abrunden, eine Münze dient als Schablone.", "Beschriften und aufkleben."], tip: "Runde Ecken sind beim Anfassen angenehmer als spitze." },
    banner: { what: "Ein Banner für Titel und Überschriften.", steps: ["Streifen ausschneiden.", "Die Enden dreieckig einschneiden.", "Titel aufschreiben und aufkleben."], tip: "Große Schrift und kurze Titel wirken am besten." }
  };

  const infoModal = document.getElementById("info-modal");
  const infoBody = document.getElementById("info-modal-body");
  const infoTitle = document.getElementById("info-modal-title");
  let infoReturnFocus = null;

  function openInfo(type) {
    const info = templateInfo[type];
    if (!info) return;
    infoTitle.textContent = typeName(type);
    infoBody.innerHTML = '<p>' + escapeHtml(info.what) + '</p><h3>So bastelst du es</h3><ol>' +
      info.steps.map(function (step) { return '<li>' + escapeHtml(step) + '</li>'; }).join("") +
      '</ol><p class="info-tip"><strong>Tipp:</strong> ' + escapeHtml(info.tip) + '</p>';
    infoReturnFocus = document.activeElement;
    infoModal.hidden = false;
    document.getElementById("info-modal-close").focus();
  }

  function closeInfo() {
    infoModal.hidden = true;
    if (infoReturnFocus && typeof infoReturnFocus.focus === "function") infoReturnFocus.focus();
    infoReturnFocus = null;
  }

  document.getElementById("info-modal-close").addEventListener("click", closeInfo);
  infoModal.addEventListener("click", function (event) { if (event.target === infoModal) closeInfo(); });
  inspector.addEventListener("click", function (event) {
    const button = event.target.closest("[data-info-type]");
    if (button) openInfo(button.dataset.infoType);
  });

  function renderInspector() {
    const item = getSelected();
    if (!item) {
      inspector.innerHTML = '<div class="inspector-empty"><div class="empty-selection-icon">＋</div><strong>Wähle ein Element aus</strong><p>Klicke auf ein Element auf der Arbeitsfläche, um Text, Größe, Farbe und Form anzupassen.</p></div>';
      return;
    }

    const selectedIndex = project.elements.indexOf(item);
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

    let html = '<section class="inspector-group"><div class="group-heading"><h3>Inhalt</h3><span class="element-kind">' + typeName(item.type) + '</span>' + (templateInfo[item.type] ? '<button type="button" class="info-button" data-info-type="' + item.type + '" aria-label="Info und Bastelanleitung" title="Info und Bastelanleitung">ⓘ</button>' : '') + '</div>';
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
      html += '<label class="field"><span class="field-label">Ecken des Mittelteils</span><input id="flower-center-sides" type="number" min="3" max="' + MAX_PARTS + '" step="1" value="' + clamp(Number(item.centerSides) || 5, 3, MAX_PARTS) + '"' + (item.centerSidesAuto !== false ? ' disabled' : '') + '></label>';
      html += '<p class="field-help">Standardmäßig entspricht die Zahl der Ecken der Zahl der Blütenblätter.</p>';
    }

    if (multiPartCounts[item.type]) {
      syncParts(item);
      html += renderPartFields(item);
    }
    html += '</section>';
    html += '<section class="inspector-group"><div class="group-heading"><h3>Größe & Position</h3></div>';
    html += '<div class="inline-fields">' + fieldMarkup("Breite", "element-width", item.w, { kind: "range", min: 45, max: 600, step: 5 }) + fieldMarkup("Höhe", "element-height", item.h, { kind: "range", min: 40, max: 500, step: 5 }) + '</div>';
    html += '<div class="inline-fields position-fields">' + fieldMarkup("X-Position", "element-x", item.x, { kind: "number", min: 0, max: 1000, step: 1 }) + fieldMarkup("Y-Position", "element-y", item.y, { kind: "number", min: 0, max: 700, step: 1 }) + '</div>';
    html += fieldMarkup("Drehung", "element-rotation", item.rotation, { kind: "range", min: -360, max: 360, step: 5 });
    html += '</section>';
    html += '<section class="inspector-group"><div class="group-heading"><h3>Farben</h3></div><div class="color-controls"><label class="color-control">Papierfarbe<input id="element-bg" type="color" value="' + escapeHtml(item.bg) + '"></label><label class="color-control">Schriftfarbe<input id="element-color" type="color" value="' + escapeHtml(item.color) + '"></label></div></section>';
    html += '<section class="inspector-group"><div class="group-heading"><h3>Anordnen</h3></div><div class="layer-actions"><button type="button" class="small-action" data-inspector-action="duplicate">⧉ Duplizieren</button><button type="button" class="small-action" data-inspector-action="front"' + (selectedIndex >= project.elements.length - 1 ? ' disabled' : '') + '>Ebene hoch</button><button type="button" class="small-action" data-inspector-action="back"' + (selectedIndex <= 0 ? ' disabled' : '') + '>Ebene runter</button><button type="button" class="small-action delete-action" data-inspector-action="delete">Entfernen</button></div></section>';
    inspector.innerHTML = html;
    inspector.querySelectorAll(".inspector-group .group-heading h3").forEach(makeCollapsible);
    bindInspector(item);
  }

  inspector.addEventListener("click", function (event) {
    const add = event.target.closest("[data-part-add]");
    const remove = event.target.closest("[data-part-remove]");
    const item = getSelected();
    if (!item || (!add && !remove)) return;
    syncParts(item);
    if (add && item.parts.length < maxPartsFor(item.type)) {
      item.parts.push("Neues Teil " + (item.parts.length + 1));
      if (item.type === "flower" && item.centerSidesAuto !== false) item.centerSides = item.parts.length;
    } else if (remove && Number.isInteger(Number(remove.dataset.partRemove)) && Number(remove.dataset.partRemove) >= 0 && Number(remove.dataset.partRemove) < item.parts.length && item.parts.length > (minPartCounts[item.type] || 1)) {
      item.parts.splice(Number(remove.dataset.partRemove), 1);
      if (item.type === "flower" && item.centerSidesAuto !== false) item.centerSides = item.parts.length;
    } else {
      return;
    }
    item.secondary = item.parts.join("|");
    renderStage();
    renderInspector();
    persist(true);
  });

  function updateItem(property, value) {
    const item = getSelected();
    if (!item) return;

    if (["w", "h", "x", "y", "rotation"].includes(property)) {
      const numericValue = Number(value);
      if (!Number.isFinite(numericValue)) return;
      if (property === "w") {
        item.w = clamp(numericValue, 45, 600);
        item.x = clamp(item.x, 0, 1000 - item.w);
      } else if (property === "h") {
        item.h = clamp(numericValue, 40, 500);
        item.y = clamp(item.y, 0, 700 - item.h);
      } else if (property === "x") {
        item.x = clamp(numericValue, 0, 1000 - item.w);
      } else if (property === "y") {
        item.y = clamp(numericValue, 0, 700 - item.h);
      } else {
        item.rotation = clamp(numericValue, -360, 360);
      }
      const xInput = document.getElementById("element-x");
      const yInput = document.getElementById("element-y");
      if (xInput) xInput.value = String(item.x);
      if (yInput) yInput.value = String(item.y);
      const rangeIds = { w: "element-width-value", h: "element-height-value", rotation: "element-rotation-value" };
      if (rangeIds[property]) {
        const output = document.getElementById(rangeIds[property]);
        if (output) output.textContent = String(item[property]);
      }
    } else {
      item[property] = value;
    }

    renderStage();
    persist();
  }

  function bindInspector(item) {
    const textInput = document.getElementById("element-text");
    if (textInput) textInput.addEventListener("input", function () { updateItem("text", textInput.value); });

    const secondaryInput = document.getElementById("element-secondary");
    if (secondaryInput) secondaryInput.addEventListener("input", function () { updateItem("secondary", secondaryInput.value); });

    const shapePointsInput = document.getElementById("shape-points");
    if (shapePointsInput) shapePointsInput.addEventListener("input", function () {
      item.points = clamp(Math.round(Number(shapePointsInput.value)) || templates[item.type].points, pointRanges[item.type][0], pointRanges[item.type][1]);
      document.getElementById("shape-points-value").textContent = String(item.points);
      renderStage();
      persist();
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
      renderStage();
      renderInspector();
      persist(true);
    });

    const spineSelect = document.getElementById("booklet-spine");
    if (spineSelect) spineSelect.addEventListener("change", function () {
      item.spine = spineSelect.value === "top" ? "top" : "left";
      renderStage();
      persist(true);
    });

    const centerAuto = document.getElementById("flower-center-auto");
    if (centerAuto) centerAuto.addEventListener("change", function () {
      item.centerSidesAuto = centerAuto.checked;
      if (item.centerSidesAuto) {
        syncParts(item);
        item.centerSides = clamp(item.parts.length, 3, MAX_PARTS);
      }
      renderStage();
      renderInspector();
      persist();
    });

    const centerSides = document.getElementById("flower-center-sides");
    if (centerSides) centerSides.addEventListener("input", function () {
      item.centerSides = clamp(Number(centerSides.value) || 5, 3, MAX_PARTS);
      item.centerSidesAuto = false;
      renderStage();
      persist();
    });
    inspector.querySelectorAll("[data-part-index]").forEach(function (input) {
      input.addEventListener("input", function () {
        const index = Number(input.dataset.partIndex);
        syncParts(item);
        item.parts[index] = input.value.slice(0, 500);
        item.secondary = item.parts.join("|");
        renderStage();
        persist();
      });
    });
    const bg = document.getElementById("element-bg");
    const color = document.getElementById("element-color");
    const width = document.getElementById("element-width");
    const height = document.getElementById("element-height");
    const x = document.getElementById("element-x");
    const y = document.getElementById("element-y");
    const rotation = document.getElementById("element-rotation");
    if (bg) bg.addEventListener("input", function () { updateItem("bg", bg.value); });
    if (color) color.addEventListener("input", function () { updateItem("color", color.value); });
    if (width) width.addEventListener("input", function () { updateItem("w", width.value); });
    if (height) height.addEventListener("input", function () { updateItem("h", height.value); });
    if (x) x.addEventListener("change", function () { updateItem("x", x.value); });
    if (y) y.addEventListener("change", function () { updateItem("y", y.value); });
    if (rotation) rotation.addEventListener("input", function () { updateItem("rotation", rotation.value); });
  }

  function addElement(type) {
    const template = templates[type];
    if (!template) return;
    if (project.elements.length >= MAX_ELEMENTS) {
      showToast("Maximal " + MAX_ELEMENTS + " Elemente möglich.");
      return;
    }
    const count = project.elements.length;
    const item = Object.assign({}, template, {
      bg: vibrantColors[Math.floor(Math.random() * vibrantColors.length)],
      color: INK_COLOR,
      id: uid(),
      x: clamp(120 + (count % 5) * 38, 0, 1000 - template.w),
      y: clamp(100 + (count % 4) * 35, 0, 700 - template.h),
      rotation: 0,
      open: false,
      openPanels: [],
      parts: (multiPartCounts[type] ? String(template.secondary || "").split("|").map(function (part) { return part.trim(); }).slice(0, maxPartsFor(type)) : []),
      centerSides: type === "flower" ? String(template.secondary || "").split("|").length : 5,
      centerSidesAuto: true
    });
    project.elements.push(item);
    project.selectedId = item.id;
    renderStage();
    renderInspector();
    persist(true);
    replayClass(stageElements.querySelector('[data-id="' + item.id + '"]'), "pop-in");
    showToast(typeName(type) + " hinzugefügt");
  }

  function duplicateSelected() {
    const item = getSelected();
    if (!item) return;
    if (project.elements.length >= MAX_ELEMENTS) {
      showToast("Maximal " + MAX_ELEMENTS + " Elemente möglich.");
      return;
    }
    const copy = Object.assign({}, item, {
      id: uid(),
      x: clamp(item.x + 25, 0, 1000 - item.w),
      y: clamp(item.y + 25, 0, 700 - item.h),
      open: false,
      openPanels: Array.isArray(item.openPanels) ? item.openPanels.slice() : [],
      parts: Array.isArray(item.parts) ? item.parts.slice() : item.parts
    });
    const index = project.elements.indexOf(item);
    project.elements.splice(index + 1, 0, copy);
    project.selectedId = copy.id;
    renderStage();
    renderInspector();
    persist(true);
  }

  function deleteSelected() {
    if (!project.selectedId) return;
    project.elements = project.elements.filter(function (item) { return item.id !== project.selectedId; });
    project.selectedId = null;
    renderStage();
    renderInspector();
    persist(true);
    showToast("Element entfernt");
  }

  function moveLayer(direction) {
    const index = project.elements.findIndex(function (item) { return item.id === project.selectedId; });
    if (index < 0) return;
    const target = clamp(index + direction, 0, project.elements.length - 1);
    if (target === index) return;
    const temp = project.elements[index];
    project.elements[index] = project.elements[target];
    project.elements[target] = temp;
    renderStage();
    renderInspector();
    persist(true);
  }

  function applyZoom() {
    zoom = clamp(Number(zoom) || 1, 0.6, 1.5);
    scaler.style.maxWidth = "none";
    scaler.style.width = "min(" + Math.round(900 * zoom) + "px, " + Math.round(zoom * 100) + "%)";
    zoomLabel.textContent = Math.round(zoom * 100) + "%";
  }

  function download(filename, content, type) {
    const blob = new Blob([content], { type: type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  // Card popup for pocket elements: flip through the cards with arrows or the keyboard.
  const pocketModal = document.getElementById("pocket-modal");
  const pocketModalTitle = document.getElementById("pocket-modal-title");
  const pocketModalCard = document.getElementById("pocket-modal-card");
  const pocketModalCount = document.getElementById("pocket-modal-count");
  const pocketPrev = document.getElementById("pocket-prev");
  const pocketNext = document.getElementById("pocket-next");
  const pocketClose = document.getElementById("pocket-modal-close");

  function renderPocketView() {
    const item = project.elements.find(function (entry) { return entry.id === pocketView.id; });
    if (!item) {
      closePocket();
      return;
    }
    const cards = getPanelTexts(item, 1);
    pocketView.index = clamp(pocketView.index, 0, cards.length - 1);
    pocketModalTitle.textContent = item.text;
    pocketModalCard.textContent = cards[pocketView.index];
    pocketModalCard.style.backgroundColor = item.bg;
    pocketModalCard.style.color = item.color;
    pocketModalCount.textContent = (pocketView.index + 1) + " / " + cards.length;
    pocketPrev.disabled = pocketView.index === 0;
    pocketNext.disabled = pocketView.index === cards.length - 1;
  }

  function openPocket(id) {
    pocketView = { id: id, index: 0, returnFocus: document.activeElement };
    renderPocketView();
    pocketModal.hidden = false;
    pocketClose.focus();
  }

  function closePocket() {
    if (!pocketView) return;
    const returnFocus = pocketView.returnFocus;
    pocketView = null;
    pocketModal.hidden = true;
    if (returnFocus && typeof returnFocus.focus === "function") returnFocus.focus();
  }

  function stepPocket(delta) {
    if (!pocketView) return;
    pocketView.index += delta;
    renderPocketView();
  }

  pocketPrev.addEventListener("click", function () { stepPocket(-1); });
  pocketNext.addEventListener("click", function () { stepPocket(1); });
  pocketClose.addEventListener("click", closePocket);
  pocketModal.addEventListener("click", function (event) {
    if (event.target === pocketModal) closePocket();
  });

  document.querySelectorAll("[data-add]").forEach(function (button) {
    button.addEventListener("click", function () {
      addElement(button.dataset.add);
      replayClass(button, "is-pulsing");
    });
  });

  stage.addEventListener("pointerdown", function (event) {
    // Only the primary button (or touch/pen contact) starts a drag.
    if (event.button !== 0 || event.isPrimary === false) return;
    const itemNode = event.target.closest(".element");
    if (!itemNode || event.target.closest(".fold-toggle, [data-action='panel-toggle']")) return;
    const item = project.elements.find(function (entry) { return entry.id === itemNode.dataset.id; });
    if (!item) return;
    selectElement(item.id);
    const rect = stage.getBoundingClientRect();
    drag = {
      id: item.id,
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left - (item.x / 1000) * rect.width,
      offsetY: event.clientY - rect.top - (item.y / 700) * rect.height,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      // A tap (no movement) on a flap face opens or closes the element.
      tapToggle: Boolean(event.target.closest("[data-tap]")),
      tapDirection: (event.target.closest("[data-tap]") || { dataset: {} }).dataset.tap
    };
    itemNode.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  stage.addEventListener("pointermove", function (event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const item = project.elements.find(function (entry) { return entry.id === drag.id; });
    if (!item) return;
    if (!drag.moved && Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) < 5) return;
    drag.moved = true;
    const rect = stage.getBoundingClientRect();
    const x = ((event.clientX - rect.left - drag.offsetX) / rect.width) * 1000;
    const y = ((event.clientY - rect.top - drag.offsetY) / rect.height) * 700;
    item.x = Math.round(clamp(x, 0, 1000 - item.w));
    item.y = Math.round(clamp(y, 0, 700 - item.h));
    const xInput = document.getElementById("element-x");
    const yInput = document.getElementById("element-y");
    if (xInput) xInput.value = String(item.x);
    if (yInput) yInput.value = String(item.y);
    const node = stageElements.querySelector('[data-id="' + item.id + '"]');
    if (node) {
      node.style.left = (item.x / 10) + "%";
      node.style.top = (item.y / 7) + "%";
    }
  });

  function finishDrag(event) {
    if (!drag || (event && drag.pointerId !== event.pointerId)) return;
    const finished = drag;
    drag = null;
    if (!finished.moved && finished.tapToggle && event && event.type === "pointerup") {
      const tapped = project.elements.find(function (entry) { return entry.id === finished.id; });
      if (tapped) toggleItem(tapped, finished.tapDirection);
      return;
    }
    persist(true);
  }

  // Turns one leaf forward or back; the toggle button turns forward, or back from the last page.
  function turnBooklet(item, node, direction) {
    const total = bookletLeafCount(getPanelTexts(item, 2).length);
    const current = clamp(item.page || 0, 0, total);
    let next = direction === "prev" ? current - 1 : current + 1;
    if (!direction && current >= total) next = 0;
    next = clamp(next, 0, total);
    if (next === current) return;
    item.page = next;
    item.open = next > 0;
    if (!node) {
      renderStage();
    } else {
      node.dataset.page = String(next);
      node.querySelectorAll(".booklet-leaf").forEach(function (leaf, index) {
        leaf.classList.toggle("is-turned", index < next);
        leaf.style.zIndex = String(index < next ? 10 + index : 10 + total - index);
      });
      const button = node.querySelector(".fold-toggle");
      if (button) {
        button.textContent = next > 0 ? "↶" : "↗";
        button.title = next > 0 ? "Zurückblättern" : "Buch öffnen";
        button.setAttribute("aria-label", button.title);
      }
    }
    persist(true);
  }

  // Opens or closes an element in place, so the CSS transition can play.
  function toggleItem(item, direction) {
    const node = stageElements.querySelector('[data-id="' + item.id + '"]');
    if (item.type === "wheel") {
      const step = 360 / Math.max(2, getPanelTexts(item).length);
      const disc = node && node.querySelector(".wheel-disc");
      if (disc) {
        const spin = (Number(disc.dataset.spin) || 0) + step;
        disc.dataset.spin = String(spin);
        disc.style.transform = "rotate(" + spin + "deg)";
        disc.style.setProperty("--spin", spin + "deg");
        item.rotation = spin % 360;
      } else {
        item.rotation = (item.rotation + step) % 360;
        renderStage();
      }
      persist();
      return;
    }
    if (item.type === "booklet") {
      turnBooklet(item, node, direction);
      return;
    }
    if (foldFlapTypes.has(item.type)) {
      // Toggle all flaps at once, one after another.
      const total = node ? node.querySelectorAll(".template-panel").length : getPanelTexts(item).length;
      const allOpen = (item.openPanels || []).length >= total;
      item.openPanels = allOpen ? [] : Array.from({ length: total }, function (_, index) { return index; });
      item.open = !allOpen;
      if (!node) {
        renderStage();
      } else {
        const layout = node.querySelector(".catalog-layout");
        if (layout) {
          layout.classList.add("is-sweeping");
          setTimeout(function () { layout.classList.remove("is-sweeping"); }, 900);
        }
        node.querySelectorAll(".template-panel").forEach(function (panel) {
          const isOpen = item.openPanels.includes(Number(panel.dataset.panelIndex));
          panel.classList.toggle("is-open", isOpen);
          panel.setAttribute("aria-pressed", String(isOpen));
        });
        syncToggleButton(node, item);
      }
      persist();
      return;
    }
    item.open = !item.open;
    if (!node) {
      renderStage();
    } else {
      node.classList.toggle("is-open", item.open);
      const layout = node.querySelector(".catalog-layout");
      if (layout) layout.classList.toggle("is-open", item.open);
      syncToggleButton(node, item);
    }
    persist();
  }

  // Types whose single panels only depend on the panel's own is-open class.
  const inPlacePanelTypes = new Set(["flipflap", "pocket4", "foldcross", "flower", "foldheart", "fan1"]);
  stage.addEventListener("pointerup", finishDrag);
  stage.addEventListener("pointercancel", finishDrag);

  stage.addEventListener("click", function (event) {
    const panelToggle = event.target.closest('[data-action="panel-toggle"]');
    if (panelToggle) {
      const panelNode = panelToggle.closest(".element");
      const panelItem = project.elements.find(function (entry) { return entry.id === panelNode.dataset.id; });
      if (!panelItem) return;
      selectElement(panelItem.id);
      const panelIndex = Number(panelToggle.dataset.panelIndex);
      const current = new Set(panelItem.openPanels || []);
      if (current.has(panelIndex)) current.delete(panelIndex);
      else current.add(panelIndex);
      panelItem.openPanels = Array.from(current).sort(function (a, b) { return a - b; });
      if (inPlacePanelTypes.has(panelItem.type)) {
        // Keep the node so the panel animates.
        panelToggle.classList.toggle("is-open", current.has(panelIndex));
        panelToggle.setAttribute("aria-pressed", String(current.has(panelIndex)));
        if (foldFlapTypes.has(panelItem.type)) {
          panelItem.open = current.size >= panelNode.querySelectorAll(".template-panel").length;
          syncToggleButton(panelNode, panelItem);
        }
      } else {
        renderStage();
      }
      persist();
      return;
    }
    const toggle = event.target.closest('[data-action="toggle"]');
    if (toggle) {
      const node = toggle.closest(".element");
      const item = project.elements.find(function (entry) { return entry.id === node.dataset.id; });
      if (!item) return;
      selectElement(item.id);
      if (item.type === "pocket") {
        openPocket(item.id);
        return;
      }
      toggleItem(item);
      return;
    }
    if (!event.target.closest(".element")) {
      project.selectedId = null;
      selectElement(null);
    }
  });

  inspector.addEventListener("click", function (event) {
    const button = event.target.closest("[data-inspector-action]");
    if (!button) return;
    const action = button.dataset.inspectorAction;
    if (action === "duplicate") duplicateSelected();
    if (action === "delete") deleteSelected();
    if (action === "front") moveLayer(1);
    if (action === "back") moveLayer(-1);
  });

  projectTitle.value = project.title;
  projectTitle.addEventListener("input", function () {
    project.title = projectTitle.value.slice(0, 60);
    persist();
  });

  paperColor.addEventListener("input", function () {
    project.paper = paperColor.value;
    stage.style.backgroundColor = project.paper;
    persist();
  });

  document.getElementById("toggle-guides").addEventListener("click", function () {
    project.guides = project.guides === false;
    renderStage();
    persist(true);
  });

  document.getElementById("new-project").addEventListener("click", function () {
    const hasUnsavedWork = project.elements.length > 0 || project.title !== defaults.title || project.paper !== defaults.paper || project.guides !== defaults.guides;
    if (hasUnsavedWork && !window.confirm("Ein neues Lapbook starten? Exportiere dein aktuelles Projekt vorher, wenn du es behalten möchtest.")) return;
    project = cloneData(defaults);
    projectTitle.value = project.title;
    renderStage();
    renderInspector();
    persist(true);
    replayClass(stage, "paper-new");
    showToast("Neues Lapbook erstellt");
  });

  document.getElementById("clear-all").addEventListener("click", function () {
    if (project.elements.length === 0) {
      showToast("Die Arbeitsfläche ist bereits leer");
      return;
    }
    if (!window.confirm("Wirklich alle Elemente von der Arbeitsfläche löschen? Mit Strg+Z kannst du das rückgängig machen.")) return;
    project.elements = [];
    project.selectedId = null;
    renderStage();
    renderInspector();
    persist(true);
    showToast("Alle Elemente gelöscht");
  });

  document.getElementById("export-project").addEventListener("click", function () {
    const safeName = (project.title || "lapbook").trim().replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "lapbook";
    download(safeName + ".lapbook.json", JSON.stringify({ format: "lapbook-maker", version: 2, title: project.title, paper: project.paper, guides: project.guides !== false, elements: project.elements }, null, 2), "application/json");
    showToast("Lapbook exportiert");
  });

  const importInput = document.getElementById("import-file");
  document.getElementById("import-project").addEventListener("click", function () { importInput.click(); });
  importInput.addEventListener("change", function () {
    const file = importInput.files && importInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.elements)) throw new Error("Ungültige Lapbook-Datei");
        if (parsed.elements.length > MAX_ELEMENTS) throw new Error("Die Datei enthält mehr als " + MAX_ELEMENTS + " Elemente.");
        const next = { title: String(parsed.title || "Importiertes Lapbook").slice(0, 60), paper: parsed.paper, guides: parsed.guides !== false, elements: parsed.elements, selectedId: null };
        // Drop the removed "tab" element type instead of rejecting the whole file.
        next.elements = next.elements.filter(function (item) { return !(item && item.type === "tab"); });
        const valid = next.elements.every(function (item) { return item && typeof item === "object" && Object.hasOwn(templates, migrateType(item.type)); });
        if (!valid) throw new Error("Die Datei enthält unbekannte Elemente.");

        const hasCurrentProject = project.elements.length > 0 || project.title !== defaults.title || project.paper !== defaults.paper || project.guides !== defaults.guides;
        if (hasCurrentProject && !window.confirm("Der Import ersetzt dein aktuelles Lapbook. Möchtest du fortfahren?")) {
          showToast("Import abgebrochen");
          importInput.value = "";
          return;
        }

        project = loadFromImport(next);
        projectTitle.value = project.title;
        renderStage();
        renderInspector();
        persist(true);
        showToast("Lapbook importiert");
      } catch (error) {
        showToast(error.message || "Datei konnte nicht importiert werden.");
      }
      importInput.value = "";
    };
    reader.onerror = function () { showToast("Datei konnte nicht gelesen werden."); importInput.value = ""; };
    reader.readAsText(file);
  });

  function loadFromImport(parsed) {
    return {
      title: String(parsed.title || "Importiertes Lapbook").slice(0, 60),
      paper: /^#[0-9a-f]{6}$/i.test(parsed.paper) ? parsed.paper : defaults.paper,
      guides: parsed.guides !== false,
      selectedId: null,
      elements: parsed.elements.map(function (item) { return normalizeElement(item, true); })
    };
  }

  document.getElementById("zoom-in").addEventListener("click", function () { zoom = clamp(zoom + 0.1, 0.6, 1.5); applyZoom(); });
  document.getElementById("zoom-out").addEventListener("click", function () { zoom = clamp(zoom - 0.1, 0.6, 1.5); applyZoom(); });
  document.getElementById("zoom-fit").addEventListener("click", function () {
    // Fit the whole stage (10:7) into the visible workspace.
    const viewport = document.getElementById("canvas-viewport");
    const style = getComputedStyle(viewport);
    const availW = viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const availH = viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const width = Math.min(availW, availH / 0.7);
    zoom = clamp(width / Math.min(900, availW), 0.6, 1.5);
    applyZoom();
    viewport.scrollTo(0, 0);
  });
  document.getElementById("undo").addEventListener("click", undo);
  document.getElementById("redo").addEventListener("click", redo);

  document.addEventListener("keydown", function (event) {
    if (!infoModal.hidden) {
      if (event.key === "Escape") closeInfo();
      return;
    }
    if (pocketView) {
      // While the card popup is open, keys only flip or close it; nothing gets deleted.
      if (event.key === "Escape") closePocket();
      else if (event.key === "ArrowLeft") stepPocket(-1);
      else if (event.key === "ArrowRight") stepPocket(1);
      return;
    }
    const tag = event.target && event.target.tagName;
    const editing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target.isContentEditable;
    if (!editing && (event.key === "Delete" || event.key === "Backspace")) {
      event.preventDefault();
      deleteSelected();
    }
    const mod = event.ctrlKey || event.metaKey;
    if (!editing && mod && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if (!editing && mod && event.key.toLowerCase() === "y") {
      event.preventDefault();
      redo();
      return;
    }
    // Arrow keys nudge the selected element (Shift = 10 units).
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!editing && !mod && arrows[event.key] && tag !== "BUTTON" && getSelected()) {
      event.preventDefault();
      const item = getSelected();
      const step = event.shiftKey ? 10 : 1;
      item.x = clamp(item.x + arrows[event.key][0] * step, 0, 1000 - item.w);
      item.y = clamp(item.y + arrows[event.key][1] * step, 0, 700 - item.h);
      const node = stageElements.querySelector('[data-id="' + item.id + '"]');
      if (node) {
        node.style.left = (item.x / 10) + "%";
        node.style.top = (item.y / 7) + "%";
      }
      const xInput = document.getElementById("element-x");
      const yInput = document.getElementById("element-y");
      if (xInput) xInput.value = String(item.x);
      if (yInput) yInput.value = String(item.y);
      persist();
      return;
    }
    if (!editing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "d") {
      event.preventDefault();
      duplicateSelected();
    }
    if (!editing && event.key === "Escape") {
      project.selectedId = null;
      selectElement(null);
    }
  });

  renderStage();
  renderInspector();
  persist();
  applyZoom();
})();

// Theme toggle: switches light and dark and remembers the choice.
(function () {
  const toggle = document.getElementById("theme-toggle");
  if (!toggle) return;
  // Keep the browser UI color (mobile address bar) in line with the theme.
  function syncThemeColor() {
    const meta = document.querySelector('meta[name="theme-color"]');
    const color = getComputedStyle(document.documentElement).getPropertyValue("--workspace").trim();
    if (meta && color) meta.setAttribute("content", color);
  }
  syncThemeColor();
  toggle.addEventListener("click", function () {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    syncThemeColor();
    try { localStorage.setItem("lapbook-theme", next); } catch (error) { /* storage unavailable */ }
  });

  // Shows the commit the site was built from. A workflow writes version.json on every push.
  (function showVersion() {
    const node = document.getElementById("app-version");
    if (!node) return;
    fetch("version.json", { cache: "no-store" })
      .then(function (response) { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
      .then(function (data) { node.textContent = "Version " + String(data.sha).slice(0, 7); })
      .catch(function () { node.textContent = "Version unbekannt"; });
  })();
})();