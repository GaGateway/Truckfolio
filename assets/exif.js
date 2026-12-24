// Minimal EXIF TIFF reader for JPEG APP1 and TIFF. No GPS is collected.
function metadata(bytes) { const out = {}; try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let base = 0;
    if (view.getUint16(0) === 0xffd8) {
        let p = 2;
        base = -1;
        while (p + 4 < bytes.length && bytes[p] === 255) {
            const marker = bytes[p + 1];
            if (marker === 0xda || marker === 0xd9)
                break;
            const len = view.getUint16(p + 2);
            if (len < 2 || p + 2 + len > bytes.length)
                break;
            if (marker === 0xe1 && String.fromCharCode(...bytes.subarray(p + 4, p + 10)) === 'Exif\0\0') {
                base = p + 10;
                break;
            }
            p += len + 2;
        }
        if (base < 0)
            return out;
    }
    const sig = view.getUint16(base);
    if (sig !== 0x4949 && sig !== 0x4d4d)
        return out;
    const le = sig === 0x4949;
    const u16 = (p) => view.getUint16(p, le), u32 = (p) => view.getUint32(p, le);
    if (u16(base + 2) !== 42)
        return out;
    const seen = new Set();
    const read = (offset) => { if (seen.has(offset) || seen.size > 4)
        return; seen.add(offset); const p = base + offset, n = u16(p); if (n > 1024)
        return; for (let i = 0; i < n; i++) {
        const at = p + 2 + i * 12, tag = u16(at), type = u16(at + 2), count = u32(at + 4);
        const size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type];
        if (!size || !count || count > 65536)
            continue;
        const pos = size * count <= 4 ? at + 8 : base + u32(at + 8);
        if (pos < 0 || pos + size * count > bytes.length)
            continue;
        let value;
        if (type === 2)
            value = new TextDecoder().decode(bytes.subarray(pos, pos + count)).replace(/\0.*$/s, '').trim();
        else if (type === 3)
            value = u16(pos);
        else if (type === 4)
            value = u32(pos);
        else if (type === 5) {
            const den = u32(pos + 4);
            if (den)
                value = u32(pos) / den;
        }
        if (value !== undefined)
            out[tag] = value;
        if (tag === 0x8769 && typeof value === 'number')
            read(value);
    } };
    read(u32(base + 4));
}
catch { } return out; }
export async function buildPhotoDraft(path, bytes) { if (!crypto.subtle)
    throw Error('Use HTTPS or localhost.'); const digest = await crypto.subtle.digest('SHA-256', bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); const hash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join(''); const m = metadata(bytes), s = (k) => String(m[k] ?? ''), n = (k) => Number(m[k]) || null; const dt = s(0x9003) || s(0x9004) || s(0x132); const shutter = n(0x829a); return { file_path: path, file_hash: hash, thumbnail_path: '', captured_date: /^\d{4}:\d{2}:\d{2}/.test(dt) ? dt.slice(0, 10).replaceAll(':', '-') : '', width: n(0xa002) || n(0x100), height: n(0xa003) || n(0x101), camera: s(0x110), lens: s(0xa434), focal_length: n(0x920a) ? `${Number(n(0x920a))}mm` : '', aperture: n(0x829d) ? `f/${Number(n(0x829d))}` : '', shutter_speed: shutter ? (shutter >= 1 ? `${Number(shutter.toFixed(2))}s` : `1/${Math.round(1 / shutter)}s`) : '', iso: s(0x8827) }; }
