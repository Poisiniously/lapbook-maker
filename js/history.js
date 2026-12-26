// Undo and redo: snapshots of the project, grouped so quick changes form one step.
import { t } from "./i18n.js?v=modules-40";
import { state } from "./state.js";
import { historySignature } from "./model.js?v=modules-40";
import { packProject, unpackProject, prunePictures } from "./pictures.js?v=modules-40";
import { renderStage } from "./stage.js?v=modules-40";
import { renderInspector } from "./inspector.js?v=modules-40";

const app = {};
const projectTitleInput = document.getElementById("project-title");

// Called once by app.js with the functions this module needs from the rest of the app.
export function setHistoryContext(context) {
  Object.assign(app, context);
}

export const history = { undo: [], redo: [], last: null, lastTime: 0, restoring: false };

function projectFields() {
  return { title: state.project.title, paper: state.project.paper, guides: state.project.guides !== false, cover: state.project.cover, elements: state.project.elements };
}

// The full project as saved to disk.
export function projectSnapshot() {
  return JSON.stringify(projectFields());
}

// The light version for undo and redo.
export function historySnapshot() {
  return packProject(projectFields());
}

function prune() {
  prunePictures(history.undo.concat(history.redo, history.last));
}

// forceStep = true: this change is its own undo step (add, delete, drag, ...).
export function trackHistory(snapshot, forceStep) {
  if (history.restoring) return;
  if (history.last === null) { history.last = snapshot; return; }
  if (historySignature(snapshot) === historySignature(history.last)) { history.last = snapshot; return; }
  const now = Date.now();
  let dropped = history.redo.length > 0;
  // Changes in quick succession (typing, sliders) share one undo step.
  if (forceStep || now - history.lastTime > 700 || history.undo.length === 0) {
    history.undo.push(history.last);
    if (history.undo.length > 60) {
      history.undo.shift();
      dropped = true;
    }
  }
  history.lastTime = now;
  history.redo.length = 0;
  history.last = snapshot;
  if (dropped) prune();
}

export function updateHistoryButtons() {
  const undoButton = document.getElementById("undo");
  const redoButton = document.getElementById("redo");
  if (undoButton) undoButton.disabled = history.undo.length === 0;
  if (redoButton) redoButton.disabled = history.redo.length === 0;
}

export function resetHistoryBase() {
  history.undo.length = 0;
  history.redo.length = 0;
  history.last = historySnapshot();
  history.lastTime = 0;
  prune();
  updateHistoryButtons();
}

function stepHistory(from, to, emptyMessage) {
  if (!from.length) { app.showToast(emptyMessage); return; }
  const target = from.pop();
  to.push(history.last);
  const parsed = unpackProject(target);
  const selectedId = state.project.selectedId;
  state.project = app.loadFromImport({ title: parsed.title, paper: parsed.paper, guides: parsed.guides, cover: parsed.cover, elements: parsed.elements });
  // Keep ids stable so the selection survives.
  state.project.elements.forEach(function (item, index) { item.id = parsed.elements[index].id; });
  state.project.selectedId = state.project.elements.some(function (item) { return item.id === selectedId; }) ? selectedId : null;
  projectTitleInput.value = state.project.title;
  history.last = historySnapshot();
  history.lastTime = 0;
  history.restoring = true;
  renderStage();
  renderInspector();
  app.persist();
  history.restoring = false;
}

export function undo() { stepHistory(history.undo, history.redo, t("Nichts zum Rückgängigmachen")); }
export function redo() { stepHistory(history.redo, history.undo, t("Nichts zum Wiederholen")); }
