"use client";

const DB_NAME = "solace-catalogue-v1";
const DB_VERSION = 1;
const STORE_META = "meta";
const STORE_SNAPSHOT = "snapshot";

const memoryFallback = new Map();

function openCatalogueDb() {
  if (typeof window === "undefined" || typeof window.indexedDB === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(STORE_SNAPSHOT)) {
          db.createObjectStore(STORE_SNAPSHOT, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet(storeName, key) {
  const db = await openCatalogueDb();
  if (!db) {
    return memoryFallback.get(`${storeName}:${key}`) ?? null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(memoryFallback.get(`${storeName}:${key}`) ?? null);
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    } catch {
      try {
        db.close();
      } catch {}
      resolve(memoryFallback.get(`${storeName}:${key}`) ?? null);
    }
  });
}

async function idbPut(storeName, value) {
  if (value?.key) {
    memoryFallback.set(`${storeName}:${value.key}`, value);
  }

  const db = await openCatalogueDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      try {
        db.close();
      } catch {}
      resolve(false);
    }
  });
}

export async function readCachedCatalogueState() {
  const [meta, snapshot] = await Promise.all([
    idbGet(STORE_META, "sync"),
    idbGet(STORE_SNAPSHOT, "bootstrap"),
  ]);
  return { meta, snapshot };
}

export async function writeCachedCatalogueState({ meta, snapshot }) {
  const tasks = [];
  if (meta) {
    tasks.push(idbPut(STORE_META, { key: "sync", ...meta }));
  }
  if (snapshot) {
    tasks.push(idbPut(STORE_SNAPSHOT, { key: "bootstrap", ...snapshot }));
  }
  await Promise.all(tasks);
}

export function diffTourCatalogues(previousTours = [], nextTours = []) {
  const prevByPath = new Map(
    (Array.isArray(previousTours) ? previousTours : []).map((t) => [
      t.canonicalPath,
      t,
    ]),
  );
  const nextByPath = new Map(
    (Array.isArray(nextTours) ? nextTours : []).map((t) => [
      t.canonicalPath,
      t,
    ]),
  );

  const addedOrUpdated = [];
  for (const item of nextByPath.values()) {
    const prev = prevByPath.get(item.canonicalPath);
    if (
      !prev ||
      prev.version !== item.version ||
      prev.updatedAt !== item.updatedAt
    ) {
      addedOrUpdated.push(item);
    }
  }

  const removed = [];
  for (const path of prevByPath.keys()) {
    if (!nextByPath.has(path)) {
      removed.push(path);
    }
  }

  return { addedOrUpdated, removed };
}
