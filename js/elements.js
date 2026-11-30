// Element actions: add, duplicate, delete and change the stacking order.
import { state } from "./state.js";
import { clamp } from "./util.js?v=modules-7";
import { templates, vibrantColors, INK_COLOR, multiPartCounts, typeName } from "./data.js?v=modules-7";
import { MAX_ELEMENTS } from "./history.js?v=modules-7";
import { replayClass, renderStage } from "./stage.js?v=modules-7";
import { renderInspector } from "./inspector.js?v=modules-7";
import { showToast } from "./ui.js?v=modules-7";
import { uid, maxPartsFor } from "./model.js?v=modules-7";
import { persist } from "./storage.js?v=modules-7";

const stageElements = document.getElementById("stage-elements");
const selectionLabel = document.getElementById("selection-label");

export function getSelected() {
  return state.project.elements.find(function (item) { return item.id === state.project.selectedId; }) || null;
}

export function addElement(type) {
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

export function duplicateSelected() {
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

export function deleteSelected() {
  if (!state.project.selectedId) return;
  state.project.elements = state.project.elements.filter(function (item) { return item.id !== state.project.selectedId; });
  state.project.selectedId = null;
  renderStage();
  renderInspector();
  persist(true);
  showToast("Element entfernt");
}

export function moveLayer(direction) {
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

export function selectElement(id) {
  state.project.selectedId = id;
  stageElements.querySelectorAll(".element").forEach(function (node) {
    node.classList.toggle("selected", node.dataset.id === id);
  });
  const selected = getSelected();
  selectionLabel.textContent = selected ? (templates[selected.type] ? typeName(selected.type) : "Element") : "Nichts ausgewählt";
  renderInspector();
}

// Duplicate, delete and layer buttons in the inspector (also used for pocket cards).
export function bindInspectorActions() {
  const inspector = document.getElementById("inspector-content");
  inspector.addEventListener("click", function (event) {
    const button = event.target.closest("[data-inspector-action]");
    if (!button) return;
    const action = button.dataset.inspectorAction;
    if (action === "duplicate") duplicateSelected();
    if (action === "delete") deleteSelected();
    if (action === "front") moveLayer(1);
    if (action === "back") moveLayer(-1);
  });
}
