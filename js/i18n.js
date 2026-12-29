// Language handling. German strings stay in the code and double as dictionary keys.
import { en } from "./i18n-en.js?v=modules-54";

const STORAGE_KEY = "lapbook-lang";
const inBrowser = typeof document !== "undefined";

function detectLang() {
  if (!inBrowser) return "de"; // unit tests
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "de" || stored === "en") return stored;
  } catch { /* storage unavailable */ }
  const device = (navigator.languages && navigator.languages[0]) || navigator.language || "";
  return device.toLowerCase().startsWith("de") ? "de" : "en";
}

export const lang = detectLang();

// t("Raum {code} erstellt", { code }) - "##context" tells apart equal German words.
export function t(text, vars) {
  const key = text.trim();
  let out = lang === "en" && en[key] !== undefined ? text.replace(key, function () { return en[key]; }) : text.replace(/##\w+/, "");
  if (vars) out = out.replace(/\{(\w+)\}/g, function (match, name) { return name in vars ? String(vars[name]) : match; });
  return out;
}

const ATTRIBUTES = ["title", "aria-label", "placeholder", "alt", "content"];

// Translates fixed markup. Call it only on UI containers, never on lapbook content.
export function translateDom(root) {
  if (lang !== "en" || !root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (node.parentElement && node.parentElement.closest("script, style, textarea")) continue;
    const key = node.nodeValue.replace(/\s+/g, " ").trim();
    if (en[key] === undefined) continue;
    const pad = node.nodeValue.match(/^(\s*)[\s\S]*?(\s*)$/);
    node.nodeValue = pad[1] + en[key] + pad[2];
  }
  [root].concat(Array.from(root.querySelectorAll("*"))).forEach(function (element) {
    ATTRIBUTES.forEach(function (name) {
      const value = element.getAttribute(name);
      if (value && en[value] !== undefined) element.setAttribute(name, en[value]);
    });
  });
}

export function switchLanguage() {
  try {
    localStorage.setItem(STORAGE_KEY, lang === "de" ? "en" : "de");
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

// Modules run after the page is parsed, so the static markup can be translated right here.
if (inBrowser) {
  document.documentElement.lang = lang;
  translateDom(document.documentElement);
}
