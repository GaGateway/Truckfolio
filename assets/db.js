import { openStore, hydrate, readCatalog, mutate } from './storage.js';
import { recognizeBrand } from './presets.js';
import { t } from './i18n.js';
export async function db() { await openStore(); await hydrate(); }
export async function getSetting(key, fallback = '') { return (await readCatalog()).settings[key] ?? fallback; }
export async function setSetting(key, value) { await mutate(c => { c.settings[key] = value; }); }
const cover = (v) => v.photos.find(p => p.is_cover === 1) ?? v.photos[0];
function matches(v, search) { const q = search.trim().toLowerCase(); return !q || [v.brand, v.series, v.model, v.company, v.plate, v.fleet_number, v.photo_location].some(s => s.toLowerCase().includes(q)); }
export async function listVehicles(sort, search) { const { vehicles } = await readCatalog(); const [kind, dir] = sort.split('_'); const direction = dir === 'asc' ? 1 : dir === 'desc' ? -1 : kind === 'brand' ? 1 : -1; return vehicles.filter(v => matches(v, search)).sort((a, b) => { let cmp = 0; if (kind === 'brand')
    cmp = a.brand.localeCompare(b.brand, undefined, { sensitivity: 'base' }) || a.series.localeCompare(b.series) || a.model.localeCompare(b.model);
else if (kind === 'captured')
    cmp = (cover(a)?.captured_date ?? '').localeCompare(cover(b)?.captured_date ?? '');
else
    cmp = a.created_at.localeCompare(b.created_at); return direction * (cmp || a.id - b.id); }); }
export async function getVehicle(id) { return (await readCatalog()).vehicles.find(v => v.id === id) ?? null; }
export async function listPhotoRecords() { return (await readCatalog()).vehicles.flatMap(v => v.photos); }
function assignPhotos(c, v, drafts, coverIndex) { const old = new Map(v.photos.map(p => [p.id, p])); const index = Math.max(0, Math.min(coverIndex, drafts.length - 1)); v.photos = drafts.map((d, i) => { const previous = d.sourcePhotoId ? old.get(d.sourcePhotoId) : undefined; if (previous)
    old.delete(previous.id); const { sourcePhotoId, ...fields } = d; const id = previous?.id ?? c.nextPhoto++; return { ...fields, id, vehicle_id: v.id, file_hash: previous?.file_hash ?? `${d.file_hash}::${v.id}:${id}`, content_hash: d.file_hash, is_cover: i === index ? 1 : 0, sort_order: i, created_at: previous?.created_at ?? new Date().toISOString() }; }); c.tags = c.tags.filter(tag => !old.has(tag.photo_id)); }
export async function createVehicle(vehicle, photos, coverIndex = 0) { return mutate(c => { const now = new Date().toISOString(); const v = { ...vehicle, id: c.nextVehicle++, created_at: now, updated_at: now, photos: [] }; assignPhotos(c, v, photos, coverIndex); c.vehicles.push(v); return v.id; }); }
export async function updateVehicle(id, vehicle, photos, coverIndex = 0) { await mutate(c => { const v = c.vehicles.find(v => v.id === id); if (!v)
    throw Error('Vehicle not found'); Object.assign(v, vehicle, { updated_at: new Date().toISOString() }); assignPhotos(c, v, photos, coverIndex); }); }
export async function knownPhotoHashes(hashes, excludingVehicleId) { const wanted = new Set(hashes); return new Set((await readCatalog()).vehicles.filter(v => v.id !== excludingVehicleId).flatMap(v => v.photos.map(p => p.content_hash)).filter(h => wanted.has(h))); }
export async function setCover(vehicleId, photoId) { await mutate(c => { const v = c.vehicles.find(v => v.id === vehicleId); if (v?.photos.some(p => p.id === photoId))
    v.photos.forEach(p => p.is_cover = Number(p.id === photoId)); }); }
export async function deleteVehicle(id) { await mutate(c => { const ids = new Set(c.vehicles.find(v => v.id === id)?.photos.map(p => p.id) ?? []); c.vehicles = c.vehicles.filter(v => v.id !== id); c.tags = c.tags.filter(t => t.target_id !== id && !ids.has(t.photo_id)); }); return []; }
export async function findVehicleByPlate(plate, excludingVehicleId) { return (await readCatalog()).vehicles.filter(v => v.id !== excludingVehicleId && v.plate.trim() === plate.trim() && plate.trim()).sort((a, b) => b.id - a.id)[0] ?? null; }
export async function tagCandidates(owner, search) { const b = recognizeBrand(search); return (await listVehicles('recent_desc', '')).filter(v => v.id !== owner && (matches(v, search) || (b.status === 'matched' && [b.value, b.matches[0].zh, b.matches[0].en].some(x => x.toLowerCase() === v.brand.toLowerCase())))).map(({ photos, ...v }) => { const p = cover({ ...v, photos }); return { ...v, cover_path: p?.thumbnail_path || p?.file_path || '', cover_width: p?.width ?? null, cover_height: p?.height ?? null }; }); }
export async function photoTags(photoId) { const c = await readCatalog(); return c.tags.filter(t => t.photo_id === photoId).flatMap(t => { const v = c.vehicles.find(v => v.id === t.target_id); if (!v)
    return []; const { photos, ...record } = v; return [{ ...record, x: t.x, y: t.y }]; }); }
export async function savePhotoTag(photoId, target, x, y) { await mutate(c => { const owner = c.vehicles.find(v => v.photos.some(p => p.id === photoId)); if (!owner || owner.id === target || !c.vehicles.some(v => v.id === target) || ![x, y].every(n => Number.isFinite(n) && n >= 0 && n <= 1))
    throw Error(t('tagGone')); const tag = c.tags.find(t => t.photo_id === photoId && t.target_id === target); if (tag)
    Object.assign(tag, { x, y });
else
    c.tags.push({ photo_id: photoId, target_id: target, x, y }); }); }
export async function removePhotoTag(photoId, target) { await mutate(c => { c.tags = c.tags.filter(t => t.photo_id !== photoId || t.target_id !== target); }); }
