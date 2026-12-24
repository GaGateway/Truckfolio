export const BRAND_PRESETS = [
    { group: '欧洲卡车', zh: '斯堪尼亚', en: 'Scania', originZh: '南泰利耶 · 瑞典', originEn: 'Södertälje · Sweden' },
    { group: '欧洲卡车', zh: '沃尔沃', en: 'Volvo', originZh: '哥德堡 · 瑞典', originEn: 'Gothenburg · Sweden' },
    { group: '欧洲卡车', zh: '奔驰', en: 'Mercedes-Benz', originZh: '斯图加特 · 德国', originEn: 'Stuttgart · Germany' },
    { group: '欧洲卡车', zh: '曼恩', en: 'MAN', originZh: '慕尼黑 · 德国', originEn: 'Munich · Germany' },
    { group: '欧洲卡车', zh: '达夫', en: 'DAF', originZh: '埃因霍温 · 荷兰', originEn: 'Eindhoven · Netherlands' },
    { group: '欧洲卡车', zh: '依维柯', en: 'IVECO', originZh: '都灵 · 意大利', originEn: 'Turin · Italy' },
    { group: '欧洲卡车', zh: '雷诺卡车', en: 'Renault Trucks', originZh: '里昂 · 法国', originEn: 'Lyon · France' },
    { group: '欧洲卡车', zh: '塔特拉', en: 'Tatra', originZh: '科普日夫尼采 · 捷克', originEn: 'Kopřivnice · Czechia' },
    { group: '美国卡车', zh: '福莱纳', en: 'Freightliner', originZh: '波特兰 · 美国', originEn: 'Portland · United States' },
    { group: '美国卡车', zh: '彼得比尔特', en: 'Peterbilt', originZh: '丹顿 · 美国', originEn: 'Denton · United States' },
    { group: '美国卡车', zh: '肯沃斯', en: 'Kenworth', originZh: '柯克兰 · 美国', originEn: 'Kirkland · United States' },
    { group: '美国卡车', zh: '麦克', en: 'Mack', originZh: '格林斯伯勒 · 美国', originEn: 'Greensboro · United States' },
    { group: '美国卡车', zh: '万国', en: 'International', originZh: '莱尔 · 美国', originEn: 'Lisle · United States' },
    { group: '美国卡车', zh: '西星', en: 'Western Star', originZh: '波特兰 · 美国', originEn: 'Portland · United States' },
    { group: '日本卡车', zh: '日野', en: 'Hino', originZh: '日野 · 日本', originEn: 'Hino · Japan' },
    { group: '日本卡车', zh: '五十铃', en: 'Isuzu', originZh: '横滨 · 日本', originEn: 'Yokohama · Japan' },
    { group: '日本卡车', zh: '三菱扶桑', en: 'Mitsubishi Fuso', originZh: '川崎 · 日本', originEn: 'Kawasaki · Japan' },
    { group: '日本卡车', zh: 'UD卡车', en: 'UD Trucks', originZh: '上尾 · 日本', originEn: 'Ageo · Japan' },
    { group: '中国卡车', zh: '东风', en: 'Dongfeng', originZh: '十堰 · 中国', originEn: 'Shiyan · China' },
    { group: '中国卡车', zh: '解放', en: 'FAW TRUCKS', originZh: '长春 · 中国', originEn: 'Changchun · China' },
    { group: '中国卡车', zh: '中国重汽', en: 'Sinotruk', originZh: '济南 · 中国', originEn: 'Jinan · China' },
    { group: '中国卡车', zh: '陕汽', en: 'Shacman', originZh: '西安 · 中国', originEn: "Xi'an · China" },
    { group: '中国卡车', zh: '福田', en: 'Foton', originZh: '北京 · 中国', originEn: 'Beijing · China' },
    { group: '中国卡车', zh: '江淮', en: 'JAC', originZh: '合肥 · 中国', originEn: 'Hefei · China' },
    { group: '中国卡车', zh: '上汽红岩', en: 'SAIC Hongyan', originZh: '重庆 · 中国', originEn: 'Chongqing · China' },
    { group: '中国卡车', zh: '柳汽乘龙', en: 'Chenglong', originZh: '柳州 · 中国', originEn: 'Liuzhou · China' },
    { group: '中国卡车', zh: '徐工', en: 'XCMG', originZh: '徐州 · 中国', originEn: 'Xuzhou · China' }
];
export function brandValue(item) {
    return `${item.zh} ${item.en}`;
}
export function brandOrigin(item, language = 'zh') {
    return language === 'en' ? item.originEn : item.originZh;
}
export const SERIES_PRESETS = {
    scania: ['S', 'S Super', 'R', 'R Super', 'G', 'G Super', 'P', 'P Super', 'L', 'T'],
    volvo: ['FH', 'FM', 'FL', 'FE'],
    mercedes: ['Actros', 'Actros L', 'Actros F', 'Arocs', 'Atego', 'Econic', 'eActros', 'eArocs', 'eEconic', 'Zetros', 'Unimog', 'Axor'],
    tatra: ['PHOENIX', 'FORCE', 'FORCE e-DRIVE', 'T 810 M'],
    man: ['TGX', 'TGS', 'TGM', 'TGL'],
    daf: ['XF', 'XG', 'XG+', 'CF', 'LF'],
    iveco: ['S-Way', 'X-Way', 'T-Way', 'Eurocargo'],
    renault: ['T', 'T High', 'C', 'K', 'D'],
    freightliner: ['Cascadia', 'Coronado', 'M2'],
    peterbilt: ['579', '567', '389'],
    kenworth: ['T680', 'T880', 'W990'],
    mack: ['Anthem', 'Pioneer', 'Granite'],
    international: ['LT', 'RH', 'HX'],
    westernstar: ['57X', '49X', '47X'],
    hino: ['700 / Profia', '600 / Ranger', '300 / Dutro'],
    isuzu: ['Giga', 'Forward', 'Elf'],
    fuso: ['Super Great', 'Fighter', 'Canter'],
    ud: ['Quon', 'Condor', 'Kazet'],
    dongfeng: ['天龙', '天锦', '天龙KL'],
    faw: ['解放J7', '解放J6P', '解放JH6'],
    sinotruk: ['汕德卡 C9H', '豪沃 TH7', '豪沃 TX'],
    shacman: ['X6000', 'X5000', 'M3000'],
    foton: ['欧曼银河', '欧曼EST', '欧航'],
    jac: ['格尔发K7', '格尔发A5X'],
    hongyan: ['杰狮H6', '杰豹'],
    chenglong: ['H7', 'H5', 'L2'],
    xcmg: ['汉风P9', '汉风G7']
};
const BRAND_KEY_BY_EN = {
    'Scania': 'scania',
    'Volvo': 'volvo',
    'Mercedes-Benz': 'mercedes',
    'Tatra': 'tatra',
    'MAN': 'man',
    'DAF': 'daf',
    'IVECO': 'iveco',
    'Renault Trucks': 'renault',
    'Freightliner': 'freightliner',
    'Peterbilt': 'peterbilt',
    'Kenworth': 'kenworth',
    'Mack': 'mack',
    'International': 'international',
    'Western Star': 'westernstar',
    'Hino': 'hino',
    'Isuzu': 'isuzu',
    'Mitsubishi Fuso': 'fuso',
    'UD Trucks': 'ud',
    'Dongfeng': 'dongfeng',
    'FAW TRUCKS': 'faw',
    'Sinotruk': 'sinotruk',
    'Shacman': 'shacman',
    'Foton': 'foton',
    'JAC': 'jac',
    'SAIC Hongyan': 'hongyan',
    'Chenglong': 'chenglong',
    'XCMG': 'xcmg'
};
const BRAND_ALIAS_GROUPS = {
    volvo: ['窝窝', '窝窝头'],
    scania: ['斯斯', '小斯', '狮鹫'],
    daf: ['大福'],
    man: ['老大', '牢大', '男人', '曼'],
    tatra: ['太脱拉', '太拖拉', '塔特拉', '他特拉']
};
function compactBrandToken(value) {
    return value.toLowerCase().replace(/[\s\-_.·/]+/g, '');
}
function brandKeyForPreset(item) {
    return BRAND_KEY_BY_EN[item.en] ?? compactBrandToken(item.en);
}
export function recognizeBrand(value) {
    const raw = value.trim();
    if (!raw)
        return { status: 'empty', raw, matches: [] };
    const compact = compactBrandToken(raw);
    // 完整品牌名 / 中文名 / 英文名精确命中时优先返回，避免例如
    // “陕汽 Shacman” 因为内部包含 “man” 而被误判成 Shacman + MAN。
    const exact = BRAND_PRESETS.filter((item) => [item.zh, item.en, brandValue(item)].some((token) => compactBrandToken(token) === compact));
    const exactUnique = [...new Map(exact.map((item) => [brandValue(item), item])).values()];
    if (exactUnique.length === 1) {
        return { status: 'matched', raw, matches: exactUnique, value: brandValue(exactUnique[0]) };
    }
    const rawLower = raw.toLowerCase();
    const matches = BRAND_PRESETS.filter((item) => {
        const key = brandKeyForPreset(item);
        const englishWords = item.en
            .split(/[^A-Za-z0-9]+/)
            .filter((word) => word.length >= 2 && !['truck', 'trucks', 'star'].includes(word.toLowerCase()));
        const tokens = [item.zh, item.en, brandValue(item), ...englishWords, ...(BRAND_ALIAS_GROUPS[key] ?? [])]
            .filter(Boolean);
        return tokens.some((sourceToken) => {
            const token = compactBrandToken(sourceToken);
            if (!token)
                return false;
            // MAN / DAF / JAC / UD 这类短英文品牌必须作为独立词出现，
            // 不能在 Shacman 等更长单词内部触发。
            if (/^[a-z0-9]+$/i.test(sourceToken) && token.length <= 3) {
                const escaped = sourceToken.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(rawLower);
            }
            return token.length <= 2 ? compact.startsWith(token) : compact.includes(token);
        });
    });
    const unique = [...new Map(matches.map((item) => [brandValue(item), item])).values()];
    if (unique.length === 1)
        return { status: 'matched', raw, matches: unique, value: brandValue(unique[0]) };
    if (unique.length > 1)
        return { status: 'conflict', raw, matches: unique };
    return { status: 'none', raw, matches: [] };
}
export function canonicalBrandValue(value) {
    const result = recognizeBrand(value);
    return result.status === 'matched' ? result.value : result.raw;
}
export function brandSeriesKey(value) {
    const result = recognizeBrand(value);
    if (result.status === 'conflict' || result.status === 'empty')
        return undefined;
    const canonical = result.status === 'matched' ? result.value : value.trim();
    const preset = BRAND_PRESETS.find((item) => brandValue(item) === canonical);
    return preset ? brandKeyForPreset(preset) : undefined;
}
const SERIES_NOTES = {
    scania: {
        S: '旗舰长途 · 平地板高顶', 'S Super': 'S系列 · Super 13L · 420–560 hp',
        R: '长途干线 · 经典主力', 'R Super': 'R系列 · Super 13L · 420–560 hp',
        G: '中重型 · 工程/干线', 'G Super': 'G系列 · Super 13L · 420–560 hp',
        P: '配送/工程 · 较低驾驶室', 'P Super': 'P系列 · Super 13L · 420–500 hp',
        L: '城市运输 · 低入口', T: '长头式驾驶室 · 长途/重载'
    },
    volvo: { FH: '长途旗舰', FM: '综合运输 · 中型驾驶室', FL: '城市配送 · 轻中型', FE: '城市/区域运输' },
    mercedes: {
        Actros: '长途/重型运输', 'Actros L': '长途旗舰 · 大空间驾驶室', 'Actros F': '长途/车队型',
        Arocs: '工程重载', Atego: '城配/中型', Econic: '低入口城市专用',
        eActros: '纯电重型卡车', eArocs: '纯电工程运输', eEconic: '纯电低入口城市专用',
        Zetros: '重型越野/特殊用途', Unimog: '多用途特种车辆', Axor: '经典中重型/长途'
    },
    tatra: { PHOENIX: '民用重卡 · 公路/越野', FORCE: '重型越野 · 特种用途', 'FORCE e-DRIVE': '新能源 · 重型越野', 'T 810 M': '中型越野 · 物流/特种' },
    man: { TGX: '长途旗舰', TGS: '工程/区域运输', TGM: '中型运输', TGL: '城配轻中型' },
    daf: { XF: '长途主力', XG: '新世代长途', 'XG+': '超大驾驶室旗舰', CF: '区域/工程', LF: '城配轻型' },
    iveco: { 'S-Way': '长途旗舰', 'X-Way': '公路/工程混合', 'T-Way': '重型工程', Eurocargo: '城配中型' },
    renault: { T: '长途运输', 'T High': '高顶长途旗舰', C: '工程/区域', K: '重型工程', D: '城市配送' },
    freightliner: { Cascadia: '北美长途主力', Coronado: '经典长途', M2: '中型/城配' },
    peterbilt: { '579': '长途气动型', '567': '工程/重载', '389': '经典长头' },
    kenworth: { T680: '长途气动型', T880: '工程/重载', W990: '经典旗舰长头' },
    mack: { Anthem: '长途运输', Pioneer: '新世代长途', Granite: '工程重载' },
    international: { LT: '长途运输', RH: '区域运输', HX: '工程重载' },
    westernstar: { '57X': '长途旗舰', '49X': '重型工程', '47X': '工程/职业用途' },
    hino: { '700 / Profia': '重型旗舰', '600 / Ranger': '中重型', '300 / Dutro': '轻型城配' },
    isuzu: { Giga: '重型旗舰', Forward: '中型', Elf: '轻型' },
    fuso: { 'Super Great': '重型旗舰', Fighter: '中型', Canter: '轻型' },
    ud: { Quon: '重型旗舰', Condor: '中型', Kazet: '轻型' },
    dongfeng: { 天龙: '长途重卡', 天锦: '中型/区域运输', 天龙KL: '长途物流' },
    faw: { 解放J7: '高端长途旗舰', 解放J6P: '重型主力', 解放JH6: '长途/物流' },
    sinotruk: { '汕德卡 C9H': '高端长途', '豪沃 TH7': '长途重卡', '豪沃 TX': '综合重卡' },
    shacman: { X6000: '高端长途', X5000: '长途物流', M3000: '工程/物流' },
    foton: { 欧曼银河: '高端长途', 欧曼EST: '长途物流', 欧航: '中轻型物流' },
    jac: { 格尔发K7: '高端长途', 格尔发A5X: '综合物流' },
    hongyan: { 杰狮H6: '长途/重载', 杰豹: '中型物流' },
    chenglong: { H7: '长途重卡', H5: '综合物流', L2: '轻中型物流' },
    xcmg: { 汉风P9: '高端长途', 汉风G7: '长途/工程' }
};
const SERIES_NOTES_EN = {
    scania: {
        S: 'Long-haul flagship · flat-floor, high-roof cab', 'S Super': 'S series · Super 13L · 420–560 hp',
        R: 'Long haul · classic mainstay', 'R Super': 'R series · Super 13L · 420–560 hp',
        G: 'Medium/heavy-duty · construction/haulage', 'G Super': 'G series · Super 13L · 420–560 hp',
        P: 'Distribution/construction · lower cab', 'P Super': 'P series · Super 13L · 420–500 hp',
        L: 'Urban transport · low entry', T: 'Bonneted cab · long haul/heavy duty'
    },
    volvo: { FH: 'Long-haul flagship', FM: 'Versatile transport · medium cab', FL: 'Urban distribution · light/medium duty', FE: 'Urban/regional transport' },
    mercedes: {
        Actros: 'Long-haul/heavy transport', 'Actros L': 'Long-haul flagship · spacious cab', 'Actros F': 'Long-haul/fleet model',
        Arocs: 'Heavy construction', Atego: 'Urban distribution/medium duty', Econic: 'Low-entry urban specialist',
        eActros: 'Battery-electric heavy truck', eArocs: 'Battery-electric construction transport', eEconic: 'Battery-electric low-entry urban specialist',
        Zetros: 'Heavy off-road/special-purpose', Unimog: 'Multi-purpose special vehicle', Axor: 'Classic medium/heavy-duty · long haul'
    },
    tatra: { PHOENIX: 'Civil heavy truck · on/off-road', FORCE: 'Heavy off-road · special-purpose', 'FORCE e-DRIVE': 'Alternative-energy · heavy off-road', 'T 810 M': 'Medium off-road · logistics/special-purpose' },
    man: { TGX: 'Long-haul flagship', TGS: 'Construction/regional transport', TGM: 'Medium-duty transport', TGL: 'Light/medium urban distribution' },
    daf: { XF: 'Long-haul mainstay', XG: 'New-generation long haul', 'XG+': 'Extra-large cab flagship', CF: 'Regional/construction', LF: 'Light urban distribution' },
    iveco: { 'S-Way': 'Long-haul flagship', 'X-Way': 'Mixed on-road/construction use', 'T-Way': 'Heavy construction', Eurocargo: 'Medium urban distribution' },
    renault: { T: 'Long-haul transport', 'T High': 'High-roof long-haul flagship', C: 'Construction/regional', K: 'Heavy construction', D: 'Urban distribution' },
    freightliner: { Cascadia: 'North American long-haul mainstay', Coronado: 'Classic long haul', M2: 'Medium duty/urban distribution' },
    peterbilt: { '579': 'Aerodynamic long haul', '567': 'Construction/heavy duty', '389': 'Classic conventional-cab design' },
    kenworth: { T680: 'Aerodynamic long haul', T880: 'Construction/heavy duty', W990: 'Classic flagship conventional-cab design' },
    mack: { Anthem: 'Long-haul transport', Pioneer: 'New-generation long haul', Granite: 'Heavy construction' },
    international: { LT: 'Long-haul transport', RH: 'Regional transport', HX: 'Heavy construction' },
    westernstar: { '57X': 'Long-haul flagship', '49X': 'Heavy construction', '47X': 'Vocational/construction' },
    hino: { '700 / Profia': 'Heavy-duty flagship', '600 / Ranger': 'Medium/heavy duty', '300 / Dutro': 'Light urban distribution' },
    isuzu: { Giga: 'Heavy-duty flagship', Forward: 'Medium duty', Elf: 'Light duty' },
    fuso: { 'Super Great': 'Heavy-duty flagship', Fighter: 'Medium duty', Canter: 'Light duty' },
    ud: { Quon: 'Heavy-duty flagship', Condor: 'Medium duty', Kazet: 'Light duty' },
    dongfeng: { 天龙: 'Heavy-duty long haul', 天锦: 'Medium/regional transport', 天龙KL: 'Long-haul freight' },
    faw: { 解放J7: 'Premium long-haul flagship', 解放J6P: 'Heavy-duty mainstay', 解放JH6: 'Long-haul freight' },
    sinotruk: { '汕德卡 C9H': 'Premium long haul', '豪沃 TH7': 'Heavy-duty long haul', '豪沃 TX': 'Versatile heavy duty' },
    shacman: { X6000: 'Premium long haul', X5000: 'Long-haul freight', M3000: 'Construction/freight' },
    foton: { 欧曼银河: 'Premium long haul', 欧曼EST: 'Long-haul freight', 欧航: 'Light/medium-duty distribution' },
    jac: { 格尔发K7: 'Premium long haul', 格尔发A5X: 'General freight' },
    hongyan: { 杰狮H6: 'Long haul/heavy duty', 杰豹: 'Medium-duty distribution' },
    chenglong: { H7: 'Heavy-duty long haul', H5: 'General freight', L2: 'Light/medium-duty distribution' },
    xcmg: { 汉风P9: 'Premium long haul', 汉风G7: 'Long haul/construction' }
};
export function seriesNoteFor(brand, series, language = 'zh') {
    const key = brandSeriesKey(brand);
    if (!key)
        return '';
    const notes = language === 'en' ? SERIES_NOTES_EN : SERIES_NOTES;
    return notes[key]?.[series.trim()] ?? '';
}
