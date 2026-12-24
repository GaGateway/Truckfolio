import { getUiLanguage, t } from './i18n.js';
import { recognizeBrand } from './presets.js';
// “车型” often describes the body (e.g. 侧帘式载货车); “系列” holds the
// badge. Keep this separate from the full title used by the main gallery.
export function shortVehicleName(v) {
    const match = recognizeBrand(v.brand);
    const brand = match.status === 'matched' ? match.matches[0][getUiLanguage()] : v.brand.trim();
    const series = v.series.trim();
    const model = v.model.trim();
    const power = v.horsepower.trim().match(/^(\d{2,4})\s*(?:hp|ps|马力)?$/i)?.[1];
    const modelCode = /[a-z0-9]/i.test(model) && !/车$/.test(model) ? model : '';
    const hasFullCode = modelCode.toLowerCase().startsWith(series.toLowerCase()) && /\d{3,}/.test(modelCode);
    let badge = hasFullCode ? modelCode : series || modelCode;
    if (badge && power && !/\d{3,}/.test(badge)) {
        badge += (/\d$/.test(badge) ? ' ' : '') + power;
    }
    return [brand, badge].filter(Boolean).join(' ') || t('tagFallback', { id: v.id });
}
