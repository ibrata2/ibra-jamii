// الإعدادات (localStorage) والمستودع (IndexedDB)
const SKEY = 'ibra-jamii-settings';
const DEFAULTS = { provider: 'gemini', key: '', model: 'gemini-2.5-flash', baseUrl: '', theme: 'system', font: '17', keys: {} };

function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

export function getSettings() {
  let s = {};
  try { s = JSON.parse(lsGet(SKEY) || '{}'); } catch {}
  return { ...DEFAULTS, ...s };
}
export function saveSettings(patch) {
  const s = { ...getSettings(), ...patch };
  lsSet(SKEY, JSON.stringify(s));
  return s;
}

// ---- IndexedDB ----
let dbp;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open('ibra-jamii', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('items')) d.createObjectStore('items', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction('items', mode);
    const st = t.objectStore('items');
    const out = fn(st);
    t.oncomplete = () => res(out && 'result' in out ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export async function putItem(item) {
  item.updatedAt = Date.now();
  item.createdAt = item.createdAt || Date.now();
  await tx('readwrite', (st) => st.put(item));
  return item;
}
export async function getItem(id) { return tx('readonly', (st) => st.get(id)); }
export async function deleteItem(id) { return tx('readwrite', (st) => st.delete(id)); }
export async function allItems() {
  const list = await tx('readonly', (st) => st.getAll());
  return (list || []).sort((a, b) => b.createdAt - a.createdAt);
}
export async function importItems(items) {
  await tx('readwrite', (st) => { items.forEach((it) => it && it.id && st.put(it)); });
}
