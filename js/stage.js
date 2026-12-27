// Stage: element rendering on the paper, selection, dragging, zoom and the card popup.
import { t } from "./i18n.js?v=modules-46";
import { state } from "./state.js";
import { clamp } from "./util.js?v=modules-46";
import { isOutsideStage } from "./model.js?v=modules-46";
import { tintColor } from "./shapes.js?v=modules-46";
import { renderElement, getPanelTexts, syncToggleButton, syncBookletToggle, foldFlapTypes, bookletLeafCount, bladeAngles, pocketCards, fitPhotoFrame, syncStepbook, syncPullstrip, applyReach } from "./render.js?v=modules-46";
import { compressImageFile } from "./cover.js?v=modules-46";
import { MAX_PHOTO_IMAGE_LEN } from "./image.js?v=modules-46";
import { showToast } from "./ui.js?v=modules-46";
import { renderRemoteSelections } from "./collab.js?v=modules-46";

let suppressNextClick = false;
let suppressClickTimer = null;
const sweepTimers = new WeakMap();
let petalTop = 10;

// Touch browsers can fire the compatibility click well after pointerup, so the flag is
// cleared by the next pointerdown or a short fallback timer instead of a 0 ms timeout.
function armClickSuppression() {
  suppressNextClick = true;
  clearTimeout(suppressClickTimer);
  suppressClickTimer = setTimeout(function () { suppressNextClick = false; }, 350);
}

function clearClickSuppression() {
  suppressNextClick = false;
  clearTimeout(suppressClickTimer);
}

const app = {};
const stage = document.getElementById("lapbook-stage");
const stageElements = document.getElementById("stage-elements");
const stageEmpty = document.getElementById("stage-empty");
const elementCount = document.getElementById("element-count");
const selectionLabel = document.getElementById("selection-label");
const scaler = document.getElementById("canvas-scaler");
const zoomLabel = document.getElementById("zoom-label");
const paperColor = document.getElementById("paper-color");

// Called once by app.js with the functions this module needs from the rest of the app.
export function setStageContext(context) {
  Object.assign(app, context);
}

// Restarts a one-shot CSS animation class; it removes itself when the animation ends.
export function replayClass(node, className) {
  if (!node) return;
  node.classList.remove(className);
  void node.offsetWidth;
  node.classList.add(className);
  node.addEventListener("animationend", function done() {
    node.classList.remove(className);
    node.removeEventListener("animationend", done);
  });
}

export function renderStage() {
  stageElements.replaceChildren();
  state.project.elements.forEach(function (item, index) {
    stageElements.append(renderElement(item, index, state.project.selectedId === item.id));
  });
  stageEmpty.hidden = state.project.elements.length > 0;
  elementCount.textContent = String(state.project.elements.length);
  stage.style.backgroundColor = state.project.paper;
  stage.classList.toggle("guides-off", state.project.guides === false);
  const guideButton = document.getElementById("toggle-guides");
  if (guideButton) {
    guideButton.textContent = state.project.guides === false ? t("Linien: Aus") : t("Linien: An");
    guideButton.setAttribute("aria-pressed", String(state.project.guides !== false));
  }
  const settingsGuides = document.getElementById("settings-guides");
  if (settingsGuides) settingsGuides.checked = state.project.guides !== false;
  const settingsTitle = document.getElementById("settings-title");
  if (settingsTitle && document.activeElement !== settingsTitle) settingsTitle.value = state.project.title;
  paperColor.value = state.project.paper;
  document.querySelectorAll("[data-paper-swatch]").forEach(function (button) {
    button.classList.toggle("is-active", button.dataset.paperSwatch.toLowerCase() === state.project.paper.toLowerCase());
  });
  const selected = app.getSelected();
  selectionLabel.textContent = selected ? app.typeName(selected.type) : t("Nichts ausgewählt");
  if (app.renderCover) app.renderCover();
  renderRemoteSelections();
}

// Re-renders a single element in place; used for inspector edits so the rest of the stage stays untouched.
export function renderElementById(id) {
  const index = state.project.elements.findIndex(function (entry) { return entry.id === id; });
  const node = stageElements.querySelector('[data-id="' + id + '"]');
  if (index < 0 || !node) {
    renderStage();
    return;
  }
  node.replaceWith(renderElement(state.project.elements[index], index, state.project.selectedId === id));
  renderRemoteSelections();
}

