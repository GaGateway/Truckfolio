import { checkPersistence, requestPersistence } from './persistence.js';
import { handleHorizontalWheel } from './horizontalScroll.js';
import { createPhotoTags } from './photoTags.js';
import { createVehicle, db, deleteVehicle, findVehicleByPlate, getVehicle, knownPhotoHashes, listPhotoRecords, listVehicles, setCover, setSetting, updateVehicle } from './db.js';
import { chooseImages, chooseFiles, photoDraftsFromFiles, clearStaged, pathExists, downloadBlob } from './files.js';
import { exportBackup, importBackup } from './backup.js';
import { cachedBytes, eraseCatalog, imageBlob, readCatalog, mutate } from './storage.js';
import { BRAND_PRESETS, SERIES_PRESETS, brandSeriesKey, brandValue, brandOrigin, canonicalBrandValue, recognizeBrand, seriesNoteFor } from './presets.js';
import { getUiLanguage, setUiLanguage, t } from './i18n.js';
const state = {
    page: 'library',
    vehicles: [],
    current: null,
    currentPhotoId: null,
    search: '',
    sort: 'recent_desc',
    showDates: true,
    showEnglish: true,
    skipDuplicates: true,
    mergeSamePlate: true,
    theme: 'system',
    libraryDensity: 'large',
    filter: null,
    missingPhotoIds: new Set(),
    selectionMode: false,
    selectedVehicleIds: new Set(),
    storageDir: '',
    language: getUiLanguage(),
    structuredFilters: { photo_location: '', brand: '', series: '', chassis_class: '' }
};
const REPO = "https://github.com/GaGateway/Truckfolio";
const app = document.querySelector('#app');
// Delegation covers lists inside both the detail page and dynamically opened edit dialogs.
document.addEventListener('wheel', handleHorizontalWheel, { passive: false });
const web = (zh, en) => state.language === 'zh' ? zh : en;
function esc(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}
function basename(path) {
    return path.split(/[\\/]/).pop() ?? path;
}
function nonEmpty(value) {
    return typeof value === 'string' && value.trim() !== '';
}
function customSelect(id, value, options, className = '') {
    const selected = options.find((option) => option.value === value) ?? options[0];
    const menu = options.map((option) => `
    <button type="button" data-custom-select-option="${esc(option.value)}" class="${option.value === selected?.value ? 'active' : ''}">${esc(option.label)}</button>
  `).join('');
    return `<div class="custom-select ${className}" data-custom-select-root>
    <input type="hidden" id="${esc(id)}" value="${esc(selected?.value ?? '')}" />
    <button type="button" class="custom-select-trigger" data-custom-select-trigger aria-haspopup="listbox" aria-expanded="false">
      <span data-custom-select-label>${esc(selected?.label ?? '')}</span>
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 5.25 7 8.75l3.5-3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <div class="custom-select-menu" role="listbox">${menu}</div>
  </div>`;
}
let customSelectDocumentBound = false;
function closeCustomSelects(except) {
    document.querySelectorAll('[data-custom-select-root].open').forEach((node) => {
        if (node === except)
            return;
        node.classList.remove('open');
        node.querySelector('[data-custom-select-trigger]')?.setAttribute('aria-expanded', 'false');
    });
}
function bindCustomSelects(root = document) {
    root.querySelectorAll('[data-custom-select-root]').forEach((selectRoot) => {
        const trigger = selectRoot.querySelector('[data-custom-select-trigger]');
        const input = selectRoot.querySelector('input[type="hidden"]');
        const label = selectRoot.querySelector('[data-custom-select-label]');
        if (!trigger || !input || !label)
            return;
        trigger.addEventListener('click', (event) => {
            event.stopPropagation();
            const opening = !selectRoot.classList.contains('open');
            closeCustomSelects(selectRoot);
            selectRoot.classList.toggle('open', opening);
            trigger.setAttribute('aria-expanded', opening ? 'true' : 'false');
        });
        selectRoot.querySelectorAll('[data-custom-select-option]').forEach((option) => {
            option.addEventListener('click', (event) => {
                event.stopPropagation();
                const nextValue = option.dataset.customSelectOption ?? '';
                input.value = nextValue;
                label.textContent = option.textContent ?? '';
                selectRoot.querySelectorAll('[data-custom-select-option]').forEach((item) => item.classList.toggle('active', item === option));
                selectRoot.classList.remove('open');
                trigger.setAttribute('aria-expanded', 'false');
                input.dispatchEvent(new Event('change', { bubbles: true }));
            });
        });
    });
    if (!customSelectDocumentBound) {
        customSelectDocumentBound = true;
        document.addEventListener('click', () => closeCustomSelects());
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape')
                closeCustomSelects();
        });
    }
}
function dateText(value) {
    if (!value)
        return '';
    const [y, m, d] = value.split('-');
    return y && m && d ? `${y}.${m}.${d}` : value;
}
function photoToDraft(photo) {
    return {
        sourcePhotoId: photo.id,
        file_path: photo.file_path,
        file_hash: photo.content_hash || photo.file_hash,
        thumbnail_path: photo.thumbnail_path,
        captured_date: photo.captured_date,
        width: photo.width,
        height: photo.height,
        camera: photo.camera,
        lens: photo.lens,
        focal_length: photo.focal_length,
        aperture: photo.aperture,
        shutter_speed: photo.shutter_speed,
        iso: photo.iso
    };
}
function imageDimensionAttrs(photo) {
    return photo.width && photo.height ? ` width="${photo.width}" height="${photo.height}"` : '';
}
function thumbnailFile(photo) {
    if (photo.width && photo.height && photo.height > photo.width && localStorage.getItem('truckfolio_web_portrait') !== '0' && !photo.thumbnail_path.startsWith('thumbnails-v3-portrait/'))
        return photo.file_path;
    return photo.thumbnail_path || photo.file_path;
}
function immediateImageAttrs(priority = 'low') {
    return ` loading="${priority === 'high' ? 'eager' : 'lazy'}" decoding="async" fetchpriority="${priority}"`;
}
function coverOf(vehicle) {
    return vehicle.photos.find((photo) => photo.is_cover === 1) ?? vehicle.photos[0];
}
function currentPhoto(vehicle) {
    return vehicle.photos.find((photo) => photo.id === state.currentPhotoId) ?? coverOf(vehicle) ?? vehicle.photos[0];
}
function selectRelativePhoto(offset) {
    const vehicle = state.current;
    if (!vehicle || vehicle.photos.length < 2)
        return;
    const selected = currentPhoto(vehicle);
    const currentIndex = Math.max(0, vehicle.photos.findIndex((photo) => photo.id === selected?.id));
    const nextIndex = (currentIndex + offset + vehicle.photos.length) % vehicle.photos.length;
    state.currentPhotoId = vehicle.photos[nextIndex].id;
    render();
}
function localizeBrand(value) {
    const canonical = canonicalBrandValue(value);
    if (!canonical)
        return canonical;
    const preset = BRAND_PRESETS.find((item) => brandValue(item) === canonical);
    if (!preset)
        return canonical;
    if (state.language === 'en')
        return preset.en;
    return state.showEnglish ? canonical : preset.zh;
}
const MODEL_PRESETS = [
    { value: '车头', en: 'Truck Cab' },
    { value: '牵引车', en: 'Tractor' },
    { value: '载货车', en: 'Rigid Truck' },
    { value: '厢式载货车', en: 'Box Truck' },
    { value: '侧帘式载货车', en: 'Curtainsider' },
    { value: '平板载货车', en: 'Flatbed Truck' },
    { value: '冷藏车', en: 'Reefer Truck' },
    { value: '集装箱运输车', en: 'Container Truck' },
    { value: '集装箱侧装车', en: 'Sidelifter' }
];
function canonicalModelValue(value) {
    const raw = value.trim();
    if (!raw)
        return '';
    const normalized = raw.toLowerCase();
    return MODEL_PRESETS.find((item) => item.value === raw || item.en.toLowerCase() === normalized)?.value ?? raw;
}
function localizeModel(value) {
    const canonical = canonicalModelValue(value);
    const preset = MODEL_PRESETS.find((item) => item.value === canonical);
    return preset && state.language === 'en' ? preset.en : canonical;
}
function filterValueMatches(field, raw, filterValue) {
    if (field === 'brand')
        return canonicalBrandValue(raw) === canonicalBrandValue(filterValue);
    return raw === filterValue;
}
function titleCore(vehicle) {
    const parts = [];
    const brand = localizeBrand(vehicle.brand).trim();
    const series = vehicle.series.trim();
    const rawModel = vehicle.model.trim();
    const model = localizeModel(rawModel);
    const horsepower = vehicle.horsepower.trim();
    if (brand)
        parts.push(brand);
    if (series)
        parts.push(series);
    if (model && model.toLowerCase() !== series.toLowerCase())
        parts.push(model);
    if (horsepower && !`${series} ${rawModel}`.toLowerCase().includes(horsepower.toLowerCase()))
        parts.push(horsepower);
    return parts.join(' ').trim();
}
function emptyVehicleOrdinal(vehicle) {
    const empties = [...state.vehicles]
        .filter((item) => !titleCore(item))
        .sort((a, b) => a.id - b.id);
    const index = empties.findIndex((item) => item.id === vehicle.id);
    return index >= 0 ? index + 1 : vehicle.id;
}
function vehicleTitle(vehicle) {
    return titleCore(vehicle) || t('noVehicleData', { count: emptyVehicleOrdinal(vehicle) });
}
function toast(message) {
    const node = document.createElement('div');
    node.className = 'toast';
    node.textContent = message;
    document.body.append(node);
    setTimeout(() => node.remove(), 2600);
}
const systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
function resolvedTheme() {
    return state.theme === 'system' ? (systemThemeQuery.matches ? 'dark' : 'light') : state.theme;
}
function applyTheme() {
    const theme = resolvedTheme();
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.title = theme === 'dark' ? t('darkTitle') : 'Truckfolio';
}
async function refreshMissing() {
    const photos = await listPhotoRecords();
    const missing = new Set();
    let nextIndex = 0;
    const worker = async () => {
        while (nextIndex < photos.length) {
            const photo = photos[nextIndex++];
            if (!(await pathExists(photo.file_path)))
                missing.add(photo.id);
        }
    };
    await Promise.all(Array.from({ length: Math.min(24, photos.length) }, worker));
    state.missingPhotoIds = missing;
}
async function loadLibrary() {
    const search = canonicalBrandValue(state.search) || state.search;
    state.vehicles = await listVehicles(state.sort, search);
}
async function deleteVehicleAndThumbnails(vehicleId) { await deleteVehicle(vehicleId); }
async function bootstrap() {
    // Open the database first so an installed build can recover from a stale
    // custom storage path before the settings UI reads and displays that path.
    await db();
    const { settings } = await readCatalog();
    const get = (key, fallback) => settings[key] ?? fallback;
    const [showDates, showEnglish, skipDuplicates, mergeSamePlate, theme, themeSyncMigrated, libraryDensity, language, storageDir] = [get('show_dates', '1'), get('show_english', '1'), get('skip_duplicates', '1'), get('merge_same_plate', '1'), get('theme', 'system'), get('theme_system_default_v1', '0'), get('library_density', 'large'), get('language', 'zh'), 'IndexedDB'];
    state.showDates = showDates === '1';
    state.showEnglish = showEnglish === '1';
    state.skipDuplicates = skipDuplicates === '1';
    state.mergeSamePlate = mergeSamePlate === '1';
    state.theme = themeSyncMigrated === '1' && (theme === 'light' || theme === 'dark') ? theme : 'system';
    if (themeSyncMigrated !== '1') {
        await mutate(c => { c.settings.theme = 'system'; c.settings.theme_system_default_v1 = '1'; });
    }
    state.libraryDensity = libraryDensity === 'small' || libraryDensity === 'medium' ? libraryDensity : 'large';
    state.language = language === 'en' ? 'en' : 'zh';
    setUiLanguage(state.language);
    state.storageDir = storageDir;
    applyTheme();
    const quality = get("web_quality", "2400");
    localStorage.setItem("truckfolio_web_quality", ["1600", "2400", "3600"].includes(quality) ? quality : "2400");
    localStorage.setItem("truckfolio_web_portrait", get("web_portrait", "1"));
    await loadLibrary();
    await refreshMissing();
    render();
    if (!localStorage.getItem("truckfolio_web_welcome"))
        showWelcome();
    void bindAppDragDrop();
    console.log('%c⚙ TRUCKFOLIO Web v0.2.4 — The Omnissiah watches over your garage', 'color: #e8e8e3; background: #1c1c19; padding: 8px 16px; border-radius: 6px; font-size: 13px; font-weight: bold;');
}
function shell(content) {
    return `
    <div class="shell">
      <aside class="sidebar">
        <div class="brand-lockup">
          <div class="brand-text">
            <strong>Truckfolio <sup>WEB</sup></strong>
            <span>${t('appSubtitle')}</span>
          </div>
        </div>
        <nav class="nav">
          <button data-page="library" class="${state.page === 'library' && !state.current ? 'active' : ''}">
            <svg class="nav-icon" viewBox="0 0 18 18" fill="none" aria-hidden="true"><rect x="1" y="1" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.3"/><rect x="10" y="1" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.3"/><rect x="1" y="10" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.3"/><rect x="10" y="10" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.3"/></svg>
            ${t('atlas')}
          </button>
          <button data-page="stats" class="${state.page === 'stats' ? 'active' : ''}">
            <svg class="nav-icon" viewBox="0 0 18 18" fill="none" aria-hidden="true"><rect x="2" y="10" width="3" height="7" rx="1" stroke="currentColor" stroke-width="1.3"/><rect x="7.5" y="5" width="3" height="12" rx="1" stroke="currentColor" stroke-width="1.3"/><rect x="13" y="1" width="3" height="16" rx="1" stroke="currentColor" stroke-width="1.3"/></svg>
            ${t('stats')}
          </button>
          <button data-page="settings" class="${state.page === 'settings' ? 'active' : ''}">
            <svg class="nav-icon" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="3" stroke="currentColor" stroke-width="1.3"/><path d="M9 1v2M9 15v2M1 9h2M15 9h2M3.3 3.3l1.4 1.4M13.3 13.3l1.4 1.4M3.3 14.7l1.4-1.4M13.3 4.7l1.4-1.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
            ${t('settings')}
          </button>
        </nav>
        <div class="sidebar-footer">Web · v0.2.4</div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div class="mobile-wordmark">Truckfolio <span>WEB · 0.2.4</span></div>
          <div class="search"><input id="searchInput" value="${esc(state.search)}" placeholder="${esc(t('searchPlaceholder'))}" /></div>
          <button id="addVehicleBtn" class="primary">${t('addVehicle')}</button>
        </header>
        <section class="content">${content}</section>
      </main>
    </div>`;
}
let detailTagView;
let lightboxTagView;
let closeLightbox;
function render() {
    detailTagView?.destroy();
    detailTagView = undefined;
    let content = '';
    if (state.current)
        content = renderDetail(state.current);
    else if (state.page === 'library')
        content = renderLibrary();
    else if (state.page === 'stats')
        content = renderStats();
    else
        content = renderSettings();
    const oldStrip = app.querySelector('.thumb-strip');
    const oldStripLeft = oldStrip?.dataset.stripVehicleId === String(state.current?.id) ? oldStrip?.scrollLeft ?? 0 : 0;
    app.innerHTML = shell(content);
    const newStrip = app.querySelector('.thumb-strip');
    if (newStrip)
        newStrip.scrollLeft = oldStripLeft;
    document.documentElement.lang = state.language === 'zh' ? 'zh-CN' : 'en';
    bindShellEvents();
    if (state.current)
        bindDetailEvents();
    else if (state.page === 'library')
        bindLibraryEvents();
    else if (state.page === 'stats')
        bindStatsEvents();
    else if (state.page === 'settings')
        bindSettingsEvents();
    bindRelinkButtons();
    bindCustomSelects(app);
}
function vehicleMatchesStructuredFilters(vehicle) {
    const { photo_location, brand, series, chassis_class } = state.structuredFilters;
    if (photo_location && !filterValueMatches('photo_location', vehicle.photo_location, photo_location))
        return false;
    if (brand && !filterValueMatches('brand', vehicle.brand, brand))
        return false;
    if (series && vehicle.series !== series)
        return false;
    if (chassis_class && vehicle.chassis_class !== chassis_class)
        return false;
    return true;
}
function visibleVehicles() {
    return state.vehicles.filter((vehicle) => {
        if (state.filter && !filterValueMatches(state.filter.field, String(vehicle[state.filter.field] ?? ''), state.filter.value))
            return false;
        return vehicleMatchesStructuredFilters(vehicle);
    });
}
function selectOptionsFor(field) {
    const labels = {
        brand: t('allBrands'),
        series: t('allSeries'),
        chassis_class: t('allChassis')
    };
    let source = state.vehicles;
    if (field === 'series' && state.structuredFilters.brand) {
        source = source.filter((vehicle) => filterValueMatches('brand', vehicle.brand, state.structuredFilters.brand));
    }
    const values = [...new Set(source
            .map((vehicle) => {
            if (field === 'brand')
                return canonicalBrandValue(vehicle.brand);
            return vehicle[field];
        })
            .filter(nonEmpty))]
        .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
    return [{ value: '', label: labels[field] }].concat(values.map((value) => ({
        value,
        label: field === 'brand' ? localizeBrand(value) : value
    })));
}
function masonryColumnCount() {
    const mobile = window.innerWidth <= 760;
    const contentWidth = Math.max(260, window.innerWidth - (mobile ? 24 : 292));
    const target = mobile ? (state.libraryDensity === "small" ? 94 : state.libraryDensity === "medium" ? 145 : 250) : (state.libraryDensity === "small" ? 120 : state.libraryDensity === "medium" ? 190 : 250);
    const gap = state.libraryDensity === 'small' ? 6 : state.libraryDensity === 'medium' ? 10 : 14;
    return Math.max(1, Math.min(10, Math.floor((contentWidth + gap) / (target + gap))));
}
function masonryWeight(vehicle) {
    const cover = coverOf(vehicle);
    const imageRatio = cover?.width && cover?.height ? cover.height / cover.width : 0.75;
    if (state.libraryDensity === 'small')
        return imageRatio;
    const textWeight = state.libraryDensity === 'medium' ? 0.16 : 0.28;
    return imageRatio + textWeight;
}
function renderMasonry(vehicles) {
    if (!vehicles.length)
        return '';
    const count = masonryColumnCount();
    lastMasonryColumns = count;
    const buckets = Array.from({ length: count }, () => []);
    const heights = Array.from({ length: count }, () => 0);
    for (const vehicle of vehicles) {
        let target = 0;
        for (let index = 1; index < heights.length; index += 1) {
            if (heights[index] < heights[target])
                target = index;
        }
        buckets[target].push(vehicle);
        heights[target] += masonryWeight(vehicle);
    }
    return `<div class="grid density-${state.libraryDensity} ${state.selectionMode ? 'selection-mode' : ''}">${buckets.map((bucket) => `<div class="masonry-column">${bucket.map(renderCard).join('')}</div>`).join('')}</div>`;
}
function sortMode() {
    const [kind = 'recent', direction = 'desc'] = state.sort.split('_');
    return { kind, direction: direction === 'asc' ? 'asc' : 'desc' };
}
function sortLabel(kind) {
    return kind === 'brand' ? t('brand') : kind === 'captured' ? t('capturedDate') : t('recentAdded');
}
let libraryPage = 0;
let pageSignature = "";
const PAGE_SIZE = 60;
function renderLibrary() {
    const vehicles = visibleVehicles();
    const signature = JSON.stringify([state.search, state.sort, state.filter, state.structuredFilters]);
    if (signature !== pageSignature) {
        libraryPage = 0;
        pageSignature = signature;
    }
    const pages = Math.max(1, Math.ceil(vehicles.length / PAGE_SIZE));
    libraryPage = Math.min(libraryPage, pages - 1);
    const paging = pages > 1 ? `<div class="web-pagination"><button class="secondary" data-library-page="-1" ${libraryPage === 0 ? 'disabled' : ''}>‹ ${web('上一页', 'Previous')}</button><span>${libraryPage + 1} / ${pages}</span><button class="secondary" data-library-page="1" ${libraryPage === pages - 1 ? 'disabled' : ''}>${web('下一页', 'Next')} ›</button></div>` : '';
    const hasStructured = Object.values(state.structuredFilters).some(Boolean);
    const summaryParts = [t('libraryCount', { count: vehicles.length })];
    if (state.filter)
        summaryParts.push(t('filtered', { label: state.filter.label }));
    if (hasStructured)
        summaryParts.push(t('combinedFiltersActive'));
    if (state.selectionMode)
        summaryParts.push(t('selectedCount', { count: state.selectedVehicleIds.size }));
    return `
    <div class="page-head library-page-head">
      <div><h1>${t('atlas')}</h1><p>${summaryParts.map(esc).join(' · ')}</p></div>
      <div class="controls library-controls">
        <div class="density-choice" aria-label="${esc(t('densityAria'))}">
          <button type="button" data-density="large" class="${state.libraryDensity === 'large' ? 'active' : ''}" title="${esc(t('largeViewTitle'))}">${t('largeView')}</button>
          <button type="button" data-density="medium" class="${state.libraryDensity === 'medium' ? 'active' : ''}" title="${esc(t('mediumViewTitle'))}">${t('mediumView')}</button>
          <button type="button" data-density="small" class="${state.libraryDensity === 'small' ? 'active' : ''}" title="${esc(t('smallViewTitle'))}">${t('smallView')}</button>
        </div>
        <button class="secondary compact-control" id="toggleSelectionModeBtn">${state.selectionMode ? t('exitBatch') : t('batchSelect')}</button>
        ${customSelect('sortTypeSelect', sortMode().kind, [
        { value: 'recent', label: t('recentAdded') },
        { value: 'brand', label: t('brand') },
        { value: 'captured', label: t('capturedDate') }
    ], 'sort-select')}
        <button class="secondary compact-control sort-direction" id="sortDirectionBtn" title="${esc(t('sortDirection'))}" aria-label="${esc(t('sortDirection'))}">${sortMode().direction === 'asc' ? '↑' : '↓'}</button>
      </div>
    </div>
    ${state.selectionMode ? `<div class="library-selectionbar"><button class="secondary" id="selectVisibleBtn">${web('全选本页', 'Select this page')}</button><button class="secondary" id="clearSelectionBtn">${t('clear')}</button><button class="danger" id="bulkDeleteBtn" ${state.selectedVehicleIds.size ? '' : 'disabled'}>${t('deleteSelected')} ${state.selectedVehicleIds.size ? `(${state.selectedVehicleIds.size})` : ''}</button></div>` : ''}
    <div class="library-filterbar compact-filterbar">
      ${customSelect('filterBrand', state.structuredFilters.brand, selectOptionsFor('brand'), 'filter-select')}
      ${customSelect('filterSeries', state.structuredFilters.series, selectOptionsFor('series'), 'filter-select')}
      ${customSelect('filterChassis', state.structuredFilters.chassis_class, selectOptionsFor('chassis_class'), 'filter-select')}
      ${(state.filter || hasStructured) ? `<button class="secondary compact-control" id="clearFilterBtn">${t('clearFilters')}</button>` : `<span>${t('combinedFiltersSupported')}</span>`}
    </div>
    ${paging}${vehicles.length ? renderMasonry(vehicles.slice(libraryPage * PAGE_SIZE, (libraryPage + 1) * PAGE_SIZE)) : `<div class="empty">${t('noMatchingVehicles')}</div>`}${paging}
  `;
}
function refreshLibraryContent() {
    if (state.page !== 'library' || state.current)
        return;
    const content = app.querySelector('.content');
    if (!content) {
        render();
        return;
    }
    content.innerHTML = renderLibrary();
    bindLibraryEvents();
    bindRelinkButtons();
    bindCustomSelects(content);
}
function renderMissingImage(photo, compact = false) {
    return `<button class="missing-image ${compact ? 'compact' : ''}" data-relink-photo-id="${photo.id}">
    <strong>${t('missingImageTitle')}</strong>
    <span>${web('请从备份恢复', 'Restore from backup')}</span>
  </button>`;
}
function renderCard(vehicle) {
    const cover = coverOf(vehicle);
    const selected = state.selectedVehicleIds.has(vehicle.id);
    const title = vehicleTitle(vehicle);
    const subtitle = [vehicle.company, vehicle.fleet_number ? `#${vehicle.fleet_number}` : ''].filter(nonEmpty).join(' · ');
    const tags = [vehicle.photo_location, vehicle.series, vehicle.chassis_class, vehicle.plate].filter(nonEmpty);
    const missing = cover ? state.missingPhotoIds.has(cover.id) : false;
    return `
    <article class="card" data-vehicle-id="${vehicle.id}">
      <div class="card-media" style="--media-ratio:${cover?.width && cover?.height ? `${cover.width} / ${cover.height}` : '4 / 3'}">
        ${cover ? (missing ? renderMissingImage(cover, true) : `<img data-photo-image-id="${cover.id}" data-cache-key="${esc(thumbnailFile(cover))}"${imageDimensionAttrs(cover)}${immediateImageAttrs()} alt="${esc(title)}" />`) : `<div class="no-image">▰</div>`}
        ${vehicle.photos.length > 1 ? `<span class="count-badge">${t('photosCount', { count: vehicle.photos.length })}</span>` : ''}
      </div>
      ${state.selectionMode ? `<button type="button" class="card-select-badge ${selected ? 'active' : ''}">${selected ? t('selected') : t('select')}</button>` : ''}
      <div class="card-body">
        <div class="card-title">${esc(title)}</div>
        ${subtitle ? `<div class="card-sub">${esc(subtitle)}</div>` : ''}
        <div class="card-meta">
          ${tags.map((item) => `<span class="tag">${esc(item)}</span>`).join('')}
          ${state.showDates && cover?.captured_date ? `<span class="tag">${esc(dateText(cover.captured_date))}</span>` : ''}
        </div>
      </div>
    </article>`;
}
function renderDetail(vehicle) {
    const photo = currentPhoto(vehicle);
    const title = vehicleTitle(vehicle);
    const rows = [
        [t('photoLocation'), vehicle.photo_location],
        [t('brand'), localizeBrand(vehicle.brand)],
        [t('series'), vehicle.series],
        [t('model'), localizeModel(vehicle.model)],
        [t('company'), vehicle.company],
        [t('plate'), vehicle.plate],
        [t('horsepower'), vehicle.horsepower],
        [t('fleetNumber'), vehicle.fleet_number],
        [t('chassis'), vehicle.chassis_class]
    ].filter(([, value]) => nonEmpty(value));
    if (state.showDates && photo?.captured_date)
        rows.push([t('capturedDate'), dateText(photo.captured_date)]);
    const metadata = photo ? [
        [t('camera'), photo.camera], [t('lens'), photo.lens], [t('focalLength'), photo.focal_length], [t('aperture'), photo.aperture],
        [t('shutter'), photo.shutter_speed], ['ISO', photo.iso],
        [t('dimensions'), photo.width && photo.height ? `${photo.width} × ${photo.height}` : ''],
        ...(state.showDates ? [[t('originalDate'), photo.captured_date ? dateText(photo.captured_date) : '']] : [])
    ].filter(([, value]) => nonEmpty(value)) : [];
    const missing = photo ? state.missingPhotoIds.has(photo.id) : false;
    return `
    <div class="page-head detail-head">
      <button class="secondary" id="backBtn">${t('backLibrary')}</button>
      <div class="controls">
        <button class="secondary" id="editVehicleBtn">${t('editVehicleData')}</button>
        <button class="danger" id="deleteVehicleBtn">${t('deleteRecord')}</button>
      </div>
    </div>
    <div class="detail">
      <div class="viewer">
        <div class="main-photo fit">
          ${photo ? (missing ? renderMissingImage(photo) : `<img id="detailMainImage" data-eager="1" data-photo-image-id="${photo.id}" data-cache-key="${esc(photo.file_path)}"${imageDimensionAttrs(photo)}${immediateImageAttrs('high')} alt="${esc(title)}" />`) : `<div class="no-image">▰</div>`}
        </div>
        <div class="photo-toolbar">
          <div class="photo-meta-hover">
            <button class="tiny">${t('photoInfo')}</button>
            <div class="photo-meta-popover">
              ${metadata.length ? `<div class="meta-grid">${metadata.map(([k, v]) => `<span>${esc(k)}</span><span>${esc(v)}</span>`).join('')}</div>` : t('noExif')}
            </div>
          </div>
          <div class="controls">
            ${photo && !missing ? `<button id="addPhotoTag" class="tiny">＋ ${t('tagAdd')}</button>` : ''}
            ${photo ? `<button id="revealOriginalBtn" class="tiny">${web("下载缓存图", "Download cached image")}</button>` : ''}
            ${photo && photo.is_cover !== 1 ? `<button id="setCoverBtn" class="tiny">${t('setCover')}</button>` : ''}
          </div>
        </div>
        <div class="tag-summary" aria-live="polite"></div>
        ${vehicle.photos.length > 1 ? `<div class="thumb-strip" data-strip-vehicle-id="${vehicle.id}">${vehicle.photos.map((item) => `
          <button class="thumb ${item.id === photo?.id ? 'active' : ''}" data-photo-id="${item.id}" style="--thumb-ratio:${item.width && item.height ? item.width / item.height : 1.5}">
            ${state.missingPhotoIds.has(item.id) ? `<span class="thumb-missing">?</span>` : `<img data-photo-image-id="${item.id}" data-cache-key="${esc(thumbnailFile(item))}"${imageDimensionAttrs(item)}${immediateImageAttrs()} alt="" />`}
            ${item.is_cover === 1 ? `<span class="cover-dot"></span>` : ''}
          </button>`).join('')}</div>` : ''}
      </div>
      <aside class="info-panel">
        <h2>${esc(title)}</h2>
        ${vehicle.company ? `<div class="company">${esc(vehicle.company)}</div>` : ''}
        <div class="data-list">${rows.map(([label, value]) => `<div class="data-row"><div class="label">${esc(label)}</div><div>${esc(value)}</div></div>`).join('')}</div>
        ${vehicle.notes ? `<div class="note">${esc(vehicle.notes)}</div>` : ''}
      </aside>
    </div>`;
}
function aggregate(field) {
    const counts = new Map();
    for (const vehicle of state.vehicles) {
        const raw = vehicle[field];
        if (typeof raw !== 'string' || !raw.trim())
            continue;
        const value = field === 'brand' ? canonicalBrandValue(raw) : raw.trim();
        if (!value)
            continue;
        counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-Hans-CN'));
}
function aggregateSeries() {
    const counts = new Map();
    for (const vehicle of state.vehicles) {
        const series = vehicle.series.trim();
        if (!series)
            continue;
        const brand = canonicalBrandValue(vehicle.brand) || t('unknownBrand');
        const key = `${brand}\u0000${series}`;
        const current = counts.get(key) ?? { brand, series, count: 0 };
        current.count += 1;
        counts.set(key, current);
    }
    return [...counts.values()].sort((a, b) => b.count - a.count || `${a.brand}${a.series}`.localeCompare(`${b.brand}${b.series}`, 'zh-Hans-CN'));
}
function filterLabel(field, value) {
    if (field === 'brand')
        return localizeBrand(value);
    return value;
}
function renderRank(title, field, rows) {
    return `<div class="rank compact-rank"><h3>${esc(title)}</h3><div class="rank-scroll">${rows.length ? rows.map(([value, count]) => `<button class="rank-row" data-stat-field="${field}" data-stat-value="${esc(value)}"><span>${esc(filterLabel(field, value))}</span><span>${count} →</span></button>`).join('') : `<div class="card-sub">${t('noData')}</div>`}</div></div>`;
}
function renderSeriesRank(rows) {
    return `<div class="rank compact-rank"><h3>${esc(t('seriesShotCount', { count: rows.length }))}</h3><div class="rank-scroll">${rows.length ? rows.map(({ brand, series, count }) => `<button class="rank-row" data-stat-field="series" data-stat-brand="${esc(brand)}" data-stat-value="${esc(series)}"><span>${esc(`${localizeBrand(brand)} ${series}`)}</span><span>${count} →</span></button>`).join('') : `<div class="card-sub">${t('noData')}</div>`}</div></div>`;
}
function renderStats() {
    const photos = state.vehicles.reduce((sum, vehicle) => sum + vehicle.photos.length, 0);
    const locations = aggregate('photo_location');
    const brands = aggregate('brand');
    const series = aggregateSeries();
    const companies = aggregate('company');
    const chassis = aggregate('chassis_class');
    return `
    <div class="page-head stats-page-head"><div><h1>${t('stats')}</h1><p>${t('statsHint')}</p></div></div>
    <div class="stats-summary-grid">
      <div class="stat stat-slim"><span>${t('totalVehicles')}</span><strong>${state.vehicles.length}</strong></div>
      <div class="stat stat-slim"><span>${t('totalPhotos')}</span><strong>${photos}</strong></div>
    </div>
    <section class="footprint-card">
      <div class="footprint-title"><strong>${t('photoFootprint')}</strong><span>${locations.length ? t('locationsVisited', { count: locations.length }) : t('noLocationData')}</span></div>
      <div class="footprint-list">${locations.length ? locations.map(([value, count]) => `<button class="footprint-chip" data-stat-field="photo_location" data-stat-value="${esc(value)}"><span>${esc(value)}</span><small>${count}</small></button>`).join('') : `<span class="card-sub">${t('noData')}</span>`}</div>
    </section>
    <div class="rank-grid stats-category-grid">
      ${renderRank(t('brandsShotCount', { count: brands.length }), 'brand', brands)}
      ${renderSeriesRank(series)}
      ${renderRank(t('companiesShotCount', { count: companies.length }), 'company', companies)}
      ${renderRank(t('chassisShotCount', { count: chassis.length }), 'chassis_class', chassis)}
    </div>`;
}
function settingSwitch(id, title, detail, checked) {
    return `<label class="setting-row"><div><strong>${title}</strong><span>${detail}</span></div><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><i class="switch"></i></label>`;
}
function renderSettings() {
    return `
    <div class="page-head"><div><h1>${t('settings')}</h1></div></div>
    <div class="settings-stack">
      <section class="settings-card"><h3>${t('language')}</h3>
        <div class="theme-choice"><button data-language-choice="zh" class="${state.language === 'zh' ? 'active' : ''}">${t('chinese')}</button><button data-language-choice="en" class="${state.language === 'en' ? 'active' : ''}">English</button></div>
        <div class="settings-note">${t('languageHint')}</div>
      </section>
      <section class="settings-card"><h3>${t('appearance')}</h3>
        <div class="theme-choice"><button data-theme-choice="system" class="${state.theme === 'system' ? 'active' : ''}">${t('systemTheme')}</button><button data-theme-choice="dark" class="${state.theme === 'dark' ? 'active' : ''}">${t('dark')}</button><button data-theme-choice="light" class="${state.theme === 'light' ? 'active' : ''}">${t('light')}</button></div>
      </section>
      <section class="settings-card"><h3>${t('display')}</h3>
        ${state.language === 'zh' ? settingSwitch('settingEnglish', t('showEnglishNames'), t('showEnglishNamesDetail'), state.showEnglish) : ''}
        ${settingSwitch('settingDates', t('showDates'), t('showDatesDetail'), state.showDates)}
      </section>
      <section class="settings-card"><h3>${t('import')}</h3>
        ${settingSwitch('settingDuplicates', t('skipDuplicates'), t('skipDuplicatesDetail'), state.skipDuplicates)}
        ${settingSwitch('settingSamePlate', t('mergeSamePlate'), t('mergeSamePlateDetail'), state.mergeSamePlate)}
      </section>
      <section class="settings-card"><h3>${web('本地存储与备份', 'Local storage & backup')}</h3>
        <div class="storage-path"><strong>IndexedDB · ${web('此浏览器', 'This browser')}</strong><span id="webStorageInfo">${web('计算中…', 'Calculating…')}</span><span id="webBackupTime"></span></div>
        <div class="settings-note web-warning">${web('照片和资料只保存在此浏览器！如果清除网站数据、卸载应用或更换网址，可能导致图鉴丢失 qwq。请定期导出完整数据 ZIP！并保存到其他位置~', 'Photos and records are stored only in this browser. Clearing site data, uninstalling the app or changing the site address may lose the library. Export a full ZIP regularly and keep it elsewhere.')}</div>
        <div class="settings-inline-actions"><button class="primary" id="exportBackupBtn">${web('导出完整备份', 'Export full backup')}</button><button class="secondary" id="importBackupBtn">${web('恢复备份', 'Restore backup')}</button><button class="secondary" id="persistBtn">${web('申请持久存储', 'Request persistent storage')}</button></div>
        <div class="settings-note">${web('单个备份 ZIP 必须小于 4 GB，超大图库请注意哦！', 'A single backup ZIP must be smaller than 4 GB. Keep this in mind for very large libraries!')}</div><div class="settings-note" id="persistStatus" role="status" aria-live="polite"></div><button class="danger erase-data" id="eraseDataBtn">${web("删除数据", "Delete local data")}</button>
      </section>
      <section class="settings-card"><h3>${web('照片缓存画质', 'Cached photo resolution')}</h3><div class="theme-choice quality-choice">${[1600, 2400, 3600].map(n => `<button data-quality="${n}" class="${Number(localStorage.getItem('truckfolio_web_quality') || 2400) === n ? 'active' : ''}">${n}px</button>`).join('')}</div><div class="settings-note">${web('最长边限制，仅对之后导入的照片生效~', 'Maximum long edge, applies to future imports only~')}</div></section>
      <section class="settings-card"><h3>${web('竖图缩略图', 'Portrait thumbnails')}</h3>${settingSwitch('portraitQuality', web('高清竖图缩略图', 'High-quality portrait thumbnails'), web('竖图在屏幕上占比更大！关闭可以节省一点存储空间，但可能会变模糊 :p。开启后新竖图缩略图最长边 1440px，旧图优先用已有缓存大图。关闭不会重新压缩已保存的高清缩略图。', 'Portraits occupy more screen space! Turn off to save a little storage on future imports, but previews may look blurry :p. New portraits use a 1440px long edge. Existing portraits can use their cached larger image; disabling does not recompress saved HD thumbnails.'), localStorage.getItem('truckfolio_web_portrait') !== '0')}</section>
      <section class="settings-card"><h3>Truckfolio · Desktop</h3><p class="settings-note">${web('想体验完整版？电脑版支持本地原图索引！', 'Want the full experience? The desktop app indexes original local photos!')}</p><a class="repo-link" href="${REPO}/releases" target="_blank" rel="noopener noreferrer">${web('下载电脑版', 'Download desktop app')} ↗</a> <a class="repo-link" href="${REPO}" target="_blank" rel="noopener noreferrer">GitHub ↗</a></section>
      <footer class="credits"><span>${t('softwareDesign')}</span><span>${t('creator')}</span><span title="The Omnissiah protects.">${t('omnissiah')}</span></footer>
    </div>`;
}
let searchDebounceTimer;
let searchComposing = false;
let searchGeneration = 0;
function scheduleSearch(input, immediate = false) {
    state.search = input.value;
    if (searchComposing || state.current || state.page !== 'library')
        return;
    const raw = state.search;
    const query = canonicalBrandValue(raw) || raw;
    const generation = ++searchGeneration;
    window.clearTimeout(searchDebounceTimer);
    searchDebounceTimer = window.setTimeout(async () => {
        const vehicles = await listVehicles(state.sort, query);
        if (generation !== searchGeneration || state.search !== raw || state.current || state.page !== 'library')
            return;
        state.vehicles = vehicles;
        refreshLibraryContent();
    }, immediate ? 0 : 180);
}
function bindShellEvents() {
    document.querySelectorAll('[data-page]').forEach((button) => {
        button.addEventListener('click', async () => {
            state.page = button.dataset.page;
            state.current = null;
            state.selectionMode = false;
            state.selectedVehicleIds.clear();
            if (state.page === 'stats') {
                state.search = '';
                state.filter = null;
                state.structuredFilters = { photo_location: '', brand: '', series: '', chassis_class: '' };
                searchGeneration += 1;
                window.clearTimeout(searchDebounceTimer);
            }
            if (state.page === 'stats' || state.page === 'library')
                await loadLibrary();
            render();
            window.scrollTo({ top: 0, behavior: 'instant' });
        });
    });
    document.querySelector('#addVehicleBtn')?.addEventListener('click', () => { void openVehicleModal(); });
    const searchInput = document.querySelector('#searchInput');
    searchInput?.addEventListener('compositionstart', () => { searchComposing = true; });
    searchInput?.addEventListener('compositionend', () => {
        searchComposing = false;
        scheduleSearch(searchInput, true);
    });
    searchInput?.addEventListener('input', () => scheduleSearch(searchInput));
}
function bindLibraryEvents() {
    document.querySelectorAll('[data-library-page]').forEach(b => b.onclick = () => { libraryPage += Number(b.dataset.libraryPage); refreshLibraryContent(); window.scrollTo({ top: 0, behavior: 'instant' }); });
    document.querySelector('#sortTypeSelect')?.addEventListener('change', async (event) => {
        const kind = event.target.value;
        state.sort = `${kind}_${sortMode().direction}`;
        await loadLibrary();
        refreshLibraryContent();
    });
    document.querySelector('#sortDirectionBtn')?.addEventListener('click', async () => {
        const current = sortMode();
        state.sort = `${current.kind}_${current.direction === 'asc' ? 'desc' : 'asc'}`;
        await loadLibrary();
        refreshLibraryContent();
    });
    document.querySelector('#filterBrand')?.addEventListener('change', (event) => {
        const nextBrand = event.target.value;
        if (state.structuredFilters.brand !== nextBrand)
            state.structuredFilters.series = '';
        state.structuredFilters.brand = nextBrand;
        refreshLibraryContent();
    });
    document.querySelector('#filterSeries')?.addEventListener('change', (event) => {
        state.structuredFilters.series = event.target.value;
        refreshLibraryContent();
    });
    document.querySelector('#filterChassis')?.addEventListener('change', (event) => {
        state.structuredFilters.chassis_class = event.target.value;
        refreshLibraryContent();
    });
    document.querySelector('#clearFilterBtn')?.addEventListener('click', () => {
        state.filter = null;
        state.structuredFilters = { photo_location: '', brand: '', series: '', chassis_class: '' };
        refreshLibraryContent();
    });
    document.querySelector('#toggleSelectionModeBtn')?.addEventListener('click', () => {
        state.selectionMode = !state.selectionMode;
        if (!state.selectionMode)
            state.selectedVehicleIds.clear();
        refreshLibraryContent();
    });
    document.querySelector('#selectVisibleBtn')?.addEventListener('click', () => {
        visibleVehicles().slice(libraryPage * PAGE_SIZE, (libraryPage + 1) * PAGE_SIZE).forEach((vehicle) => state.selectedVehicleIds.add(vehicle.id));
        refreshLibraryContent();
    });
    document.querySelector('#clearSelectionBtn')?.addEventListener('click', () => {
        state.selectedVehicleIds.clear();
        refreshLibraryContent();
    });
    document.querySelector('#bulkDeleteBtn')?.addEventListener('click', async () => {
        if (!state.selectedVehicleIds.size)
            return;
        const deletedCount = state.selectedVehicleIds.size;
        if (!confirm(t('bulkDeleteConfirm', { count: deletedCount })))
            return;
        await mutate(c => { const ids = state.selectedVehicleIds; const photos = new Set(c.vehicles.filter(v => ids.has(v.id)).flatMap(v => v.photos.map(p => p.id))); c.vehicles = c.vehicles.filter(v => !ids.has(v.id)); c.tags = c.tags.filter(t => !ids.has(t.target_id) && !photos.has(t.photo_id)); });
        state.selectedVehicleIds.clear();
        state.selectionMode = false;
        await loadLibrary();
        toast(t('bulkDeleted', { count: deletedCount }));
        render();
    });
    document.querySelectorAll('[data-density]').forEach((button) => {
        button.addEventListener('click', async () => {
            const density = button.dataset.density;
            if (!['large', 'medium', 'small'].includes(density) || density === state.libraryDensity)
                return;
            state.libraryDensity = density;
            await setSetting('library_density', density);
            lastMasonryColumns = masonryColumnCount();
            refreshLibraryContent();
        });
    });
    document.querySelectorAll('[data-vehicle-id]').forEach((card) => {
        card.addEventListener('click', async (event) => {
            const target = event.target;
            if (target.closest('[data-relink-photo-id]'))
                return;
            const id = Number(card.dataset.vehicleId);
            if (state.selectionMode) {
                if (state.selectedVehicleIds.has(id))
                    state.selectedVehicleIds.delete(id);
                else
                    state.selectedVehicleIds.add(id);
                refreshLibraryContent();
                return;
            }
            state.current = await getVehicle(id);
            state.currentPhotoId = state.current ? coverOf(state.current)?.id ?? null : null;
            render();
            window.scrollTo({ top: 0, behavior: 'instant' });
        });
    });
}
function bindDetailEvents() {
    const strip = document.querySelector('.thumb-strip');
    if (strip) {
        const active = strip.querySelector('.thumb.active');
        if (active) {
            const left = active.getBoundingClientRect().left - strip.getBoundingClientRect().left;
            const right = left + active.offsetWidth;
            if (right > strip.clientWidth)
                strip.scrollLeft += right - strip.clientWidth + 8;
            else if (left < 0)
                strip.scrollLeft += left - 8;
        }
    }
    const vehicle = state.current;
    document.querySelector('#backBtn')?.addEventListener('click', async () => {
        state.current = null;
        await loadLibrary();
        render();
    });
    document.querySelector('#editVehicleBtn')?.addEventListener('click', () => openVehicleModal(vehicle));
    document.querySelectorAll('[data-photo-id]').forEach((button) => {
        button.addEventListener('click', () => {
            state.currentPhotoId = Number(button.dataset.photoId);
            render();
        });
    });
    const photo = currentPhoto(vehicle);
    const image = document.querySelector('#detailMainImage');
    const meta = document.querySelector(".photo-meta-hover");
    meta?.querySelector("button")?.addEventListener("click", () => meta.classList.toggle("meta-open"));
    if (photo) {
        const summary = app.querySelector('.tag-summary');
        const session = createPhotoTags({
            photo, summary, toast,
            async navigate(id) {
                try {
                    const target = await getVehicle(id);
                    if (!summary.isConnected)
                        return;
                    if (!target) {
                        toast(t('tagNotFound'));
                        return;
                    }
                    closeLightbox?.();
                    state.current = target;
                    state.currentPhotoId = coverOf(target)?.id ?? null;
                    render();
                    window.scrollTo({ top: 0, behavior: 'instant' });
                }
                catch (error) {
                    toast(`${t('tagNavError')} ${error}`);
                }
            }
        });
        if (image) {
            detailTagView = session.attach(image, app.querySelector('#addPhotoTag'));
            image.addEventListener('click', () => openImageLightbox(photo.file_path, session));
        }
    }
    document.querySelector('#revealOriginalBtn')?.addEventListener('click', async () => {
        const photo = currentPhoto(vehicle);
        if (!photo)
            return;
        try {
            const blob = await imageBlob(photo.file_path);
            if (!blob)
                throw Error("Cached image unavailable");
            await downloadBlob(blob, basename(photo.file_path).replace(/\.[^.]+$/, "") + "-cached.jpg");
        }
        catch (error) {
            console.error('定位原照片失败：', error);
            toast(t('revealOriginalFailed', { error: String(error) }));
        }
    });
    document.querySelector('#setCoverBtn')?.addEventListener('click', async () => {
        const photo = currentPhoto(vehicle);
        if (!photo)
            return;
        await setCover(vehicle.id, photo.id);
        state.current = await getVehicle(vehicle.id);
        await loadLibrary();
        toast(t('coverUpdated'));
        render();
    });
    document.querySelector('#deleteVehicleBtn')?.addEventListener('click', async () => {
        if (!confirm(t('deleteConfirm')))
            return;
        await deleteVehicleAndThumbnails(vehicle.id);
        state.current = null;
        await loadLibrary();
        toast(t('recordDeleted'));
        render();
    });
}
function bindStatsEvents() {
    document.querySelectorAll('[data-stat-field]').forEach((button) => {
        button.addEventListener('click', () => {
            const field = button.dataset.statField;
            const value = button.dataset.statValue ?? '';
            const statBrand = button.dataset.statBrand ?? '';
            state.filter = null;
            state.structuredFilters = { photo_location: '', brand: '', series: '', chassis_class: '' };
            if (field === 'photo_location' || field === 'brand' || field === 'chassis_class') {
                state.structuredFilters[field] = value;
            }
            else if (field === 'series') {
                state.structuredFilters.brand = statBrand;
                state.structuredFilters.series = value;
            }
            else {
                state.filter = { field, value, label: `${filterLabel(field, value)}` };
            }
            state.page = 'library';
            render();
        });
    });
}
async function saveBooleanSetting(key, value) {
    await setSetting(key, value ? '1' : '0');
}
function bindSettingsEvents() {
    document.querySelectorAll('[data-language-choice]').forEach((button) => {
        button.addEventListener('click', async () => {
            const language = button.dataset.languageChoice === 'en' ? 'en' : 'zh';
            if (language === state.language)
                return;
            state.language = language;
            setUiLanguage(language);
            await setSetting('language', language);
            applyTheme();
            render();
        });
    });
    document.querySelectorAll('[data-theme-choice]').forEach((button) => {
        button.addEventListener('click', async () => {
            const choice = button.dataset.themeChoice;
            state.theme = choice === 'light' || choice === 'dark' ? choice : 'system';
            await setSetting('theme', state.theme);
            applyTheme();
            render();
        });
    });
    document.querySelector('#settingEnglish')?.addEventListener('change', async (event) => {
        state.showEnglish = event.target.checked;
        await saveBooleanSetting('show_english', state.showEnglish);
        render();
    });
    document.querySelector('#settingDates')?.addEventListener('change', async (event) => {
        state.showDates = event.target.checked;
        await saveBooleanSetting('show_dates', state.showDates);
        render();
    });
    document.querySelector('#settingDuplicates')?.addEventListener('change', async (event) => {
        state.skipDuplicates = event.target.checked;
        await saveBooleanSetting('skip_duplicates', state.skipDuplicates);
        render();
    });
    document.querySelector('#settingSamePlate')?.addEventListener('change', async (event) => {
        state.mergeSamePlate = event.target.checked;
        await saveBooleanSetting('merge_same_plate', state.mergeSamePlate);
        render();
    });
    const info = document.querySelector('#webStorageInfo');
    const status = document.querySelector('#persistStatus');
    const persistBtn = document.querySelector('#persistBtn');
    let permissionRevision = 0;
    const permissionLabel = web('申请持久存储', 'Request persistent storage');
    const paintPermission = (result, requested = false) => {
        const messages = {
            checking: web('正在检查持久存储状态…', 'Checking persistent storage…'),
            requesting: web('正在申请持久存储…', 'Requesting persistent storage…'),
            granted: web('获得持久存储啦！XD 仍然记得定期备份哦~', 'Persistent storage granted! XD Remember to back up regularly~'),
            'not-granted': requested ? web('浏览器暂未批准持久存储qwq，请记得定期备份！', 'The browser did not grant persistent storage qwq. Remember to back up regularly!') : web('尚未获得持久存储。', 'Persistent storage not granted.'),
            unsupported: web('当前浏览器不支持持久存储申请 :(', 'This browser does not support persistent storage requests :('),
            error: web('无法确认持久存储状态qwq，请稍后重试并定期备份！', 'Could not confirm persistent storage qwq. Try again later and back up regularly!')
        };
        if (status) {
            status.textContent = messages[result];
            status.dataset.state = result;
        }
        if (persistBtn) {
            persistBtn.disabled = ['granted', 'unsupported', 'requesting', 'checking'].includes(result);
            persistBtn.textContent = result === 'granted' ? web('已获得持久存储', 'Persistent storage granted') : result === 'requesting' ? messages.requesting : result === 'unsupported' ? web('不支持持久存储', 'Persistent storage unavailable') : permissionLabel;
            persistBtn.setAttribute('aria-busy', String(result === 'requesting' || result === 'checking'));
        }
    };
    paintPermission('checking');
    const initialRevision = permissionRevision;
    void checkPersistence(navigator.storage).then(result => { if (permissionRevision === initialRevision)
        paintPermission(result); });
    persistBtn?.addEventListener('click', async () => {
        permissionRevision++;
        paintPermission('requesting');
        // Invoke directly from the user gesture; do not await quota or other work first.
        const result = await requestPersistence(navigator.storage);
        paintPermission(result, true);
        if (persistBtn.isConnected)
            toast(status?.textContent || '');
    });
    const backupTime = document.querySelector('#webBackupTime');
    const refreshStorage = async () => {
        const bytes = await cachedBytes();
        const est = await navigator.storage?.estimate?.().catch(() => undefined);
        if (info)
            info.textContent = `${web('图片占用', 'Cached images')}: ${(bytes / 1024 / 1024).toFixed(1)} MiB` + (est?.quota ? ` · ${web('浏览器估算配额', 'Estimated quota')}: ${(est.quota / 1024 / 1024).toFixed(0)} MiB` : '');
        const last = localStorage.getItem('truckfolio_web_backup');
        if (backupTime)
            backupTime.textContent = last ? `${web('最近发起导出', 'Last export initiated')}: ${new Date(last).toLocaleString()}` : web('尚未导出备份', 'No backup exported yet');
    };
    void refreshStorage().catch(e => toast(String(e)));
    const run = (selector, action) => document.querySelector(selector)?.addEventListener('click', async (e) => { const btn = e.currentTarget; btn.disabled = true; try {
        await action();
    }
    catch (err) {
        toast(web('操作失败：', 'Operation failed: ') + String(err));
    }
    finally {
        btn.disabled = false;
    } });
    run('#exportBackupBtn', async () => { const stamp = await exportBackup(); localStorage.setItem('truckfolio_web_backup', stamp); await refreshStorage(); toast(web('已发起下载，请确认 ZIP 保存成功。', 'Download started. Confirm that the ZIP was saved.')); });
    run('#importBackupBtn', async () => { const [file] = await chooseFiles('.zip,application/zip'); if (!file)
        return; const ok = await importBackup(file, () => confirm(web('恢复会替换当前整个网页图鉴和图片。请确认已备份当前数据，继续？', 'Restoring replaces the entire current web library and images. Back up your current data first. Continue?'))); if (ok) {
        location.reload();
    } });
    run('#eraseDataBtn', async () => { if (!await askDialog(web('你确定要删掉此浏览器保存的车车数据吗！此操作包括持久储存的数据（不会删除本地图片~）', 'Delete all vehicle data saved in this browser, including persistent data? Original local photos are safe~'), web('我确定', 'I am sure'), web('不删了~(￣▽￣)~*', 'Keep them~(￣▽￣)~*')))
        return; if (!await askDialog(web('真的要删吗！？', 'Really delete everything!?'), web('删除！', 'Delete!'), web('取消！', 'Cancel!')))
        return; await eraseCatalog(); localStorage.removeItem('truckfolio_web_backup'); location.reload(); });
    document.querySelector('#portraitQuality')?.addEventListener('change', async (e) => { const val = e.target.checked ? '1' : '0'; await setSetting('web_portrait', val); localStorage.setItem('truckfolio_web_portrait', val); });
    document.querySelectorAll('[data-quality]').forEach(btn => btn.onclick = async () => { const quality = btn.dataset.quality || '2400'; try {
        await setSetting('web_quality', quality);
        localStorage.setItem('truckfolio_web_quality', quality);
        render();
    }
    catch (e) {
        toast(String(e));
    } });
}
function bindRelinkButtons() {
    document.querySelectorAll('[data-relink-photo-id]').forEach(button => button.onclick = e => { e.stopPropagation(); toast(web('缓存照片缺失，请从完整 ZIP 恢复。', 'Cached image missing. Restore from a full ZIP backup.')); });
}
function fieldPlaceholder(id) {
    const values = {
        photo_location: t('placeholderLocation'),
        brand: t('placeholderBrand'),
        series: 'S / R / FH / X6000',
        model: t('placeholderModel'),
        company: t('placeholderCompany'),
        plate: t('placeholderPlate'),
        horsepower: '540hp / 460',
        fleet_number: '1024 / A-17',
        chassis_class: '4x2 / 6x2 / 6x4 / 8x4…',
        notes: t('placeholderNotes')
    };
    return values[id] ?? '';
}
function field(id, label, value = '', full = false, kind) {
    const pickerAttrs = kind ? ` autocomplete="off" data-picker-kind="${kind}" data-picker-id="${id}"` : '';
    const panel = kind ? `<div class="preset-panel" data-picker-panel="${id}"></div>` : '';
    return `<div class="field ${full ? 'full' : ''} ${kind ? 'preset-field' : ''}"><label>${label}</label><input id="f_${id}" value="${esc(value)}" placeholder="${esc(fieldPlaceholder(id))}"${pickerAttrs} />${panel}</div>`;
}
function pickerField(id, label, kind, value = '') {
    const statusId = 'brandDetectStatus';
    return `<div class="field preset-field"><label>${label}</label><input id="f_${id}" value="${esc(value)}" placeholder="${esc(fieldPlaceholder(id))}" autocomplete="off" data-picker-kind="${kind}" data-picker-id="${id}" /><div class="preset-panel" data-picker-panel="${id}"></div><div class="field-status" id="${statusId}"></div></div>`;
}
function textareaField(id, label, value = '', full = false) {
    return `<div class="field ${full ? 'full' : ''}"><label>${label}</label><textarea id="f_${id}" placeholder="${esc(fieldPlaceholder(id))}">${esc(value)}</textarea></div>`;
}
function vehicleInputFrom(existing) {
    return {
        photo_location: existing?.photo_location ?? '',
        brand: existing?.brand ?? '',
        series: existing?.series ?? '',
        model: existing?.model ?? '',
        company: existing?.company ?? '',
        plate: existing?.plate ?? '',
        horsepower: existing?.horsepower ?? '',
        fleet_number: existing?.fleet_number ?? '',
        chassis_class: existing?.chassis_class ?? '',
        notes: existing?.notes ?? ''
    };
}
function usageCounts(kind) {
    const counts = new Map();
    for (const vehicle of state.vehicles) {
        const values = kind === 'brand'
            ? [vehicle.brand]
            : kind === 'chassis'
                ? [vehicle.chassis_class]
                : [vehicle[kind]];
        for (const value of values) {
            if (!value)
                continue;
            const normalized = kind === 'brand'
                ? canonicalBrandValue(value)
                : kind === 'model'
                    ? canonicalModelValue(value)
                    : value.trim();
            if (!normalized)
                continue;
            counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
        }
    }
    return counts;
}
function brandGroupLabel(group) {
    if (group === '欧洲卡车')
        return t('europeTrucks');
    if (group === '美国卡车')
        return t('americanTrucks');
    if (group === '日本卡车')
        return t('japaneseTrucks');
    return t('chineseTrucks');
}
function chassisNote(value) {
    const zh = {
        '4x2': '两轴 · 单驱动桥',
        '6x2': '三轴 · 单驱动桥',
        '6x4': '三轴 · 双驱动桥',
        '6x2/6x4': '三轴 · 驱动形式不确定',
        '8x2': '四轴 · 单驱动布局',
        '8x4': '四轴 · 双驱动重载',
        '10x4': '五轴 · 双驱动重载'
    };
    const en = {
        '4x2': '2 axles · single drive axle',
        '6x2': '3 axles · single drive axle',
        '6x4': '3 axles · tandem drive',
        '6x2/6x4': '3 axles · drive layout uncertain',
        '8x2': '4 axles · single-drive layout',
        '8x4': '4 axles · tandem drive · heavy duty',
        '10x4': '5 axles · tandem drive · heavy duty'
    };
    return (state.language === 'en' ? en : zh)[value] ?? t('history');
}
function modelNote(value) {
    const zh = {
        '车头': '驾驶室与动力总成',
        '牵引车': '用于牵引半挂车',
        '载货车': '底盘固定货箱或上装',
        '厢式载货车': '封闭厢体运输',
        '侧帘式载货车': '侧帘开启，方便装卸',
        '平板载货车': '开放式平板货台',
        '冷藏车': '温控保鲜运输',
        '集装箱运输车': '专用底盘承载集装箱',
        '集装箱侧装车': '自带侧装装卸设备'
    };
    const en = {
        '车头': 'Cab and powertrain assembly',
        '牵引车': 'Pulls a semi-trailer',
        '载货车': 'Fixed cargo body or equipment',
        '厢式载货车': 'Enclosed-box transport',
        '侧帘式载货车': 'Curtain sides for easy loading',
        '平板载货车': 'Open flatbed platform',
        '冷藏车': 'Temperature-controlled transport',
        '集装箱运输车': 'Dedicated container transport',
        '集装箱侧装车': 'Built-in side-loading equipment'
    };
    return (state.language === 'en' ? en : zh)[canonicalModelValue(value)] ?? t('history');
}
function renderValueButtons(values, smallLabel = '', noteBrand = '') {
    const fallbackLabel = smallLabel || t('common');
    return values.map((value) => {
        const note = noteBrand ? seriesNoteFor(noteBrand, value, state.language) : '';
        const small = noteBrand ? note : fallbackLabel;
        return `<button type="button" data-preset-value="${esc(value)}"><span>${esc(value)}</span>${small ? `<small>${esc(small)}</small>` : ''}</button>`;
    }).join('');
}
function renderPresetPanel(kind, query, root, input) {
    const q = query.trim().toLowerCase();
    const counts = usageCounts(kind);
    if (kind === 'brand') {
        const recognition = recognizeBrand(query);
        const recognizedValues = recognition.status === 'matched' || recognition.status === 'conflict'
            ? new Set(recognition.matches.map(brandValue))
            : new Set();
        const all = BRAND_PRESETS.map((item) => ({ item, value: brandValue(item) }))
            .filter(({ item, value }) => !q || value.toLowerCase().includes(q) || item.zh.toLowerCase().includes(q) || brandOrigin(item, state.language).toLowerCase().includes(q) || recognizedValues.has(value));
        if (q)
            return all.slice(0, 16).map(({ item, value }) => `<button type="button" data-preset-value="${esc(value)}"><span>${esc(state.language === 'en' ? item.en : value)}</span><small>${esc(brandOrigin(item, state.language))}</small></button>`).join('') || `<div class="preset-empty">${t('noPreset')}</div>`;
        const frequent = [...counts.entries()].filter(([value]) => BRAND_PRESETS.some((item) => brandValue(item) === value)).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const groups = ['欧洲卡车', '美国卡车', '日本卡车', '中国卡车'];
        return `${frequent.length ? `<div class="preset-title">${t('commonBrands')}</div>${frequent.map(([value]) => `<button type="button" data-preset-value="${esc(value)}"><span>${esc(localizeBrand(value))}</span><small>${t('common')}</small></button>`).join('')}` : ''}${groups.map((group) => `<div class="preset-title">${brandGroupLabel(group)}</div>${BRAND_PRESETS.filter((item) => item.group === group).map((item) => `<button type="button" data-preset-value="${esc(brandValue(item))}"><span>${esc(state.language === 'en' ? item.en : brandValue(item))}</span><small>${esc(brandOrigin(item, state.language))}</small></button>`).join('')}`).join('')}`;
    }
    if (kind === 'series') {
        const brandInput = root.querySelector('#f_brand');
        const brandValueNow = brandInput?.value ?? '';
        const brandKey = brandSeriesKey(brandValueNow);
        const brandSeries = brandKey ? SERIES_PRESETS[brandKey] ?? [] : [];
        const scopedSeriesCounts = new Map();
        for (const vehicle of state.vehicles) {
            if (brandKey && !filterValueMatches('brand', vehicle.brand, canonicalBrandValue(brandValueNow)))
                continue;
            const value = vehicle.series.trim();
            if (value)
                scopedSeriesCounts.set(value, (scopedSeriesCounts.get(value) ?? 0) + 1);
        }
        const manualSeries = [...scopedSeriesCounts.entries()].sort((a, b) => b[1] - a[1]).map(([value]) => value);
        const merged = [...new Set([...brandSeries, ...manualSeries])].filter((value) => !q || value.toLowerCase().includes(q));
        if (!merged.length)
            return `<div class="preset-empty">${t('selectBrandFirst')}</div>`;
        const head = brandSeries.length ? `<div class="preset-title">${t('commonSeriesForBrand')}</div>${renderValueButtons(brandSeries.filter((value) => !q || value.toLowerCase().includes(q)), '', brandInput?.value ?? '')}` : '';
        const remembered = manualSeries.filter((value) => !brandSeries.includes(value)).filter((value) => !q || value.toLowerCase().includes(q));
        return `${head}${remembered.length ? `<div class="preset-title">${t('previousSeries')}</div>${renderValueButtons(remembered.slice(0, 12), t('history'))}` : ''}` || `<div class="preset-empty">${t('noSeries')}</div>`;
    }
    if (kind === 'chassis') {
        const presets = ['4x2', '6x2', '6x4', '6x2/6x4', '8x2', '8x4', '10x4'];
        const rememberedValues = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value]) => value);
        const values = [...new Set([...presets, ...rememberedValues])].filter((value) => !q || value.toLowerCase().includes(q));
        return values.length ? `<div class="preset-title">${t('commonChassis')}</div>${values.map((value) => `<button type="button" data-preset-value="${esc(value)}"><span>${esc(value)}</span><small>${esc(chassisNote(value))}</small></button>`).join('')}` : `<div class="preset-empty">${t('enterChassis')}</div>`;
    }
    if (kind === 'model') {
        const presets = MODEL_PRESETS.map((item) => item.value);
        const rememberedValues = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value]) => value);
        const values = [...new Set([...presets, ...rememberedValues])].filter((value) => !q || value.toLowerCase().includes(q) || localizeModel(value).toLowerCase().includes(q) || modelNote(value).toLowerCase().includes(q));
        return values.length
            ? `<div class="preset-title">${t('commonModels')}</div>${values.map((value) => `<button type="button" data-preset-value="${esc(value)}"><span>${esc(localizeModel(value))}</span><small>${esc(modelNote(value))}</small></button>`).join('')}`
            : `<div class="preset-empty">${t('enterModel')}</div>`;
    }
    const remembered = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([value]) => value)
        .filter((value) => !q || value.toLowerCase().includes(q))
        .slice(0, 16);
    if (!remembered.length)
        return `<div class="preset-empty">${t('enterOnceRemember')}</div>`;
    return `<div class="preset-title">${t('recordedContent')}</div>${renderValueButtons(remembered, t('history'))}`;
}
function bindPresetPickers(root) {
    root.querySelectorAll('[data-picker-kind]').forEach((input) => {
        const id = input.dataset.pickerId;
        const kind = input.dataset.pickerKind;
        const panel = root.querySelector(`[data-picker-panel="${id}"]`);
        const update = () => {
            panel.innerHTML = renderPresetPanel(kind, input.value, root, input);
            panel.classList.add('open');
            panel.querySelectorAll('[data-preset-value]').forEach((button) => {
                button.addEventListener('mousedown', (event) => {
                    event.preventDefault();
                    if (kind === 'brand')
                        input.dataset.brandConfirmed = 'true';
                    const value = button.dataset.presetValue ?? '';
                    input.value = kind === 'model' ? localizeModel(value) : value;
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                    panel.classList.remove('open');
                });
            });
        };
        input.addEventListener('focus', update);
        input.addEventListener('input', update);
        input.addEventListener('blur', () => setTimeout(() => panel.classList.remove('open'), 120));
    });
}
function closePresetPanels() {
    const openPanels = [...document.querySelectorAll('.preset-panel.open')];
    openPanels.forEach((panel) => panel.classList.remove('open'));
    return openPanels.length > 0;
}
function handleGlobalKeydown(event) {
    if (document.querySelector('dialog[open]'))
        return;
    if (event.key === 'Backspace' || event.key === 'Delete') {
        if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey ||
            event.metaKey || event.ctrlKey || event.shiftKey || document.querySelector('.modal-backdrop'))
            return;
        const target = event.target;
        if (target instanceof HTMLElement && (target.isContentEditable ||
            target.closest('input, textarea, select, [role="textbox"]')))
            return;
        const view = document.querySelector('.lightbox') ? lightboxTagView : detailTagView;
        if (view?.deleteHovered()) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
        return;
    }
    if (event.key === 'Escape') {
        const lightbox = document.querySelector('.lightbox');
        if (lightbox) {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!lightboxTagView?.cancel())
                closeLightbox?.();
            return;
        }
        if (!document.querySelector('.modal-backdrop') && detailTagView?.cancel()) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (closePresetPanels()) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
        }
        if (document.querySelector('[data-custom-select-root].open')) {
            event.preventDefault();
            event.stopImmediatePropagation();
            closeCustomSelects();
            return;
        }
        const modal = document.querySelector('.modal-backdrop');
        if (modal) {
            event.preventDefault();
            event.stopImmediatePropagation();
            modal.dispatchEvent(new CustomEvent('truckfolio:request-close'));
            return;
        }
        if (state.current) {
            event.preventDefault();
            event.stopImmediatePropagation();
            state.current = null;
            void loadLibrary().then(() => render());
            return;
        }
        return;
    }
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && state.current && !document.querySelector('.modal-backdrop, .lightbox, .placing-tag')) {
        const target = event.target;
        if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLTextAreaElement) && !(target instanceof HTMLSelectElement) && !(target instanceof HTMLElement && target.isContentEditable)) {
            event.preventDefault();
            event.stopImmediatePropagation();
            selectRelativePhoto(event.key === 'ArrowLeft' ? -1 : 1);
            return;
        }
    }
    if (event.key !== 'Enter' || event.isComposing)
        return;
    const modal = document.querySelector('.modal-backdrop');
    if (!modal)
        return;
    const target = event.target;
    if (target instanceof HTMLTextAreaElement || target?.isContentEditable || target instanceof HTMLButtonElement)
        return;
    const saveButton = modal.querySelector('#saveVehicleBtn');
    if (!saveButton || saveButton.disabled)
        return;
    event.preventDefault();
    saveButton.click();
}
document.addEventListener('keydown', handleGlobalKeydown, true);
let appDragDropBound = false;
async function bindAppDragDrop() {
    if (appDragDropBound)
        return;
    appDragDropBound = true;
    document.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files'))
        e.preventDefault(); });
    document.addEventListener('drop', e => { if (!e.dataTransfer?.files.length)
        return; e.preventDefault(); const files = Array.from(e.dataTransfer.files); if (document.querySelector('.modal-backdrop'))
        window.dispatchEvent(new CustomEvent('truckfolio:drop-images', { detail: files }));
    else
        void openVehicleModal(undefined, files); });
}
function openImageLightbox(path, session) {
    const layer = document.createElement('div');
    layer.className = 'lightbox';
    layer.innerHTML = `
    <div class="lightbox-stage">
      <img data-cache-key="${esc(path)}" data-eager="1" alt="${esc(t('originalImage'))}" draggable="false" />
    </div>
    <button class="lightbox-close" title="${esc(t('closeImage'))}">✕</button>
    <div class="lightbox-zoom-controls" aria-label="${esc(t('imageZoom'))}">
      <button type="button" data-zoom-out title="${esc(t('zoomOut'))}">−</button>
      <button type="button" data-zoom-reset title="${esc(t('zoomReset'))}">100%</button>
      <button type="button" data-zoom-in title="${esc(t('zoomIn'))}">＋</button>
      ${session ? `<button type="button" data-lightbox-tag>＋ ${t('tagAdd')}</button>` : ''}
    </div>
    <div class="lightbox-zoom-hint">${esc(t('zoomHint'))}</div>
    <div class="lightbox-name">${esc(basename(path))}</div>`;
    document.body.append(layer);
    const stage = layer.querySelector('.lightbox-stage');
    const image = layer.querySelector('img');
    const resetButton = layer.querySelector('[data-zoom-reset]');
    lightboxTagView = session?.attach(image, layer.querySelector('[data-lightbox-tag]'));
    let tagFrame = 0;
    const alignTags = () => {
        if (!lightboxTagView)
            return;
        lightboxTagView.position();
        if (image.classList.contains('is-settling'))
            tagFrame = requestAnimationFrame(alignTags);
    };
    let scale = 1;
    let offsetX = 0;
    let offsetY = 0;
    let dragging = false;
    let moved = false;
    let pointerStartX = 0;
    let pointerStartY = 0;
    let dragStartX = 0;
    let dragStartY = 0;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let lastPointerTime = 0;
    let velocityX = 0;
    let velocityY = 0;
    let inertiaFrame = 0;
    let settleClassTimer = 0;
    let interactionSettleTimer = 0;
    let gestureStartScale = 1;
    let gestureActive = false;
    const clampScale = (value) => Math.min(8, Math.max(1, value));
    const stageCenter = () => {
        const rect = stage.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };
    const panLimits = (atScale = scale) => {
        const rect = stage.getBoundingClientRect();
        const viewportWidth = Math.max(1, rect.width - 72);
        const viewportHeight = Math.max(1, rect.height - 72);
        const width = image.clientWidth * atScale;
        const height = image.clientHeight * atScale;
        return {
            x: Math.max(0, (width - viewportWidth) / 2),
            y: Math.max(0, (height - viewportHeight) / 2)
        };
    };
    const clampOffset = (value, limit) => Math.min(limit, Math.max(-limit, value));
    const rubberOffset = (value, limit) => {
        if (Math.abs(value) <= limit)
            return value;
        const sign = Math.sign(value);
        const excess = Math.abs(value) - limit;
        return sign * (limit + excess * 0.22);
    };
    const stopInertia = () => {
        if (inertiaFrame)
            cancelAnimationFrame(inertiaFrame);
        inertiaFrame = 0;
    };
    const clearInteractionSettle = () => {
        window.clearTimeout(interactionSettleTimer);
        interactionSettleTimer = 0;
    };
    const setSettling = (enabled) => {
        window.clearTimeout(settleClassTimer);
        image.classList.toggle('is-settling', enabled);
        if (enabled)
            settleClassTimer = window.setTimeout(() => image.classList.remove('is-settling'), 190);
    };
    const constrainOffsets = (rubber = false) => {
        const limits = panLimits();
        const fn = rubber ? rubberOffset : clampOffset;
        offsetX = fn(offsetX, limits.x);
        offsetY = fn(offsetY, limits.y);
    };
    const renderZoom = (rubber = false) => {
        if (scale <= 1.001) {
            scale = 1;
            offsetX = 0;
            offsetY = 0;
        }
        else {
            constrainOffsets(rubber);
        }
        image.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) scale(${scale})`;
        image.classList.toggle('is-zoomed', scale > 1.001);
        cancelAnimationFrame(tagFrame);
        alignTags();
        resetButton.textContent = `${Math.round(scale * 100)}%`;
    };
    const settleToBounds = () => {
        clearInteractionSettle();
        if (scale <= 1.001) {
            offsetX = 0;
            offsetY = 0;
        }
        else {
            constrainOffsets(false);
        }
        setSettling(true);
        renderZoom();
    };
    const scheduleSettle = (delay = 90) => {
        clearInteractionSettle();
        interactionSettleTimer = window.setTimeout(settleToBounds, delay);
    };
    const zoomAt = (next, clientX, clientY, settle = true) => {
        stopInertia();
        const nextScale = clampScale(next);
        if (Math.abs(nextScale - scale) < 0.0001)
            return;
        const center = stageCenter();
        const anchorX = clientX ?? center.x;
        const anchorY = clientY ?? center.y;
        const ratio = nextScale / scale;
        offsetX = (anchorX - center.x) - ((anchorX - center.x) - offsetX) * ratio;
        offsetY = (anchorY - center.y) - ((anchorY - center.y) - offsetY) * ratio;
        scale = nextScale;
        setSettling(false);
        renderZoom(true);
        if (settle)
            scheduleSettle();
    };
    const setScale = (next) => zoomAt(next);
    const panBy = (dx, dy, rubber = false) => {
        if (scale <= 1.001)
            return;
        offsetX += dx;
        offsetY += dy;
        setSettling(false);
        renderZoom(rubber);
    };
    const resetZoom = () => {
        stopInertia();
        clearInteractionSettle();
        scale = 1;
        offsetX = 0;
        offsetY = 0;
        setSettling(true);
        renderZoom();
    };
    const keyHandler = (event) => {
        if (!layer.isConnected) {
            window.removeEventListener('keydown', keyHandler);
            window.removeEventListener('resize', resizeHandler);
            return;
        }
        if (document.querySelector('dialog[open]'))
            return;
        if (event.key === 'Escape')
            close();
        else if (event.key === '+' || event.key === '=')
            setScale(scale * 1.25);
        else if (event.key === '-')
            setScale(scale / 1.25);
        else if (event.key === '0')
            resetZoom();
    };
    const resizeHandler = () => settleToBounds();
    const close = () => {
        cancelAnimationFrame(tagFrame);
        lightboxTagView?.destroy();
        lightboxTagView = undefined;
        closeLightbox = undefined;
        stopInertia();
        clearInteractionSettle();
        window.clearTimeout(settleClassTimer);
        window.removeEventListener('keydown', keyHandler);
        window.removeEventListener('resize', resizeHandler);
        layer.remove();
    };
    closeLightbox = close;
    stage.addEventListener('pointerdown', event => {
        if (event.target.closest('.vehicle-pin')) {
            stopInertia();
            clearInteractionSettle();
        }
    }, true);
    stage.addEventListener('wheel', (event) => {
        event.preventDefault();
        stopInertia();
        const absX = Math.abs(event.deltaX);
        const absY = Math.abs(event.deltaY);
        const likelyTrackpad = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL && (absX > 0.01 || (absY > 0 && absY < 42));
        if (event.ctrlKey) {
            if (gestureActive)
                return;
            zoomAt(scale * Math.exp(-event.deltaY * 0.012), event.clientX, event.clientY, false);
            scheduleSettle(110);
            return;
        }
        if (scale > 1.001 && likelyTrackpad) {
            panBy(-event.deltaX, -event.deltaY, true);
            scheduleSettle(90);
            return;
        }
        zoomAt(scale * Math.exp(-event.deltaY * 0.0028), event.clientX, event.clientY);
    }, { passive: false });
    stage.addEventListener('gesturestart', ((event) => {
        event.preventDefault();
        stopInertia();
        clearInteractionSettle();
        gestureActive = true;
        gestureStartScale = scale;
    }), { passive: false });
    stage.addEventListener('gesturechange', ((event) => {
        event.preventDefault();
        const gesture = event;
        zoomAt(gestureStartScale * Number(gesture.scale ?? 1), gesture.clientX, gesture.clientY, false);
    }), { passive: false });
    stage.addEventListener('gestureend', ((event) => {
        event.preventDefault();
        gestureActive = false;
        settleToBounds();
    }), { passive: false });
    image.addEventListener('dblclick', (event) => {
        event.preventDefault();
        if (scale > 1.05)
            resetZoom();
        else
            zoomAt(2, event.clientX, event.clientY);
    });
    const fingers = new Map();
    let pinchDistance = 0;
    stage.addEventListener('pointerdown', event => {
        if (event.pointerType !== 'touch' || stage.classList.contains('placing-tag') || event.target.closest('.vehicle-pin'))
            return;
        fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (fingers.size === 2) {
            const [a, b] = [...fingers.values()];
            pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
            dragging = false;
            stopInertia();
            image.classList.remove('is-dragging');
        }
    }, true);
    stage.addEventListener('pointermove', event => {
        if (!fingers.has(event.pointerId))
            return;
        fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (fingers.size !== 2 || !pinchDistance || gestureActive)
            return;
        const [a, b] = [...fingers.values()];
        const next = Math.hypot(a.x - b.x, a.y - b.y);
        if (next > 0) {
            zoomAt(scale * next / pinchDistance, (a.x + b.x) / 2, (a.y + b.y) / 2, false);
            pinchDistance = next;
        }
    }, true);
    const finishTouch = (event) => { if (!fingers.delete(event.pointerId))
        return; if (pinchDistance && fingers.size < 2) {
        pinchDistance = 0;
        settleToBounds();
    } };
    stage.addEventListener('pointerup', finishTouch, true);
    stage.addEventListener('pointercancel', finishTouch, true);
    image.addEventListener('pointerdown', (event) => {
        if (fingers.size > 1 || scale <= 1.001)
            return;
        stopInertia();
        clearInteractionSettle();
        setSettling(false);
        dragging = true;
        moved = false;
        pointerStartX = event.clientX;
        pointerStartY = event.clientY;
        dragStartX = offsetX;
        dragStartY = offsetY;
        lastPointerX = event.clientX;
        lastPointerY = event.clientY;
        lastPointerTime = performance.now();
        velocityX = 0;
        velocityY = 0;
        image.setPointerCapture(event.pointerId);
        image.classList.add('is-dragging');
    });
    image.addEventListener('pointermove', (event) => {
        if (!dragging)
            return;
        const dx = event.clientX - pointerStartX;
        const dy = event.clientY - pointerStartY;
        if (Math.abs(dx) + Math.abs(dy) > 3)
            moved = true;
        offsetX = dragStartX + dx;
        offsetY = dragStartY + dy;
        const now = performance.now();
        const dt = Math.max(8, now - lastPointerTime);
        velocityX = (event.clientX - lastPointerX) / dt * 16;
        velocityY = (event.clientY - lastPointerY) / dt * 16;
        lastPointerX = event.clientX;
        lastPointerY = event.clientY;
        lastPointerTime = now;
        renderZoom(true);
    });
    const startInertia = () => {
        stopInertia();
        const step = () => {
            velocityX *= 0.90;
            velocityY *= 0.90;
            if (Math.abs(velocityX) + Math.abs(velocityY) < 0.35) {
                inertiaFrame = 0;
                settleToBounds();
                return;
            }
            panBy(velocityX, velocityY, true);
            inertiaFrame = requestAnimationFrame(step);
        };
        inertiaFrame = requestAnimationFrame(step);
    };
    const stopDragging = (event) => {
        if (!dragging)
            return;
        dragging = false;
        if (image.hasPointerCapture(event.pointerId))
            image.releasePointerCapture(event.pointerId);
        image.classList.remove('is-dragging');
        if (moved && Math.abs(velocityX) + Math.abs(velocityY) > 1.2)
            startInertia();
        else
            settleToBounds();
    };
    image.addEventListener('pointerup', stopDragging);
    image.addEventListener('pointercancel', stopDragging);
    stage.addEventListener('click', (event) => {
        if (event.target === stage && !moved)
            close();
        moved = false;
    });
    layer.querySelector('.lightbox-close')?.addEventListener('click', close);
    layer.querySelector('[data-zoom-in]')?.addEventListener('click', () => setScale(scale * 1.25));
    layer.querySelector('[data-zoom-out]')?.addEventListener('click', () => setScale(scale / 1.25));
    resetButton.addEventListener('click', resetZoom);
    window.addEventListener('keydown', keyHandler);
    window.addEventListener('resize', resizeHandler);
    image.addEventListener('load', () => renderZoom(), { once: true });
    renderZoom();
}
function vehicleTextLines(payload) {
    const unknown = t('unknown');
    const rows = [
        [t('photoLocation'), payload.photo_location || unknown],
        [t('brand'), payload.brand || unknown],
        [t('series'), payload.series || unknown],
        [t('model'), localizeModel(payload.model) || unknown],
        [t('company'), payload.company || unknown],
        [t('plate'), payload.plate || unknown],
        [t('horsepower'), payload.horsepower || unknown],
        [t('fleetNumber'), payload.fleet_number || unknown],
        [t('chassis'), payload.chassis_class || unknown],
        [t('notes'), payload.notes || unknown]
    ];
    return rows.map(([label, value]) => `${label}${state.language === 'en' ? ': ' : '：'}${value}`);
}
function exportVehicleText(payload) {
    return vehicleTextLines(payload).join('\n');
}
function parseVehicleText(input) {
    const map = {
        '拍摄地点': 'photo_location', 'Photo Location': 'photo_location', 'Location': 'photo_location',
        '品牌': 'brand', 'Brand': 'brand',
        '系列': 'series', 'Series': 'series',
        '车型': 'model', 'Model': 'model',
        '公司': 'company', 'Company': 'company',
        '车牌': 'plate', 'License Plate': 'plate', 'Plate': 'plate',
        '马力': 'horsepower', 'Horsepower': 'horsepower',
        '编号': 'fleet_number', 'Fleet Number': 'fleet_number',
        '底盘': 'chassis_class', 'Axle Configuration': 'chassis_class', 'Chassis': 'chassis_class',
        '备注': 'notes', 'Notes': 'notes'
    };
    const result = {};
    input.split(/\r?\n/).forEach((line) => {
        const match = line.match(/^([^:：]+)[:：]\s*(.*)$/);
        if (!match)
            return;
        const key = map[match[1].trim()];
        if (!key)
            return;
        const value = match[2].trim();
        const unavailable = value.toLowerCase().replace(/[\s_\-—/]+/g, '');
        if (!value || ['未知', '无', '空', '未识别', '无法识别', 'unknown', 'null', 'none', 'na'].includes(unavailable))
            return;
        result[key] = value;
    });
    return result;
}
async function openVehicleModal(existing, initialDropPaths = []) {
    if (document.querySelector(".modal-backdrop"))
        return;
    clearStaged();
    let drafts = existing ? existing.photos.map(photoToDraft) : [];
    let coverIndex = existing ? Math.max(0, existing.photos.findIndex((photo) => photo.is_cover === 1)) : 0;
    let dragIndex = null;
    const values = vehicleInputFrom(existing);
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
    <div class="modal vehicle-modal">
      <div class="modal-head"><div><h2>${existing ? t('editVehicle') : t('newVehicle')}</h2><p>${t('localIndexOnly')}</p></div><button class="tiny" id="closeModal">✕</button></div>
      <div class="modal-body">
        <div class="modal-tools"><button class="secondary" id="copyVehicleTextBtn">${t('copyVehicleText')}</button><button class="secondary" id="pasteVehicleTextBtn">${t('pasteVehicleText')}</button><span>${t('vehicleTextHint')}</span></div>
        <div class="photo-import-head"><button class="secondary" id="chooseImagesBtn">${t('addLocalPhotos')}</button><span id="photoImportStatus">${t('photoImportHint')}</span></div>
        <div class="imported-thumbs" id="importedList"></div>
        <div class="form-grid">
          ${field('photo_location', t('photoLocation'), values.photo_location)}
          ${pickerField('brand', t('brand'), 'brand', values.brand)}
          ${field('series', t('series'), values.series, false, 'series')}
          ${field('model', t('model'), localizeModel(values.model), false, 'model')}
          ${field('company', t('company'), values.company, false, 'company')}
          ${field('plate', t('plate'), values.plate)}
          ${field('horsepower', t('horsepower'), values.horsepower)}
          ${field('fleet_number', t('fleetNumber'), values.fleet_number)}
          ${field('chassis_class', t('chassis'), values.chassis_class, false, 'chassis')}
          ${textareaField('notes', t('notes'), values.notes, true)}
        </div>
        <div class="modal-actions"><button class="secondary" id="cancelModal">${t('cancel')}</button><button class="primary" id="saveVehicleBtn">${existing ? t('saveChanges') : t('saveVehicle')}</button></div>
      </div>
    </div>`;
    document.body.append(backdrop);
    bindPresetPickers(backdrop);
    bindCustomSelects(backdrop);
    const imported = backdrop.querySelector('#importedList');
    const importStatus = backdrop.querySelector('#photoImportStatus');
    const brandInput = backdrop.querySelector('#f_brand');
    const seriesInput = backdrop.querySelector('#f_series');
    const plateInput = backdrop.querySelector('#f_plate');
    const brandStatus = backdrop.querySelector('#brandDetectStatus');
    let lastBrandKey = brandSeriesKey(brandInput.value ?? '');
    const isBrandManuallyConfirmed = () => brandInput.dataset.brandConfirmed === 'true';
    const clearBrandManualConfirmation = () => { delete brandInput.dataset.brandConfirmed; };
    const updateBrandRecognition = (normalize = false) => {
        if (isBrandManuallyConfirmed()) {
            const raw = brandInput.value.trim();
            if (brandStatus) {
                brandStatus.className = 'field-status';
                brandStatus.textContent = '';
            }
            return raw
                ? { status: 'matched', raw, matches: [], value: raw }
                : { status: 'empty', raw, matches: [] };
        }
        const result = recognizeBrand(brandInput.value);
        if (brandStatus) {
            brandStatus.className = 'field-status';
            if (result.status === 'conflict') {
                brandStatus.classList.add('error');
                brandStatus.textContent = t('brandConflict');
            }
            else if (result.status === 'matched' && result.raw !== result.value) {
                brandStatus.classList.add('success');
                brandStatus.textContent = t('recognizedAs', { value: result.value });
            }
            else {
                brandStatus.textContent = '';
            }
        }
        if (normalize && result.status === 'matched')
            brandInput.value = result.value;
        return result;
    };
    const collectPayload = () => {
        const brandResult = isBrandManuallyConfirmed() ? null : recognizeBrand(brandInput.value);
        return {
            photo_location: (backdrop.querySelector('#f_photo_location')?.value ?? '').trim(),
            brand: isBrandManuallyConfirmed() ? brandInput.value.trim() : brandResult?.status === 'matched' ? brandResult.value : brandInput.value.trim(),
            series: seriesInput.value.trim(),
            model: canonicalModelValue(backdrop.querySelector('#f_model')?.value ?? ''),
            company: (backdrop.querySelector('#f_company')?.value ?? '').trim(),
            plate: plateInput.value.trim(),
            horsepower: (backdrop.querySelector('#f_horsepower')?.value ?? '').trim(),
            fleet_number: (backdrop.querySelector('#f_fleet_number')?.value ?? '').trim(),
            chassis_class: (backdrop.querySelector('#f_chassis_class')?.value ?? '').trim(),
            notes: (backdrop.querySelector('#f_notes')?.value ?? '').trim()
        };
    };
    brandInput.addEventListener('input', (event) => {
        if (event.isTrusted)
            clearBrandManualConfirmation();
        const nextKey = brandSeriesKey(brandInput.value ?? '');
        if (lastBrandKey && nextKey !== lastBrandKey && seriesInput.value.trim())
            seriesInput.value = '';
        lastBrandKey = nextKey;
        updateBrandRecognition(false);
    });
    brandInput.addEventListener('blur', () => {
        updateBrandRecognition(true);
        lastBrandKey = brandSeriesKey(brandInput.value ?? '');
    });
    updateBrandRecognition(false);
    backdrop.querySelector('#copyVehicleTextBtn')?.addEventListener('click', async () => {
        const text = exportVehicleText(collectPayload());
        try {
            await navigator.clipboard.writeText(text);
            toast(t('vehicleTextCopied'));
        }
        catch {
            window.prompt(t('copyPrompt'), text);
        }
    });
    backdrop.querySelector('#pasteVehicleTextBtn')?.addEventListener('click', async () => {
        let source = '';
        try {
            source = await navigator.clipboard.readText();
        }
        catch {
            source = window.prompt(t('pastePrompt')) ?? '';
        }
        if (!source.trim())
            return;
        clearBrandManualConfirmation();
        const incoming = parseVehicleText(source);
        Object.entries(incoming).forEach(([key, value]) => {
            const el = backdrop.querySelector(`#f_${key}`);
            if (el)
                el.value = String(value ?? '');
        });
        updateBrandRecognition(true);
        lastBrandKey = brandSeriesKey(brandInput.value ?? '');
        toast(t('vehicleTextPasted'));
    });
    const renderDrafts = () => {
        const previousScroll = imported.scrollLeft;
        if (!drafts.length) {
            imported.innerHTML = `<div class="import-empty"><strong>${t('noPhotosYet')}</strong><span>${t('noPhotosHint')}</span></div>`;
            return;
        }
        imported.innerHTML = drafts.map((draft, index) => `
      <div class="import-thumb ${index === coverIndex ? 'is-cover' : ''}" draggable="true" data-draft-index="${index}">
        <button type="button" class="thumb-image-button" data-preview-index="${index}" title="${esc(t('clickOriginal'))}"><img data-cache-key="${esc(thumbnailFile(draft))}"${imageDimensionAttrs(draft)}${immediateImageAttrs()} alt="" /></button>
        <div class="import-thumb-info"><strong>${esc(basename(draft.file_path))}</strong>${state.showDates && draft.captured_date ? `<span>${esc(dateText(draft.captured_date))}</span>` : ''}</div>
        <div class="import-thumb-actions">
          <button type="button" class="tiny" data-cover-index="${index}">${index === coverIndex ? t('cover') : t('setCover')}</button>
          <button type="button" class="tiny" data-move-left="${index}" ${index === 0 ? 'disabled' : ''}>←</button>
          <button type="button" class="tiny" data-move-right="${index}" ${index === drafts.length - 1 ? 'disabled' : ''}>→</button>
          <button type="button" class="tiny remove-photo" data-remove-index="${index}">${t('remove')}</button>
        </div>
      </div>`).join('');
        imported.scrollLeft = previousScroll;
        imported.querySelectorAll('[data-preview-index]').forEach((button) => button.addEventListener('click', () => openImageLightbox(drafts[Number(button.dataset.previewIndex)].file_path)));
        imported.querySelectorAll('[data-cover-index]').forEach((button) => button.addEventListener('click', () => { coverIndex = Number(button.dataset.coverIndex); renderDrafts(); }));
        imported.querySelectorAll('[data-remove-index]').forEach((button) => button.addEventListener('click', () => {
            if (!confirm(t('removePhotoConfirm')))
                return;
            const index = Number(button.dataset.removeIndex);
            drafts.splice(index, 1);
            if (!drafts.length)
                coverIndex = 0;
            else if (index < coverIndex)
                coverIndex -= 1;
            else if (index === coverIndex)
                coverIndex = Math.min(coverIndex, drafts.length - 1);
            renderDrafts();
        }));
        const move = (from, to) => {
            if (to < 0 || to >= drafts.length || from === to)
                return;
            const [item] = drafts.splice(from, 1);
            drafts.splice(to, 0, item);
            if (coverIndex === from)
                coverIndex = to;
            else if (from < coverIndex && to >= coverIndex)
                coverIndex -= 1;
            else if (from > coverIndex && to <= coverIndex)
                coverIndex += 1;
            renderDrafts();
        };
        imported.querySelectorAll('[data-move-left]').forEach((button) => button.addEventListener('click', () => move(Number(button.dataset.moveLeft), Number(button.dataset.moveLeft) - 1)));
        imported.querySelectorAll('[data-move-right]').forEach((button) => button.addEventListener('click', () => move(Number(button.dataset.moveRight), Number(button.dataset.moveRight) + 1)));
        imported.querySelectorAll('[data-draft-index]').forEach((item) => {
            item.addEventListener('dragstart', () => { dragIndex = Number(item.dataset.draftIndex); item.classList.add('dragging'); });
            item.addEventListener('dragend', () => { dragIndex = null; item.classList.remove('dragging'); });
            item.addEventListener('dragover', (event) => event.preventDefault());
            item.addEventListener('drop', (event) => {
                event.preventDefault();
                if (dragIndex === null)
                    return;
                move(dragIndex, Number(item.dataset.draftIndex));
                dragIndex = null;
            });
        });
    };
    renderDrafts();
    const addDrafts = async (incoming) => {
        const wasEmpty = drafts.length === 0;
        const accepted = [];
        let duplicateCount = 0;
        const knownHashes = state.skipDuplicates ? await knownPhotoHashes(incoming.map((draft) => draft.file_hash), existing?.id) : new Set();
        const seenHashes = new Set(drafts.map((draft) => draft.file_hash));
        for (const draft of incoming) {
            if (state.skipDuplicates) {
                if (seenHashes.has(draft.file_hash) || knownHashes.has(draft.file_hash)) {
                    duplicateCount += 1;
                    continue;
                }
                seenHashes.add(draft.file_hash);
            }
            accepted.push(draft);
        }
        drafts.push(...accepted);
        if (wasEmpty && accepted.length)
            coverIndex = 0;
        renderDrafts();
        if (duplicateCount)
            toast(t('duplicatesSkipped', { count: duplicateCount }));
        if (accepted.length)
            toast(t('photosAdded', { count: accepted.length }));
    };
    const importDroppedPaths = async (paths) => {
        if (importing || saving)
            return;
        importing = true;
        try {
            const incoming = await photoDraftsFromFiles(paths, (completed, total) => {
                importStatus.textContent = web("正在生成照片缓存owo！", "Generating photo cache owo!");
            });
            if (!incoming.length) {
                toast(t('noUsableDroppedImages'));
                return;
            }
            await addDrafts(incoming);
        }
        catch (error) {
            console.error('拖拽导入失败', error);
            toast(t('dropImportFailed'));
            importStatus.textContent = t('importFailed');
        }
        finally {
            importing = false;
            if (importStatus.textContent !== t('importFailed'))
                importStatus.textContent = t('photoImportHint');
        }
    };
    const droppedHandler = (event) => {
        const paths = event.detail ?? [];
        void importDroppedPaths(paths);
    };
    window.addEventListener('truckfolio:drop-images', droppedHandler);
    let importing = false;
    let saving = false;
    const close = () => {
        if (importing || saving)
            return;
        clearStaged();
        window.removeEventListener('truckfolio:drop-images', droppedHandler);
        backdrop.remove();
    };
    backdrop.addEventListener('truckfolio:request-close', close);
    backdrop.querySelector('#closeModal')?.addEventListener('click', close);
    backdrop.querySelector('#cancelModal')?.addEventListener('click', close);
    backdrop.querySelector('#chooseImagesBtn')?.addEventListener('click', async () => {
        const button = backdrop.querySelector('#chooseImagesBtn');
        if (importing || saving)
            return;
        importing = true;
        button.disabled = true;
        try {
            await addDrafts(await chooseImages((completed, total) => {
                importStatus.textContent = web("正在生成照片缓存owo！", "Generating photo cache owo!");
            }));
        }
        catch (error) {
            console.error('选择照片失败', error);
            toast(t('addPhotosFailed'));
            importStatus.textContent = t('addPhotosFailed');
        }
        finally {
            button.disabled = false;
            importing = false;
            if (importStatus.textContent !== t('addPhotosFailed'))
                importStatus.textContent = t('photoImportHint');
        }
    });
    if (initialDropPaths.length)
        void importDroppedPaths(initialDropPaths);
    backdrop.querySelector('#saveVehicleBtn')?.addEventListener('click', async () => {
        if (importing || saving) {
            toast(web('请完成图片导入', 'Wait for photo import'));
            return;
        }
        if (!drafts.length && (!existing || existing.photos.length)) {
            toast(t('chooseAtLeastOnePhoto'));
            return;
        }
        const brandResult = updateBrandRecognition(true);
        if (brandResult.status === 'conflict') {
            toast(t('brandConflict'));
            brandInput.focus();
            return;
        }
        const payload = collectPayload();
        saving = true;
        const saveBtn = backdrop.querySelector("#saveVehicleBtn");
        saveBtn.disabled = true;
        try {
            const matched = !existing && state.mergeSamePlate && payload.plate ? await findVehicleByPlate(payload.plate) : null;
            if (matched && confirm(t('samePlateConfirm'))) {
                const merged = [...matched.photos.map(photoToDraft), ...drafts];
                const matchedCoverIndex = Math.max(0, matched.photos.findIndex((photo) => photo.is_cover === 1));
                await updateVehicle(matched.id, vehicleInputFrom(matched), merged, matchedCoverIndex);
                saving = false;
                close();
                state.page = 'library';
                state.filter = null;
                state.structuredFilters = { photo_location: '', brand: '', series: '', chassis_class: '' };
                await loadLibrary();
                state.current = await getVehicle(matched.id);
                state.currentPhotoId = state.current ? coverOf(state.current)?.id ?? null : null;
                toast(t('mergedPhotos'));
                render();
                return;
            }
            let id;
            if (existing) {
                await updateVehicle(existing.id, payload, drafts, coverIndex);
                id = existing.id;
            }
            else {
                id = await createVehicle(payload, drafts, coverIndex);
            }
            saving = false;
            close();
            state.page = 'library';
            state.filter = null;
            state.structuredFilters = { photo_location: '', brand: '', series: '', chassis_class: '' };
            await loadLibrary();
            state.current = await getVehicle(id);
            state.currentPhotoId = state.current ? coverOf(state.current)?.id ?? null : null;
            toast(existing ? t('vehicleUpdated') : t('vehicleAdded'));
            render();
        }
        catch (e) {
            toast(web('保存失败：', 'Save failed: ') + String(e));
        }
        finally {
            saving = false;
            saveBtn.disabled = false;
        }
    });
}
let resizeTimer;
let lastMasonryColumns = masonryColumnCount();
let lastLayoutWidth = window.innerWidth;
window.addEventListener('resize', () => {
    // Mobile address/tool bars change viewport height while scrolling.
    if (window.innerWidth === lastLayoutWidth)
        return;
    lastLayoutWidth = window.innerWidth;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
        const columns = masonryColumnCount();
        if (columns === lastMasonryColumns)
            return;
        lastMasonryColumns = columns;
        if (state.page === 'library' && !state.current && !document.querySelector('.modal-backdrop'))
            refreshLibraryContent();
    }, 140);
});
systemThemeQuery.addEventListener('change', () => {
    if (state.theme === 'system')
        applyTheme();
});
bootstrap().catch((error) => {
    console.error(error);
    app.innerHTML = `<div style="padding:32px;font-family:system-ui;color:#fff;background:#111;min-height:100vh"><h2>${t('startupFailed')}</h2><pre>${esc(error)}</pre></div>`;
});
function askDialog(message, yes, no) { return new Promise(resolve => { const d = document.createElement('dialog'); d.className = 'tag-confirm web-confirm'; d.innerHTML = `<h2>${esc(message)}</h2><footer><button class="secondary" autofocus>${esc(no)}</button><button class="danger">${esc(yes)}</button></footer>`; d.querySelector('.secondary').addEventListener('click', () => d.close('no')); d.querySelector('.danger').addEventListener('click', () => d.close('yes')); d.onclose = () => { const yes = d.returnValue === 'yes'; d.remove(); resolve(yes); }; document.body.append(d); d.showModal(); }); }
function showWelcome() { const d = document.createElement('dialog'); d.className = 'welcome-dialog'; d.innerHTML = `<div class="welcome-brand">TRUCKFOLIO · WEB</div><h1>${web('欢迎来到你的卡车图鉴！', 'Welcome to your truck atlas!')}</h1><p>${web('Truckfolio 是完全免费的轻量级卡车摄影图鉴。照片和资料都存放在你自己的浏览器里;)不收集任何用户数据~', 'Truckfolio is a free, lightweight truck photography atlas. Your photos and records stay in your browser. No user data is collected or photos uploaded.')}</p><h3>${web('网页版的小限制 qwq', 'A few web limitations qwq')}</h3><p>${web('网页无法定位或打开手机里的原始照片，只能浏览导入时生成的缓存图xwx，无论哪个版本，原图都不会被修改！', 'The web app cannot locate or open your original local photos; it displays cached images created during import. Originals are untouched.')}</p><p>${web('因为技术问题，网页版和电脑版的数据无法互通qwq，建议优先使用电脑版！', 'Due to technical limitations, the web and desktop versions cannot exchange library data qwq. We recommend using the desktop version if possible!')}</p><h3>${web('记得备份你的车车！D:', 'Back up your trucks! D:')}</h3><p>${web('清除网站数据、清理包含网站存储的浏览器缓存、卸载浏览器或更换网址，都可能导致图鉴丢失:(  所以~即使获得持久存储也请定期导出完整 ZIP，并保存到其他位置！', 'Clearing site data or browser storage, uninstalling the browser, or changing the site address can erase your library. Export a full ZIP regularly and keep it elsewhere, even with persistent storage!')}</p><div class="welcome-repo"><h3>Truckfolio · Desktop</h3><p>${web('完整版支持本地原图索引，欢迎访问仓库！XDDDD', 'The full desktop version indexes original local images. Visit the repository!')}</p><a class="repo-link" href="${REPO}" target="_blank" rel="noopener noreferrer">${web('访问完整版仓库', 'Visit full repository')} ↗</a> <a class="repo-link" href="${REPO}/releases" target="_blank" rel="noopener noreferrer">${web('下载电脑版', 'Download desktop app')} ↗</a></div><button class="primary" id="welcomeDone">${web('准备好记录卡车啦XD', 'Ready to record trucks XD')}</button>`; d.oncancel = e => e.preventDefault(); d.querySelector('#welcomeDone').addEventListener('click', () => { localStorage.setItem('truckfolio_web_welcome', '1'); d.close(); d.remove(); }); document.body.append(d); d.showModal(); }
