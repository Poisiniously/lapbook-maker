// Element actions: add, duplicate, delete and change the stacking order.
import { t } from "./i18n.js?v=modules-38";
import { state } from "./state.js";
import { clamp } from "./util.js?v=modules-38";
import { templates, vibrantColors, INK_COLOR, typeName, MAX_ELEMENTS } from "./data.js?v=modules-38";
import { replayClass, renderStage } from "./stage.js?v=modules-38";
import { renderInspector } from "./inspector.js?v=modules-38";
import { showToast } from "./ui.js?v=modules-38";
import { uid, cloneData, normalizeElement } from "./model.js?v=modules-38";
import { persist } from "./storage.js?v=modules-38";
import { notifyCollabSelection } from "./collab.js?v=modules-38";

const stageElements = document.getElementById("stage-elements");
const selectionLabel = document.getElementById("selection-label");

export function getSelected() {
  return state.project.elements.find(function (item) { return item.id === state.project.selectedId; }) || null;
}

export function updateQuickActions() {
  const printSelected = document.getElementById("print-selected");
  if (printSelected) printSelected.disabled = state.closed || !getSelected();
  const printAll = document.getElementById("print-all");
  if (printAll) printAll.disabled = !state.project.elements.length;
  const bar = document.getElementById("inspector-actions");
  if (!bar) return;
  const item = state.closed ? null : getSelected();
  const hasSelection = Boolean(item);
  const index = hasSelection ? state.project.elements.indexOf(item) : -1;
  const lastIndex = state.project.elements.length - 1;
  const states = {
    copy: !hasSelection,
    cut: !hasSelection,
    paste: state.closed || !state.clipboard,
    duplicate: !hasSelection,
    front: !hasSelection || index >= lastIndex,
    back: !hasSelection || index <= 0,
    delete: !hasSelection
  };
  bar.querySelectorAll("[data-inspector-action]").forEach(function (button) {
    const action = button.dataset.inspectorAction;
    if (Object.hasOwn(states, action)) button.disabled = states[action];
  });
}

function animateFlyOut(sourceButton, targetNode) {
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reducedMotion || !sourceButton || !targetNode || typeof targetNode.animate !== "function") {
    replayClass(targetNode, "pop-in");
    return;
  }
  const art = sourceButton.querySelector(".tool-art") || sourceButton;
  const sourceRect = art.getBoundingClientRect();
  const targetRect = targetNode.getBoundingClientRect();
  if (!sourceRect.width || !targetRect.width) {
    replayClass(targetNode, "pop-in");
    return;
  }

  const fromX = sourceRect.left + sourceRect.width / 2;
  const fromY = sourceRect.top + sourceRect.height / 2;
  const toX = targetRect.left + targetRect.width / 2;
  const toY = targetRect.top + targetRect.height / 2;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const arcLift = Math.min(-26, -Math.abs(dx) * 0.08);

  const ghost = document.createElement("div");
  ghost.className = "tool-fly-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.left = sourceRect.left + "px";
  ghost.style.top = sourceRect.top + "px";
  ghost.style.width = sourceRect.width + "px";
  ghost.style.height = sourceRect.height + "px";
  const svg = art.querySelector("svg");
  if (svg) ghost.append(svg.cloneNode(true));
  document.body.append(ghost);

  const ghostAnim = ghost.animate([
    { transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)", opacity: 1 },
    { transform: "translate3d(" + (dx * 0.55) + "px, " + (dy * 0.55 + arcLift) + "px, 0) scale(1.55) rotate(-7deg)", opacity: 0.95, offset: 0.55 },
    { transform: "translate3d(" + dx + "px, " + dy + "px, 0) scale(2.05) rotate(2deg)", opacity: 0 }
  ], {
    duration: 400,
    easing: "cubic-bezier(.22, 1, .36, 1)",
    fill: "forwards"
  });
  ghostAnim.onfinish = function () { ghost.remove(); };
  ghostAnim.oncancel = function () { ghost.remove(); };

  const startScale = clamp(sourceRect.width / targetRect.width, 0.25, 0.72);
  targetNode.animate([
    { translate: (-dx * 0.45) + "px " + (-dy * 0.45 + arcLift * 0.5) + "px", scale: String(startScale), opacity: 0 },
    { translate: (-dx * 0.06) + "px " + (-dy * 0.06 - 6) + "px", scale: "1.05", opacity: 1, offset: 0.72 },
    { translate: "0px 0px", scale: "1", opacity: 1 }
  ], {
    duration: 430,
    easing: "cubic-bezier(.2, .92, .3, 1)",
    fill: "none"
  });
}

export function addElement(type, sourceButton) {
  const template = templates[type];
  if (!template) return;
  if (state.project.elements.length >= MAX_ELEMENTS) {
    showToast(t("Maximal {n} Elemente möglich.", { n: MAX_ELEMENTS }));
    return;
  }
  const count = state.project.elements.length;
  const item = normalizeElement(Object.assign({}, template, {
    bg: type === "photo" ? template.bg : vibrantColors[Math.floor(Math.random() * vibrantColors.length)],
    color: INK_COLOR,
    x: clamp(120 + (count % 5) * 38, 0, 1000 - template.w),
    y: clamp(100 + (count % 4) * 35, 0, 700 - template.h),
    rotation: 0,
    open: false,
    openPanels: [],
    centerSidesAuto: true
  }), true);
  state.project.elements.push(item);
  state.project.selectedId = item.id;
  renderStage();
  renderInspector();
  persist(true);
  notifyCollabSelection(item.id);
  animateFlyOut(sourceButton, stageElements.querySelector('[data-id="' + item.id + '"]'));
  showToast(t("{name} hinzugefügt", { name: typeName(type) }));
}

