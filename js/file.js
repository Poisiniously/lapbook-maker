// Export and import of .lapbook files (JSON inside).
import { t } from "./i18n.js?v=modules-54";
import { shrinkProjectImages } from "./image.js?v=modules-54";
import { isCollabActive } from "./collab.js?v=modules-54";
import { state } from "./state.js";
import { templates, MAX_ELEMENTS } from "./data.js?v=modules-54";
import { renderStage } from "./stage.js?v=modules-54";
import { renderInspector } from "./inspector.js?v=modules-54";
import { showToast, confirmAction } from "./ui.js?v=modules-54";
import { defaults, migrateType, normalizeElement, normalizeCover } from "./model.js?v=modules-54";
import { canAddLapbook, addLapbook } from "./library.js?v=modules-54";
import { persist, loadFailed } from "./storage.js?v=modules-54";
import { sanitizeExportFilename } from "./util.js?v=modules-54";

function download(filename, content, type) {
  const blob = new Blob([content], { type: type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

export function loadFromImport(parsed) {
  return {
    title: String(parsed.title != null ? parsed.title : t("Importiertes Lapbook")).slice(0, 60),
    paper: /^#[0-9a-f]{6}$/i.test(parsed.paper) ? parsed.paper : defaults.paper,
    guides: parsed.guides !== false,
    cover: normalizeCover(parsed.cover),
    selectedId: null,
    elements: parsed.elements.map(function (item) { return normalizeElement(item, true); })
  };
}

// Wires the export and import buttons. Called once by app.js.
export function initFileButtons() {
  const projectTitle = document.getElementById("project-title");
  document.getElementById("export-project").addEventListener("click", function () {
    const safeName = sanitizeExportFilename(state.project.title);
    download(safeName + ".lapbook", JSON.stringify({ format: "lapbook-maker", version: 2, title: state.project.title, paper: state.project.paper, guides: state.project.guides !== false, cover: normalizeCover(state.project.cover), elements: state.project.elements }, null, 2), "application/octet-stream");
    showToast(t("Lapbook exportiert"));
  });

  const importInput = document.getElementById("import-file");
  document.getElementById("import-project").addEventListener("click", function () { importInput.click(); });
  importInput.addEventListener("change", function () {
    const file = importInput.files && importInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async function () {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.elements)) throw new Error(t("Ungültige Lapbook-Datei"));
        if (parsed.elements.length > MAX_ELEMENTS) throw new Error(t("Die Datei enthält mehr als {n} Elemente.", { n: MAX_ELEMENTS }));
        const next = { title: String(parsed.title != null ? parsed.title : t("Importiertes Lapbook")).slice(0, 60), paper: parsed.paper, guides: parsed.guides !== false, cover: parsed.cover, elements: parsed.elements, selectedId: null };
        // Drop removed element types instead of rejecting the whole file.
        next.elements = next.elements.filter(function (item) { return !(item && item.type === "tab"); });
        const valid = next.elements.every(function (item) { return item && typeof item === "object" && Object.hasOwn(templates, migrateType(item.type)); });
        if (!valid) throw new Error(t("Die Datei enthält unbekannte Elemente."));

        const hasCover = Boolean(state.project.cover && (state.project.cover.drawing || state.project.cover.image));
        const hasCurrentProject = state.project.elements.length > 0 || hasCover || state.project.title !== defaults.title || state.project.paper !== defaults.paper || state.project.guides !== defaults.guides;
        // With several lapbooks the file becomes a new one, so nothing is replaced.
        if ((hasCurrentProject || loadFailed()) && canAddLapbook()) {
          const data = loadFromImport(next);
          delete data.selectedId;
          await addLapbook(data);
          importInput.value = "";
          return;
        }
        if (hasCurrentProject) {
          const ok = await confirmAction({
            title: t("Lapbook importieren?"),
            message: t("Der Import ersetzt dein aktuelles Lapbook. Möchtest du fortfahren?"),
            confirmLabel: t("Importieren"),
            danger: false
          });
          if (!ok) {
            showToast(t("Import abgebrochen"));
            importInput.value = "";
            return;
          }
        }

        const imported = loadFromImport(next);
        if (isCollabActive()) await shrinkProjectImages(imported);
        state.project = imported;
        projectTitle.value = state.project.title;
        renderStage();
        renderInspector();
        persist(true);
        showToast(t("Lapbook importiert"));
      } catch (error) {
        showToast(error.message || t("Datei konnte nicht importiert werden."));
      }
      importInput.value = "";
    };
    reader.onerror = function () { showToast(t("Datei konnte nicht gelesen werden.")); importInput.value = ""; };
    reader.readAsText(file);
  });
}
