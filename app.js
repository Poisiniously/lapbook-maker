import { pointRanges, templates, vibrantColors, INK_COLOR, FOLDSTRIP_MAX, catalogTypes, multiPartCounts, minPartCounts, templateInfo } from "./js/data.js?v=modules-5";
import { SVG_NS, outlineShapes, HEART_PATH, tintColor, shadeColor, fitPoints, shapePoints, shapeTextBox, makeShape, polygonClipPath } from "./js/shapes.js?v=modules-5";
import { clamp, makeLabel } from "./js/util.js?v=modules-5";
import { state } from "./js/state.js";
import { replayClass, renderStage, applyZoom, closePocket, stepPocket, setStageContext } from "./js/stage.js?v=modules-5";
import { renderInspector, setInspectorContext } from "./js/inspector.js?v=modules-5";
import { foldFlapTypes, syncToggleButton, getPanelTexts, syncParts, renderElement, bookletLeafCount } from "./js/render.js?v=modules-5";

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
  setStageContext({
    addElement: (type) => addElement(type),
    getSelected,
    persist,
    selectElement,
    typeName
  });
  setInspectorContext({
    getProject: () => state.project,
    getSelected,
    persist,
    renderStage,
    typeName,
    maxPartsFor,
    escapeHtml,
    MAX_PARTS
  });


  // Deep copy for plain state.project data. Used instead of structuredClone, which older Safari versions lack.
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

  // Raw text of the last save or load in this tab; used to detect changes from other tabs.
  let lastStored = null;

  state.project = loadProject();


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

  function uid() {
    return "el-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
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

  // Undo/redo: snapshots of the state.project, taken whenever it is saved.
  const MAX_ELEMENTS = 500;
  const history = { undo: [], redo: [], last: null, lastTime: 0, restoring: false };

  function projectSnapshot() {
    return JSON.stringify({ title: state.project.title, paper: state.project.paper, guides: state.project.guides !== false, elements: state.project.elements });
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
    const selectedId = state.project.selectedId;
    state.project = loadFromImport({ title: parsed.title, paper: parsed.paper, guides: parsed.guides, elements: parsed.elements });
    // Keep ids stable so the selection survives.
    state.project.elements.forEach(function (item, index) { item.id = parsed.elements[index].id; });
    state.project.selectedId = state.project.elements.some(function (item) { return item.id === selectedId; }) ? selectedId : null;
    projectTitle.value = state.project.title;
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

  // forceStep = true: this change is its own undo step (add, delete, state.drag, ...).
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
    return state.project.elements.find(function (item) { return item.id === state.project.selectedId; }) || null;
  }

  function selectElement(id) {
    state.project.selectedId = id;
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

  function addElement(type) {
    const template = templates[type];
    if (!template) return;
    if (state.project.elements.length >= MAX_ELEMENTS) {
      showToast("Maximal " + MAX_ELEMENTS + " Elemente möglich.");
      return;
    }
    const count = state.project.elements.length;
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
    state.project.elements.push(item);
    state.project.selectedId = item.id;
    renderStage();
    renderInspector();
    persist(true);
    replayClass(stageElements.querySelector('[data-id="' + item.id + '"]'), "pop-in");
    showToast(typeName(type) + " hinzugefügt");
  }

  function duplicateSelected() {
    const item = getSelected();
    if (!item) return;
    if (state.project.elements.length >= MAX_ELEMENTS) {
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
    const index = state.project.elements.indexOf(item);
    state.project.elements.splice(index + 1, 0, copy);
    state.project.selectedId = copy.id;
    renderStage();
    renderInspector();
    persist(true);
  }

  function deleteSelected() {
    if (!state.project.selectedId) return;
    state.project.elements = state.project.elements.filter(function (item) { return item.id !== state.project.selectedId; });
    state.project.selectedId = null;
    renderStage();
    renderInspector();
    persist(true);
    showToast("Element entfernt");
  }

  function moveLayer(direction) {
    const index = state.project.elements.findIndex(function (item) { return item.id === state.project.selectedId; });
    if (index < 0) return;
    const target = clamp(index + direction, 0, state.project.elements.length - 1);
    if (target === index) return;
    const temp = state.project.elements[index];
    state.project.elements[index] = state.project.elements[target];
    state.project.elements[target] = temp;
    renderStage();
    renderInspector();
    persist(true);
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
  inspector.addEventListener("click", function (event) {
    const button = event.target.closest("[data-inspector-action]");
    if (!button) return;
    const action = button.dataset.inspectorAction;
    if (action === "duplicate") duplicateSelected();
    if (action === "delete") deleteSelected();
    if (action === "front") moveLayer(1);
    if (action === "back") moveLayer(-1);
  });

  projectTitle.value = state.project.title;
  projectTitle.addEventListener("input", function () {
    state.project.title = projectTitle.value.slice(0, 60);
    persist();
  });

  paperColor.addEventListener("input", function () {
    state.project.paper = paperColor.value;
    stage.style.backgroundColor = state.project.paper;
    persist();
  });

  document.getElementById("toggle-guides").addEventListener("click", function () {
    state.project.guides = state.project.guides === false;
    renderStage();
    persist(true);
  });

  document.getElementById("new-project").addEventListener("click", function () {
    const hasUnsavedWork = state.project.elements.length > 0 || state.project.title !== defaults.title || state.project.paper !== defaults.paper || state.project.guides !== defaults.guides;
    if (hasUnsavedWork && !window.confirm("Ein neues Lapbook starten? Exportiere dein aktuelles Projekt vorher, wenn du es behalten möchtest.")) return;
    state.project = cloneData(defaults);
    projectTitle.value = state.project.title;
    renderStage();
    renderInspector();
    persist(true);
    replayClass(stage, "paper-new");
    showToast("Neues Lapbook erstellt");
  });

  document.getElementById("clear-all").addEventListener("click", function () {
    if (state.project.elements.length === 0) {
      showToast("Die Arbeitsfläche ist bereits leer");
      return;
    }
    if (!window.confirm("Wirklich alle Elemente von der Arbeitsfläche löschen? Mit Strg+Z kannst du das rückgängig machen.")) return;
    state.project.elements = [];
    state.project.selectedId = null;
    renderStage();
    renderInspector();
    persist(true);
    showToast("Alle Elemente gelöscht");
  });

  document.getElementById("export-project").addEventListener("click", function () {
    const safeName = (state.project.title || "lapbook").trim().replace(/[^a-z0-9-_]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "lapbook";
    download(safeName + ".lapbook.json", JSON.stringify({ format: "lapbook-maker", version: 2, title: state.project.title, paper: state.project.paper, guides: state.project.guides !== false, elements: state.project.elements }, null, 2), "application/json");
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

        const hasCurrentProject = state.project.elements.length > 0 || state.project.title !== defaults.title || state.project.paper !== defaults.paper || state.project.guides !== defaults.guides;
        if (hasCurrentProject && !window.confirm("Der Import ersetzt dein aktuelles Lapbook. Möchtest du fortfahren?")) {
          showToast("Import abgebrochen");
          importInput.value = "";
          return;
        }

        state.project = loadFromImport(next);
        projectTitle.value = state.project.title;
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

  document.getElementById("zoom-in").addEventListener("click", function () { state.zoom = clamp(state.zoom + 0.1, 0.6, 1.5); applyZoom(); });
  document.getElementById("zoom-out").addEventListener("click", function () { state.zoom = clamp(state.zoom - 0.1, 0.6, 1.5); applyZoom(); });
  document.getElementById("zoom-fit").addEventListener("click", function () {
    // Fit the whole stage (10:7) into the visible workspace.
    const viewport = document.getElementById("canvas-viewport");
    const style = getComputedStyle(viewport);
    const availW = viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const availH = viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const width = Math.min(availW, availH / 0.7);
    state.zoom = clamp(width / Math.min(900, availW), 0.6, 1.5);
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
    if (state.pocketView) {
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
      state.project.selectedId = null;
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