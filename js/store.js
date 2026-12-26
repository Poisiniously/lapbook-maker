// Where the lapbook is saved: IndexedDB, or localStorage where that is not available.
const KEY = "lapbook-maker-project-v1";
const MOVED_KEY = "lapbook-maker-in-db";
const DB_NAME = "lapbook-maker";
const STORE_NAME = "project";
const RECORD = "current";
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

async function dbStore() {
  let db = await openDb();
  let rev = 0;
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(DB_NAME) : null;

  const read = function () {
    return new Promise(function (resolve, reject) {
      const request = db.transaction(STORE_NAME).objectStore(STORE_NAME).get(RECORD);
      request.onsuccess = function () { resolve(request.result || null); };
      request.onerror = function () { reject(request.error); };
    });
  };

  // Checks and writes in one transaction, so two tabs cannot overwrite each other unnoticed.
  const write = function (data, force) {
    return new Promise(function (resolve, reject) {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const objects = transaction.objectStore(STORE_NAME);
      const before = rev;
      let result = "ok";
      const request = objects.get(RECORD);
      request.onsuccess = function () {
        const record = request.result;
        if (!force && record && record.writer !== TAB && record.rev !== rev) {
          result = "conflict";
          return;
        }
        rev = (record ? record.rev : 0) + 1;
        objects.put({ data: data, rev: rev, writer: TAB }, RECORD);
      };
      transaction.oncomplete = function () {
        if (result === "ok" && channel) channel.postMessage("saved");
        resolve(result);
      };
      transaction.onabort = function () {
        rev = before;
        reject(transaction.error || new Error("IndexedDB write failed"));
      };
    });
  };

  const record = await read();
  if (record) rev = record.rev;
  let data = record ? record.data : null;

  // A lapbook in localStorage is from before the move (or an older version): take it over.
  const legacy = readLocal(KEY);
  if (legacy !== null) {
    await write(legacy, true);
    data = legacy;
  }
  try {
    localStorage.setItem(MOVED_KEY, "1");
    localStorage.removeItem(KEY); // only after the write above succeeded
  } catch { /* storage unavailable */ }

  return {
    data: data,
    save: async function (next, force) {
      try {
        return await write(next, force);
      } catch (error) {
        if (error && error.name === "QuotaExceededError") throw error;
        db = await openDb(); // iOS can drop the connection while the app is in the background
        return write(next, force);
      }
    },
    watch: function (onForeignSave) {
      if (channel) channel.onmessage = onForeignSave;
    }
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
