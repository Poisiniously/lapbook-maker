// Toolbar: title, paper color, guides, new and clear, zoom and undo/redo buttons.
import { state } from "./state.js";
import { clamp } from "./util.js?v=modules-26";
import { defaults, cloneData } from "./model.js?v=modules-26";
import { showToast, confirmAction } from "./ui.js?v=modules-26";
import { undo, redo } from "./history.js?v=modules-26";
import { replayClass, renderStage, applyZoom } from "./stage.js?v=modules-26";
import { renderInspector } from "./inspector.js?v=modules-26";
import { persist } from "./storage.js?v=modules-26";

export function initToolbar() {
  const stage = document.getElementById("lapbook-stage");
  const projectTitle = document.getElementById("project-title");
  const settingsTitle = document.getElementById("settings-title");
  const settingsGuides = document.getElementById("settings-guides");
  const paperColor = document.getElementById("paper-color");

  function setPaperColor(hex, forceStep) {
    state.project.paper = hex;
    paperColor.value = hex;
    stage.style.backgroundColor = hex;
    const coverNode = document.getElementById("lapbook-cover");
    if (coverNode) coverNode.style.backgroundColor = hex;
    document.querySelectorAll("[data-paper-swatch]").forEach(function (button) {
      button.classList.toggle("is-active", button.dataset.paperSwatch.toLowerCase() === hex.toLowerCase());
    });
    persist(forceStep);
  }

  function setProjectTitle(value) {
    state.project.title = String(value).slice(0, 60);
    if (projectTitle && projectTitle.value !== state.project.title) projectTitle.value = state.project.title;
    if (settingsTitle && settingsTitle.value !== state.project.title) settingsTitle.value = state.project.title;
    persist();
  }

  projectTitle.value = state.project.title;
  if (settingsTitle) settingsTitle.value = state.project.title;
  projectTitle.addEventListener("input", function () { setProjectTitle(projectTitle.value); });
  if (settingsTitle) settingsTitle.addEventListener("input", function () { setProjectTitle(settingsTitle.value); });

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

  if (settingsGuides) {
    settingsGuides.checked = state.project.guides !== false;
    settingsGuides.addEventListener("change", function () {
      state.project.guides = settingsGuides.checked;
      renderStage();
      persist(true);
    });
  }

  document.getElementById("new-project").addEventListener("click", async function () {
    const hasCover = Boolean(state.project.cover && (state.project.cover.drawing || state.project.cover.image));
    const hasUnsavedWork = state.project.elements.length > 0 || hasCover || state.project.title !== defaults.title || state.project.paper !== defaults.paper || state.project.guides !== defaults.guides;
    if (!hasUnsavedWork) {
      showToast("Dein Lapbook ist bereits leer");
      return;
    }
    const ok = await confirmAction({
      title: "Lapbook zurücksetzen?",
      message: "Alle Elemente und die Titelseite werden zurückgesetzt. Mit Strg+Z kannst du den Schritt rückgängig machen.",
      confirmLabel: "Reset",
      danger: true
    });
    if (!ok) return;
    state.project = cloneData(defaults);
    projectTitle.value = state.project.title;
    renderStage();
    renderInspector();
    persist(true);
    replayClass(state.closed ? document.getElementById("lapbook-cover") : stage, "paper-new");
    showToast("Lapbook zurückgesetzt");
  });

  document.getElementById("zoom-in").addEventListener("click", function () { state.zoom = clamp(state.zoom + 0.1, 0.6, 1.5); applyZoom(); });
  document.getElementById("zoom-out").addEventListener("click", function () { state.zoom = clamp(state.zoom - 0.1, 0.6, 1.5); applyZoom(); });
  document.getElementById("zoom-label").addEventListener("click", function () { state.zoom = 1; applyZoom(); });
  document.getElementById("zoom-fit").addEventListener("click", function () {
    // Fit the whole stage (10:7 open, 5:7 closed) into the visible workspace.
    const viewport = document.getElementById("canvas-viewport");
    const style = getComputedStyle(viewport);
    const availW = viewport.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const availH = viewport.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    const ratio = state.closed ? 1.4 : 0.7;
    const baseW = state.closed ? 450 : 900;
    const width = Math.min(availW, availH / ratio);
    state.zoom = clamp(width / Math.min(baseW, availW), 0.6, 1.5);
    applyZoom();
    viewport.scrollTo(0, 0);
  });
  document.getElementById("undo").addEventListener("click", undo);
  document.getElementById("redo").addEventListener("click", redo);
  const printBtn = document.getElementById("print-project");
  if (printBtn) printBtn.addEventListener("click", function () { window.print(); });
}
