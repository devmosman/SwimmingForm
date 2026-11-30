"use strict";
/* Storage layer.
   Versions 1–3 of the app kept everything in localStorage under the two keys below.
   From version 4 the data lives in IndexedDB. On first start after an update the old
   localStorage data is copied across; the old copy is never deleted or overwritten here,
   so an update cannot lose what was entered before. */
const LS_KEYS = {swimmers: "swim-transfer-v1", settings: "swim-transfer-settings-v1", groups: "swim-transfer-groups-v1"};

const DB = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    let r; try { r = indexedDB.open("swim-transfer", 1); } catch (e) { return rej(e); }
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("kv")) r.result.createObjectStore("kv"); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("blocked"));
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => {
    const t = db.transaction("kv", mode), q = fn(t.objectStore("kv"));
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error("aborted")); }); };
  return {get: k => tx("readonly", s => s.get(k)), set: (k, v) => tx("readwrite", s => s.put(v, k)), del: k => tx("readwrite", s => s.delete(k))};
})();

const Store = {
  idb: true,
  lsGet(k){ try { return JSON.parse(localStorage.getItem(LS_KEYS[k]) || "null"); } catch (e) { return null; } },
  lsSet(k, v){
    try { localStorage.setItem(LS_KEYS[k], JSON.stringify(v)); return true; } catch (e) {}
    if (k === "swimmers") { try { localStorage.setItem(LS_KEYS[k], JSON.stringify(v.map(s => ({...s, photo: "", finger: ""})))); return true; } catch (e) {} }
    return false;
  },
  /* Small app state (swimmers, settings, groups): IndexedDB first, localStorage when IndexedDB is unavailable. */
  async get(k){ if (this.idb) { try { return await DB.get(k); } catch (e) { this.idb = false; } } return this.lsGet(k) ?? undefined; },
  async set(k, v){
    if (this.idb) { try { await DB.set(k, v); return true; } catch (e) { /* fall through to localStorage for this write */ } }
    return this.lsSet(k, v);
  },
  /* Read state on startup, migrating anything an older version left in localStorage. */
  async loadAll(){
    const out = {migrated: []};
    for (const k of ["swimmers", "settings", "groups"]) {
      let v; if (this.idb) { try { v = await DB.get(k); } catch (e) { this.idb = false; } }
      if (v === undefined || v === null) {
        const old = this.lsGet(k);
        if (old !== null) { v = old; if (this.idb) { try { await DB.set(k, old); out.migrated.push(k); } catch (e) {} } }
      }
      out[k] = v;
    }
    return out;
  },
  askPersist(){ try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {} }
};
