/* ==========================================================================
   BB成長記錄表 v1.0 — core/utils.js（純邏輯計算・常數・安全 DOM 工具）
   零儲存依賴，供所有核心模組、分頁模組與自動化單元測試共用
   ========================================================================== */

export const APP_VERSION = 'v1.1';
export const DATA_VERSION = 2;
export const UNIFIED_DB_NAME = 'baby-tracker-unified.v1';
export const DEFAULT_HOT_DAYS = 60;
export const PHOTO_CACHE_LIMIT = 30;

export const MIN_ML = 1;
export const MAX_ML = 500;
export const MAX_DURATION_MIN = 1440;
export const MAX_NOTE_LEN = 120;
export const SUBMIT_LOCK_MS = 1200;

export const HANDOVER_PRESETS = Object.freeze([
  '已食維他命D',
  '已沖涼',
  '下餐試加10ml',
  '留意體溫',
  '已掃風'
]);

export const CATEGORIES = Object.freeze({
  feed: '食奶',
  sleep: '瞓覺',
  diaper: '換片',
  health: '體溫生長',
  more: '更多'
});

export const FEED_MODES = Object.freeze({
  bottle: '飲奶量 (ml)',
  breast: '親餵'
});

export const BREAST_SIDES = Object.freeze({
  left: '左邊',
  right: '右邊',
  both: '兩邊'
});

export const MILK_TYPES = Object.freeze({
  formula: '配方奶',
  breast_bottle: '母乳瓶餵',
  mixed: '混合',
  direct: '親餵'
});

export const DIAPER_TYPES = Object.freeze({
  wet: '尿 (濕片)',
  dirty: '大便',
  both: '尿＋大便'
});

export const URINE_COLORS = Object.freeze({
  clear: '透明',
  pale_yellow: '淡黃',
  dark_yellow: '深黃 🚨'
});

export const POOP_COLORS = Object.freeze({
  yellow: '黃色(正常)',
  green: '綠色(正常)',
  brown: '啡色(正常)',
  abnormal: '淺白/紅 🚨'
});

export const SLEEP_TAGS = Object.freeze(['溢奶', '哭鬧']);
export const CARE_TAGS = Object.freeze(['臍帶乾爽', '臍帶護理', '搽護臀膏', '剪指甲', '抹面/口腔']);

/* 全部內置「更多」子類別（保留 vaccine / solid / milestone 以兼容歷史記錄與成長檔案連動顯示） */
export const BUILTIN_MORE_TYPES = Object.freeze([
  { id: 'care', label: '日常護理', emoji: '🩹' },
  { id: 'note_entry', label: '筆記', emoji: '📝' },
  { id: 'pump', label: '泵奶', emoji: '🤱' },
  { id: 'med', label: '維他命D/食藥', emoji: '💊' },
  { id: 'bath', label: '沖涼', emoji: '🛁' },
  { id: 'vaccine', label: '打針', emoji: '💉' },
  { id: 'solid', label: '加固/副食品', emoji: '🥣' },
  { id: 'milestone', label: '發展里程碑', emoji: '🌟' },
  { id: 'tooth', label: '出牙', emoji: '🦷' },
  { id: 'doctor', label: '睇醫生', emoji: '🩺' }
]);

/* 分頁一「更多」快記網格隱藏項目（已合併為單一入口跳入成長檔案，避免重複記錄） */
export const RECORD_MORE_HIDDEN_IDS = Object.freeze(['vaccine', 'solid', 'milestone']);

/* v0.9 還原：加固試食常用快捷食材、質地份量與致敏原標籤 */
export const SOLID_FOOD_PRESETS = Object.freeze([
  '白米糊',
  '南瓜蓉',
  '紅蘿蔔蓉',
  '番薯蓉',
  '蘋果蓉',
  '香蕉蓉',
  '蛋黃',
  '蛋白',
  '三文魚',
  '豆腐',
  '牛肉',
  '蝦'
]);

export const SOLID_TEXTURES = Object.freeze([
  '糊狀/蓉狀',
  '軟粒/碎菜',
  '手指食物',
  '1–2 匙',
  '半碗',
  '1 碗'
]);

export const SOLID_ALLERGENS = Object.freeze([
  '雞蛋',
  '牛奶',
  '魚類',
  '甲殼類/蝦蟹',
  '花生/堅果',
  '大豆',
  '小麥/麩質'
]);

export const SOLID_REACTIONS = Object.freeze({
  safe: '安全無敏',
  watch: '觀察中',
  allergy: '敏感異常 🚨'
});

/* 香港兒童免疫接種計劃預設清單（對照衞生署家庭健康服務最新標準：0–18 個月＋小學階段） */
export const HK_VACCINE_SCHEDULE = Object.freeze([
  { id: 'vac_bcg', stage: '初生', title: '卡介苗 (BCG)', note: '出生醫院接種', group: 'infant' },
  { id: 'vac_hepb_1', stage: '初生', title: '乙型肝炎疫苗 — 第一次', note: '出生醫院接種', group: 'infant' },
  { id: 'vac_hepb_2', stage: '1 個月', title: '乙型肝炎疫苗 — 第二次', note: '母嬰健康院', group: 'infant' },
  { id: 'vac_dtap_1', stage: '2 個月', title: '白喉、破傷風、無細胞型百日咳及滅活小兒麻痺混合疫苗 (DTaP-IPV) — 第一次', note: '俗稱四合一（母嬰健康院免費）', group: 'infant' },
  { id: 'vac_pcv_1', stage: '2 個月', title: '肺炎球菌疫苗 — 第一次', note: 'PCV15（母嬰健康院）', group: 'infant' },
  { id: 'vac_dtap_2', stage: '4 個月', title: '混合疫苗 (DTaP-IPV) — 第二次', note: '母嬰健康院', group: 'infant' },
  { id: 'vac_pcv_2', stage: '4 個月', title: '肺炎球菌疫苗 — 第二次', note: 'PCV15（母嬰健康院）', group: 'infant' },
  { id: 'vac_dtap_3', stage: '6 個月', title: '混合疫苗 (DTaP-IPV) — 第三次', note: '母嬰健康院', group: 'infant' },
  { id: 'vac_hepb_3', stage: '6 個月', title: '乙型肝炎疫苗 — 第三次', note: '母嬰健康院', group: 'infant' },
  { id: 'vac_mmr_1', stage: '12 個月', title: '麻疹、流行性腮腺炎及德國麻疹混合疫苗 (MMR) — 第一次', note: '1 歲檢查', group: 'infant' },
  { id: 'vac_pcv_b', stage: '12 個月', title: '肺炎球菌疫苗 — 加強劑', note: 'PCV15（1 歲檢查）', group: 'infant' },
  { id: 'vac_var_1', stage: '12 個月', title: '水痘疫苗 — 第一次', note: '1 歲檢查', group: 'infant' },
  { id: 'vac_dtap_b', stage: '18 個月', title: '混合疫苗 (DTaP-IPV) — 加強劑', note: '18 個月檢查', group: 'infant' },
  { id: 'vac_mmrv_2', stage: '18 個月', title: '麻疹、流行性腮腺炎、德國麻疹及水痘混合疫苗 (MMRV) — 第二次', note: '18 個月檢查', group: 'infant' },
  { id: 'vac_p1_dtap', stage: '小一', title: '混合疫苗 (DTaP-IPV) — 加強劑', note: '學童免疫注射小組', group: 'school' },
  { id: 'vac_p5_hpv_1', stage: '小五', title: '九價人類乳頭瘤病毒疫苗 (HPV) — 第一次', note: '女學童（學童免疫注射小組）', group: 'school' },
  { id: 'vac_p6_dtap', stage: '小六', title: '白喉(減量)、破傷風、百日咳(減量)及滅活小兒麻痺混合疫苗 (dTap-IPV) — 加強劑', note: '學童免疫注射小組', group: 'school' },
  { id: 'vac_p6_hpv_2', stage: '小六', title: '九價人類乳頭瘤病毒疫苗 (HPV) — 第二次', note: '女學童（學童免疫注射小組）', group: 'school' }
]);

/* 常見自費／建議疫苗快捷鍵（新增自訂針劑時一撳填入） */
export const HK_PRIVATE_VACCINE_PRESETS = Object.freeze([
  '季節性流感疫苗（6個月起每年）',
  '六合一混合疫苗 (DTaP-IPV-Hib-HepB)',
  '五合一混合疫苗 (DTaP-IPV-Hib)',
  '口服輪狀病毒疫苗',
  'B型腦膜炎雙球菌疫苗 (MenB)',
  '甲型肝炎疫苗',
  '呼吸道合胞病毒 (RSV) 單株抗體'
]);