export function copySelected() {
  const item = getSelected();
  if (!item) return;
  state.clipboard = cloneData(item);
  state.clipboardFromCut = false;
  state.pasteCount = 0;
  updateQuickActions();
  showToast(t("Element kopiert"));
}

export function cutSelected() {
  const item = getSelected();
  if (!item) return;
  state.clipboard = cloneData(item);
  state.clipboardFromCut = true;
  state.pasteCount = 0;
  state.project.elements = state.project.elements.filter(function (entry) { return entry.id !== item.id; });
  state.project.selectedId = null;
  renderStage();
  renderInspector();
  persist(true);
  notifyCollabSelection(null);
  showToast(t("Element ausgeschnitten"));
}

export function pasteClipboard() {
  if (!state.clipboard) return;
  if (state.project.elements.length >= MAX_ELEMENTS) {
    showToast(t("Maximal {n} Elemente möglich.", { n: MAX_ELEMENTS }));
    return;
  }
  const offset = state.clipboardFromCut && state.pasteCount === 0 ? 0 : 24 * (state.pasteCount + 1);
  const copy = Object.assign(cloneData(state.clipboard), {
    id: uid(),
    x: clamp(state.clipboard.x + offset, 0, 1000 - state.clipboard.w),
    y: clamp(state.clipboard.y + offset, 0, 700 - state.clipboard.h),
    open: false,
    openPanels: [],
    page: ["booklet", "stepbook", "pullstrip"].includes(state.clipboard.type) ? 0 : state.clipboard.page
  });
  state.pasteCount += 1;
  const selectedIndex = state.project.elements.findIndex(function (entry) { return entry.id === state.project.selectedId; });
  if (selectedIndex >= 0) state.project.elements.splice(selectedIndex + 1, 0, copy);
  else state.project.elements.push(copy);
  state.project.selectedId = copy.id;
  renderStage();
  renderInspector();
  persist(true);
  notifyCollabSelection(copy.id);
  replayClass(stageElements.querySelector('[data-id="' + copy.id + '"]'), "pop-in");
  showToast(t("Element eingefügt"));
}

export function duplicateSelected() {
  const item = getSelected();
  if (!item) return;
  if (state.project.elements.length >= MAX_ELEMENTS) {
    showToast(t("Maximal {n} Elemente möglich.", { n: MAX_ELEMENTS }));
    return;
  }
  const copy = Object.assign({}, item, {
    id: uid(),
    x: clamp(item.x + 25, 0, 1000 - item.w),
    y: clamp(item.y + 25, 0, 700 - item.h),
    open: false,
    openPanels: [],
    page: ["booklet", "stepbook", "pullstrip"].includes(item.type) ? 0 : item.page,
    parts: Array.isArray(item.parts) ? item.parts.slice() : item.parts
  });
  const index = state.project.elements.indexOf(item);
  state.project.elements.splice(index + 1, 0, copy);
  state.project.selectedId = copy.id;
  renderStage();
  renderInspector();
  persist(true);
  notifyCollabSelection(copy.id);
  replayClass(stageElements.querySelector('[data-id="' + copy.id + '"]'), "pop-in");
  showToast(t("Element dupliziert"));
}

export function deleteSelected() {
  if (!state.project.selectedId) return;
  state.project.elements = state.project.elements.filter(function (item) { return item.id !== state.project.selectedId; });
  state.project.selectedId = null;
  renderStage();
  renderInspector();
  persist(true);
  notifyCollabSelection(null);
  showToast(t("Element entfernt"));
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

// Skips all work when the id is already selected; force = true re-renders the inspector anyway.
export function selectElement(id, force) {
  if (!force && state.project.selectedId === id) return;
  state.project.selectedId = id;
  stageElements.querySelectorAll(".element").forEach(function (node) {
    node.classList.toggle("selected", node.dataset.id === id);
  });
  const selected = getSelected();
  selectionLabel.textContent = selected ? typeName(selected.type) : t("Nichts ausgewählt");
  renderInspector();
  notifyCollabSelection(id);
}

// Top quick-action bar in the Eigenschaften sidebar.
export function bindInspectorActions() {
  const actionsBar = document.getElementById("inspector-actions");
  if (!actionsBar) return;
  actionsBar.addEventListener("click", function (event) {
    const button = event.target.closest("[data-inspector-action]");
    if (!button || button.disabled) return;
    const action = button.dataset.inspectorAction;
    if (action === "copy") copySelected();
    else if (action === "cut") cutSelected();
    else if (action === "paste") pasteClipboard();
    else if (action === "duplicate") duplicateSelected();
    else if (action === "delete") deleteSelected();
    else if (action === "front") moveLayer(1);
    else if (action === "back") moveLayer(-1);
  });
  updateQuickActions();
}