const MIN_ZOOM = 0.6;
// High enough that the small text is readable on a phone.
const MAX_ZOOM = 4;

export function zoomStep(direction) {
  const step = state.zoom > 1.501 || (direction > 0 && state.zoom > 1.499) ? 0.5 : 0.1;
  state.zoom += direction * step;
  applyZoom();
}

export function applyZoom() {
  state.zoom = clamp(Number(state.zoom) || 1, MIN_ZOOM, MAX_ZOOM);
  scaler.style.maxWidth = "none";
  const baseWidth = state.closed ? 450 : 900;
  scaler.style.width = "min(" + Math.round(baseWidth * state.zoom) + "px, " + Math.round(state.zoom * 100) + "%)";
  zoomLabel.textContent = Math.round(state.zoom * 100) + "%";
  const zoomOut = document.getElementById("zoom-out");
  const zoomIn = document.getElementById("zoom-in");
  if (zoomOut) zoomOut.disabled = state.zoom <= MIN_ZOOM + 0.001;
  if (zoomIn) zoomIn.disabled = state.zoom >= MAX_ZOOM - 0.001;
}

const pocketModal = document.getElementById("pocket-modal");
const pocketModalTitle = document.getElementById("pocket-modal-title");
const pocketModalCard = document.getElementById("pocket-modal-card");
const pocketModalCount = document.getElementById("pocket-modal-count");
const pocketPrev = document.getElementById("pocket-prev");
const pocketNext = document.getElementById("pocket-next");
const pocketClose = document.getElementById("pocket-modal-close");

function renderPocketView() {
  const item = state.project.elements.find(function (entry) { return entry.id === state.pocketView.id; });
  if (!item) {
    closePocket();
    return;
  }
  const cards = getPanelTexts(item, 1);
  state.pocketView.index = clamp(state.pocketView.index, 0, cards.length - 1);
  pocketModalTitle.textContent = item.text;
  pocketModalCard.textContent = cards[state.pocketView.index];
  pocketModalCard.style.backgroundColor = tintColor(item.bg, 0.72);
  pocketModalCard.style.color = item.color;
  pocketModalCount.textContent = (state.pocketView.index + 1) + " / " + cards.length;
  pocketPrev.disabled = state.pocketView.index === 0;
  pocketNext.disabled = state.pocketView.index === cards.length - 1;
}

function openPocket(id) {
  state.pocketView = { id: id, index: 0, returnFocus: document.activeElement };
  renderPocketView();
  pocketModal.hidden = false;
  pocketClose.focus();
}

export function closePocket() {
  if (!state.pocketView) return;
  const returnFocus = state.pocketView.returnFocus;
  state.pocketView = null;
  pocketModal.hidden = true;
  if (returnFocus && typeof returnFocus.focus === "function") returnFocus.focus();
}

export function stepPocket(delta) {
  if (!state.pocketView) return;
  state.pocketView.index += delta;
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
    if (state.closed && app.setClosed) app.setClosed(false, false);
    app.addElement(button.dataset.add, button);
    if (button.dataset.add === "photo") {
      const photoInput = document.getElementById("element-image-input");
      if (photoInput) photoInput.click();
    }
    replayClass(button, "is-pulsing");
  });
});

