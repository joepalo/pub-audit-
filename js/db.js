// Storage on the device using IndexedDB. Audits and photos never leave the browser
// unless the user exports a backup file.

const DB_NAME = "pub-audit";
const DB_VERSION = 1;
let dbPromise;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("audits")) db.createObjectStore("audits", { keyPath: "id" });
        if (!db.objectStoreNames.contains("photos")) {
          const s = db.createObjectStore("photos", { keyPath: "id" });
          s.createIndex("auditId", "auditId");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(store, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        const result = fn(s);
        t.oncomplete = () => resolve(result?.result ?? result);
        t.onabort = () => reject(t.error || new Error("Could not save changes."));
      })
  );
}

const reqResult = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const uid = (p = "id") => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export async function listAudits() {
  const db = await open();
  const all = await reqResult(db.transaction("audits").objectStore("audits").getAll());
  return all.sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.updated || 0) - (a.updated || 0));
}

export async function getAudit(id) {
  const db = await open();
  return reqResult(db.transaction("audits").objectStore("audits").get(id));
}

export function saveAudit(audit) {
  audit.updated = Date.now();
  return tx("audits", "readwrite", (s) => s.put(audit));
}

export async function deleteAudit(id) {
  const photos = await listPhotos(id);
  await tx("photos", "readwrite", (s) => photos.forEach((p) => s.delete(p.id)));
  return tx("audits", "readwrite", (s) => s.delete(id));
}

export async function listPhotos(auditId) {
  const db = await open();
  return reqResult(db.transaction("photos").objectStore("photos").index("auditId").getAll(auditId));
}

export function savePhoto(photo) {
  return tx("photos", "readwrite", (s) => s.put(photo));
}

export function deletePhoto(id) {
  return tx("photos", "readwrite", (s) => s.delete(id));
}

// Shrink a photo before storing it, so a full audit stays a manageable size.
export function compressImage(file, maxSize = 1600, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process photo"))), "image/jpeg", quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read photo")); };
    img.src = url;
  });
}

const blobToDataUrl = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
const dataUrlToBlob = async (url) => (await fetch(url)).blob();

export async function exportAll() {
  const audits = await listAudits();
  const out = { app: "pub-audit", version: 1, exported: new Date().toISOString(), audits: [] };
  for (const a of audits) {
    const photos = await listPhotos(a.id);
    out.audits.push({ ...a, photos: await Promise.all(photos.map(async (p) => ({ id: p.id, qid: p.qid, created: p.created, data: await blobToDataUrl(p.blob) }))) });
  }
  return out;
}

export async function importAll(json) {
  if (json?.app !== "pub-audit" || !Array.isArray(json.audits)) throw new Error("This isn't a Venue Audit backup file.");
  // Check every record and decode every photo first, so a bad file changes nothing.
  const audits = [], photos = [];
  json.audits.forEach((a, i) => {
    const ok = a && typeof a === "object" && typeof a.id === "string" && a.id && typeof a.site === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.date || "");
    if (!ok) throw new Error(`Backup not restored: audit ${i + 1} is damaged or incomplete. Nothing was changed.`);
    const { photos: ps = [], ...audit } = a;
    if (!Array.isArray(ps)) throw new Error(`Backup not restored: audit ${i + 1} has damaged photos. Nothing was changed.`);
    audits.push(audit);
    for (const p of ps) {
      if (!p?.id || typeof p.data !== "string" || !p.data.startsWith("data:")) throw new Error(`Backup not restored: a photo in audit ${i + 1} is damaged. Nothing was changed.`);
      photos.push({ id: p.id, auditId: audit.id, qid: p.qid, created: p.created, data: p.data });
    }
  });
  for (const p of photos) p.blob = await dataUrlToBlob(p.data);
  const db = await open();
  await new Promise((resolve, reject) => {
    const t = db.transaction(["audits", "photos"], "readwrite");
    t.oncomplete = resolve;
    t.onabort = () => reject(new Error("Restore failed. Nothing was changed."));
    const store = t.objectStore("photos");
    let remaining = audits.length;
    for (const a of audits) {
      t.objectStore("audits").put(a);
      const keys = store.index("auditId").getAllKeys(a.id);
      keys.onsuccess = () => {
        for (const id of keys.result) store.delete(id);
        // Queue all removals before inserts. A key owned by any other audit
        // must abort the entire restore instead of overwriting that photo.
        if (--remaining === 0) {
          for (const { data, ...p } of photos) store.add(p);
        }
      };
    }
  });
  return audits.length;
}
