// Keyboard shortcuts: delete, undo/redo, arrow keys, duplicate and deselect.
import { isLibraryOpen, closeLibrary } from "./library.js?v=modules-47";
import { applyReach } from "./render.js?v=modules-47";
import { state } from "./state.js";
import { clamp, trapModalFocus } from "./util.js?v=modules-47";
import { isInfoOpen, closeInfo, isConfirmOpen, closeConfirm } from "./ui.js?v=modules-47";
import { isCollabOpen, closeCollabModal } from "./collab.js?v=modules-47";
import { undo, redo } from "./history.js?v=modules-47";
import { isPrintOpen, closePrint, printViewNode } from "./print.js?v=modules-47";
import { closePocket, stepPocket, applyZoom } from "./stage.js?v=modules-47";
import { persist } from "./storage.js?v=modules-47";
import { getSelected, selectElement, deleteSelected, duplicateSelected, copySelected, cutSelected, pasteClipboard } from "./elements.js?v=modules-47";

export function initKeyboard() {
  const stageElements = document.getElementById("stage-elements");
  const confirmModal = document.getElementById("confirm-modal");
  const collabModal = document.getElementById("collab-modal");
  const infoModal = document.getElementById("info-modal");
  const pocketModal = document.getElementById("pocket-modal");
  document.addEventListener("keydown", function (event) {
    // The lapbook list is below the confirm dialog and above everything else.
    if (isLibraryOpen() && !isConfirmOpen()) {
      if (event.key === "Escape") closeLibrary();
      return;
    }
    if (isConfirmOpen()) {
      if (event.key === "Escape") closeConfirm(false);
      else trapModalFocus(confirmModal, event);
      return;
    }
    if (isCollabOpen()) {
      if (event.key === "Escape") closeCollabModal();
      else trapModalFocus(collabModal, event);
      return;
    }
    if (isPrintOpen()) {
      // Keys must not reach the lapbook behind the print view.
      if (event.key === "Escape") closePrint();
      else trapModalFocus(printViewNode(), event);
      return;
    }
    if (isInfoOpen()) {
      if (event.key === "Escape") closeInfo();
      else trapModalFocus(infoModal, event);
      return;
    }
    if (state.pocketView) {
      // While the card popup is open, keys only flip or close it; nothing gets deleted.
      if (event.key === "Escape") closePocket();
      else if (event.key === "ArrowLeft") stepPocket(-1);
      else if (event.key === "ArrowRight") stepPocket(1);
      else trapModalFocus(pocketModal, event);
      return;
    }
    const target = event.target;
    const tag = target && target.tagName;
    const inputType = tag === "INPUT" ? String(target.type || "text").toLowerCase() : "";
    const nonTextInputs = new Set(["range", "checkbox", "radio", "color", "button", "submit", "reset", "file"]);
    const editing = (tag === "INPUT" && !nonTextInputs.has(inputType)) || tag === "TEXTAREA" || tag === "SELECT" || Boolean(target && target.isContentEditable);
    if (!editing && !state.closed && (event.key === "Delete" || event.key === "Backspace")) {
      event.preventDefault();
      deleteSelected();
      return;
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
    if (!editing && !state.closed && inputType !== "range" && !mod && !event.altKey && arrows[event.key] && getSelected()) {
      event.preventDefault();
      const item = getSelected();
      const step = event.shiftKey ? 10 : 1;
      item.x = clamp(item.x + arrows[event.key][0] * step, -item.w + 1, 999);
      item.y = clamp(item.y + arrows[event.key][1] * step, -item.h + 1, 699);
      const node = stageElements.querySelector('[data-id="' + item.id + '"]');
      if (node) {
        node.style.left = (item.x / 10) + "%";
        node.style.top = (item.y / 7) + "%";
        applyReach(node, item);
      }
      const xInput = document.getElementById("element-x");
      const yInput = document.getElementById("element-y");
      if (xInput) xInput.value = String(item.x);
      if (yInput) yInput.value = String(item.y);
      persist();
      return;
    }
    if (!editing && mod && event.key === "0") {
      event.preventDefault();
      state.zoom = 1;
      applyZoom();
      return;
    }
    if (state.closed) return;
    const key = event.key.toLowerCase();
    if (!editing && mod && key === "c" && !window.getSelection().toString() && getSelected()) {
      event.preventDefault();
      copySelected();
      return;
    }
    if (!editing && mod && key === "x" && !window.getSelection().toString() && getSelected()) {
      event.preventDefault();
      cutSelected();
      return;
    }
    if (!editing && mod && key === "v" && state.clipboard) {
      event.preventDefault();
      pasteClipboard();
      return;
    }
    if (!editing && mod && key === "d") {
      event.preventDefault();
      duplicateSelected();
      return;
    }
    if (!editing && event.key === "Escape") {
      selectElement(null);
    }
  });
}
