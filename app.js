// Entry point: wires the modules together and renders the first view.
import { typeName } from "./js/data.js?v=modules-7";
import { state } from "./js/state.js";
import { MAX_PARTS, escapeHtml, maxPartsFor } from "./js/model.js?v=modules-7";
import { loadProject, persist, initStorage } from "./js/storage.js?v=modules-7";
import { showToast } from "./js/ui.js?v=modules-7";
import { setHistoryContext } from "./js/history.js?v=modules-7";
import { renderStage, applyZoom, replayClass, setStageContext } from "./js/stage.js?v=modules-7";
import { renderInspector, setInspectorContext } from "./js/inspector.js?v=modules-7";
import { getSelected, addElement, selectElement, bindInspectorActions, updateQuickActions } from "./js/elements.js?v=modules-7";
import { initCover, renderCover, renderCoverInspector, setClosed, setCoverContext } from "./js/cover.js?v=modules-7";
import { initToolbar } from "./js/toolbar.js?v=modules-7";
import { initKeyboard } from "./js/keyboard.js?v=modules-7";
import { initFileButtons, loadFromImport } from "./js/file.js?v=modules-7";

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

state.project = loadProject();

initFileButtons();
initToolbar();
initCover();
initKeyboard();
bindInspectorActions();

renderStage();
renderInspector();
initStorage();
applyZoom();
