// Small DOM and math helpers shared by the rendering modules.
import { t } from "./i18n.js?v=modules-54";

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function makeLabel(text, className) {
  const label = document.createElement("div");
  label.className = className || "element-label";
  label.textContent = text;
  return label;
}

export function sanitizeExportFilename(title) {
  return String(title || "lapbook")
    .trim()
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase() || "lapbook";
}

export function isQuotaExceededError(error) {
  if (!error || typeof error !== "object") return false;
  return error.name === "QuotaExceededError"
    || error.name === "NS_ERROR_DOM_QUOTA_REACHED"
    || error.code === 22
    || error.code === 1014;
}

export function storageErrorLabel(error) {
  return isQuotaExceededError(error) ? t("Speicher voll") : t("Speichern blockiert");
}

const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function trapModalFocus(modal, event) {
  if (!modal || event.key !== "Tab") return;
  const focusable = Array.from(modal.querySelectorAll(FOCUSABLE_SELECTOR)).filter(function (el) {
    return el.offsetParent !== null;
  });
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey) {
    if (document.activeElement === first || !modal.contains(document.activeElement)) {
      event.preventDefault();
      last.focus();
    }
  } else if (document.activeElement === last || !modal.contains(document.activeElement)) {
    event.preventDefault();
    first.focus();
  }
}
