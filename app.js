// Entry point: wires the modules together and renders the first view.
import { typeName } from "./js/data.js?v=modules-54";
import { state } from "./js/state.js";
import { MAX_PARTS, escapeHtml, maxPartsFor } from "./js/model.js?v=modules-54";
import { loadProject, persist, initStorage, resumeLocalStorage } from "./js/storage.js?v=modules-54";
import { showToast } from "./js/ui.js?v=modules-54";
import { setHistoryContext, resetHistoryBase } from "./js/history.js?v=modules-54";
import { renderStage, renderElementById, applyZoom, replayClass, setStageContext } from "./js/stage.js?v=modules-54";
import { renderInspector, setInspectorContext } from "./js/inspector.js?v=modules-54";
import { getSelected, addElement, selectElement, bindInspectorActions, updateQuickActions } from "./js/elements.js?v=modules-54";
import { initCover, renderCover, renderCoverInspector, setClosed, setCoverContext } from "./js/cover.js?v=modules-54";
import { initToolbar } from "./js/toolbar.js?v=modules-54";
import { initKeyboard } from "./js/keyboard.js?v=modules-54";
import { initFileButtons, loadFromImport } from "./js/file.js?v=modules-54";
import { initPinchZoom } from "./js/pinch.js?v=modules-54";
import { initLibrary, keepRoomCopy } from "./js/library.js?v=modules-54";
import { initPrintButtons } from "./js/print.js?v=modules-54";
import { initCollab } from "./js/collab.js?v=modules-54";

setHistoryContext({
  showToast,
  loadFromImport,
  persist
});
setStageContext({
  addElement,
  getSelected,
  persist,
  renderCover,
  setClosed,
  selectElement,
  typeName
});
setInspectorContext({
  getProject: () => state.project,
  getSelected,
  updateQuickActions,
  persist,
  renderStage,
  renderElementById,
  renderCoverInspector,
  typeName,
  maxPartsFor,
  escapeHtml,
  MAX_PARTS
});
setCoverContext({
  applyZoom,
  renderStage,
  renderInspector,
  replayClass
});

state.project = await loadProject();

initFileButtons();
initToolbar();
initCover();
initKeyboard();
bindInspectorActions();
initPrintButtons(getSelected);
initPinchZoom();

renderStage();
renderInspector();
initStorage();
initLibrary();
applyZoom();
initCollab({
  renderStage,
  renderInspector,
  renderCover,
  updateQuickActions,
  resetHistoryBase,
  resumeLocalStorage,
  restoreOwnProject(project) {
    showProject(project);
    resetHistoryBase();
    persist();
  },
  async keepRoomCopy(room) {
    // True only where a single lapbook can be stored and it should be replaced.
    if (!await keepRoomCopy(room)) return;
    showProject(room);
    persist(true);
  }
});

function showProject(project) {
  state.project = Object.assign({}, project, { selectedId: null });
  document.getElementById("project-title").value = state.project.title;
  renderStage();
  renderInspector();
}

// Keeps a copy of the app for offline use.
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("Offline copy not available:", error);
  });
}
