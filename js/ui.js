// Toast, info popup, theme toggle and the build version shown in the header.
import { setIcon } from "./icons.js?v=modules-54";
import { t, lang, switchLanguage } from "./i18n.js?v=modules-54";
import { templateInfo, typeName } from "./data.js?v=modules-54";
import { escapeHtml } from "./model.js?v=modules-54";
import { parseVersionInfo, formatBuildDate } from "./version-info.js?v=modules-54";

const toast = document.getElementById("toast");
const inspectorPanel = document.getElementById("inspector-content");
const infoModal = document.getElementById("info-modal");
const infoBody = document.getElementById("info-modal-body");
const infoTitle = document.getElementById("info-modal-title");
let infoReturnFocus = null;
let toastTimer = null;

export function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toast.classList.remove("visible"); }, 2300);
}

function openInfo(type) {
  const info = templateInfo[type];
  if (!info) return;
  infoTitle.textContent = typeName(type);
  infoBody.innerHTML = '<p>' + escapeHtml(info.what) + '</p><h3>' + t("So bastelst du es") + '</h3><ol>' +
    info.steps.map(function (step) { return '<li>' + escapeHtml(step) + '</li>'; }).join("") +
    '</ol><p class="info-tip"><strong>' + t("Tipp:") + '</strong> ' + escapeHtml(info.tip) + '</p>';
  infoReturnFocus = document.activeElement;
  infoModal.hidden = false;
  document.getElementById("info-modal-close").focus();
}

export function isInfoOpen() {
  return !infoModal.hidden;
}

export function closeInfo() {
  infoModal.hidden = true;
  if (infoReturnFocus && typeof infoReturnFocus.focus === "function") infoReturnFocus.focus();
  infoReturnFocus = null;
}

const confirmModal = document.getElementById("confirm-modal");
const confirmTitle = document.getElementById("confirm-modal-title");
const confirmMessage = document.getElementById("confirm-modal-message");
const confirmOk = document.getElementById("confirm-ok");
const confirmCancel = document.getElementById("confirm-cancel");
const confirmClose = document.getElementById("confirm-modal-close");
let confirmResolve = null;
let confirmReturnFocus = null;

export function confirmAction(options) {
  if (!confirmModal) return Promise.resolve(false);
  if (confirmResolve) closeConfirm(false);
  confirmTitle.textContent = options.title || t("Bestätigen");
  confirmMessage.textContent = options.message || "";
  confirmOk.textContent = options.confirmLabel || t("Fortfahren");
  confirmCancel.textContent = options.cancelLabel || t("Abbrechen");
  confirmOk.className = options.danger ? "button button-danger" : "button button-accent";
  confirmReturnFocus = document.activeElement;
  confirmModal.hidden = false;
  confirmOk.focus();
  return new Promise(function (resolve) { confirmResolve = resolve; });
}

export function isConfirmOpen() {
  return Boolean(confirmModal && !confirmModal.hidden);
}

export function closeConfirm(result) {
  if (!confirmModal || confirmModal.hidden) return;
  confirmModal.hidden = true;
  const resolve = confirmResolve;
  confirmResolve = null;
  if (confirmReturnFocus && typeof confirmReturnFocus.focus === "function") confirmReturnFocus.focus();
  confirmReturnFocus = null;
  if (resolve) resolve(Boolean(result));
}

if (confirmModal) {
  confirmOk.addEventListener("click", function () { closeConfirm(true); });
  confirmCancel.addEventListener("click", function () { closeConfirm(false); });
  confirmClose.addEventListener("click", function () { closeConfirm(false); });
  confirmModal.addEventListener("click", function (event) { if (event.target === confirmModal) closeConfirm(false); });
}

document.getElementById("info-modal-close").addEventListener("click", closeInfo);
infoModal.addEventListener("click", function (event) { if (event.target === infoModal) closeInfo(); });
inspectorPanel.addEventListener("click", function (event) {
  const button = event.target.closest("[data-info-type]");
  if (button) openInfo(button.dataset.infoType);
});

const settingsModal = document.getElementById("settings-modal");
const settingsButton = document.getElementById("settings-button");
const settingsClose = document.getElementById("settings-modal-close");
let settingsReturnFocus = null;

export function openSettings() {
  if (!settingsModal) return;
  settingsReturnFocus = document.activeElement;
  settingsModal.hidden = false;
  if (settingsClose) settingsClose.focus();
}

export function isSettingsOpen() {
  return Boolean(settingsModal && !settingsModal.hidden);
}

export function closeSettings() {
  if (!settingsModal || settingsModal.hidden) return;
  settingsModal.hidden = true;
  if (settingsReturnFocus && typeof settingsReturnFocus.focus === "function") settingsReturnFocus.focus();
  settingsReturnFocus = null;
}

if (settingsButton) settingsButton.addEventListener("click", openSettings);
if (settingsClose) settingsClose.addEventListener("click", closeSettings);
if (settingsModal) {
  settingsModal.addEventListener("click", function (event) { if (event.target === settingsModal) closeSettings(); });
}

