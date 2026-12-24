import { snapshot, restore, referenced } from './storage.js';
import { downloadBlob } from './files.js';
const enc = new TextEncoder(), dec = new TextDecoder();
const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++)
    n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
function crc(b) { let c = 0xffffffff; for (const x of b)
    c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const make = (len) => { const bytes = new Uint8Array(len); return { bytes, v: new DataView(bytes.buffer) }; };
// Standard ZIP, stored (no compression), UTF-8 names and CRC32; JPEGs already compressed.
export async function zip(entries) { if (entries.length >= 65535)
    throw Error('ZIP entry limit exceeded'); const local = [], central = []; let offset = 0, centralSize = 0; for (const [name, blob] of entries) {
    const n = enc.encode(name), size = blob.size;
    if (offset + size + 30 + n.length >= 0xffffffff || n.length > 65535)
        throw Error('ZIP exceeds 4 GB');
    const checksum = crc(new Uint8Array(await blob.arrayBuffer()));
    const a = make(30);
    a.v.setUint32(0, 0x04034b50, true);
    a.v.setUint16(4, 20, true);
    a.v.setUint16(6, 0x800, true);
    a.v.setUint32(14, checksum, true);
    a.v.setUint32(18, size, true);
    a.v.setUint32(22, size, true);
    a.v.setUint16(26, n.length, true);
    local.push(a.bytes, n, blob);
    const c = make(46);
    c.v.setUint32(0, 0x02014b50, true);
    c.v.setUint16(4, 20, true);
    c.v.setUint16(6, 20, true);
    c.v.setUint16(8, 0x800, true);
    c.v.setUint32(16, checksum, true);
    c.v.setUint32(20, size, true);
    c.v.setUint32(24, size, true);
    c.v.setUint16(28, n.length, true);
    c.v.setUint32(42, offset, true);
    central.push(c.bytes, n);
    centralSize += 46 + n.length;
    offset += 30 + n.length + size;
} if (offset + centralSize + 22 >= 0xffffffff)
    throw Error('ZIP exceeds 4 GB'); const end = make(22); end.v.setUint32(0, 0x06054b50, true); end.v.setUint16(8, entries.length, true); end.v.setUint16(10, entries.length, true); end.v.setUint32(12, centralSize, true); end.v.setUint32(16, offset, true); return new Blob([...local, ...central, end.bytes], { type: 'application/zip' }); }
export async function unzip(file) { const entries = new Map(); let pos = 0; while (pos + 30 <= file.size) {
    const b = await file.slice(pos, pos + 30).arrayBuffer(), v = new DataView(b);
    const sig = v.getUint32(0, true);
    if (sig === 0x02014b50)
        break;
    if (sig !== 0x04034b50 || v.getUint16(8, true) !== 0 || (v.getUint16(6, true) & ~0x800) !== 0)
        throw Error('Unsupported ZIP format; use a Truckfolio Web backup.');
    const size = v.getUint32(18, true), n = v.getUint16(26, true), extra = v.getUint16(28, true);
    const name = dec.decode(await file.slice(pos + 30, pos + 30 + n).arrayBuffer());
    const start = pos + 30 + n + extra;
    if (start + size > file.size || entries.has(name) || size !== v.getUint32(22, true))
        throw Error('Invalid ZIP');
    const blob = file.slice(start, start + size);
    if (crc(new Uint8Array(await blob.arrayBuffer())) !== v.getUint32(14, true))
        throw Error('Backup CRC mismatch');
    entries.set(name, blob);
    pos = start + size;
} if (!entries.size || pos + 22 > file.size)
    throw Error('Incomplete ZIP'); const end = new DataView(await file.slice(file.size - 22).arrayBuffer()); if (end.getUint32(0, true) !== 0x06054b50 || end.getUint16(10, true) !== entries.size || end.getUint32(16, true) !== pos || pos + end.getUint32(12, true) + 22 !== file.size)
    throw Error('Incomplete ZIP directory'); return entries; }
export async function exportBackup() { const { catalog, images } = await snapshot(); const now = new Date().toISOString(); const records = [...images.entries()]; const meta = { format: 'truckfolio-web', version: 1, created: now, catalog, images: records.map(([key, blob], i) => ({ key, entry: `images/${i}.jpg`, type: blob.type })) }; const archive = await zip([['catalog.json', new Blob([JSON.stringify(meta)], { type: 'application/json' })], ...records.map(([, blob], i) => [`images/${i}.jpg`, blob])]); downloadBlob(archive, `Truckfolio-Web-${now.slice(0, 10)}.zip`); return now; }
const stringFields = ['photo_location', 'brand', 'series', 'model', 'company', 'plate', 'horsepower', 'fleet_number', 'chassis_class', 'notes', 'created_at', 'updated_at'];
const photoStrings = ['file_path', 'file_hash', 'content_hash', 'thumbnail_path', 'captured_date', 'camera', 'lens', 'focal_length', 'aperture', 'shutter_speed', 'iso', 'created_at'];
function validate(c) { if (!c || !Array.isArray(c.vehicles) || !Array.isArray(c.tags) || !c.settings || typeof c.settings !== 'object' || Array.isArray(c.settings) || !Object.values(c.settings).every(v => typeof v === 'string'))
    throw Error('Invalid catalog'); const vs = new Set(), ps = new Map(); const id = (x) => typeof x === 'number' && Number.isSafeInteger(x) && x > 0; for (const v of c.vehicles) {
    if (!id(v.id) || vs.has(v.id) || !stringFields.every(k => typeof v[k] === 'string') || !Array.isArray(v.photos))
        throw Error('Invalid vehicle');
    vs.add(v.id);
    let covers = 0;
    for (const [i, p] of v.photos.entries()) {
        if (!id(p.id) || ps.has(p.id) || p.vehicle_id !== v.id || !photoStrings.every(k => typeof p[k] === 'string') || !p.file_path || !p.thumbnail_path || !/^([a-f0-9]{64})$/.test(p.content_hash) || !([0, 1].includes(p.is_cover)) || p.sort_order !== i || ![p.width, p.height].every(x => x === null || (Number.isSafeInteger(x) && x > 0)))
            throw Error('Invalid photo');
        ps.set(p.id, v.id);
        covers += p.is_cover;
    }
    if (covers !== (v.photos.length ? 1 : 0))
        throw Error('Invalid cover');
} const tags = new Set(); for (const t of c.tags) {
    const key = `${t.photo_id}:${t.target_id}`;
    if (tags.has(key) || !ps.has(t.photo_id) || !vs.has(t.target_id) || ps.get(t.photo_id) === t.target_id || ![t.x, t.y].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1))
        throw Error('Invalid tag');
    tags.add(key);
} if (!id(c.nextVehicle) || !id(c.nextPhoto) || [...vs].some(x => x >= c.nextVehicle) || [...ps.keys()].some(x => x >= c.nextPhoto))
    throw Error('Invalid counters'); }
export async function importBackup(file, confirmReplace) { const entries = await unzip(file); const meta = JSON.parse(await entries.get('catalog.json')?.text() ?? 'null'); if (meta?.format !== 'truckfolio-web' || meta.version !== 1 || !Array.isArray(meta.images))
    throw Error('Not a Truckfolio Web backup'); validate(meta.catalog); const images = new Map(); for (const item of meta.images) {
    if (typeof item.key !== 'string' || typeof item.entry !== 'string' || item.type !== 'image/jpeg' || images.has(item.key) || !/^images\/\d+\.jpg$/.test(item.entry))
        throw Error('Invalid image manifest');
    const b = entries.get(item.entry);
    if (!b || b.size < 4)
        throw Error('Missing image');
    const header = new Uint8Array(await b.slice(0, 2).arrayBuffer());
    if (header[0] !== 255 || header[1] !== 216)
        throw Error('Invalid JPEG');
    images.set(item.key, b.slice(0, b.size, 'image/jpeg'));
} const keys = referenced(meta.catalog); if (keys.size !== images.size || [...keys].some(k => !images.has(k)))
    throw Error('Backup images do not match catalog'); if (!confirmReplace())
    return false; await restore(meta.catalog, images); return true; }