/* 衞生署 0–3 歲發展里程碑預設清單 */
export const HK_MILESTONES_PRESETS = Object.freeze([
  { id: 'ms_2m_1', stage: '2 個月', title: '俯臥時能短暫抬頭' },
  { id: 'ms_2m_2', stage: '2 個月', title: '目光跟隨移動物件及望著人臉' },
  { id: 'ms_2m_3', stage: '2 個月', title: '對逗弄發出社交性微笑' },
  { id: 'ms_4m_1', stage: '4 個月', title: '俯臥時前臂撐起，抬頭達 90 度' },
  { id: 'ms_4m_2', stage: '4 個月', title: '雙手合攏於胸前把玩、伸手抓玩具' },
  { id: 'ms_4m_3', stage: '4 個月', title: '聽到聲音會轉頭尋找並發出咯咯笑聲' },
  { id: 'ms_6m_1', stage: '6 個月', title: '能從仰臥翻身至俯臥（轉身）' },
  { id: 'ms_6m_2', stage: '6 個月', title: '雙手支撐下可短暫坐穩' },
  { id: 'ms_6m_3', stage: '6 個月', title: '會將玩具由一隻手轉交另一隻手' },
  { id: 'ms_9m_1', stage: '9 個月', title: '不需扶托能自己坐穩並向前爬行' },
  { id: 'ms_9m_2', stage: '9 個月', title: '用拇指與食指捏起細小物件' },
  { id: 'ms_9m_3', stage: '9 個月', title: '叫名字有反應，懂揮手拜拜或拍手' },
  { id: 'ms_12m_1', stage: '12 個月', title: '能扶著傢俬站立及打橫行幾步' },
  { id: 'ms_12m_2', stage: '12 個月', title: '開始講有意義嘅單字（如爸爸、媽媽）' },
  { id: 'ms_12m_3', stage: '12 個月', title: '理解簡單指令（如「畀媽媽」）' },
  { id: 'ms_18m_1', stage: '18 個月', title: '能平穩獨立行走及嘗試自己用匙羹' },
  { id: 'ms_18m_2', stage: '18 個月', title: '會指認身體部分或熟悉物件' },
  { id: 'ms_24m_1', stage: '24 個月', title: '能跑、踢波及說出 2–3 字詞組' },
  { id: 'ms_36m_1', stage: '36 個月', title: '能雙腳離地跳、講簡單完整句子及與人互動' }
]);

/* ==========================================================================
   Safe DOM Helpers (Zero innerHTML Policy)
   ========================================================================== */

export function clearEl(node) {
  if (!node) return;
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function el(tag, attrs, children) {
  const node = document.createElement(tag);
  if (attrs && typeof attrs === 'object') {
    const keys = Object.keys(attrs);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      const v = attrs[k];
      if (v === undefined || v === null) continue;
      if (k === 'class' || k === 'className') node.className = String(v);
      else if (k === 'text') node.textContent = String(v);
      else if (k === 'hidden') node.hidden = Boolean(v);
      else if (k === 'disabled') node.disabled = Boolean(v);
      else if (k === 'value') node.value = String(v);
      else if (k === 'checked') node.checked = Boolean(v);
      else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else {
        node.setAttribute(k, String(v));
      }
    }
  }
  if (children !== undefined && children !== null) {
    const list = Array.isArray(children) ? children : [children];
    for (let i = 0; i < list.length; i += 1) {
      const c = list[i];
      if (c === undefined || c === null || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
  }
  return node;
}

/* ==========================================================================
   Basic Helpers & Date/Time Utilities
   ========================================================================== */

export function hasKey(obj, k) {
  return Object.prototype.hasOwnProperty.call(obj, k);
}

export function generateId(prefix) {
  const p = prefix || 'bt';
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return p + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

export function pad2(n) {
  return String(Math.floor(Math.abs(n))).padStart(2, '0');
}

export function toLocalDateKey(input) {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

export function parseLocalDateKey(dateKey) {
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const parts = dateKey.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
  if (d.getFullYear() !== parts[0] || d.getMonth() !== parts[1] - 1 || d.getDate() !== parts[2]) {
    return null;
  }
  return d;
}

export function getLocalDayBounds(dateKey) {
  const base = parseLocalDateKey(dateKey);
  if (!base) return null;
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, 0).getTime();
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 0, 0, 0, 0).getTime();
  return { start, end };
}

export function shiftDateKey(dateKey, deltaDays) {
  const base = parseLocalDateKey(dateKey);
  if (!base) return '';
  const shifted = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays, 12, 0, 0, 0);
  return toLocalDateKey(shifted);
}

const WEEKDAYS_ZH = Object.freeze(['日', '一', '二', '三', '四', '五', '六']);

/**
 * 統一全裝置中文日期格式：2026年12月2日 (三)
 * 解決手機與電腦瀏覽器原生 <input type="date"> 格式不一致問題
 */
export function formatDateChineseWithWeekday(input) {
  let d = null;
  if (typeof input === 'string') {
    d = parseLocalDateKey(input);
  } else if (input instanceof Date) {
    d = input;
  } else if (Number.isFinite(Number(input))) {
    d = new Date(Number(input));
  }
  if (!d || Number.isNaN(d.getTime())) return String(input || '');
  return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 (' + WEEKDAYS_ZH[d.getDay()] + ')';
}

/**
 * 跨裝置統一日期選擇器：
 * 表面永遠顯示「2026年12月2日 (三)」，點擊時觸發裝置原生月曆選擇器
 */
export function createUnifiedDateInput({ id = '', value = '', ariaLabel = '選擇日期', required = false, onChange } = {}) {
  const initialVal = parseLocalDateKey(value) ? value : toLocalDateKey(Date.now());
  const textSpan = el('span', { class: 'unified-date-text', text: formatDateChineseWithWeekday(initialVal) });

  const inputAttrs = {
    type: 'date',
    class: 'unified-date-native',
    value: initialVal,
    'aria-label': ariaLabel,
    onChange: (e) => {
      const nextVal = e.target.value;
      if (parseLocalDateKey(nextVal)) {
        textSpan.textContent = formatDateChineseWithWeekday(nextVal);
      }
      if (typeof onChange === 'function') onChange(nextVal, e);
    }
  };
  if (id) inputAttrs.id = id;
  if (required) inputAttrs.required = 'required';

  const nativeInput = el('input', inputAttrs);
  nativeInput.addEventListener('click', () => {
    if (typeof nativeInput.showPicker === 'function') {
      try { nativeInput.showPicker(); } catch (_) {}
    }
  });

  const wrap = el('div', { class: 'unified-date-wrap' }, [
    textSpan,
    el('span', { class: 'unified-date-ico', 'aria-hidden': 'true', text: '📅' }),
    nativeInput
  ]);
  wrap.setDateValue = (nextVal) => {
    if (parseLocalDateKey(nextVal)) {
      nativeInput.value = nextVal;
      textSpan.textContent = formatDateChineseWithWeekday(nextVal);
    }
  };
  wrap.getDateValue = () => nativeInput.value;
  wrap.inputEl = nativeInput;
  return wrap;
}

export function formatTimeHM(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '--:--';
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

export function formatTimerClock(elapsedMs, alwaysHours) {
  const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (alwaysHours || hrs > 0) {
    return pad2(hrs) + ':' + pad2(mins) + ':' + pad2(secs);
  }
  return pad2(mins) + ':' + pad2(secs);
}

export function formatDurationLabel(durationSec) {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return '';
  const totalSec = Math.round(durationSec);
  if (totalSec < 60) return totalSec + ' 秒';
  const mins = Math.floor(totalSec / 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? h + ' 小時 ' + m + ' 分' : h + ' 小時';
  }
  return mins + ' 分鐘';
}

export function formatSinceLabel(lastTimestamp, nowMs) {
  if (!Number.isFinite(lastTimestamp)) return '--';
  const diffMs = Math.max(0, (Number.isFinite(nowMs) ? nowMs : Date.now()) - lastTimestamp);
  const totalMin = Math.floor(diffMs / 60000);
  if (totalMin < 1) return '剛剛';
  if (totalMin < 60) return totalMin + ' 分鐘前';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h >= 24) return Math.floor(h / 24) + ' 日前';
  return m > 0 ? h + 'h ' + m + 'm' : h + ' 小時';
}

export function clampMl(num) {
  if (!Number.isFinite(num)) return 0;
  return Math.min(MAX_ML, Math.max(0, Math.round(num)));
}

export function sanitizeText(raw, maxLen) {
  if (raw == null) return '';
  return String(raw)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen || MAX_NOTE_LEN);
}

export function sanitizeNote(raw) {
  return sanitizeText(raw, MAX_NOTE_LEN);
}

/* ==========================================================================
   Validators
   ========================================================================== */

