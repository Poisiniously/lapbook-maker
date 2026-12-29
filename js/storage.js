// Saving and loading the project, plus the warning when another tab changed it.
import { t } from "./i18n.js?v=modules-49";
import { templates } from "./data.js?v=modules-49";
import { defaults, cloneData, migrateType, normalizeElement, normalizeCover, uid } from "./model.js?v=modules-49";
import { openStore } from "./store.js?v=modules-49";
import { projectSnapshot, historySnapshot, trackHistory, updateHistoryButtons } from "./history.js?v=modules-49";
import { showToast } from "./ui.js?v=modules-49";
import { isQuotaExceededError, storageErrorLabel } from "./util.js?v=modules-49";
import { isCollabActive, notifyCollabProjectChanged } from "./collab.js?v=modules-49";

import { state } from "./state.js";

const saveState = document.getElementById("save-state");
let store = null;
let loadError = false;

export async function loadProject() {
  store = await openStore();
  loadError = Boolean(store.failed);
  try {
    const stored = store.data;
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
  // Changes from other tabs: show the banner right away.
  store.watch(function () {
    if (!isCollabActive()) showConflict();
  });
  if (loadError) {
    saveState.classList.add("is-warning");
    saveState.innerHTML = '<span class="save-dot"></span> ' + t("Laden fehlgeschlagen");
    showToast(t("Gespeichertes Lapbook konnte nicht geladen werden. Es wird nicht überschrieben."));
  }
}

function showUnsaved(label) {
  saveState.classList.add("is-warning");
  saveState.innerHTML = '<span class="save-dot"></span> ' + label;
}

function showConflict() {
  showUnsaved(t("Nicht gespeichert"));
  showSyncBanner();
}

// "force" overwrites what another tab saved.
function save(data, force) {
  store.save(data, force, state.project.title).then(function (result) {
    // Another tab saved in the meantime: keep the work in memory and ask instead of overwriting.
    if (result === "conflict") {
      showConflict();
      return;
    }
    saveState.classList.remove("is-warning");
    saveState.innerHTML = ""; // only problems are shown
  }).catch(function (error) {
    showUnsaved(storageErrorLabel(error));
    console.warn("Could not save lapbook:", error);
    showToast(isQuotaExceededError(error)
      ? t("Speicher voll – exportiere dein Lapbook als Datei.")
      : t("Speichern im Browser blockiert – exportiere dein Lapbook als Datei."));
  });
}

// Saves right now, before switching to another lapbook. Returns "ok", "conflict" or "error".
export async function flush() {
  if (loadError) return "ok"; // do not overwrite what could not be read
  try {
    const result = await store.save(projectSnapshot(), false, state.project.title);
    if (result === "conflict") showConflict();
    return result;
  } catch (error) {
    console.warn("Could not save lapbook:", error);
    showToast(isQuotaExceededError(error)
      ? t("Speicher voll – exportiere dein Lapbook als Datei.")
      : t("Speichern im Browser blockiert – exportiere dein Lapbook als Datei."));
    return "error";
  }
}

export function loadFailed() {
  return loadError;
}

// The saved lapbooks; "multi" is false where only one can be kept.
export function getStore() {
  return store;
}

// Undo/redo: snapshots of the state.project, taken whenever it is saved.
export function persist(forceStep, overwrite) {
  trackHistory(historySnapshot(), forceStep === true);
  updateHistoryButtons();
  if (isCollabActive()) {
    notifyCollabProjectChanged(forceStep === true);
    return;
  }
  if (loadError) return; // keep the unreadable data
  save(projectSnapshot(), overwrite === true);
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
    syncBanner.hidden = true;
    persist(false, true);
  });
}

export function resumeLocalStorage() {
  if (syncBanner) syncBanner.hidden = true;
  persist(false, true);
}
