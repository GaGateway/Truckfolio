const empty = () => ({ vehicles: [], tags: [], settings: {}, nextVehicle: 1, nextPhoto: 1 });
let opening;
export const staged = new Map();
const urls = new Map();
const known = new Set();
export function request(r) { return new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); }
function done(tx) { return new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted')); tx.onerror = () => reject(tx.error ?? new Error('Storage error')); }); }
export function openStore() { return opening ??= new Promise((resolve, reject) => { const r = indexedDB.open('truckfolio-web-v1', 1); r.onupgradeneeded = () => { r.result.createObjectStore('catalog'); r.result.createObjectStore('images'); }; r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); r.onblocked = () => reject(new Error('Close other Truckfolio tabs and reload.')); }); }
export async function readCatalog() { const d = await openStore(); return (await request(d.transaction('catalog').objectStore('catalog').get('main'))) ?? empty(); }
export function putStage(key, blob) { if (!known.has(key) && !staged.has(key))
    staged.set(key, blob); }
export function src(key) { return urls.get(key) ?? ''; }
export function hasImage(key) { return known.has(key) || staged.has(key); }
export function clearStaged() { for (const key of staged.keys()) {
    if (!known.has(key)) {
        const u = urls.get(key);
        if (u)
            URL.revokeObjectURL(u);
        urls.delete(key);
    }
} staged.clear(); }
export async function hydrate() { const d = await openStore(); const keys = await request(d.transaction('images').objectStore('images').getAllKeys()); known.clear(); for (const key of keys)
    known.add(String(key)); }
export async function imageBlob(key) { const pending = staged.get(key); if (pending)
    return pending; const d = await openStore(); return request(d.transaction('images').objectStore('images').get(key)); }
export async function cachedBytes() { const d = await openStore(); return new Promise((resolve, reject) => { let n = 0; const r = d.transaction('images').objectStore('images').openCursor(); r.onerror = () => reject(r.error); r.onsuccess = () => { const c = r.result; if (!c) {
    resolve(n);
    return;
} n += c.value.size; c.continue(); }; }); }
export const referenced = (c) => new Set(c.vehicles.flatMap(v => v.photos.flatMap(p => [p.file_path, p.thumbnail_path])).filter(Boolean));
// Metadata and referenced image changes share one atomic transaction. Read current state inside the write transaction.
export async function mutate(fn) { const d = await openStore(); const tx = d.transaction(['catalog', 'images'], 'readwrite'); const completion = done(tx); const cs = tx.objectStore('catalog'), ims = tx.objectStore('images'); let result; let used; let oldKeys; try {
    const [current, keys] = await Promise.all([request(cs.get('main')), request(ims.getAllKeys())]);
    const c = current ?? empty();
    oldKeys = keys;
    result = fn(c);
    used = referenced(c);
    const old = new Set(keys.map(String));
    for (const key of used) {
        if (!old.has(key)) {
            const blob = staged.get(key);
            if (!blob)
                throw new Error('Missing cached photo: ' + key);
            ims.put(blob, key);
        }
    }
    for (const key of keys)
        if (!used.has(String(key)))
            ims.delete(key);
    cs.put(c, 'main');
}
catch (e) {
    try {
        tx.abort();
    }
    catch { }
    await completion.catch(() => { });
    throw e;
} await completion; for (const key of oldKeys) {
    if (!used.has(String(key))) {
        known.delete(String(key));
        const u = urls.get(String(key));
        if (u)
            URL.revokeObjectURL(u);
        urls.delete(String(key));
    }
} for (const key of used) {
    known.add(key);
    staged.delete(key);
    const u = urls.get(key);
    if (u)
        URL.revokeObjectURL(u);
    urls.delete(key);
} return result; }
export async function snapshot() { const d = await openStore(); const tx = d.transaction(['catalog', 'images']); const cs = tx.objectStore('catalog'), ims = tx.objectStore('images'); const [c, keys, values] = await Promise.all([request(cs.get('main')), request(ims.getAllKeys()), request(ims.getAll())]); return { catalog: (c ?? empty()), images: new Map(keys.map((k, i) => [String(k), values[i]])) }; }
export async function restore(catalog, images) { const d = await openStore(); const tx = d.transaction(['catalog', 'images'], 'readwrite'); const completion = done(tx); const ims = tx.objectStore('images'); ims.clear(); for (const [k, v] of images)
    ims.put(v, k); tx.objectStore('catalog').put(catalog, 'main'); await completion; }
export async function eraseCatalog() { await mutate(c => { c.vehicles = []; c.tags = []; c.nextVehicle = 1; c.nextPhoto = 1; }); clearStaged(); for (const u of urls.values())
    URL.revokeObjectURL(u); urls.clear(); known.clear(); }