export function validateAmount(rawValue, milkType) {
  const str = rawValue == null ? '' : String(rawValue).trim();
  const isDirect = milkType === 'direct';
  if (str === '') {
    if (isDirect) return { valid: true, amountMl: 0, error: '' };
    return { valid: false, amountMl: null, error: '請輸入食奶量（1–500 ml），或改選「親餵」' };
  }
  if (!/^\d+$/.test(str)) {
    return { valid: false, amountMl: null, error: '奶量只接受整數數字，不可輸入小數點或符號' };
  }
  const parsed = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(parsed)) {
    return { valid: false, amountMl: null, error: '奶量數值無效' };
  }
  if (parsed === 0 && isDirect) return { valid: true, amountMl: 0, error: '' };
  if (parsed < MIN_ML || parsed > MAX_ML) {
    return { valid: false, amountMl: null, error: '奶量必須介乎 ' + MIN_ML + ' 至 ' + MAX_ML + ' ml 之間' };
  }
  return { valid: true, amountMl: parsed, error: '' };
}

export function validateDecimalRange(rawValue, minVal, maxVal, fieldName) {
  const str = rawValue == null ? '' : String(rawValue).trim();
  if (str === '') return { valid: true, value: null, error: '' };
  if (!/^\d+(\.\d{1,2})?$/.test(str)) {
    return { valid: false, value: null, error: fieldName + '只接受數字（最多 2 位小數）' };
  }
  const num = Number.parseFloat(str);
  if (!Number.isFinite(num) || num < minVal || num > maxVal) {
    return { valid: false, value: null, error: fieldName + '必須介乎 ' + minVal + ' 至 ' + maxVal };
  }
  return { valid: true, value: Math.round(num * 100) / 100, error: '' };
}

export function validateDurationMinutes(rawValue, maxMin) {
  const cap = maxMin || MAX_DURATION_MIN;
  const str = rawValue == null ? '' : String(rawValue).trim();
  if (str === '') return { valid: true, durationSec: null, error: '' };
  if (!/^\d+$/.test(str)) {
    return { valid: false, durationSec: null, error: '時長請輸入整數分鐘' };
  }
  const mins = Number.parseInt(str, 10);
  if (mins < 0 || mins > cap) {
    return { valid: false, durationSec: null, error: '時長須介乎 0 至 ' + cap + ' 分鐘' };
  }
  return { valid: true, durationSec: mins === 0 ? null : mins * 60, error: '' };
}

export function classifySleepKind(startMs) {
  const d = new Date(startMs);
  if (Number.isNaN(d.getTime())) return 'nap';
  const h = d.getHours();
  return (h >= 19 || h < 7) ? 'night' : 'nap';
}

/* ==========================================================================
   Record & Growth Normalization + Growth -> Timeline/History Bridge
   ========================================================================== */

export function normalizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const category = hasKey(CATEGORIES, raw.category) ? raw.category : 'feed';
  let timestamp = Number(raw.timestamp);
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    timestamp = Number(raw.endTime || raw.ts || raw.createdAt);
  }
  if (!Number.isFinite(timestamp) || timestamp <= 0) return null;

  const id = typeof raw.id === 'string' && raw.id.trim().length > 0
    ? raw.id.trim().slice(0, 80)
    : generateId('bt');
  const createdAt = Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0
    ? Number(raw.createdAt)
    : timestamp;
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0
    ? Number(raw.updatedAt)
    : createdAt;
  const deletedAt = raw.deletedAt != null && Number.isFinite(Number(raw.deletedAt)) && Number(raw.deletedAt) > 0
    ? Number(raw.deletedAt)
    : null;

  const base = {
    id,
    version: DATA_VERSION,
    category,
    timestamp,
    note: sanitizeNote(raw.note),
    createdAt,
    updatedAt,
    deletedAt
  };

  if (category === 'feed') {
    const feedMode = raw.feedMode === 'breast' || raw.milkType === 'direct' ? 'breast' : 'bottle';
    const breastSide = hasKey(BREAST_SIDES, raw.breastSide) ? raw.breastSide : (feedMode === 'breast' ? 'left' : null);
    let rawMl = raw.amountMl;
    if (rawMl === undefined) rawMl = raw.ml;
    if (rawMl === undefined) rawMl = raw.amount;
    const milkType = feedMode === 'breast'
      ? 'direct'
      : (hasKey(MILK_TYPES, raw.milkType) ? raw.milkType : (hasKey(MILK_TYPES, raw.type) ? raw.type : 'formula'));
    let amountMl = 0;
    if (feedMode === 'breast') {
      amountMl = 0;
    } else if (typeof rawMl === 'number' && Number.isFinite(rawMl)) {
      const rounded = Math.round(rawMl);
      if (rounded < MIN_ML || rounded > MAX_ML) return null;
      amountMl = rounded;
    } else {
      const chk = validateAmount(rawMl, milkType);
      if (!chk.valid) return null;
      amountMl = chk.amountMl;
    }

    let startTime = raw.startTime != null ? Number(raw.startTime) : null;
    let endTime = raw.endTime != null ? Number(raw.endTime) : null;
    let durationSec = raw.durationSec != null ? Number(raw.durationSec) : null;
    if (!Number.isFinite(startTime) || startTime <= 0) startTime = null;
    if (!Number.isFinite(endTime) || endTime <= 0) endTime = null;
    if (startTime !== null && endTime !== null && endTime >= startTime) {
      durationSec = Math.round((endTime - startTime) / 1000);
    } else if (Number.isFinite(durationSec) && durationSec > 0) {
      durationSec = Math.min(240 * 60, Math.round(durationSec));
      if (endTime === null) endTime = timestamp;
      if (startTime === null) startTime = endTime - durationSec * 1000;
    } else {
      startTime = null;
      endTime = null;
      durationSec = null;
    }

    base.feedMode = feedMode;
    base.breastSide = breastSide;
    base.amountMl = amountMl;
    base.milkType = milkType;
    base.startTime = startTime;
    base.endTime = endTime;
    base.durationSec = durationSec;
    return base;
  }

  if (category === 'sleep') {
    let startTime = Number(raw.startTime);
    let endTime = Number(raw.endTime || timestamp);
    let durationSec = Number(raw.durationSec);
    if (!Number.isFinite(endTime) || endTime <= 0) endTime = timestamp;
    if ((!Number.isFinite(startTime) || startTime <= 0) && Number.isFinite(durationSec) && durationSec > 0) {
      startTime = endTime - Math.round(durationSec) * 1000;
    }
    if (!Number.isFinite(startTime) || startTime <= 0 || endTime < startTime) return null;
    durationSec = Math.max(1, Math.round((endTime - startTime) / 1000));
    if (durationSec > MAX_DURATION_MIN * 60) return null;

    base.startTime = startTime;
    base.endTime = endTime;
    base.timestamp = endTime;
    base.durationSec = durationSec;
    base.sleepKind = raw.sleepKind === 'night' || raw.sleepKind === 'nap'
      ? raw.sleepKind
      : classifySleepKind(startTime);
    return base;
  }

  if (category === 'diaper') {
    const diaperType = hasKey(DIAPER_TYPES, raw.diaperType) ? raw.diaperType : 'wet';
    const hasUrine = diaperType === 'wet' || diaperType === 'both';
    const hasPoop = diaperType === 'dirty' || diaperType === 'both';
    const urineColor = hasUrine ? (hasKey(URINE_COLORS, raw.urineColor) ? raw.urineColor : 'pale_yellow') : null;
    const poopColor = hasPoop ? (hasKey(POOP_COLORS, raw.poopColor) ? raw.poopColor : 'yellow') : null;
    base.diaperType = diaperType;
    base.urineColor = urineColor;
    base.poopColor = poopColor;
    if (typeof raw.photoId === 'string' && raw.photoId.trim()) base.photoId = sanitizeText(raw.photoId, 80);
    return base;
  }

  if (category === 'health') {
    const tempC = raw.tempC != null && raw.tempC !== '' ? Number(raw.tempC) : null;
    const weightKg = raw.weightKg != null && raw.weightKg !== '' ? Number(raw.weightKg) : null;
    const heightCm = raw.heightCm != null && raw.heightCm !== '' ? Number(raw.heightCm) : null;
    const headCm = raw.headCm != null && raw.headCm !== '' ? Number(raw.headCm) : null;

    const safeTemp = Number.isFinite(tempC) && tempC >= 34 && tempC <= 42.5 ? Math.round(tempC * 100) / 100 : null;
    const safeWeight = Number.isFinite(weightKg) && weightKg >= 0.5 && weightKg <= 30 ? Math.round(weightKg * 100) / 100 : null;
    const safeHeight = Number.isFinite(heightCm) && heightCm >= 25 && heightCm <= 130 ? Math.round(heightCm * 100) / 100 : null;
    const safeHead = Number.isFinite(headCm) && headCm >= 20 && headCm <= 65 ? Math.round(headCm * 100) / 100 : null;

    if (safeTemp === null && safeWeight === null && safeHeight === null && safeHead === null) return null;
    base.tempC = safeTemp;
    base.weightKg = safeWeight;
    base.heightCm = safeHeight;
    base.headCm = safeHead;
    return base;
  }

  if (category === 'more' && raw.subType === 'note_entry') base.note = sanitizeText(raw.note, 500);
  const subType = sanitizeText(raw.subType || 'custom', 40) || 'custom';
  const builtin = BUILTIN_MORE_TYPES.find((t) => t.id === subType);
  base.subType = subType;
  base.subLabel = sanitizeText(raw.subLabel || (builtin ? builtin.label : '自定義'), 24) || '更多';
  base.subEmoji = sanitizeText(raw.subEmoji || (builtin ? builtin.emoji : '⭐'), 6) || '⭐';
  base.detailText = sanitizeText(raw.detailText || '', 80);
  if (typeof raw.growthId === 'string' && raw.growthId.trim()) {
    base.growthId = sanitizeText(raw.growthId, 80);
  }
  if (raw.amountMl != null && Number.isFinite(Number(raw.amountMl)) && Number(raw.amountMl) >= 0) {
    base.amountMl = Math.min(1000, Math.round(Number(raw.amountMl)));
  }
  if (raw.leftMl != null && Number.isFinite(Number(raw.leftMl))) {
    base.leftMl = Math.min(500, Math.max(0, Math.round(Number(raw.leftMl))));
  }
  if (raw.rightMl != null && Number.isFinite(Number(raw.rightMl))) {
    base.rightMl = Math.min(500, Math.max(0, Math.round(Number(raw.rightMl))));
  }
  return base;
}

