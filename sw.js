// Service worker: keeps a copy of the app so it also starts without internet.
// Own files come from the network when possible; the Firebase files are
// versioned by their URL, so the stored copy is used first.
const CACHE = "lapbook-maker-v8";
const FIREBASE = "https://www.gstatic.com/firebasejs/11.4.0/";

// Every file the app needs (tests/core.test.js checks this list).
const APP_FILES = [
  "./",
  "styles.css",
  "datenschutz.html",
  "app.js",
  "firebase-applet-config.json",
  "version.json",
  "fonts/jetbrains-mono-latin-400-normal.woff2",
  "fonts/jetbrains-mono-latin-700-normal.woff2",
  "fonts/jetbrains-mono-latin-ext-400-normal.woff2",
  "fonts/jetbrains-mono-latin-ext-700-normal.woff2",
  "fonts/recursive-casual-latin.woff2",
  "fonts/recursive-casual-latin-ext.woff2",
  "js/collab-diff.js",
  "js/collab-schema.js",
  "js/collab.js",
  "js/cover.js",
  "js/crop.js",
  "js/data.js",
  "js/elements.js",
  "js/file.js",
  "js/firebase.js",
  "js/history.js",
  "js/icons.js",
  "js/i18n-en.js",
  "js/i18n.js",
  "js/image.js",
  "js/inspector.js",
  "js/keyboard.js",
  "js/library.js",
  "js/model.js",
  "js/pictures.js",
  "js/pinch.js",
  "js/print-templates.js",
  "js/print.js",
  "js/render.js",
  "js/shapes.js",
  "js/stage.js",
  "js/state.js",
  "js/storage.js",
  "js/store.js",
  "js/toolbar.js",
  "js/ui.js",
  "js/util.js",
  "js/version-info.js",
  "icons/favicon.svg",
  "icons/icon-32.png",
  "icons/apple-touch-icon.png"
];
// One entry per file: "?v=…" is dropped and index.html is the same as "./".
function cacheKey(url) {
  const key = new URL(url);
  key.search = "";
  key.pathname = key.pathname.replace(/\/index\.html$/, "/");
  return key.href;
}

async function store(url, response) {
  if (!response.ok) return;
  const cache = await caches.open(CACHE);
  await cache.put(cacheKey(url), response);
}

async function stored(url) {
  const cache = await caches.open(CACHE);
  return cache.match(cacheKey(url));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const urls = APP_FILES.map((file) => new URL(file, self.location).href);
    await Promise.all(urls.map(async (url) => {
      const response = await fetch(url, { cache: "no-cache" });
      if (!response.ok) throw new Error(`Could not store ${url} (${response.status})`);
      await store(url, response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((name) => name.startsWith("lapbook-maker-") && name !== CACHE)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const { url } = request;
  const isFirebase = url.startsWith(FIREBASE);
  if (!isFirebase && !url.startsWith(new URL("./", self.location).href)) return;

  // Copy the response before the page reads it.
  const fetchAndStore = async () => {
    const response = await fetch(request);
    event.waitUntil(store(url, response.clone()).catch(() => {}));
    return response;
  };

  event.respondWith((async () => {
    if (isFirebase) return (await stored(url)) || fetchAndStore();
    try {
      return await fetchAndStore();
    } catch (error) {
      const copy = await stored(url);
      if (copy) return copy;
      throw error;
    }
  })());
});
