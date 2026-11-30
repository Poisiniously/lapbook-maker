import { templates } from "./js/data.js?v=modules-7";
import { clamp } from "./js/util.js?v=modules-7";
import { state } from "./js/state.js";
import { MAX_PARTS, defaults, cloneData, escapeHtml, maxPartsFor } from "./js/model.js?v=modules-7";
import { loadProject, persist } from "./js/storage.js?v=modules-7";
import { showToast, closeInfo, isInfoOpen, setUiContext } from "./js/ui.js?v=modules-7";
import { undo, redo, setHistoryContext } from "./js/history.js?v=modules-7";
import { replayClass, renderStage, applyZoom, closePocket, stepPocket, setStageContext } from "./js/stage.js?v=modules-7";
import { renderInspector, setInspectorContext } from "./js/inspector.js?v=modules-7";
import { getSelected, addElement, duplicateSelected, deleteSelected, moveLayer, setElementsContext } from "./js/elements.js?v=modules-7";
import { initFileButtons, loadFromImport } from "./js/file.js?v=modules-7";

(() => {
  "use strict";

  const stage = document.getElementById("lapbook-stage");
  const stageElements = document.getElementById("stage-elements");
  const stageEmpty = document.getElementById("stage-empty");
  const inspector = document.getElementById("inspector-content");
  const projectTitle = document.getElementById("project-title");
  const elementCount = document.getElementById("element-count");
  const selectionLabel = document.getElementById("selection-label");
  const scaler = document.getElementById("canvas-scaler");
  const zoomLabel = document.getElementById("zoom-label");
  const paperColor = document.getElementById("paper-color");

  setUiContext({
    typeName,
    escapeHtml
  });
  setHistoryContext({
    showToast,
    loadFromImport,
    persist
  });
  setStageContext({
    addElement,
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

  state.project = loadProject();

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

  setElementsContext({ typeName });
  initFileButtons();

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
    if (isInfoOpen()) {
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
