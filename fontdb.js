const FontDB = (() => {
  const DB = "wordblocker-fonts", STORE = "fonts";

  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "name" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });

  async function tx(mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => { db.close(); res(req && req.result); };
      t.onerror = () => { db.close(); rej(t.error); };
      t.onabort = () => { db.close(); rej(t.error); };
    });
  }

  const put = (name, mime, data) => tx("readwrite", (s) => s.put({ name, mime, data }));
  const get = (name) => tx("readonly", (s) => s.get(name));
  const getAll = () => tx("readonly", (s) => s.getAll());
  const remove = (name) => tx("readwrite", (s) => s.delete(name));

  async function register(name) {
    const rec = await get(name);
    if (!rec) return false;
    const face = new FontFace(name, rec.data);
    await face.load();
    document.fonts.add(face);
    return true;
  }

  function bufToB64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64ToBuf(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  return { put, get, getAll, remove, register, bufToB64, b64ToBuf };
})();