export function normalizeGrowthItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = raw.kind === 'vaccine' || raw.kind === 'milestone' || raw.kind === 'solid'
    ? raw.kind
    : (raw.foodName ? 'solid' : 'vaccine');
  const id = typeof raw.id === 'string' && raw.id.trim()
    ? raw.id.trim().slice(0, 80)
    : generateId('gr');
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0
    ? Number(raw.updatedAt)
    : Date.now();
  const deletedAt = raw.deletedAt != null && Number.isFinite(Number(raw.deletedAt)) && Number(raw.deletedAt) > 0
    ? Number(raw.deletedAt)
    : null;

  let locationCoords = null;
  if (raw.locationCoords && typeof raw.locationCoords === 'object') {
    const lat = Number(raw.locationCoords.lat);
    const lng = Number(raw.locationCoords.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      locationCoords = {
        lat: Math.round(lat * 1000000) / 1000000,
        lng: Math.round(lng * 1000000) / 1000000
      };
    }
  }

  return {
    id,
    kind,
    stage: sanitizeText(raw.stage || '', 24),
    title: sanitizeText(raw.title || raw.foodName || '', 80),
    foodName: kind === 'solid' ? sanitizeText(raw.foodName || raw.title || '', 40) : '',
    texture: kind === 'solid' ? sanitizeText(raw.texture || '', 30) : '',
    allergen: kind === 'solid' ? sanitizeText(raw.allergen || '', 30) : '',
    trialDays: kind === 'solid' && Number.isFinite(Number(raw.trialDays)) ? Math.max(1, Math.min(14, Math.round(Number(raw.trialDays)))) : 1,
    status: sanitizeText(raw.status || '', 24),
    reaction: kind === 'solid' ? (hasKey(SOLID_REACTIONS, raw.reaction) ? raw.reaction : 'safe') : '',
    date: typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : '',
    time: typeof raw.time === 'string' && /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : '',
    location: kind === 'vaccine' ? sanitizeText(raw.location || '', 80) : '',
    locationCoords: kind === 'vaccine' ? locationCoords : null,
    reaction48h: kind === 'vaccine' ? sanitizeText(raw.reaction48h || '', 160) : '',
    vaccinatedAt: Number.isFinite(Number(raw.vaccinatedAt)) && Number(raw.vaccinatedAt) > 0 ? Number(raw.vaccinatedAt) : null,
    done: Boolean(raw.done || raw.status === 'done'),
    isCustom: Boolean(raw.isCustom),
    note: sanitizeText(raw.note || '', 160),
    updatedAt,
    deletedAt
  };
}

/**
 * Bridge Growth items (vaccine / milestone / solid) -> Daily Records (24H Timeline & History List)
 * Deterministic ID `gr_rec_<growthId>` prevents duplicates on edits and syncs soft-deletes cleanly.
 */
export function buildLinkedRecordFromGrowth(growthItem, existingRecord, nowMs) {
  const clean = normalizeGrowthItem(growthItem);
  if (!clean) return null;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const linkedId = 'gr_rec_' + clean.id;

  const isRemoved = Boolean(clean.deletedAt) || ((clean.kind === 'vaccine' || clean.kind === 'milestone') && !clean.done);
  if (isRemoved) {
    if (!existingRecord || existingRecord.deletedAt) return null;
    return normalizeRecord({
      ...existingRecord,
      id: linkedId,
      growthId: clean.id,
      deletedAt: now,
      updatedAt: now
    });
  }

  const targetDate = clean.date || toLocalDateKey(now);
  let ts = now;
  if (clean.date && clean.time) {
    const dp = clean.date.split('-').map(Number);
    const tp = clean.time.split(':').map(Number);
    const combined = new Date(dp[0], dp[1] - 1, dp[2], tp[0], tp[1], 0, 0).getTime();
    if (Number.isFinite(combined)) ts = combined;
  } else if (existingRecord && Number.isFinite(existingRecord.timestamp) && toLocalDateKey(existingRecord.timestamp) === targetDate) {
    ts = existingRecord.timestamp;
  } else if (clean.kind === 'vaccine' && clean.vaccinatedAt && toLocalDateKey(clean.vaccinatedAt) === targetDate) {
    ts = clean.vaccinatedAt;
  } else if (targetDate === toLocalDateKey(now)) {
    ts = now;
  } else {
    const parsedDay = parseLocalDateKey(targetDate);
    ts = parsedDay ? parsedDay.getTime() : now;
  }

  let subType = 'solid';
  let subLabel = '加固/副食品';
  let subEmoji = '🥣';
  let detailText = '';
  let mergedNote = clean.note || '';

  if (clean.kind === 'vaccine') {
    subType = 'vaccine';
    subLabel = '打針';
    subEmoji = '💉';
    detailText = (clean.title || '疫苗接種') + (clean.location ? ' @ ' + clean.location : '');
    const noteParts = [
      clean.reaction48h ? ('48H反應：' + clean.reaction48h) : '',
      clean.note || ''
    ].filter(Boolean);
    mergedNote = noteParts.join(' · ');
  } else if (clean.kind === 'milestone') {
    subType = 'milestone';
    subLabel = '發展里程碑';
    subEmoji = '🌟';
    detailText = (clean.stage ? clean.stage + ' · ' : '') + (clean.title || '發展里程碑');
  } else {
    subType = 'solid';
    subLabel = '加固/副食品';
    subEmoji = '🥣';
    const rLabel = SOLID_REACTIONS[clean.reaction] || '安全無敏';
    const extras = [clean.texture, clean.allergen ? '致敏原:' + clean.allergen : '', clean.trialDays > 1 ? ('第' + clean.trialDays + '日') : ''].filter(Boolean);
    detailText = (clean.foodName || clean.title || '試食') + '（' + rLabel + '）' + (extras.length ? ' · ' + extras.join(' / ') : '');
  }

  return normalizeRecord({
    id: linkedId,
    growthId: clean.id,
    category: 'more',
    subType,
    subLabel,
    subEmoji,
    detailText: sanitizeText(detailText, 80),
    note: mergedNote,
    timestamp: ts,
    createdAt: existingRecord ? existingRecord.createdAt : now,
    updatedAt: now,
    deletedAt: null
  });
}

export function getRecentVaccine48hAlerts(growthItems, nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const windowMs = 48 * 3600 * 1000;
  const alerts = [];
  const list = Array.isArray(growthItems) ? growthItems : [];

  for (let i = 0; i < list.length; i += 1) {
    const it = list[i];
    if (!it || it.deletedAt || it.kind !== 'vaccine' || !it.done) continue;
    let vacTs = Number(it.vaccinatedAt) || 0;
    if (!vacTs && it.date) {
      const parsed = parseLocalDateKey(it.date);
      if (parsed) vacTs = parsed.getTime();
    }
    if (!vacTs) continue;
    const diff = now - vacTs;
    if (diff >= -12 * 3600 * 1000 && diff <= windowMs) {
      const hoursLeft = Math.max(1, Math.ceil((windowMs - Math.max(0, diff)) / 3600000));
      alerts.push({
        id: it.id,
        title: it.title,
        date: it.date,
        hoursLeft
      });
    }
  }
  return alerts;
}

export function getActiveRecords(records) {
  return (Array.isArray(records) ? records : []).filter((r) => r && !r.deletedAt);
}

