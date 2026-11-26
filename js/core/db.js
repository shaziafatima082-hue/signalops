/* =====================================================
   db.js  -  IndexedDB wrapper.
   IndexedDB is a database inside the browser. It can
   hold far more data than LocalStorage (we keep
   thousands of log lines in it). Its API is old and
   callback-based, so we wrap it in Promises here so
   the rest of the app can simply use async/await.
   ===================================================== */
import { DB_NAME } from "./config.js";

const STORES = ["services", "incidents", "logs", "rules", "notifications", "alertHistory", "postmortems", "events", "meta"];
let dbPromise = null;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("IndexedDB is not supported in this browser."));
      const request = indexedDB.open(DB_NAME, 1);
      // Runs the first time (or when the version number goes up): create the "tables"
      request.onupgradeneeded = () => {
        const database = request.result;
        STORES.forEach((name) => { if (!database.objectStoreNames.contains(name)) database.createObjectStore(name, { keyPath: "id" }); });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open the browser database."));
    });
  }
  return dbPromise;
}

/** Run one transaction. `work(objectStore)` may return a request whose result we hand back. */
function run(storeName, mode, work) {
  return open().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode);
    let request;
    try { request = work(transaction.objectStore(storeName)); } catch (e) { return reject(e); }
    transaction.oncomplete = () => resolve(request && "result" in request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  }));
}

export const db = {
  getAll: (store) => run(store, "readonly", (s) => s.getAll()),
  get: (store, id) => run(store, "readonly", (s) => s.get(id)),
  count: (store) => run(store, "readonly", (s) => s.count()),
  put: (store, item) => run(store, "readwrite", (s) => s.put(item)),
  putMany: (store, items) => run(store, "readwrite", (s) => { items.forEach((i) => s.put(i)); }),
  remove: (store, id) => run(store, "readwrite", (s) => s.delete(id)),
  removeMany: (store, ids) => run(store, "readwrite", (s) => { ids.forEach((id) => s.delete(id)); }),
  clear: (store) => run(store, "readwrite", (s) => s.clear()),
  async clearAll() { for (const name of STORES) await this.clear(name); },
};