stage.addEventListener("pointerdown", function (event) {
  // Only the primary button (or touch/pen contact) starts a state.drag.
  if (event.button !== 0 || event.isPrimary === false) return;
  clearClickSuppression();
  const itemNode = event.target.closest(".element");
  if (!itemNode || event.target.closest(".fold-toggle, [data-action='photo-upload']")) return;
  const itemId = itemNode.dataset.id;
  const panelTarget = event.target.closest("[data-action='panel-toggle']");
  const tapTarget = event.target.closest("[data-tap]");
  const panelIndex = panelTarget ? Number(panelTarget.dataset.panelIndex) : null;
  const tapToggle = Boolean(tapTarget);
  const tapDirection = (tapTarget || { dataset: {} }).dataset.tap;
  if (document.activeElement && document.activeElement !== document.body && !itemNode.contains(document.activeElement) && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  const item = state.project.elements.find(function (entry) { return entry.id === itemId; });
  if (!item) return;
  app.selectElement(item.id);
  const rect = stage.getBoundingClientRect();
  const turn = item.type === "wheel" ? startWheelTurn(item, event) : null;
  const blade = item.type === "fan1" && item.open ? startBladeTurn(item, event) : null;
  const pull = item.type === "pullstrip" ? startStripPull(item, event) : null;
  state.drag = {
    pull: pull,
    blade: blade,
    turn: turn,
    id: item.id,
    pointerId: event.pointerId,
    offsetX: event.clientX - rect.left - (item.x / 1000) * rect.width,
    offsetY: event.clientY - rect.top - (item.y / 700) * rect.height,
    fromX: item.x,
    fromY: item.y,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    panelIndex: panelIndex,
    // A tap (no movement) on a flap face, pocket, or booklet page opens or closes it.
    tapToggle: tapToggle,
    tapDirection: tapDirection
  };
  const liveNode = stageElements.querySelector('[data-id="' + item.id + '"]');
  if (liveNode) liveNode.setPointerCapture(event.pointerId);
  event.preventDefault();
});

stage.addEventListener("pointermove", function (event) {
  if (!state.drag || state.drag.pointerId !== event.pointerId) return;
  const item = state.project.elements.find(function (entry) { return entry.id === state.drag.id; });
  if (!item) return;
  if (!state.drag.moved && Math.abs(event.clientX - state.drag.startX) + Math.abs(event.clientY - state.drag.startY) < 5) return;
  state.drag.moved = true;
  if (state.drag.pull) {
    moveStrip(state.drag.pull, event);
    return;
  }
  if (state.drag.blade) {
    moveBlade(state.drag.blade, event);
    return;
  }
  if (state.drag.turn) {
    turnWheel(state.drag.turn, event);
    return;
  }
  const rect = stage.getBoundingClientRect();
  const x = ((event.clientX - rect.left - state.drag.offsetX) / rect.width) * 1000;
  const y = ((event.clientY - rect.top - state.drag.offsetY) / rect.height) * 700;
  item.x = Math.round(clamp(x, -item.w - 100, 1100));
  item.y = Math.round(clamp(y, -item.h - 100, 800));
  const xInput = document.getElementById("element-x");
  const yInput = document.getElementById("element-y");
  if (xInput) xInput.value = String(item.x);
  if (yInput) yInput.value = String(item.y);
  const node = stageElements.querySelector('[data-id="' + item.id + '"]');
  if (node) {
    node.classList.add("is-dragging");
    node.classList.toggle("is-outside-delete", isOutsideStage(item));
    node.style.left = (item.x / 10) + "%";
    node.style.top = (item.y / 7) + "%";
    applyReach(node, item);
  }
});

function pointerAngle(turn, event) {
  return Math.atan2(event.clientY - turn.cy, event.clientX - turn.cx) * 180 / Math.PI;
}

// Dragging inside the window turns the disc; dragging the cover still moves the wheel.
function startWheelTurn(item, event) {
  const node = stageElements.querySelector('[data-id="' + item.id + '"]');
  const disc = node && node.querySelector(".wheel-disc");
  if (!disc) return null;
  const box = node.getBoundingClientRect();
  const turn = { cx: box.left + box.width / 2, cy: box.top + box.height / 2 };
  const step = 360 / Math.max(2, getPanelTexts(item, 4).length);
  turn.start = pointerAngle(turn, event);
  // Angle from the window center, ignoring full turns.
  const offset = ((turn.start + 90 - item.rotation - step / 2) % 360 + 540) % 360 - 180;
  const distance = Math.hypot(event.clientX - turn.cx, event.clientY - turn.cy) / (node.offsetWidth / 2);
  if (Math.abs(offset) > step / 2 || distance < 0.26 || distance > 1) return null;
  turn.step = step;
  turn.from = Number(disc.dataset.spinDeg) || 0;
  turn.deg = turn.from;
  return turn;
}

function setDiscAngle(id, deg, dragging) {
  const disc = stageElements.querySelector('[data-id="' + id + '"] .wheel-disc');
  if (!disc) return;
  disc.style.transition = dragging ? "none" : "";
  disc.style.transform = "rotate(" + deg + "deg)";
  disc.dataset.spinDeg = String(deg);
}

function turnWheel(turn, event) {
  const delta = ((pointerAngle(turn, event) - turn.start) % 360 + 540) % 360 - 180;
  // Accumulate so the disc can pass the half turn without jumping.
  turn.deg += ((turn.from + delta - turn.deg) % 360 + 540) % 360 - 180;
  setDiscAngle(state.drag.id, turn.deg, true);
}

function snapWheel(id, turn) {
  const item = state.project.elements.find(function (entry) { return entry.id === id; });
  if (!item) return;
  const count = Math.round(360 / turn.step);
  const index = Math.round(-turn.deg / turn.step);
  item.spin = ((index % count) + count) % count;
  setDiscAngle(id, -index * turn.step, false);
  app.persist();
}

// An open fan blade swings around the rivet; the closed fan still moves as a whole.
function startBladeTurn(item, event) {
  const node = event.target.closest("[data-blade]");
  const pivot = node && node.parentElement.querySelector(".fan-pivot");
  if (!pivot) return null;
  const box = pivot.getBoundingClientRect();
  const blade = { id: item.id, index: Number(node.dataset.blade), node: node, cx: box.left + box.width / 2, cy: box.top + box.height / 2 };
  blade.start = pointerAngle(blade, event);
  blade.from = parseFloat(node.style.getPropertyValue("--fan-angle")) || 0;
  return blade;
}

function moveBlade(blade, event) {
  const delta = ((pointerAngle(blade, event) - blade.start) % 360 + 540) % 360 - 180;
  const angle = blade.from + delta;
  const angles = bladeAngles.get(blade.id) || [];
  angles[blade.index] = angle;
  bladeAngles.set(blade.id, angles);
  blade.node.style.transition = "none";
  blade.node.style.setProperty("--fan-angle", angle + "deg");
}

// Dragging the strip pulls it along the sleeve; dragging the sleeve moves the element.
function startStripPull(item, event) {
  const strip = event.target.closest(".pull-strip");
  if (!strip) return null;
  const count = strip.querySelectorAll(".pull-row").length;
  const angle = item.rotation * Math.PI / 180;
  const scale = stage.getBoundingClientRect().width / stage.offsetWidth;
  return {
    strip: strip,
    count: count,
    row: strip.offsetHeight * scale * 0.88 / count,
    // "Up" in the element's own (rotated) coordinates.
    upX: Math.sin(angle),
    upY: -Math.cos(angle),
    x: event.clientX,
    y: event.clientY,
    from: item.page || 0,
    value: item.page || 0
  };
}

function moveStrip(pull, event) {
  const distance = (event.clientX - pull.x) * pull.upX + (event.clientY - pull.y) * pull.upY;
  pull.value = clamp(pull.from + distance / pull.row, 0, pull.count);
  pull.strip.style.transition = "none";
  pull.strip.style.transform = "translateY(" + -(pull.value * 88 / pull.count) + "%)";
}

// Lets go on the nearest whole fact.
function snapStrip(id, pull) {
  const item = state.project.elements.find(function (entry) { return entry.id === id; });
  if (!item) return;
  item.page = Math.round(pull.value);
  item.open = item.page > 0;
  pull.strip.style.transition = "";
  const node = pull.strip.closest(".element");
  node.classList.toggle("is-open", item.open);
  syncPullstrip(pull.strip.parentElement, item);
  syncToggleButton(node, item);
  applyReach(node, item);
  app.persist();
}

// First tap pulls the front card out, the next one puts it at the back of the stack.
function pullPocketCard(item, node) {
  const card = node && node.querySelector(".pocket-card");
  if (!card) return;
  const layout = card.parentElement;
  if (!layout.classList.contains("is-pulled")) {
    layout.classList.add("is-pulled");
    return;
  }
  layout.classList.remove("is-pulled");
  const cards = getPanelTexts(item, 1);
  const next = ((pocketCards.get(item.id) || 0) + 1) % cards.length;
  pocketCards.set(item.id, next);
  // Swap the text once the card is back inside.
  setTimeout(function () { card.textContent = cards[next]; }, 350);
}

// Types whose single panels only depend on the panel's own classes.
const inPlacePanelTypes = new Set(["flipflap", "foldcross", "flower", "envelope"]);

function togglePanel(panelItem, panelNode, panelIndex) {
  const current = new Set(panelItem.openPanels || []);
  if (current.has(panelIndex)) {
    current.delete(panelIndex);
  } else {
    current.add(panelIndex);
  }
  panelItem.openPanels = Array.from(current).sort(function (a, b) { return a - b; });
  const panelToggle = panelNode && panelNode.querySelector('[data-action="panel-toggle"][data-panel-index="' + panelIndex + '"]');
  if (panelToggle && inPlacePanelTypes.has(panelItem.type)) {
    const isOpen = current.has(panelIndex);
    // Keep the node so the panel animates.
    panelToggle.classList.toggle("is-open", isOpen);
    panelToggle.setAttribute("aria-pressed", String(isOpen));
    // The petal closed last lies on top.
    if (panelItem.type === "flower") panelToggle.style.zIndex = isOpen ? "" : String(++petalTop);
    if (foldFlapTypes.has(panelItem.type)) {
      panelItem.open = current.size >= panelNode.querySelectorAll(".template-panel").length;
      panelNode.classList.toggle("is-open", panelItem.open);
      const layout = panelNode.querySelector(".catalog-layout");
      if (layout) layout.classList.toggle("is-open", panelItem.open);
      syncToggleButton(panelNode, panelItem);
    }
  } else {
    renderStage();
  }
  app.persist();
}

// A second finger turns the gesture into a zoom: undo what the first one has moved.
export function cancelDrag() {
  const drag = state.drag;
  if (!drag) return;
  state.drag = null;
  armClickSuppression();
  if (!drag.moved) return;
  const item = state.project.elements.find(function (entry) { return entry.id === drag.id; });
  if (item) {
    item.x = drag.fromX;
    item.y = drag.fromY;
  }
  renderStage();
}

function finishDrag(event) {
  if (!state.drag || (event && state.drag.pointerId !== event.pointerId)) return;
  const finished = state.drag;
  state.drag = null;
  const draggedNode = stageElements.querySelector('[data-id="' + finished.id + '"]');
  if (draggedNode) draggedNode.classList.remove("is-dragging");
  if (event && event.type === "pointerup") armClickSuppression();
  if (!finished.moved && event && event.type === "pointerup") {
    const item = state.project.elements.find(function (entry) { return entry.id === finished.id; });
    if (item && finished.panelIndex !== null) {
      const node = stageElements.querySelector('[data-id="' + item.id + '"]');
      togglePanel(item, node, finished.panelIndex);
      return;
    }
    if (item && finished.tapToggle) {
      toggleItem(item, finished.tapDirection);
      return;
    }
    return;
  }
  if (finished.moved && finished.pull) {
    snapStrip(finished.id, finished.pull);
    return;
  }
  if (finished.moved && finished.blade) {
    finished.blade.node.style.transition = "";
    return;
  }
  if (finished.moved && finished.turn) {
    snapWheel(finished.id, finished.turn);
    return;
  }
  if (finished.moved) {
    const moved = state.project.elements.find(function (entry) { return entry.id === finished.id; });
    if (moved && event && event.type === "pointerup" && isOutsideStage(moved)) {
      state.project.elements = state.project.elements.filter(function (entry) { return entry.id !== moved.id; });
      app.selectElement(null);
      renderStage();
      app.persist(true);
      showToast(t("Element entfernt"));
      return;
    }
    if (moved && isOutsideStage(moved)) {
      moved.x = clamp(moved.x, -moved.w + 1, 999);
      moved.y = clamp(moved.y, -moved.h + 1, 699);
      renderStage();
    }
    app.persist(true);
  }
}

// Turns one leaf forward or back; the toggle button turns forward page by page, and closes from the last spread.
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
    syncBookletToggle(node.querySelector(".fold-toggle"), next, total);
    applyReach(node, item);
  }
  app.persist();
}

