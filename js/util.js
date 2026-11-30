// Small DOM and math helpers shared by the rendering modules.
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function makeLabel(text, className) {
  const label = document.createElement("div");
  label.className = className || "element-label";
  label.textContent = text;
  return label;
}
