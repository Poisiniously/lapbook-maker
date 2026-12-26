// Two fingers on the workspace zoom and pan the lapbook; one finger keeps dragging shapes.
import { state } from "./state.js";
import { applyZoom, cancelDrag } from "./stage.js?v=modules-37";

export function initPinchZoom() {
  const viewport = document.querySelector(".canvas-viewport");
  const scaler = document.getElementById("canvas-scaler");
  const stage = document.getElementById("lapbook-stage");
  let pinch = null;

  function measure(touches) {
    const a = touches[0], b = touches[1];
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1
    };
  }

  viewport.addEventListener("touchstart", function (event) {
    // Two fingers on the cover painting stay with the brush.
    if (event.touches.length !== 2 || event.target.closest(".cover-canvas")) return;
    cancelDrag();
    const now = measure(event.touches);
    const rect = stage.getBoundingClientRect();
    pinch = {
      distance: now.distance,
      zoom: state.zoom,
      // The spot of the paper between the two fingers.
      fx: (now.x - rect.left) / rect.width,
      fy: (now.y - rect.top) / rect.height
    };
    scaler.style.transition = "none";
  }, { passive: true });

  viewport.addEventListener("touchmove", function (event) {
    if (!pinch || event.touches.length < 2) return;
    event.preventDefault();
    const now = measure(event.touches);
    state.zoom = pinch.zoom * now.distance / pinch.distance;
    applyZoom();
    // Scroll so that the same spot stays between the fingers.
    const rect = stage.getBoundingClientRect();
    viewport.scrollLeft += rect.left + pinch.fx * rect.width - now.x;
    const dy = rect.top + pinch.fy * rect.height - now.y;
    const before = viewport.scrollTop;
    viewport.scrollTop += dy;
    const rest = dy - (viewport.scrollTop - before);
    if (Math.abs(rest) >= 1) window.scrollBy({ top: rest, behavior: "instant" });
  }, { passive: false });

  function end(event) {
    if (!pinch || event.touches.length >= 2) return;
    pinch = null;
    scaler.style.transition = "";
  }
  viewport.addEventListener("touchend", end);
  viewport.addEventListener("touchcancel", end);
}