// Opens or closes an element in place, so the CSS transition can play.
// The arrow turns one sheet further; tapping a heading flips the sheets above it; tapping a flipped sheet brings it back down.
function flipStepbook(item, node, direction) {
  const current = item.page || 0;
  const match = /^(step|back)-(\d+)$/.exec(direction || "");
  let next = current >= getPanelTexts(item, 4).length ? 0 : current + 1;
  if (match) next = match[1] === "back" ? Number(match[2]) : (current === Number(match[2]) ? 0 : Number(match[2]));
  item.page = next;
  item.open = next > 0;
  const layout = node && node.querySelector(".catalog-layout");
  if (!layout) {
    renderStage();
  } else {
    node.classList.toggle("is-open", item.open);
    layout.classList.toggle("is-open", item.open);
    syncStepbook(layout, item);
    syncToggleButton(node, item);
    applyReach(node, item);
  }
  app.persist();
}

function toggleItem(item, direction) {
  if (item.type === "pocket") {
    // The corner button and the keyboard open the large view.
    if (direction === "toggle") pullPocketCard(item, stageElements.querySelector('[data-id="' + item.id + '"]'));
    else openPocket(item.id);
    return;
  }
  const node = stageElements.querySelector('[data-id="' + item.id + '"]');
  if (item.type === "wheel") {
    const count = Math.max(2, getPanelTexts(item, 4).length);
    const step = 360 / count;
    item.spin = ((Math.round(Number(item.spin)) || 0) + 1) % count;
    const disc = node && node.querySelector(".wheel-disc");
    if (disc) {
      const currentDeg = Number(disc.dataset.spinDeg);
      const nextDeg = (Number.isFinite(currentDeg) ? currentDeg : 0) - step;
      disc.dataset.spinDeg = String(nextDeg);
      disc.style.transform = "rotate(" + nextDeg + "deg)";
    } else {
      renderStage();
    }
    app.persist();
    return;
  }
  if (item.type === "stepbook") {
    flipStepbook(item, node, direction);
    return;
  }
  if (item.type === "pullstrip") {
    const count = getPanelTexts(item, 4).length;
    item.page = (item.page || 0) >= count ? 0 : (item.page || 0) + 1;
    item.open = item.page > 0;
    const layout = node && node.querySelector(".catalog-layout");
    if (!layout) {
      renderStage();
    } else {
      node.classList.toggle("is-open", item.open);
      syncPullstrip(layout, item);
      syncToggleButton(node, item);
      applyReach(node, item);
    }
    app.persist();
    return;
  }
  if (item.type === "booklet") {
    turnBooklet(item, node, direction);
    return;
  }
  if (foldFlapTypes.has(item.type)) {
    // Toggle all flaps at once, one after another.
    const total = node ? node.querySelectorAll(".template-panel").length : getPanelTexts(item).length;
    const validOpen = (item.openPanels || []).filter(function (i) { return i >= 0 && i < total; });
    const allOpen = validOpen.length >= total;
    item.openPanels = allOpen ? [] : Array.from({ length: total }, function (_, index) { return index; });
    item.open = !allOpen;
    if (!node) {
      renderStage();
    } else {
      node.classList.toggle("is-open", item.open);
      const layout = node.querySelector(".catalog-layout");
      if (layout) {
        layout.classList.toggle("is-open", item.open);
        layout.classList.add("is-sweeping");
        clearTimeout(sweepTimers.get(layout));
        sweepTimers.set(layout, setTimeout(function () { layout.classList.remove("is-sweeping"); }, total * 70 + 550));
      }
      // Flower and cross flaps overlap: the one closed last has to open first.
      const reverse = item.open && (item.type === "flower" || item.type === "foldcross");
      node.querySelectorAll(".template-panel").forEach(function (panel) {
        panel.style.setProperty("--i", String(reverse ? total - 1 - Number(panel.dataset.panelIndex) : Number(panel.dataset.panelIndex)));
        const isOpen = item.openPanels.includes(Number(panel.dataset.panelIndex));
        if (!isOpen) panel.style.zIndex = "";
        panel.classList.toggle("is-open", isOpen);
        panel.setAttribute("aria-pressed", String(isOpen));
      });
      syncToggleButton(node, item);
    }
    app.persist();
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
    applyReach(node, item);
  }
  app.persist();
}

