// IndexedDB key-value store with an in-memory/localStorage fallback (e.g. private browsing).
const DB_NAME = 'codeforge';
const STORE = 'kv';
let dbPromise = null;
let fallback = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbPromise;
}

function lsFallback() {
  if (fallback) return fallback;
  const mem = new Map();
  const ls = (() => { try { localStorage.setItem('cf-test', '1'); localStorage.removeItem('cf-test'); return localStorage; } catch { return null; } })();
  fallback = {
    get: (k) => { if (ls) { const v = ls.getItem('cf:' + k); return v == null ? undefined : JSON.parse(v); } return mem.get(k); },
    set: (k, v) => { if (ls) ls.setItem('cf:' + k, JSON.stringify(v)); else mem.set(k, v); },
    del: (k) => { if (ls) ls.removeItem('cf:' + k); else mem.delete(k); },
    keys: () => ls ? Object.keys(ls).filter((k) => k.startsWith('cf:')).map((k) => k.slice(3)) : [...mem.keys()],
  };
  return fallback;
}

async function tx(mode, fn) {
  const db = await openDb();
  if (!db) return fn(null);
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const result = fn(store);
    t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
    t.onerror = () => reject(t.error);
  });
}

export const storageKind = async () => ((await openDb()) ? 'IndexedDB' : 'browser storage fallback');

export async function get(key) {
  const db = await openDb();
  if (!db) return lsFallback().get(key);
  return tx('readonly', (s) => s.get(key));
}

export async function set(key, value) {
  const db = await openDb();
  if (!db) return lsFallback().set(key, value);
  return tx('readwrite', (s) => { s.put(value, key); });
}

export async function del(key) {
  const db = await openDb();
  if (!db) return lsFallback().del(key);
  return tx('readwrite', (s) => { s.delete(key); });
}

export async function keys() {
  const db = await openDb();
  if (!db) return lsFallback().keys();
  return tx('readonly', (s) => s.getAllKeys());
}

export async function all() {
  const out = {};
  for (const k of await keys()) out[k] = await get(k);
  return out;
}

export async function clearAll() {
  const db = await openDb();
  if (!db) { for (const k of lsFallback().keys()) lsFallback().del(k); return; }
  return tx('readwrite', (s) => { s.clear(); });
}

/** Ask the browser not to evict our data under storage pressure. */
export async function persist() {
  try { return await navigator.storage?.persist?.(); } catch { return false; }
}