export function sortRecordsDesc(records) {
  return (Array.isArray(records) ? records : []).slice().sort((a, b) => {
    if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export function sortRecordsAsc(records) {
  return (Array.isArray(records) ? records : []).slice().sort((a, b) => {
    const aTime = a.category === 'sleep' && a.startTime ? a.startTime : a.timestamp;
    const bTime = b.category === 'sleep' && b.startTime ? b.startTime : b.timestamp;
    if (aTime !== bTime) return aTime - bTime;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

/* ==========================================================================
   Midnight Interval Splitting & 24H Proportional Timeline Layout
   ========================================================================== */

export function splitIntervalByLocalDay(startTime, endTime) {
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime) {
    return [];
  }
  const segments = [];
  let cursor = startTime;
  const finalEnd = endTime;
  let safety = 0;

  while (cursor < finalEnd && safety < 7) {
    safety += 1;
    const dayKey = toLocalDateKey(cursor);
    const bounds = getLocalDayBounds(dayKey);
    if (!bounds) break;

    const segEnd = Math.min(finalEnd, bounds.end);
    const isCrossFromPrev = cursor === bounds.start && startTime < bounds.start;
    const isCrossToNext = segEnd === bounds.end && finalEnd > bounds.end;

    const startHour = (cursor - bounds.start) / 3600000;
    const endHour = (segEnd - bounds.start) / 3600000;

    const dayStart = bounds.start + 7 * 3600000;
    const dayEnd = bounds.start + 19 * 3600000;
    const dayOverlapStart = Math.max(cursor, dayStart);
    const dayOverlapEnd = Math.min(segEnd, dayEnd);
    const daySec = dayOverlapEnd > dayOverlapStart ? Math.round((dayOverlapEnd - dayOverlapStart) / 1000) : 0;
    const totalSec = Math.max(1, Math.round((segEnd - cursor) / 1000));
    const nightSec = Math.max(0, totalSec - daySec);

    segments.push({
      dateKey: dayKey,
      segStart: cursor,
      segEnd,
      startHour,
      endHour,
      startLabel: formatTimeHM(cursor),
      endLabel: isCrossToNext ? '24:00' : formatTimeHM(segEnd),
      durationSec: totalSec,
      daySec,
      nightSec,
      sleepKind: nightSec >= daySec ? 'night' : 'nap',
      isCrossFromPrev,
      isCrossToNext
    });

    cursor = segEnd;
  }

  return segments;
}

export function splitSleepByLocalDay(record) {
  if (!record || record.category !== 'sleep' || record.deletedAt) return [];
  return splitIntervalByLocalDay(record.startTime, record.endTime).map((seg) => ({
    ...seg,
    recordId: record.id,
    fullDurationSec: record.durationSec,
    note: record.note || ''
  }));
}

export function formatRecordShortSummary(r) {
  if (!r) return '';
  if (r.category === 'feed') {
    const dur = r.durationSec ? ' · ' + formatDurationLabel(r.durationSec) : '';
    if (r.feedMode === 'breast' || r.milkType === 'direct') {
      return '親餵（' + (BREAST_SIDES[r.breastSide] || '左邊') + '）' + dur;
    }
    const vol = r.amountMl > 0 ? r.amountMl + 'ml' : '0ml';
    const type = MILK_TYPES[r.milkType] || '';
    return '食奶 ' + vol + (type ? ' (' + type + ')' : '') + dur;
  }
  if (r.category === 'sleep') return '瞓覺 ' + formatDurationLabel(r.durationSec);
  if (r.category === 'diaper') {
    const base = DIAPER_TYPES[r.diaperType] || '換片';
    const uCol = r.urineColor ? '尿:' + (URINE_COLORS[r.urineColor] || '') : '';
    const pCol = r.poopColor ? '屎:' + (POOP_COLORS[r.poopColor] || '') : '';
    const det = [uCol, pCol].filter(Boolean).join(' / ');
    return '換片 ' + base + (det ? '・' + det : '') + (r.photoId ? ' 📷' : '');
  }
  if (r.category === 'health') {
    const parts = [];
    if (r.tempC != null) parts.push('體溫 ' + r.tempC + '°C');
    if (r.weightKg != null) parts.push('重 ' + r.weightKg + 'kg');
    if (r.heightCm != null) parts.push('高 ' + r.heightCm + 'cm');
    if (r.headCm != null) parts.push('頭 ' + r.headCm + 'cm');
    return parts.join(' · ');
  }
  return (r.subEmoji ? r.subEmoji + ' ' : '') + (r.subLabel || '更多') +
    (r.detailText ? ' · ' + r.detailText : '');
}

export function getTimelineDataForDate(allRecords, dateKey) {
  const active = getActiveRecords(allRecords);
  const bounds = getLocalDayBounds(dateKey);
  const sleepSegments = [];
  const events = [];

  let totalMilkMl = 0;
  let feedCount = 0;
  let totalSleepSec = 0;
  let nightSleepSec = 0;
  let daySleepSec = 0;
  let wetCount = 0;
  let dirtyCount = 0;
  let latestTemp = null;
  let latestWeight = null;

  for (let i = 0; i < active.length; i += 1) {
    const r = active[i];
    if (r.category === 'sleep') {
      const segs = splitSleepByLocalDay(r);
      for (let s = 0; s < segs.length; s += 1) {
        if (segs[s].dateKey === dateKey) {
          const seg = segs[s];
          sleepSegments.push(seg);
          totalSleepSec += seg.durationSec;
          nightSleepSec += seg.nightSec;
          daySleepSec += seg.daySec;

          const sleepTag = seg.isCrossFromPrev
            ? '跨夜續瞓'
            : (seg.isCrossToNext ? '入夜拆段' : (seg.sleepKind === 'night' ? '夜睡' : '小睡'));
          events.push({
            record: r,
            isSleep: true,
            sleepKind: seg.sleepKind,
            hasDuration: true,
            startHour: seg.startHour,
            endHour: seg.endHour,
            hourFloat: seg.startHour,
            durationSec: seg.durationSec,
            timeLabel: seg.startLabel + '–' + seg.endLabel,
            isCrossFromPrev: seg.isCrossFromPrev,
            isCrossToNext: seg.isCrossToNext,
            shortText: sleepTag + ' · ' + formatDurationLabel(seg.durationSec)
          });
        }
      }
    } else if (r.category === 'feed' && Number.isFinite(r.startTime) && Number.isFinite(r.endTime) && r.endTime > r.startTime) {
      if (toLocalDateKey(r.timestamp) === dateKey) {
        feedCount += 1;
        totalMilkMl += r.amountMl || 0;
      }
      const fSegs = splitIntervalByLocalDay(r.startTime, r.endTime);
      for (let s = 0; s < fSegs.length; s += 1) {
        if (fSegs[s].dateKey === dateKey) {
          const seg = fSegs[s];
          events.push({
            record: r,
            hasDuration: true,
            startHour: seg.startHour,
            endHour: seg.endHour,
            hourFloat: seg.startHour,
            durationSec: seg.durationSec,
            timeLabel: seg.startLabel + '–' + seg.endLabel,
            isCrossFromPrev: seg.isCrossFromPrev,
            isCrossToNext: seg.isCrossToNext,
            shortText: formatRecordShortSummary(r)
          });
        }
      }
    } else if (toLocalDateKey(r.timestamp) === dateKey) {
      const hourFloat = bounds ? Math.max(0, Math.min(23.98, (r.timestamp - bounds.start) / 3600000)) : 0;
      events.push({
        record: r,
        hasDuration: false,
        startHour: hourFloat,
        endHour: hourFloat,
        hourFloat,
        durationSec: 0,
        timeLabel: formatTimeHM(r.timestamp),
        isCrossFromPrev: false,
        isCrossToNext: false,
        shortText: formatRecordShortSummary(r)
      });

      if (r.category === 'feed') {
        feedCount += 1;
        totalMilkMl += r.amountMl || 0;
      } else if (r.category === 'diaper') {
        if (r.diaperType === 'wet' || r.diaperType === 'both') wetCount += 1;
        if (r.diaperType === 'dirty' || r.diaperType === 'both') dirtyCount += 1;
      } else if (r.category === 'health') {
        if (r.tempC != null && (!latestTemp || r.timestamp > latestTemp.timestamp)) latestTemp = r;
        if (r.weightKg != null && (!latestWeight || r.timestamp > latestWeight.timestamp)) latestWeight = r;
      }
    }
  }

  sleepSegments.sort((a, b) => a.segStart - b.segStart);
  events.sort((a, b) => {
    if (a.startHour !== b.startHour) return a.startHour - b.startHour;
    return (b.endHour - b.startHour) - (a.endHour - a.startHour);
  });

  return {
    dateKey,
    sleepSegments,
    events,
    summary: {
      totalMilkMl,
      feedCount,
      totalSleepSec,
      nightSleepSec,
      daySleepSec,
      wetCount,
      dirtyCount,
      latestTempC: latestTemp ? latestTemp.tempC : null,
      latestWeightKg: latestWeight ? latestWeight.weightKg : null
    }
  };
}

export function layoutTimelineEvents(events, hourPx) {
  const pxPerHour = Number.isFinite(hourPx) && hourPx > 0 ? hourPx : 44;
  const totalH = 24 * pxPerHour;
  const MIN_PILL_H = 24;

  const items = (Array.isArray(events) ? events : []).map((ev) => {
    let topPx;
    let heightPx;
    if (ev.hasDuration) {
      topPx = Math.round(ev.startHour * pxPerHour);
      const exactH = Math.round((ev.endHour - ev.startHour) * pxPerHour);
      heightPx = Math.max(MIN_PILL_H, exactH);
      if (topPx + heightPx > totalH) topPx = Math.max(0, totalH - heightPx);
    } else {
      heightPx = MIN_PILL_H;
      topPx = Math.max(0, Math.min(totalH - heightPx, Math.round(ev.startHour * pxPerHour) - Math.round(heightPx / 2)));
    }
    return {
      ev,
      topPx,
      heightPx,
      bottomPx: topPx + heightPx,
      colIndex: 0,
      colCount: 1
    };
  });

  items.sort((a, b) => (a.topPx !== b.topPx ? a.topPx - b.topPx : b.heightPx - a.heightPx));

  let cluster = [];
  let clusterEnd = -1;

  function flushCluster() {
    if (cluster.length === 0) return;
    const colEnds = [];
    for (let i = 0; i < cluster.length; i += 1) {
      const it = cluster[i];
      let placed = -1;
      for (let c = 0; c < colEnds.length; c += 1) {
        if (it.topPx >= colEnds[c] + 2) {
          placed = c;
          colEnds[c] = it.bottomPx;
          break;
        }
      }
      if (placed === -1) {
        placed = colEnds.length;
        colEnds.push(it.bottomPx);
      }
      it.colIndex = placed;
    }
    const maxCols = colEnds.length;
    for (let i = 0; i < cluster.length; i += 1) {
      cluster[i].colCount = maxCols;
    }
    cluster = [];
    clusterEnd = -1;
  }

  for (let i = 0; i < items.length; i += 1) {
    const it = items[i];
    if (cluster.length === 0 || it.topPx < clusterEnd + 2) {
      cluster.push(it);
      if (it.bottomPx > clusterEnd) clusterEnd = it.bottomPx;
    } else {
      flushCluster();
      cluster.push(it);
      clusterEnd = it.bottomPx;
    }
  }
  flushCluster();

  return items;
}

/* ==========================================================================
   Soft-Delete, Merge, Envelope Validation, Archive & Purge
   ========================================================================== */

export function validateStoreEnvelope(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, records: [], droppedCount: 0, version: 0 };
  }
  let rawList = null;
  let version = DATA_VERSION;
  if (Array.isArray(parsed)) {
    rawList = parsed;
    version = 0;
  } else if (Array.isArray(parsed.records)) {
    rawList = parsed.records;
    version = Number.isFinite(Number(parsed.version)) ? Number(parsed.version) : DATA_VERSION;
  } else {
    return { valid: false, records: [], droppedCount: 0, version: 0 };
  }

  const seen = new Set();
  const validRecords = [];
  let droppedCount = 0;
  for (let i = 0; i < rawList.length; i += 1) {
    const normalized = normalizeRecord(rawList[i]);
    if (!normalized) {
      droppedCount += 1;
      continue;
    }
    if (seen.has(normalized.id)) normalized.id = generateId('bt');
    seen.add(normalized.id);
    validRecords.push(normalized);
  }

  return {
    valid: true,
    version,
    updatedAt: Number.isFinite(Number(parsed.updatedAt)) ? Number(parsed.updatedAt) : Date.now(),
    records: sortRecordsDesc(validRecords),
    droppedCount
  };
}

export function softDeleteRecord(records, recordId, nowMs) {
  const t = Number.isFinite(nowMs) ? nowMs : Date.now();
  let target = null;
  const next = (Array.isArray(records) ? records : []).map((r) => {
    if (r.id === recordId) {
      target = { ...r, deletedAt: t, updatedAt: t };
      return target;
    }
    return r;
  });
  return { records: next, deleted: target };
}

export function restoreSoftDeletedRecord(records, recordId, nowMs) {
  const t = Number.isFinite(nowMs) ? nowMs : Date.now();
  return (Array.isArray(records) ? records : []).map((r) => (
    r.id === recordId ? { ...r, deletedAt: null, updatedAt: t } : r
  ));
}

export function mergeRecordsById(existing, incoming) {
  const map = new Map();
  const exList = Array.isArray(existing) ? existing : [];
  const inList = Array.isArray(incoming) ? incoming : [];

  for (let i = 0; i < exList.length; i += 1) {
    const rec = normalizeRecord(exList[i]);
    if (rec) map.set(rec.id, rec);
  }

  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (let i = 0; i < inList.length; i += 1) {
    const rec = normalizeRecord(inList[i]);
    if (!rec) {
      skipped += 1;
      continue;
    }
    const prev = map.get(rec.id);
    if (!prev) {
      map.set(rec.id, rec);
      if (!rec.deletedAt) added += 1;
    } else if (rec.updatedAt > prev.updatedAt) {
      map.set(rec.id, rec);
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  return {
    records: sortRecordsDesc(Array.from(map.values())),
    added,
    updated,
    skipped
  };
}

export function mergeGrowthItems(existing, incoming) {
  const map = new Map();
  const all = (Array.isArray(existing) ? existing : []).concat(Array.isArray(incoming) ? incoming : []);
  for (let i = 0; i < all.length; i += 1) {
    const it = normalizeGrowthItem(all[i]);
    if (!it) continue;
    const prev = map.get(it.id);
    if (!prev || it.updatedAt > prev.updatedAt) {
      map.set(it.id, it);
    }
  }
  return Array.from(map.values());
}

export function pruneRecordsForArchive(allRecords, cutoffMs) {
  const list = Array.isArray(allRecords) ? allRecords : [];
  const cut = Number.isFinite(Number(cutoffMs)) ? Number(cutoffMs) : 0;
  const kept = [];
  let removedOldCount = 0;
  let removedDeletedCount = 0;

  for (let i = 0; i < list.length; i += 1) {
    const r = list[i];
    if (!r) continue;
    if (r.deletedAt) {
      removedDeletedCount += 1;
      continue;
    }
    const refTs = Number(r.endTime || r.timestamp) || 0;
    if (cut > 0 && refTs < cut) {
      removedOldCount += 1;
      continue;
    }
    kept.push(r);
  }

  return {
    kept: sortRecordsDesc(kept),
    removedOldCount,
    removedDeletedCount,
    totalRemoved: removedOldCount + removedDeletedCount
  };
}

export function applyRemotePurgeMeta(allRecords, purgeMeta) {
  if (!purgeMeta || typeof purgeMeta !== 'object') return Array.isArray(allRecords) ? allRecords : [];
  const purgedAt = Number(purgeMeta.purgedAt) || 0;
  const cutoffMs = Number(purgeMeta.cutoffMs) || 0;
  if (purgedAt <= 0) return Array.isArray(allRecords) ? allRecords : [];

  return (Array.isArray(allRecords) ? allRecords : []).filter((r) => {
    if (!r) return false;
    const upd = Number(r.updatedAt) || 0;
    if (r.deletedAt && upd <= purgedAt) return false;
    const refTs = Number(r.endTime || r.timestamp) || 0;
    if (!r.deletedAt && cutoffMs > 0 && refTs < cutoffMs && upd <= purgedAt) return false;
    return true;
  });
}

/* ==========================================================================
   Timers, Custom Types & Handover Note Engines
   ========================================================================== */

export function createIdleTimer(updatedAt) {
  return { status: 'idle', startTime: null, endTime: null, updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0 };
}

export function sanitizeTimerState(raw) {
  if (!raw || typeof raw !== 'object') return createIdleTimer(0);
  const startTime = Number(raw.startTime);
  const endTime = Number(raw.endTime);
  const updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0;

  if (raw.status === 'running' && Number.isFinite(startTime) && startTime > 0) {
    return { status: 'running', startTime, endTime: null, updatedAt: updatedAt || startTime };
  }
  if (raw.status === 'stopped' && Number.isFinite(startTime) && startTime > 0 && Number.isFinite(endTime) && endTime >= startTime) {
    return { status: 'stopped', startTime, endTime, updatedAt: updatedAt || endTime };
  }
  return createIdleTimer(updatedAt);
}

export function createDefaultTimers() {
  return { feed: createIdleTimer(0), sleep: createIdleTimer(0) };
}

export function sanitizeTimersBundle(raw) {
  if (!raw || typeof raw !== 'object') return createDefaultTimers();
  return {
    feed: sanitizeTimerState(raw.feed),
    sleep: sanitizeTimerState(raw.sleep)
  };
}

export function startTimer(nowMs) {
  const t = Number.isFinite(nowMs) ? nowMs : Date.now();
  return { status: 'running', startTime: t, endTime: null, updatedAt: t };
}

export function stopTimer(state, nowMs) {
  const clean = sanitizeTimerState(state);
  if (clean.status !== 'running') return clean;
  const t = Number.isFinite(nowMs) ? nowMs : Date.now();
  const safeEnd = Math.max(clean.startTime, t);
  return { status: 'stopped', startTime: clean.startTime, endTime: safeEnd, updatedAt: safeEnd };
}

export function resetTimer(nowMs) {
  const t = Number.isFinite(nowMs) ? nowMs : Date.now();
  return createIdleTimer(t);
}

export function getTimerElapsedMs(state, nowMs) {
  const clean = sanitizeTimerState(state);
  if (clean.status === 'idle') return 0;
  if (clean.status === 'running') {
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    return Math.max(0, t - clean.startTime);
  }
  return Math.max(0, clean.endTime - clean.startTime);
}

export function canStartTimer(timers, targetKind) {
  const bundle = sanitizeTimersBundle(timers);
  if (targetKind === 'feed' && bundle.sleep.status === 'running') {
    return {
      allowed: false,
      conflictKind: 'sleep',
      message: 'BB 目前瞓緊覺（' + formatTimeHM(bundle.sleep.startTime) + ' 開始），請先按「起身結束」先開始餵奶計時'
    };
  }
  if (targetKind === 'sleep' && bundle.feed.status === 'running') {
    return {
      allowed: false,
      conflictKind: 'feed',
      message: '目前正進行餵奶計時（' + formatTimeHM(bundle.feed.startTime) + ' 開始），請先完成餵奶先開始瞓覺'
    };
  }
  return { allowed: true, conflictKind: null, message: '' };
}

export function resolveDualRunningTimers(bundle, nowMs) {
  const clean = sanitizeTimersBundle(bundle);
  if (clean.feed.status === 'running' && clean.sleep.status === 'running') {
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    if (clean.feed.startTime <= clean.sleep.startTime) {
      return {
        feed: clean.feed,
        sleep: createIdleTimer(Math.max(t, clean.sleep.updatedAt + 1)),
        conflictResolved: true,
        conflictMessage: '偵測到同時餵奶及瞓覺衝突：已保留較早開始嘅餵奶計時，自動取消瞓覺計時'
      };
    }
    return {
      feed: createIdleTimer(Math.max(t, clean.feed.updatedAt + 1)),
      sleep: clean.sleep,
      conflictResolved: true,
      conflictMessage: '偵測到同時餵奶及瞓覺衝突：已保留較早開始嘅瞓覺計時，自動取消餵奶計時'
    };
  }
  return {
    feed: clean.feed,
    sleep: clean.sleep,
    conflictResolved: false,
    conflictMessage: ''
  };
}

export function mergeTimers(localTimers, remoteTimers) {
  const loc = sanitizeTimersBundle(localTimers);
  const rem = sanitizeTimersBundle(remoteTimers);
  const merged = {
    feed: rem.feed.updatedAt > loc.feed.updatedAt ? rem.feed : loc.feed,
    sleep: rem.sleep.updatedAt > loc.sleep.updatedAt ? rem.sleep : loc.sleep
  };
  return resolveDualRunningTimers(merged, Date.now());
}

export function normalizeCustomType(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const label = sanitizeText(raw.label, 16);
  if (!label) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 40) : 'custom_' + generateId('c').slice(0, 8);
  return {
    id,
    label,
    emoji: sanitizeText(raw.emoji || '⭐', 4) || '⭐',
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
    deletedAt: raw.deletedAt != null && Number.isFinite(Number(raw.deletedAt)) ? Number(raw.deletedAt) : null
  };
}

export function mergeCustomTypes(localList, remoteList) {
  const map = new Map();
  const all = (Array.isArray(localList) ? localList : []).concat(Array.isArray(remoteList) ? remoteList : []);
  for (let i = 0; i < all.length; i += 1) {
    const item = normalizeCustomType(all[i]);
    if (!item) continue;
    const prev = map.get(item.id);
    if (!prev || item.updatedAt > prev.updatedAt) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export function createEmptyHandover(updatedAt) {
  return {
    text: '',
    author: '',
    done: false,
    updatedAt: Number.isFinite(Number(updatedAt)) ? Number(updatedAt) : 0
  };
}

export function normalizeHandover(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyHandover(0);
  return {
    text: sanitizeText(raw.text || '', MAX_NOTE_LEN),
    author: sanitizeText(raw.author || '', 24),
    done: Boolean(raw.done),
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0
  };
}

export function mergeHandover(localH, remoteH) {
  const loc = normalizeHandover(localH);
  const rem = normalizeHandover(remoteH);
  return rem.updatedAt > loc.updatedAt ? rem : loc;
}

/* ==========================================================================
   Filtering, History Grouping, Dashboard, Charts, Share & Invite Code
   ========================================================================== */

export function filterRecords(allRecords, options = {}) {
  const active = getActiveRecords(allRecords);
  const category = options.category || 'all';
  const range = options.range || 'today';
  const selectedDateKey = options.selectedDateKey || '';
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const todayKey = toLocalDateKey(nowMs);

  return active.filter((r) => {
    if (category !== 'all' && r.category !== category) return false;
    const recDay = toLocalDateKey(r.timestamp);
    const startDay = r.category === 'sleep' && r.startTime ? toLocalDateKey(r.startTime) : recDay;

    if (range === 'all') return true;
    if (range === 'today') return recDay === todayKey || startDay === todayKey;
    if (range === 'yesterday') {
      const yKey = shiftDateKey(todayKey, -1);
      return recDay === yKey || startDay === yKey;
    }
    if (range === '3d') {
      const min3 = shiftDateKey(todayKey, -2);
      return (recDay >= min3 && recDay <= todayKey) || (startDay >= min3 && startDay <= todayKey);
    }
    if (range === '7d') {
      const min7 = shiftDateKey(todayKey, -6);
      return (recDay >= min7 && recDay <= todayKey) || (startDay >= min7 && startDay <= todayKey);
    }
    if (range === 'date' || range === 'selected') {
      const target = parseLocalDateKey(selectedDateKey) ? selectedDateKey : todayKey;
      return recDay === target || startDay === target;
    }
    return true;
  });
}

export function getDiaperPhotosForDate(allRecords, dateKey) {
  const active = getActiveRecords(allRecords);
  const target = parseLocalDateKey(dateKey) ? dateKey : toLocalDateKey(Date.now());
  return sortRecordsAsc(active.filter((r) => (
    r.category === 'diaper' && Boolean(r.photoId) && toLocalDateKey(r.timestamp) === target
  )));
}

export function groupHistoryByDay(filteredRecords) {
  const map = new Map();
  const list = Array.isArray(filteredRecords) ? filteredRecords : [];

  for (let i = 0; i < list.length; i += 1) {
    const r = list[i];
    const dayKey = toLocalDateKey(r.timestamp);
    if (!map.has(dayKey)) map.set(dayKey, []);
    map.get(dayKey).push(r);
  }

  const sortedDayKeys = Array.from(map.keys()).sort((a, b) => (a < b ? 1 : (a > b ? -1 : 0)));

  return sortedDayKeys.map((dayKey) => ({
    dateKey: dayKey,
    records: sortRecordsAsc(map.get(dayKey))
  }));
}

export function computeDashboardSummary(allRecords, timers, nowMs) {
  const active = sortRecordsDesc(getActiveRecords(allRecords));
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const todayKey = toLocalDateKey(now);

  let todayMl = 0;
  let todayFeedCount = 0;
  let todayWet = 0;
  let todayDirty = 0;
  let latestFeed = null;
  let latestBreast = null;
  let latestSleep = null;
  let latestWeight = null;
  let latestHeight = null;

  for (let i = 0; i < active.length; i += 1) {
    const r = active[i];
    const key = toLocalDateKey(r.timestamp);

    if (r.category === 'feed') {
      if (!latestFeed) latestFeed = r;
      if (!latestBreast && (r.feedMode === 'breast' || r.milkType === 'direct')) latestBreast = r;
      if (key === todayKey) {
        todayFeedCount += 1;
        todayMl += r.amountMl || 0;
      }
    } else if (r.category === 'sleep') {
      if (!latestSleep) latestSleep = r;
    } else if (r.category === 'diaper' && key === todayKey) {
      if (r.diaperType === 'wet' || r.diaperType === 'both') todayWet += 1;
      if (r.diaperType === 'dirty' || r.diaperType === 'both') todayDirty += 1;
    } else if (r.category === 'health') {
      if (!latestWeight && r.weightKg != null) latestWeight = r;
      if (!latestHeight && r.heightCm != null) latestHeight = r;
    }
  }

  let sleepStateLabel = '--';
  const sleepTimer = timers && timers.sleep ? sanitizeTimerState(timers.sleep) : createIdleTimer(0);
  if (sleepTimer.status === 'running') {
    const mins = Math.floor(getTimerElapsedMs(sleepTimer, now) / 60000);
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    sleepStateLabel = '瞓緊 ' + (h > 0 ? h + 'h' + m + 'm' : m + 'm');
  } else if (latestSleep) {
    const awakeMin = Math.max(0, Math.floor((now - latestSleep.timestamp) / 60000));
    const h = Math.floor(awakeMin / 60);
    const m = awakeMin % 60;
    sleepStateLabel = awakeMin < 1 ? '剛起身' : '清醒 ' + (h > 0 ? h + 'h' + m + 'm' : m + 'm');
  } else {
    sleepStateLabel = '清醒中';
  }

  return {
    todayKey,
    sinceFeedLabel: latestFeed ? formatSinceLabel(latestFeed.timestamp, now) : '--',
    sleepStateLabel,
    todayMl,
    todayFeedCount,
    todayWet,
    todayDirty,
    latestBreast,
    latestRecord: active.length > 0 ? active[0] : null,
    latestWeight,
    latestHeight
  };
}

export function computeChartSeries(allRecords, daysCount, nowMs) {
  const days = Math.max(1, Math.min(60, Number(daysCount) || 7));
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const todayKey = toLocalDateKey(now);
  const active = getActiveRecords(allRecords);

  const dateKeys = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    dateKeys.push(shiftDateKey(todayKey, -i));
  }

  const milkByDay = [];
  const sleepByDay = [];
  let totalMilk = 0;
  let milkDaysActive = 0;
  let totalSleepHrs = 0;
  let sleepDaysActive = 0;
  let totalWet = 0;
  let totalDirty = 0;
  let diaperDaysActive = 0;

  for (let i = 0; i < dateKeys.length; i += 1) {
    const dk = dateKeys[i];
    const tl = getTimelineDataForDate(active, dk);
    const s = tl.summary;

    milkByDay.push({ dateKey: dk, label: dk.slice(5), value: s.totalMilkMl });
    if (s.totalMilkMl > 0) {
      totalMilk += s.totalMilkMl;
      milkDaysActive += 1;
    }

    const nightH = Math.round((s.nightSleepSec / 3600) * 10) / 10;
    const dayH = Math.round((s.daySleepSec / 3600) * 10) / 10;
    const totH = Math.round((s.totalSleepSec / 3600) * 10) / 10;
    sleepByDay.push({ dateKey: dk, label: dk.slice(5), nightH, dayH, totalH: totH });
    if (totH > 0) {
      totalSleepHrs += totH;
      sleepDaysActive += 1;
    }

    if (s.wetCount > 0 || s.dirtyCount > 0) {
      totalWet += s.wetCount;
      totalDirty += s.dirtyCount;
      diaperDaysActive += 1;
    }
  }

  const minDateKey = dateKeys[0];
  const tempPoints = active
    .filter((r) => r.category === 'health' && r.tempC != null && toLocalDateKey(r.timestamp) >= minDateKey)
    .sort((a, b) => a.timestamp - b.timestamp)
    .map((r) => ({ dateKey: toLocalDateKey(r.timestamp), label: toLocalDateKey(r.timestamp).slice(5), value: r.tempC }));

  function extractGrowth(metricKey) {
    return active
      .filter((r) => r.category === 'health' && r[metricKey] != null)
      .sort((a, b) => a.timestamp - b.timestamp)
      .slice(-12)
      .map((r) => ({ dateKey: toLocalDateKey(r.timestamp), label: toLocalDateKey(r.timestamp).slice(5), value: r[metricKey] }));
  }

  return {
    days,
    milkByDay,
    avgMilkMl: milkDaysActive > 0 ? Math.round(totalMilk / milkDaysActive) : 0,
    sleepByDay,
    avgSleepHrs: sleepDaysActive > 0 ? Math.round((totalSleepHrs / sleepDaysActive) * 10) / 10 : 0,
    tempPoints,
    growth: {
      weightKg: extractGrowth('weightKg'),
      heightCm: extractGrowth('heightCm'),
      headCm: extractGrowth('headCm')
    },
    diaperStats: {
      daysWithData: diaperDaysActive,
      avgWet: diaperDaysActive > 0 ? Math.round((totalWet / diaperDaysActive) * 10) / 10 : 0,
      avgDirty: diaperDaysActive > 0 ? Math.round((totalDirty / diaperDaysActive) * 10) / 10 : 0
    }
  };
}

export function createSubmitGuard(lockMs) {
  const duration = Number.isFinite(lockMs) ? lockMs : SUBMIT_LOCK_MS;
  let lockedUntil = 0;
  let inFlight = false;
  return {
    tryAcquire(nowMs) {
      const now = Number.isFinite(nowMs) ? nowMs : Date.now();
      if (inFlight || now < lockedUntil) return false;
      inFlight = true;
      lockedUntil = now + duration;
      return true;
    },
    releaseInFlight() { inFlight = false; },
    isLocked(nowMs) {
      const now = Number.isFinite(nowMs) ? nowMs : Date.now();
      return inFlight || now < lockedUntil;
    }
  };
}

export function buildShareText(allRecords, rangeLabel) {
  const active = getActiveRecords(allRecords);
  if (active.length === 0) {
    return '🍼 BB成長記錄表（' + rangeLabel + '）\n暫無記錄。';
  }
  const groups = groupHistoryByDay(active);
  const lines = ['🍼 BB成長記錄表（' + rangeLabel + '）', '————————————'];

  for (let g = 0; g < groups.length; g += 1) {
    const grp = groups[g];
    lines.push('📅 ' + grp.dateKey);
    for (let i = 0; i < grp.records.length; i += 1) {
      const r = grp.records[i];
      const tStr = (r.startTime && r.endTime)
        ? formatTimeHM(r.startTime) + '–' + formatTimeHM(r.endTime)
        : formatTimeHM(r.timestamp);
      const noteStr = r.note ? '｜' + r.note : '';
      lines.push('• ' + tStr + '  ' + formatRecordShortSummary(r) + noteStr);
    }
  }
  return lines.join('\n');
}

function csvEscape(val) {
  let s = String(val == null ? '' : val);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function buildCsv(allRecords) {
  const active = sortRecordsAsc(getActiveRecords(allRecords));
  const header = ['記錄ID', '類別', '日期', '開始時間', '完成時間', '時長(秒)', '內容摘要', '奶量(ml)', '體溫(°C)', '體重(kg)', '身高(cm)', '頭圍(cm)', '備註'];
  const rows = [header.map(csvEscape).join(',')];

  for (let i = 0; i < active.length; i += 1) {
    const r = active[i];
    rows.push([
      r.id,
      CATEGORIES[r.category] || r.category,
      toLocalDateKey(r.timestamp),
      r.startTime ? formatTimeHM(r.startTime) : '',
      formatTimeHM(r.endTime || r.timestamp),
      r.durationSec || '',
      formatRecordShortSummary(r),
      r.amountMl != null ? r.amountMl : '',
      r.tempC != null ? r.tempC : '',
      r.weightKg != null ? r.weightKg : '',
      r.heightCm != null ? r.heightCm : '',
      r.headCm != null ? r.headCm : '',
      r.note || ''
    ].map(csvEscape).join(','));
  }

  return '\uFEFF' + rows.join('\r\n');
}

function base64EncodeUtf8(str) {
  if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }
  return str;
}

function base64DecodeUtf8(b64) {
  if (typeof atob === 'function' && typeof TextDecoder !== 'undefined') {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return b64;
}

export function encodeFamilyInvite(url, secret) {
  const cleanUrl = String(url || '').trim();
  const cleanSecret = String(secret || '').trim();
  if (!cleanUrl || !cleanSecret) return '';
  return 'BBSYNC1:' + base64EncodeUtf8(JSON.stringify({ url: cleanUrl, secret: cleanSecret }));
}

export function decodeFamilyInvite(code) {
  const trimmed = String(code || '').trim();
  if (trimmed.indexOf('BBSYNC1:') !== 0) {
    return { valid: false, url: '', secret: '', error: '邀請碼必須以 BBSYNC1: 開頭' };
  }
  try {
    const parsed = JSON.parse(base64DecodeUtf8(trimmed.slice(8).trim()));
    if (!parsed || typeof parsed.url !== 'string' || !/^https:\/\/script\.google\.com\//.test(parsed.url.trim()) || !parsed.secret) {
      return { valid: false, url: '', secret: '', error: '邀請碼內嘅 Google 同步網址或密碼無效' };
    }
    return { valid: true, url: parsed.url.trim(), secret: String(parsed.secret), error: '' };
  } catch (_) {
    return { valid: false, url: '', secret: '', error: '無法解讀家庭邀請碼，請確認有冇複製漏字' };
  }
}