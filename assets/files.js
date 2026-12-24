import { buildPhotoDraft } from './exif.js';
import { putStage, src, hasImage, clearStaged, imageBlob } from './storage.js';
import { getUiLanguage } from './i18n.js';
export { clearStaged };
export const imageSrc = src;
export const pathExists = async (path) => hasImage(path);
export const getConfiguredStorageDir = async () => 'IndexedDB';
export const removeCachedThumbnails = async (_paths) => 0;
export const ensureThumbnail = async (_path, _hash) => '';
export const cleanupPreviousStorage = async () => { };
export function chooseFiles(accept, multiple = false) { return new Promise(resolve => { const input = document.createElement('input'); input.type = 'file'; input.accept = accept; input.multiple = multiple; input.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0'; document.body.append(input); let finished = false; const finish = () => { if (finished)
    return; finished = true; const files = Array.from(input.files ?? []); input.remove(); resolve(files); }; input.addEventListener('change', finish, { once: true }); input.addEventListener('cancel', finish, { once: true }); input.click(); }); }
function decode(file) { return new Promise((resolve, reject) => { const url = URL.createObjectURL(file), img = new Image(); img.onload = () => { URL.revokeObjectURL(url); resolve(img); }; img.onerror = () => { URL.revokeObjectURL(url); reject(Error('Unsupported image: ' + file.name)); }; img.src = url; }); }
async function compress(img, max, quality) { const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(img.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(img.naturalHeight * scale)); const ctx = canvas.getContext('2d', { alpha: false }); if (!ctx)
    throw Error('Canvas unavailable'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height); try {
    return await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error('Image compression failed')), 'image/jpeg', quality));
}
finally {
    canvas.width = canvas.height = 1;
} }
export async function photoDraftsFromFiles(files, progress) { const result = []; const errors = []; if (files.length)
    progress?.(0, files.length); const max = Number(localStorage.getItem('truckfolio_web_quality') || 2400); for (const [i, file] of files.entries()) {
    try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const draft = await buildPhotoDraft(file.name, bytes);
        const img = await decode(file);
        const hash = draft.file_hash;
        const preview = `previews/${hash}-${max}/${file.name.replace(/[\\/]/g, '_')}`;
        const portrait = img.naturalHeight > img.naturalWidth && localStorage.getItem("truckfolio_web_portrait") !== "0";
        const thumb = `${portrait ? "thumbnails-v3-portrait" : "thumbnails-v2-color"}/${hash}.jpg`;
        const p = await compress(img, max, .88);
        const th = await compress(img, portrait ? 1440 : 480, portrait ? .86 : .83);
        putStage(preview, p);
        putStage(thumb, th);
        result.push({ ...draft, file_path: preview, thumbnail_path: thumb, width: img.naturalWidth, height: img.naturalHeight });
    }
    catch (e) {
        errors.push(file.name);
        console.warn(e);
    }
    progress?.(i + 1, files.length);
    await new Promise(r => setTimeout(r, 0));
} if (errors.length)
    alert((getUiLanguage() === 'zh' ? '以下图片未能导入（格式不受支持或读取失败）：\n' : 'Could not import these images (unsupported format or read failure):\n') + errors.join('\n')); return result; }
export async function chooseImages(progress) { return photoDraftsFromFiles(await chooseFiles('image/*,.jpg,.jpeg,.png,.webp,.heic,.heif,.tiff', true), progress); }
export function downloadBlob(blob, name) { const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
// Read only images near the viewport, release object URLs as elements disappear.
const activeImages = new Map();
const loadImage = async (img) => { if (activeImages.has(img) || !img.isConnected)
    return; const key = img.dataset.cacheKey; if (!key)
    return; const entry = { token: {} }; activeImages.set(img, entry); try {
    const blob = await imageBlob(key);
    if (!blob || !img.isConnected || activeImages.get(img) !== entry)
        return;
    entry.url = URL.createObjectURL(blob);
    img.src = entry.url;
}
catch (e) {
    console.warn(e);
} };
const lazyObserver = typeof IntersectionObserver === 'undefined' ? undefined : new IntersectionObserver(entries => { for (const e of entries)
    if (e.isIntersecting) {
        const img = e.target;
        lazyObserver?.unobserve(img);
        void loadImage(img);
    } }, { rootMargin: '220px' });
export function bindCachedImage(img, key, eager = false) { img.dataset.cacheKey = key; if (eager || !lazyObserver)
    void loadImage(img);
else
    lazyObserver.observe(img); }
function visitImages(node, fn) { if (!(node instanceof Element))
    return; if (node instanceof HTMLImageElement && node.dataset.cacheKey)
    fn(node); node.querySelectorAll('img[data-cache-key]').forEach(fn); }
const observer = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(records => { for (const record of records) {
    for (const node of record.removedNodes)
        visitImages(node, img => { if (img.isConnected)
            return; lazyObserver?.unobserve(img); const entry = activeImages.get(img); if (entry?.url)
            URL.revokeObjectURL(entry.url); activeImages.delete(img); });
    for (const node of record.addedNodes)
        visitImages(node, img => { if (img.isConnected)
            bindCachedImage(img, img.dataset.cacheKey, img.dataset.eager === '1'); });
} });
observer?.observe(document.documentElement, { childList: true, subtree: true });
