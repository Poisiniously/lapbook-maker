// Toast, info popup, theme toggle and the build version shown in the header.
import { templateInfo, typeName } from "./data.js?v=modules-7";
import { escapeHtml } from "./model.js?v=modules-7";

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
  infoBody.innerHTML = '<p>' + escapeHtml(info.what) + '</p><h3>So bastelst du es</h3><ol>' +
    info.steps.map(function (step) { return '<li>' + escapeHtml(step) + '</li>'; }).join("") +
    '</ol><p class="info-tip"><strong>Tipp:</strong> ' + escapeHtml(info.tip) + '</p>';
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

document.getElementById("info-modal-close").addEventListener("click", closeInfo);
infoModal.addEventListener("click", function (event) { if (event.target === infoModal) closeInfo(); });
inspectorPanel.addEventListener("click", function (event) {
  const button = event.target.closest("[data-info-type]");
  if (button) openInfo(button.dataset.infoType);
});

// Theme toggle: switches light and dark and remembers the choice.
// Keep the browser UI color (mobile address bar) in line with the theme.
function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  const color = getComputedStyle(document.documentElement).getPropertyValue("--workspace").trim();
  if (meta && color) meta.setAttribute("content", color);
}
const themeToggle = document.getElementById("theme-toggle");
if (themeToggle) {
  syncThemeColor();
  themeToggle.addEventListener("click", function () {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    syncThemeColor();
    try { localStorage.setItem("lapbook-theme", next); } catch (error) { /* storage unavailable */ }
  });
}

// Shows the commit the site was built from. A workflow writes version.json on every push.
function showVersion() {
  const node = document.getElementById("app-version");
  if (!node) return;
  fetch("./version.json", { cache: "no-store" })
    .then(function (response) { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
    .then(function (data) {
      const sha = data && typeof data.sha === "string" ? data.sha.trim() : "";
      if (/^[0-9a-f]{7,40}$/i.test(sha)) {
        node.textContent = "Version " + sha.slice(0, 7);
        node.title = "Commit " + sha;
        return;
      }
      const version = data && typeof data.version === "string" ? data.version.trim() : "";
      if (version) {
        node.textContent = "Version " + version;
        return;
      }
      node.textContent = "Version unbekannt";
    })
    .catch(function () { node.textContent = "Version unbekannt"; });
}
showVersion();
