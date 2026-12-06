// Keeps all data on this phone in IndexedDB. Nothing is sent anywhere.
const DB = 'spotter', STORE = 'kv', KEY = 'state';

export const DEFAULTS = () => ({
  v: 1,
  settings: { unit: 'kg', kcalTarget: 2200, proteinTarget: 150, rest: 90, model: 'Qwen3-1.7B', aiAuto: false, goal: 'lose' },
  workouts: [], active: null, foods: [], myFoods: [], body: [], customEx: [], chat: [],
});

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

let dbp = null;
const db = () => (dbp ||= open());

export async function load() {
  try {
    const d = await db();
    const v = await new Promise((res, rej) => {
      const q = d.transaction(STORE).objectStore(STORE).get(KEY);
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
    const base = DEFAULTS();
    return v ? { ...base, ...v, settings: { ...base.settings, ...(v.settings || {}) } } : base;
  } catch {
    try { const v = JSON.parse(localStorage.getItem('spotter') || 'null'); if (v) return { ...DEFAULTS(), ...v }; } catch {}
    return DEFAULTS();
  }
}

let timer = null, pending = null;
/** Saves soon. Many quick changes become one write. */
export function save(state) {
  pending = state;
  clearTimeout(timer);
  timer = setTimeout(flush, 250);
}
export async function flush() {
  if (!pending) return;
  const s = pending; pending = null;
  try {
    const d = await db();
    await new Promise((res, rej) => {
      const tx = d.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(JSON.parse(JSON.stringify(s)), KEY);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  } catch {
    try { localStorage.setItem('spotter', JSON.stringify(s)); } catch {}
  }
}
addEventListener('pagehide', flush);
addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());

/** Asks the browser not to clear this app's data when space runs low. */
export async function persist() {
  try { return navigator.storage?.persist ? await navigator.storage.persist() : false; } catch { return false; }
}

export const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