stage.addEventListener("pointerup", finishDrag);
stage.addEventListener("pointercancel", finishDrag);

stage.addEventListener("click", function (event) {
  if (suppressNextClick) {
    clearClickSuppression();
    return;
  }
  const photoUpload = event.target.closest('[data-action="photo-upload"]');
  if (photoUpload) {
    const photoNode = photoUpload.closest(".element");
    const photoItem = photoNode && state.project.elements.find(function (entry) { return entry.id === photoNode.dataset.id; });
    if (!photoItem) return;
    app.selectElement(photoItem.id);
    const fileInput = document.getElementById("element-image-input");
    if (fileInput) fileInput.click();
    return;
  }
  const panelToggle = event.target.closest('[data-action="panel-toggle"]');
  if (panelToggle) {
    const panelNode = panelToggle.closest(".element");
    const panelItem = state.project.elements.find(function (entry) { return entry.id === panelNode.dataset.id; });
    if (!panelItem) return;
    app.selectElement(panelItem.id);
    togglePanel(panelItem, panelNode, Number(panelToggle.dataset.panelIndex));
    return;
  }
  const toggle = event.target.closest('[data-action="toggle"]');
  if (toggle) {
    const node = toggle.closest(".element");
    const item = state.project.elements.find(function (entry) { return entry.id === node.dataset.id; });
    if (!item) return;
    app.selectElement(item.id);
    toggleItem(item);
    return;
  }
  if (!event.target.closest(".element")) {
    app.selectElement(null);
  }
});

