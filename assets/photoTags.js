import { t as tr } from './i18n.js';
import { photoTags, removePhotoTag, savePhotoTag, tagCandidates } from './db.js';
import { shortVehicleName } from './vehicleName.js';
const clamp = (n) => Math.max(0, Math.min(1, n));
function button(text, className, action) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = className;
    el.textContent = text;
    el.onclick = action;
    return el;
}
// A detail page and its lightbox share one list, with independent image geometry.
export function createPhotoTags({ photo, summary, navigate, toast }) {
    let tags = [];
    let busy = false;
    const views = new Set();
    const label = (v) => [shortVehicleName(v), v.plate.trim()].filter(Boolean).join(' · ');
    const repaint = () => {
        summary.replaceChildren();
        if (tags.length) {
            summary.append(tr('tagBefore'));
            for (const tag of tags) {
                const chip = document.createElement('span');
                chip.className = 'tag-chip';
                chip.append(button(shortVehicleName(tag), 'tag-link', () => navigate(tag.id)));
                summary.append(chip);
            }
            summary.append(tr('tagAfter'));
        }
        views.forEach(draw => draw());
    };
    const ready = photoTags(photo.id).then(rows => {
        tags = rows;
        repaint();
        return true;
    }).catch(error => {
        toast(`${tr('tagReadError')} ${error}`);
        return false;
    });
    // Keyboard and picker deletion use the same photo-scoped confirmation.
    function confirmRemoval(tag, afterRemove) {
        if (busy || document.querySelector('.tag-confirm[open]'))
            return;
        const dialog = document.createElement('dialog');
        dialog.className = 'tag-confirm';
        dialog.setAttribute('aria-labelledby', 'tagConfirmHeading');
        dialog.setAttribute('aria-describedby', 'tagConfirmDescription');
        dialog.innerHTML = `
      <h2 id="tagConfirmHeading">${tr('tagRemoveQuestion')}</h2>
      <p id="tagConfirmDescription">${tr('tagRemoveBody')}</p>
      <div role="alert"></div><footer></footer>`;
        dialog.querySelector('strong').textContent = label(tag);
        const dismiss = button(tr('cancel'), 'secondary', () => dialog.close());
        dismiss.autofocus = true;
        const confirm = button(tr('tagRemove'), 'danger', async () => {
            if (busy || !summary.isConnected)
                return;
            busy = dismiss.disabled = confirm.disabled = true;
            try {
                await removePhotoTag(photo.id, tag.id);
                tags = tags.filter(t => t.id !== tag.id);
                dialog.close();
                repaint();
                afterRemove?.();
            }
            catch (error) {
                dialog.querySelector('[role=alert]').textContent = `${tr('tagDeleteError')} ${error}`;
            }
            finally {
                busy = dismiss.disabled = confirm.disabled = false;
            }
        });
        dialog.querySelector('footer').append(dismiss, confirm);
        dialog.oncancel = e => { if (busy)
            e.preventDefault(); };
        dialog.onclose = () => dialog.remove();
        document.body.append(dialog);
        dialog.showModal();
    }
    async function choose(place) {
        if (busy || !(await ready) || !summary.isConnected || document.querySelector('.tag-picker'))
            return;
        const dialog = document.createElement('dialog');
        dialog.className = 'tag-picker';
        dialog.innerHTML = `
      <header><div><h2>${tr('tagAdd')}</h2><p>${tr('tagChoose')}</p>
        <p>${tr('tagTouchHint')}</p><p class="tag-key-hint">${tr('tagHint')}</p></div>
        <button class="secondary" type="button" aria-label="${tr('closeImage')}">${tr('closeImage')}</button></header>
      <div class="tag-bound"></div>
      <div class="search"><input type="search" aria-label="${tr('tagSearch')}" placeholder="${tr('tagSearchHint')}" autofocus /></div>
      <div class="tag-status" role="status"></div>
      <div class="tag-grid"></div>`;
        const input = dialog.querySelector('input');
        const grid = dialog.querySelector('.tag-grid');
        const status = dialog.querySelector('.tag-status');
        const bound = dialog.querySelector('.tag-bound');
        let generation = 0;
        let timer = 0;
        const pick = (v) => {
            if (busy)
                return;
            dialog.close();
            place(v);
        };
        const refreshBound = () => {
            bound.replaceChildren();
            if (tags.length)
                bound.append(tr('tagMarked'));
            for (const tag of tags) {
                const row = document.createElement('span');
                const move = button(label(tag), 'tag-link', () => pick(tag));
                move.title = tr('tagMove');
                const remove = button(tr('tagRemove'), 'tag-remove', () => confirmRemoval(tag, () => {
                    refreshBound();
                    if (dialog.open)
                        void search();
                }));
                remove.setAttribute('aria-label', `${tr('tagRemove')} · ${label(tag)}`);
                row.append(move, remove);
                bound.append(row);
            }
        };
        const search = async () => {
            const id = ++generation;
            const raw = input.value.trim();
            try {
                const rows = await tagCandidates(photo.vehicle_id, raw);
                if (generation !== id || !dialog.open)
                    return;
                const selected = new Set(tags.map(t => t.id));
                // Match the gallery's shortest-column layout. Columns scroll together,
                // and no row is allowed to shrink to fit the dialog height.
                const count = Math.max(1, Math.floor((grid.clientWidth + 8) / 190));
                const columns = Array.from({ length: count }, () => document.createElement('div'));
                const heights = columns.map(() => 0);
                for (const v of rows) {
                    const card = button('', 'tag-card', () => pick(v));
                    const cover = document.createElement('div');
                    cover.className = 'tag-cover';
                    const ratio = v.cover_width && v.cover_height ? v.cover_width / v.cover_height : 4 / 3;
                    if (v.cover_path) {
                        const img = new Image();
                        img.loading = 'lazy';
                        img.decoding = 'async';
                        img.alt = '';
                        img.style.aspectRatio = `auto ${ratio}`;
                        img.onerror = () => { cover.textContent = tr('tagNoPreview'); };
                        img.dataset.cacheKey = v.cover_path;
                        cover.append(img);
                    }
                    else {
                        cover.textContent = tr('tagNoPreview');
                    }
                    const name = document.createElement('strong');
                    name.textContent = shortVehicleName(v);
                    const info = document.createElement('small');
                    info.textContent = [v.plate, v.company, v.fleet_number ? `#${v.fleet_number}` : ''].filter(Boolean).join(' · ') || v.model || '—';
                    card.title = [name.textContent, info.textContent].join(' · ');
                    if (selected.has(v.id)) {
                        card.disabled = true;
                        card.title = tr('tagExisting');
                        name.prepend('✓ ');
                    }
                    card.append(cover, name, info);
                    const column = heights.indexOf(Math.min(...heights));
                    columns[column].append(card);
                    heights[column] += 1 / ratio + 0.37;
                }
                grid.replaceChildren(...columns);
                grid.scrollTop = 0;
                status.textContent = rows.length ? `${raw ? tr('tagResults') : tr('tagAll')} · ${tr('tagCount', { count: rows.length })}`
                    : raw ? tr('tagNoResults') : tr('tagEmpty');
            }
            catch (error) {
                if (generation === id)
                    status.textContent = `${tr('tagSearchError')} ${error}`;
            }
        };
        input.oninput = () => {
            generation++;
            clearTimeout(timer);
            grid.replaceChildren();
            status.textContent = tr('tagSearching');
            timer = window.setTimeout(search, 150);
        };
        dialog.querySelector('button').onclick = () => dialog.close();
        dialog.onclick = e => {
            const r = dialog.getBoundingClientRect();
            if (e.target === dialog && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom))
                dialog.close();
        };
        dialog.onclose = () => { clearTimeout(timer); dialog.remove(); };
        document.body.append(dialog);
        refreshBound();
        dialog.showModal();
        void search();
    }
    function attach(image, add) {
        const stage = image.parentElement;
        const hint = stage.closest('.lightbox')?.querySelector('.lightbox-zoom-hint');
        const abort = new AbortController();
        const { signal } = abort;
        const plane = document.createElement('div');
        plane.className = 'tag-plane';
        stage.append(plane);
        const dropZone = document.createElement('div');
        dropZone.className = 'tag-drop-zone';
        dropZone.hidden = true;
        const ghost = document.createElement('div');
        ghost.className = 'tag-drag-ghost';
        ghost.hidden = true;
        document.body.append(dropZone, ghost);
        const hideDrop = () => {
            dropZone.hidden = ghost.hidden = true;
            dropZone.classList.remove('over');
        };
        const overDrop = (x, y) => {
            if (dropZone.hidden)
                return false;
            const r = dropZone.getBoundingClientRect();
            return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        };
        const insideImage = (x, y) => {
            const r = image.getBoundingClientRect();
            return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
        };
        let draft;
        let hover;
        let drag;
        const pins = new Map();
        const relative = (clientX, clientY) => {
            const r = image.getBoundingClientRect();
            return { x: clamp((clientX - r.left) / r.width), y: clamp((clientY - r.top) / r.height) };
        };
        // Use the displayed image bounds (including WebKit zoom/pan), not the stage
        // or EXIF dimensions. Keep text, hit radius and handles in screen pixels.
        const position = () => {
            if (!pins.size)
                return;
            const r = image.getBoundingClientRect();
            const box = stage.getBoundingClientRect();
            let nearest = 0;
            let distance = 44;
            for (const pin of pins.values()) {
                const id = Number(pin.dataset.target);
                const tag = draft?.id === id ? draft : tags.find(t => t.id === id);
                const x = r.left + r.width * tag.x;
                const y = r.top + r.height * tag.y;
                pin.style.left = `${x - box.left}px`;
                pin.style.top = `${y - box.top}px`;
                pin.classList.toggle('leftward', x > (box.left + box.right) / 2);
                if (!hover || draft || drag || x < box.left || x > box.right || y < box.top || y > box.bottom)
                    continue;
                const d = Math.hypot(x - hover.x, y - hover.y);
                if (d < distance) {
                    nearest = id;
                    distance = d;
                }
            }
            if (hover && !draft && !drag) {
                const active = plane.querySelector('.shown');
                const rect = active?.getBoundingClientRect();
                if (rect && hover.x >= rect.left && hover.x <= rect.right && hover.y >= rect.top && hover.y <= rect.bottom) {
                    nearest = Number(active.dataset.target);
                }
            }
            for (const [id, pin] of pins) {
                pin.classList.toggle('shown', (!draft && !drag && !stage.closest('.lightbox')) || id === (drag?.original.id ?? draft?.id ?? (!stage.closest('.lightbox') ? nearest : 0)));
            }
        };
        const cancel = () => {
            if (!draft && !drag)
                return false;
            draft = drag = hover = undefined;
            hideDrop();
            draw();
            return true;
        };
        const save = async (tag) => {
            if (busy)
                return;
            busy = true;
            try {
                await savePhotoTag(photo.id, tag.id, tag.x, tag.y);
                const index = tags.findIndex(t => t.id === tag.id);
                if (index < 0)
                    tags.push(tag);
                else
                    tags[index] = tag;
                draft = undefined;
                repaint();
            }
            catch (error) {
                toast(`${tr('tagSaveError')} ${error}`);
                draw();
            }
            finally {
                busy = false;
            }
        };
        const draw = () => {
            pins.clear();
            plane.replaceChildren();
            add.textContent = draft ? tr('tagCancel') : `＋ ${tr('tagAdd')}`;
            stage.classList.toggle('placing-tag', !!draft);
            if (hint)
                hint.textContent = draft ? tr('tagPlace') : tr('zoomHint');
            const items = draft ? [draft] : tags;
            for (const t of items) {
                const group = document.createElement('div');
                group.className = 'vehicle-pin';
                group.dataset.target = String(t.id);
                const pin = button('', 'pin-open', () => {
                    if (!draft && !busy)
                        navigate(t.id);
                });
                const caption = document.createElement('span');
                caption.textContent = shortVehicleName(t);
                if (t.plate.trim()) {
                    const plate = document.createElement('small');
                    plate.textContent = t.plate.trim();
                    caption.append(plate);
                }
                pin.append(caption);
                pin.title = draft ? tr('tagDrag') : tr('tagOpen');
                pin.tabIndex = -1;
                pin.onpointerdown = e => {
                    if (busy || e.button !== 0 || drag)
                        return;
                    e.preventDefault();
                    drag = { id: e.pointerId, original: t, start: { x: e.clientX, y: e.clientY }, moved: false };
                    pin.setPointerCapture(e.pointerId);
                };
                pin.onpointermove = e => {
                    if (!drag || e.pointerId !== drag.id)
                        return;
                    const dx = e.clientX - drag.start.x, dy = e.clientY - drag.start.y;
                    if (!drag.moved && Math.hypot(dx, dy) < 4)
                        return;
                    drag.moved = true;
                    pin.classList.add('dragging');
                    dropZone.textContent = tags.some(tag => tag.id === t.id) ? tr('tagDropDelete') : tr('tagDropCancel');
                    dropZone.hidden = ghost.hidden = false;
                    ghost.textContent = label(t);
                    ghost.style.left = `${e.clientX}px`;
                    ghost.style.top = `${e.clientY}px`;
                    dropZone.classList.toggle('over', overDrop(e.clientX, e.clientY));
                    // The ring follows the pointer even when the user grabbed the text.
                    draft = { ...t, ...relative(e.clientX, e.clientY) };
                    position();
                };
                pin.onpointerup = e => {
                    if (!drag || e.pointerId !== drag.id)
                        return;
                    const moved = drag.moved;
                    const dropped = moved && overDrop(e.clientX, e.clientY);
                    hideDrop();
                    drag = undefined;
                    pin.classList.remove('dragging');
                    if (moved && draft) {
                        hover = { x: e.clientX, y: e.clientY };
                        if (dropped) {
                            const existing = tags.find(tag => tag.id === t.id);
                            draft = undefined;
                            draw();
                            if (existing)
                                confirmRemoval(existing);
                        }
                        else if (insideImage(e.clientX, e.clientY)) {
                            void save({ ...draft, ...relative(e.clientX, e.clientY) });
                        }
                        else {
                            draft = undefined;
                            draw();
                        }
                    }
                    // Let the native click open a stationary pin. A drag never navigates.
                    if (moved)
                        pin.onclick = null;
                };
                pin.onlostpointercapture = () => { if (drag)
                    cancel(); };
                pin.onpointercancel = cancel;
                group.append(pin);
                pins.set(t.id, group);
                plane.append(group);
            }
            position();
        };
        add.onclick = () => {
            if (busy || cancel())
                return;
            if (!image.naturalWidth) {
                toast(tr('tagLoading'));
                return;
            }
            void choose(v => {
                const r = image.getBoundingClientRect();
                const point = relative((Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2, (Math.max(68, r.top) + Math.min(innerHeight, r.bottom)) / 2);
                draft = { ...v, ...point };
                draw();
                if (!hint)
                    toast(tr('tagPlace'));
            });
        };
        stage.addEventListener('pointermove', e => {
            if (!drag && !draft && pins.size) {
                hover = { x: e.clientX, y: e.clientY };
                position();
            }
        }, { signal });
        stage.addEventListener('pointerleave', () => { hover = undefined; position(); }, { signal });
        image.addEventListener('click', e => {
            if (!draft)
                return;
            e.stopImmediatePropagation();
            e.preventDefault();
            if (!busy)
                void save({ ...draft, ...relative(e.clientX, e.clientY) });
        }, { capture: true, signal });
        image.addEventListener('pointerdown', e => {
            if (draft) {
                e.stopImmediatePropagation();
                e.preventDefault();
            }
        }, { capture: true, signal });
        const forgetHover = () => { hover = undefined; position(); };
        window.addEventListener('blur', forgetHover, { signal });
        window.addEventListener('scroll', forgetHover, { signal });
        image.addEventListener('load', position, { signal });
        const observer = new ResizeObserver(position);
        observer.observe(image);
        observer.observe(stage);
        views.add(draw);
        draw();
        return {
            cancel, position,
            deleteHovered() {
                if (!hover || busy || draft || drag || !plane.isConnected || image.classList.contains('is-dragging'))
                    return false;
                // The 44px radius reveals a tag. Only the visible tag itself is a delete target.
                const hit = document.elementFromPoint(hover.x, hover.y)?.closest('.vehicle-pin.shown');
                if (!hit || hit.parentElement !== plane)
                    return false;
                const tag = tags.find(t => t.id === Number(hit.dataset.target));
                if (!tag)
                    return false;
                confirmRemoval(tag);
                return true;
            },
            destroy() {
                abort.abort();
                observer.disconnect();
                views.delete(draw);
                plane.remove();
                dropZone.remove();
                ghost.remove();
                add.onclick = null;
            }
        };
    }
    return { attach };
}
