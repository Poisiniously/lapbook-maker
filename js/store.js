// Where the lapbook is saved: IndexedDB, or localStorage where that is not available.
const KEY = "lapbook-maker-project-v1";
const MOVED_KEY = "lapbook-maker-in-db";
const DB_NAME = "lapbook-maker";
const STORE_NAME = "project";
const FIRST = "current"; // the lapbook from before there were several
const OPEN_KEY = "lapbook-open";
const TAB = Date.now().toString(36) + Math.random().toString(36).slice(2);

function readLocal(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function openDb() {
  return new Promise(function (resolve, reject) {
    // WebKit sometimes never answers, so do not wait forever.
    const timer = setTimeout(function () { reject(new Error("IndexedDB timeout")); }, 4000);
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = function () { request.result.createObjectStore(STORE_NAME); };
    request.onsuccess = function () {
      clearTimeout(timer);
      request.result.onversionchange = function () { request.result.close(); };
      resolve(request.result);
    };
    request.onerror = function () { clearTimeout(timer); reject(request.error); };
  });
}

// This tab's lapbook survives a reload; a new tab gets the one opened last.
function openKey() {
  try {
    return sessionStorage.getItem(OPEN_KEY) || localStorage.getItem(OPEN_KEY) || FIRST;
  } catch {
    return FIRST;
  }
}

function rememberKey(key) {
  try {
    sessionStorage.setItem(OPEN_KEY, key);
    localStorage.setItem(OPEN_KEY, key);
  } catch { /* storage unavailable */ }
}

async function dbStore() {
  let db = await openDb();
  let rev = 0;
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(DB_NAME) : null;

  let key = openKey();

  // Runs one request and resolves once its transaction is done.
  const run = function (mode, makeRequest) {
    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(STORE_NAME, mode);
      const request = makeRequest(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = function () { resolve(request.result); };
      transaction.onabort = function () { reject(transaction.error || new Error("IndexedDB request failed")); };
    });
  };

  const get = function (id) { return run("readonly", function (objects) { return objects.get(id); }); };

  // All lapbooks, the most recently changed first.
  const list = async function () {
    let keys = [];
    const records = await run("readonly", function (objects) {
      const request = objects.getAllKeys();
      request.onsuccess = function () { keys = request.result; };
      return objects.getAll();
    });
    return records.map(function (record, index) {
      let title = record.title;
      if (title == null) {
        try { title = JSON.parse(record.data).title; } catch { title = ""; }
      }
      return { key: keys[index], title: String(title || ""), changed: record.changed || 0 };
    }).sort(function (a, b) { return b.changed - a.changed; });
  };

  const announce = function (id) {
    if (channel) channel.postMessage(id);
  };

  // Checks and writes in one transaction, so two tabs cannot overwrite each other unnoticed.
  const write = function (id, data, force, title) {
    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const objects = transaction.objectStore(STORE_NAME);
      const before = rev;
      let result = "ok";
      let written = false;
      const request = objects.get(id);
      request.onsuccess = function () {
        const record = request.result;
        if (record && record.data === data) {
          rev = record.rev;
          return;
        }
        // Changed or deleted by another tab.
        const foreign = record ? record.writer !== TAB && record.rev !== rev : rev > 0;
        if (!force && foreign) {
          result = "conflict";
          return;
        }
        rev = (record ? record.rev : 0) + 1;
        written = true;
        objects.put({ data: data, title: title, changed: Date.now(), rev: rev, writer: TAB }, id);
      };
      transaction.oncomplete = function () {
        if (written) announce(id);
        resolve(result);
      };
      transaction.onabort = function () {
        rev = before;
        reject(transaction.error || new Error("IndexedDB write failed"));
      };
    });
  };

  // A lapbook in localStorage is from before the move (or an older version): take it over.
  const legacy = readLocal(KEY);
  if (legacy !== null) {
    await write(FIRST, legacy, true);
    key = FIRST;
    rev = 0;
  }
  try {
    localStorage.setItem(MOVED_KEY, "1");
    localStorage.removeItem(KEY); // only after the write above succeeded
  } catch { /* storage unavailable */ }

  let record = await get(key);
  if (!record) {
    // The lapbook opened last was deleted: take the newest one.
    const books = await list();
    if (books.length) {
      key = books[0].key;
      record = await get(key);
    }
  }
  if (record) rev = record.rev;
  rememberKey(key);

  return {
    data: record ? record.data : null,
    multi: true,
    key: key,
    save: async function (next, force, title) {
      try {
        return await write(key, next, force, title);
      } catch (error) {
        if (error && error.name === "QuotaExceededError") throw error;
        db = await openDb(); // iOS can drop the connection while the app is in the background
        return write(key, next, force, title);
      }
    },
    watch: function (onForeignSave) {
      if (channel) channel.onmessage = function (event) { if (event.data === key) onForeignSave(); };
    },
    list: list,
    read: async function (id) {
      const found = await get(id);
      return found ? found.data : null;
    },
    create: async function (data, title) {
      const id = "book-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      await run("readwrite", function (objects) {
        return objects.put({ data: data, title: title, changed: Date.now(), rev: 1, writer: TAB }, id);
      });
      return id;
    },
    remove: async function (id) {
      await run("readwrite", function (objects) { return objects.delete(id); });
      announce(id);
    },
    // The page has to be reloaded afterwards.
    open: rememberKey
  };
}

function localStore() {
  let last = readLocal(KEY);
  return {
    data: last,
    save: async function (next, force) {
      if (!force && readLocal(KEY) !== last) return "conflict";
      localStorage.setItem(KEY, next);
      last = next;
      return "ok";
    },
    watch: function (onForeignSave) {
      window.addEventListener("storage", function (event) {
        if ((event.key === null || event.key === KEY) && event.newValue !== last) onForeignSave();
      });
    }
  };
}

export async function openStore() {
  try {
    return await dbStore();
  } catch (error) {
    console.warn("IndexedDB not available:", error);
  }
  // After the move localStorage is empty: saving there would later overwrite the real lapbook.
  if (readLocal(MOVED_KEY) && readLocal(KEY) === null) {
    return {
      data: null,
      failed: true,
      save: async function () { throw new Error("IndexedDB not available"); },
      watch: function () {}
    };
  }
  return localStore();
}