function assignPhotoImage(item, file) {
  compressImageFile(file, MAX_PHOTO_IMAGE_LEN, function (dataUrl) {
    const probe = new Image();
    probe.onload = function () {
      item.image = dataUrl;
      fitPhotoFrame(item, probe.naturalWidth / probe.naturalHeight);
      renderStage();
      app.selectElement(item.id, true);
      app.persist(true);
      showToast(t("Bild hochgeladen"));
    };
    probe.src = dataUrl;
  });
}

const elementImageInput = document.getElementById("element-image-input");
if (elementImageInput) {
  elementImageInput.addEventListener("change", function () {
    const file = elementImageInput.files && elementImageInput.files[0];
    const item = app.getSelected();
    if (file && item && item.type === "photo") {
      assignPhotoImage(item, file);
    }
    elementImageInput.value = "";
  });
}

stage.addEventListener("dragover", function (event) {
  const photoNode = event.target.closest(".type-photo");
  if (!photoNode) return;
  event.preventDefault();
  photoNode.classList.add("is-dragover");
});

stage.addEventListener("dragleave", function (event) {
  const photoNode = event.target.closest(".type-photo");
  if (photoNode) photoNode.classList.remove("is-dragover");
});

stage.addEventListener("drop", function (event) {
  const photoNode = event.target.closest(".type-photo");
  if (!photoNode) return;
  photoNode.classList.remove("is-dragover");
  event.preventDefault();
  const item = state.project.elements.find(function (entry) { return entry.id === photoNode.dataset.id; });
  const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
  if (item && item.type === "photo" && file) {
    assignPhotoImage(item, file);
  }
});

stage.addEventListener("focusin", function (event) {
  const itemNode = event.target.closest(".element");
  if (!itemNode) return;
  const id = itemNode.dataset.id;
  if (id && state.project.selectedId !== id) {
    app.selectElement(id);
  }
});

stage.addEventListener("keydown", function (event) {
  if (event.target !== event.target.closest(".element")) return;
  if (event.key !== "Enter" && event.key !== " ") return;
  const item = state.project.elements.find(function (entry) { return entry.id === event.target.dataset.id; });
  if (!item) return;
  const hasToggle = Boolean(event.target.querySelector('[data-action="toggle"]'));
  if (!hasToggle) return;
  event.preventDefault();
  toggleItem(item);
});
