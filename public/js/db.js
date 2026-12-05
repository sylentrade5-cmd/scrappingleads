// IndexedDB wrapper kecil: semua lead, riwayat pencarian, dan log kampanye disimpan di perangkat.
const DB = (() => {
  let NAME = 'upscale-leads';
  const VER = 1;
  let dbp;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VER);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('leads')) {
          const s = db.createObjectStore('leads', { keyPath: 'id' });
          s.createIndex('status', 'status');
          s.createIndex('category', 'category');
        }
        if (!db.objectStoreNames.contains('searches')) db.createObjectStore('searches', { keyPath: 'id', autoIncrement: true });
        if (!db.objectStoreNames.contains('activity')) db.createObjectStore('activity', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then((v) => { out = v; });
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
    });
  }
  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    // Database terpisah per akun agar karyawan di perangkat yang sama tidak berbagi data.
    setUser: (email) => { if (!dbp) NAME = 'upscale-leads:' + String(email).toLowerCase(); },
    all: (store) => tx(store, 'readonly', (s) => reqP(s.getAll())),
    get: (store, key) => tx(store, 'readonly', (s) => reqP(s.get(key))),
    put: (store, val) => tx(store, 'readwrite', (s) => reqP(s.put(val))),
    putMany: (store, vals) => tx(store, 'readwrite', (s) => { vals.forEach((v) => s.put(v)); }),
    del: (store, key) => tx(store, 'readwrite', (s) => reqP(s.delete(key))),
    delMany: (store, keys) => tx(store, 'readwrite', (s) => { keys.forEach((k) => s.delete(k)); }),
    clear: (store) => tx(store, 'readwrite', (s) => reqP(s.clear())),
  };
})();
