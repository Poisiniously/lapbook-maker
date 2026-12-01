// Toolbar: title, paper color, guides, new and clear, zoom and undo/redo buttons.
import { state } from "./state.js";
import { clamp } from "./util.js?v=modules-7";
import { defaults, cloneData } from "./model.js?v=modules-7";
import { showToast, confirmAction } from "./ui.js?v=modules-7";
import { undo, redo } from "./history.js?v=modules-7";
import { replayClass, renderStage, applyZoom } from "./stage.js?v=modules-7";
import { renderInspector } from "./inspector.js?v=modules-7";
import { persist } from "./storage.js?v=modules-7";

export function initToolbar() {
  const stage = document.getElementById("lapbook-stage");
  const projectTitle = document.getElementById("project-title");
  const paperColor = document.getElementById("paper-color");

  function setPaperColor(hex, forceStep) {
    state.project.paper = hex;
    paperColor.value = hex;
    stage.style.backgroundColor = hex;
    document.querySelectorAll("[data-paper-swatch]").forEach(function (button) {
      button.classList.toggle("is-active", button.dataset.paperSwatch.toLowerCase() === hex.toLowerCase());
    });
    persist(forceStep);
  }

  projectTitle.value = state.project.title;
  projectTitle.addEventListener("input", function () {
    state.project.title = projectTitle.value.slice(0, 60);
    persist();
  });

  paperColor.addEventListener("input", function () {
    setPaperColor(paperColor.value, false);
  });

  document.querySelectorAll("[data-paper-swatch]").forEach(function (button) {
    button.addEventListener("click", function () {
      setPaperColor(button.dataset.paperSwatch, true);
    });
  });

  document.getElementById("toggle-guides").addEventListener("click", function () {
    state.project.guides = state.project.guides === false;
    renderStage();
    persist(true);
  });

  document.getElementById("new-project").addEventListener("click", async function () {
    const hasUnsavedWork = state.project.elements.length > 0 || state.project.title !== defaults.title || state.project.paper !== defaults.paper || state.project.guides !== defaults.guides;
    if (hasUnsavedWork) {
      const ok = await confirmAction({
        title: "Neues Lapbook starten?",
        message: "Dein aktuelles Lapbook wird ersetzt. Exportiere es vorher als Datei, wenn du es behalten möchtest.",
        confirmLabel: "Neu starten",
        danger: true
      });
      if (!ok) return;
    }
    state.project = cloneData(defaults);
    projectTitle.value = state.project.title;
    renderStage();
    renderInspector();
    persist(true);
    replayClass(stage, "paper-new");
    showToast("Neues Lapbook erstellt");
  });

  document.getElementById("clear-all").addEventListener("click", async function () {
    if (state.project.elements.length === 0) {
      showToast("Die Arbeitsfläche ist bereits leer");
      return;
    }
    const ok = await confirmAction({
      title: "Alle Elemente löschen?",
      message: "Alle Elemente werden von der Arbeitsfläche entfernt. Mit Strg+Z kannst du den Schritt rückgängig machen.",
      confirmLabel: "Alles löschen",
      danger: true
    });
    if (!ok) return;
    state.project.elements = [];
    state.project.selectedId = null;
    renderStage();
    renderInspector();
    persist(true);
    showToast("Alle Elemente gelöscht");
  });

  document.getElementById("zoom-in").addEventListener("click", function () { state.zoom = clamp(state.zoom + 0.1, 0.6, 1.5); applyZoom(); });
  document.getElementById("zoom-out").addEventListener("click", function () { state.zoom = clamp(state.zoom - 0.1, 0.6, 1.5); applyZoom(); });
  document.getElementById("zoom-label").addEventListener("click", function () { state.zoom = 1; applyZoom(); });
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
}