// Theme toggle: switches light and dark and remembers the choice.
// Keep the browser UI color (mobile address bar) in line with the theme.
function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  const color = getComputedStyle(document.documentElement).getPropertyValue("--workspace").trim();
  if (meta && color) meta.setAttribute("content", color);
}
const themeToggle = document.getElementById("theme-toggle");
function setTheme(next) {
  const mode = next === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = mode;
  syncThemeColor();
  syncThemeButton();
  try { localStorage.setItem("lapbook-theme", mode); } catch { /* storage unavailable */ }
}
function syncThemeButton() {
  const dark = document.documentElement.dataset.theme === "dark";
  if (themeToggle) {
    setIcon(themeToggle, dark ? "sun" : "moon");
    themeToggle.setAttribute("aria-pressed", String(dark));
    themeToggle.title = dark ? t("Helles Design aktivieren") : t("Dunkles Design aktivieren");
    themeToggle.setAttribute("aria-label", themeToggle.title);
  }
  document.querySelectorAll("[data-theme-choice]").forEach(function (button) {
    const active = button.dataset.themeChoice === (dark ? "dark" : "light");
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}
if (themeToggle) {
  syncThemeColor();
  syncThemeButton();
  themeToggle.addEventListener("click", function () {
    setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
  });
}
document.querySelectorAll("[data-theme-choice]").forEach(function (button) {
  button.addEventListener("click", function () { setTheme(button.dataset.themeChoice); });
});

// Flags drawn as SVG: flag emojis show up as letters on Windows.
const FLAGS = {
  de: '<svg class="flag" viewBox="0 0 60 36" aria-hidden="true"><path fill="#000" d="M0 0h60v12H0z"/><path fill="#d00" d="M0 12h60v12H0z"/><path fill="#ffce00" d="M0 24h60v12H0z"/></svg>',
  en: '<svg class="flag" viewBox="0 0 60 36" preserveAspectRatio="none" aria-hidden="true"><path fill="#012169" d="M0 0h60v36H0z"/><path stroke="#fff" stroke-width="7.2" d="M0 0l60 36M60 0L0 36"/><path fill="#c8102e" d="M0 0l30 18h-4L0 2.400zM60 0L34 15.600h-4L56 0zM60 36L30 18h4l26 15.600zM0 36l26-15.600h4L4 36z"/><path stroke="#fff" stroke-width="12" d="M30 0v36M0 18h60"/><path stroke="#c8102e" stroke-width="7.2" d="M30 0v36M0 18h60"/></svg>'
};

// Language toggle: shows the flag of the language you switch to; switching reloads the page.
const langToggle = document.getElementById("lang-toggle");
if (langToggle) {
  langToggle.innerHTML = FLAGS[lang === "de" ? "en" : "de"];
  langToggle.title = lang === "de" ? "Switch to English" : "Auf Deutsch umschalten";
  langToggle.setAttribute("aria-label", langToggle.title);
  langToggle.addEventListener("click", async function () {
    const inRoom = Boolean(document.querySelector(".is-collab-live"));
    const unsaved = Boolean(document.querySelector("#save-state.is-warning"));
    if (inRoom || unsaved) {
      const ok = await confirmAction({
        title: t("Sprache wechseln?"),
        message: inRoom
          ? t("Die Seite wird neu geladen. Du verlässt dabei den gemeinsamen Raum.")
          : t("Die Seite wird neu geladen. Nicht gespeicherte Änderungen gehen dabei verloren.")
      });
      if (!ok) return;
    }
    switchLanguage();
  });
}

const REPO_URL = "https://github.com/Poisiniously/lapbook-maker";

// Shows the commit the site was built from. The deploy workflow creates version.json.
function showVersion() {
  const node = document.getElementById("app-version");
  if (!node) return;
  const label = node.querySelector(".app-version-label") || node;
  const setFallback = function (text, title) {
    node.classList.remove("is-loading");
    node.removeAttribute("href");
    node.removeAttribute("target");
    node.removeAttribute("rel");
    label.textContent = text;
    if (title) node.title = title;
    else node.removeAttribute("title");
    node.setAttribute("aria-label", title || text);
  };
  fetch("./version.json", { cache: "no-store" })
    .then(function (response) { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
    .then(function (data) {
      const info = parseVersionInfo(data);
      if (info.sha) {
        const shortSha = info.sha.slice(0, 7);
        const built = formatBuildDate(info.builtAt);
        const title = built
          ? t("Commit {sha} · gebaut am {date} auf GitHub ansehen", { sha: info.sha, date: built })
          : t("Commit {sha} auf GitHub ansehen", { sha: info.sha });
        node.classList.remove("is-loading");
        node.href = REPO_URL + "/commit/" + info.sha;
        node.target = "_blank";
        node.rel = "noopener noreferrer";
        label.textContent = shortSha;
        node.title = title;
        node.setAttribute("aria-label", title);
        return;
      }
      if (info.version) {
        setFallback("v" + info.version, t("Version") + " " + info.version);
        return;
      }
      setFallback(t("lokal"), t("Lokale Version"));
    })
    .catch(function () { setFallback(t("lokal"), t("Lokale Version")); });
}
showVersion();
