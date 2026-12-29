// "My lapbooks": create, open, duplicate and delete. Switching reloads the page.
import { t, lang } from "./i18n.js?v=modules-52";
import { defaults, cloneData } from "./model.js?v=modules-52";
import { flush, getStore } from "./storage.js?v=modules-52";
import { isCollabActive } from "./collab.js?v=modules-52";
import { showToast, confirmAction } from "./ui.js?v=modules-52";

const modal = document.getElementById("library-modal");
const listElement = document.getElementById("library-list");
let returnFocus = null;

export function isLibraryOpen() {
  return !modal.hidden;
}

export function closeLibrary() {
  modal.hidden = true;
  if (returnFocus) returnFocus.focus();
  returnFocus = null;
}

// Switching and adding need several lapbooks and must not happen inside a room.
export function canAddLapbook() {
  return Boolean(getStore().multi) && !isCollabActive();
}

function switchTo(key) {
  getStore().open(key);
  window.location.reload();
}

// "Mein Lapbook", "Mein Lapbook 2", ...
function freeTitle(books) {
  const used = new Set(books.map(function (book) { return book.title; }));
  let title = defaults.title;
  for (let number = 2; used.has(title); number += 1) title = defaults.title + " " + number;
  return title;
}

// Saves the open lapbook, adds the new one and opens it.
export async function addLapbook(project) {
  if (await flush() !== "ok") return;
  switchTo(await getStore().create(JSON.stringify(project), project.title));
}

// After visiting a room: offers to keep the room's lapbook as well.
export async function keepRoomCopy(room) {
  const multi = Boolean(getStore().multi);
  const ok = await confirmAction({
    title: t("Raum-Lapbook behalten?"),
    message: multi
      ? t("Dein eigenes Lapbook ist wieder da. Soll der Stand aus dem Raum als neues Lapbook gespeichert werden?")
      : t("Dein eigenes Lapbook ist wieder da. Soll es durch den Stand aus dem Raum ersetzt werden?"),
    confirmLabel: multi ? t("Speichern") : t("Ersetzen"),
    cancelLabel: t("Verwerfen"),
    danger: !multi
  });
  if (!ok) return false;
  if (multi) {
    await addLapbook(room);
    return false;
  }
  return true;
}

async function createNew() {
  const project = cloneData(defaults);
  delete project.selectedId;
  project.title = freeTitle(await getStore().list());
  await addLapbook(project);
}

async function duplicate(book) {
  if (await flush() !== "ok") return;
  const project = JSON.parse(await getStore().read(book.key));
  project.title = t("{title} (Kopie)", { title: book.title }).slice(0, 60);
  await getStore().create(JSON.stringify(project), project.title);
  await renderList();
}

async function remove(book) {
  const ok = await confirmAction({
    title: t("Lapbook löschen?"),
    message: t("„{title}“ wird dauerhaft gelöscht.", { title: book.title || t("Ohne Titel") }),
    confirmLabel: t("Löschen"),
    danger: true
  });
  if (!ok) return;
  const store = getStore();
  await store.remove(book.key);
  if (book.key !== store.key) {
    await renderList();
    return;
  }
  switchTo((await store.list())[0].key);
}

// Reports a failed action instead of doing nothing.
function guarded(action) {
  return function () {
    action().catch(function (error) {
      console.warn("Lapbook list:", error);
      showToast(error && error.name === "QuotaExceededError"
        ? t("Speicher voll – exportiere dein Lapbook als Datei.")
        : t("Speichern im Browser blockiert – exportiere dein Lapbook als Datei."));
    });
  };
}

function button(label, className, onClick) {
  const element = document.createElement("button");
  element.type = "button";
  element.className = "button" + (className ? " " + className : "");
  element.textContent = label;
  element.addEventListener("click", onClick);
  return element;
}

async function renderList() {
  const store = getStore();
  const books = await store.list();
  const date = new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "de-DE", { dateStyle: "medium", timeStyle: "short" });
  listElement.replaceChildren(...books.map(function (book) {
    const current = book.key === store.key;
    const row = document.createElement("li");
    row.className = "library-row" + (current ? " is-current" : "");

    const name = document.createElement("div");
    name.className = "library-name";
    name.textContent = book.title || t("Ohne Titel");
    const detail = document.createElement("span");
    detail.className = "library-date";
    detail.textContent = current ? t("Gerade geöffnet") : (book.changed ? date.format(book.changed) : "");
    name.append(detail);

    const actions = document.createElement("div");
    actions.className = "library-actions";
    if (!current) {
      actions.append(button(t("Öffnen"), "button-accent", guarded(async function () {
        if (await flush() === "ok") switchTo(book.key);
      })));
    }
    actions.append(button(t("Duplizieren"), "", guarded(function () { return duplicate(book); })));
    const removeButton = button(t("Löschen"), "button-danger", guarded(function () { return remove(book); }));
    removeButton.disabled = books.length < 2;
    actions.append(removeButton);

    row.append(name, actions);
    return row;
  }));
}

async function openLibrary() {
  if (isCollabActive()) {
    showToast(t("Verlasse zuerst den gemeinsamen Raum."));
    return;
  }
  if (await flush() !== "ok") return;
  await renderList();
  returnFocus = document.activeElement;
  modal.hidden = false;
  document.getElementById("library-close").focus();
}

// Called once by app.js, after the project is loaded.
export function initLibrary() {
  if (!getStore().multi) return;
  const open = document.getElementById("library-button");
  open.hidden = false;
  open.addEventListener("click", guarded(openLibrary));
  document.getElementById("library-new").addEventListener("click", guarded(createNew));
  document.getElementById("library-close").addEventListener("click", closeLibrary);
  modal.addEventListener("click", function (event) { if (event.target === modal) closeLibrary(); });
}
