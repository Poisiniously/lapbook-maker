// Saving and loading the project in localStorage, plus the warning when another tab changed it.
import { t } from "./i18n.js?v=modules-40";
import { templates } from "./data.js?v=modules-40";
import { defaults, cloneData, migrateType, normalizeElement, normalizeCover, uid } from "./model.js?v=modules-40";
import { projectSnapshot, historySnapshot, trackHistory, updateHistoryButtons } from "./history.js?v=modules-40";
import { showToast } from "./ui.js?v=modules-40";
import { isQuotaExceededError, storageErrorLabel } from "./util.js?v=modules-40";
import { isCollabActive, notifyCollabProjectChanged } from "./collab.js?v=modules-40";

const STORAGE_KEY = "lapbook-maker-project-v1";
const saveState = document.getElementById("save-state");
// Raw text of the last save or load in this tab; used to detect changes from other tabs.
let lastStored = null;
let loadError = false;

function readStored() {
  try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
}

export function loadProject() {
  loadError = false;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    lastStored = stored;
    if (!stored) return cloneData(defaults);
    const parsed = JSON.parse(stored);
    if (!parsed || !Array.isArray(parsed.elements)) {
      loadError = true;
      return cloneData(defaults);
    }

    const usedIds = new Set();
    const elements = parsed.elements
      .filter(function (item) { return item && Object.hasOwn(templates, migrateType(item.type)) && typeof item.id === "string" && item.id; })
      .map(function (item) {
        const normalized = normalizeElement(item, false);
        if (usedIds.has(normalized.id)) normalized.id = uid();
        usedIds.add(normalized.id);
        return normalized;
      });

    return {
      title: String(parsed.title != null ? parsed.title : defaults.title).slice(0, 60),
      paper: /^#[0-9a-f]{6}$/i.test(parsed.paper) ? parsed.paper : defaults.paper,
      guides: parsed.guides !== false,
      cover: normalizeCover(parsed.cover),
      elements: elements,
      selectedId: null
    };
  } catch (error) {
    loadError = true;
    console.warn("Could not load saved lapbook:", error);
    return cloneData(defaults);
  }
}

export function initStorage() {
  trackHistory(historySnapshot(), false);
  updateHistoryButtons();
  if (loadError) {
    saveState.classList.add("is-warning");
    saveState.innerHTML = '<span class="save-dot"></span> ' + t("Laden fehlgeschlagen");
    showToast(t("Gespeichertes Lapbook konnte nicht geladen werden."));
  }
}

// Undo/redo: snapshots of the state.project, taken whenever it is saved.
export function persist(forceStep) {
  const snapshot = projectSnapshot();
  trackHistory(historySnapshot(), forceStep === true);
  updateHistoryButtons();
  if (isCollabActive()) {
    notifyCollabProjectChanged(forceStep === true);
    return;
  }
  // Another tab saved in the meantime: keep the work in memory and ask instead of overwriting.
  const current = readStored();
  if (current !== lastStored) {
    saveState.classList.add("is-warning");
    saveState.innerHTML = '<span class="save-dot"></span> ' + t("Nicht gespeichert");
    showSyncBanner();
    return;
  }
  try {
    localStorage.setItem(STORAGE_KEY, snapshot);
    lastStored = snapshot;
    saveState.classList.remove("is-warning");
    saveState.innerHTML = ""; // only problems are shown
  } catch (error) {
    saveState.classList.add("is-warning");
    const label = storageErrorLabel(error);
    saveState.innerHTML = '<span class="save-dot"></span> ' + label;
    console.warn("Could not save lapbook:", error);
    showToast(isQuotaExceededError(error)
      ? t("Speicher voll – exportiere dein Lapbook als Datei.")
      : t("Speichern im Browser blockiert – exportiere dein Lapbook als Datei."));
  }
}

const syncBanner = document.getElementById("sync-banner");

function showSyncBanner() {
  if (syncBanner) syncBanner.hidden = false;
}

if (syncBanner) {
  document.getElementById("sync-reload").addEventListener("click", function () {
    // Load the other tab's version from storage.
    location.reload();
  });
  document.getElementById("sync-overwrite").addEventListener("click", function () {
    // Accept the other tab's version as the base and save this tab's work on top of it.
    lastStored = readStored();
    syncBanner.hidden = true;
    persist();
  });
}

export function resumeLocalStorage() {
  lastStored = readStored();
  if (syncBanner) syncBanner.hidden = true;
  persist(false);
}

// Changes from other tabs arrive as storage events; show the banner right away.
window.addEventListener("storage", function (event) {
  if (isCollabActive()) return;
  if (event.key !== null && event.key !== STORAGE_KEY) return;
  if (event.newValue === lastStored) return;
  saveState.classList.add("is-warning");
  saveState.innerHTML = '<span class="save-dot"></span> ' + t("Nicht gespeichert");
  showSyncBanner();
});
