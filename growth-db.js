/* ==========================================================================
   BB成長記錄表 — growth-db.js（獨立成長檔案模組・IndexedDB 資料大腦）
   完全獨立於日常 localStorage，使用 IndexedDB (baby-tracker-growth.v1) 儲存：
   1. 香港兒童免疫接種計劃（含 48 小時針後體溫提示）
   2. 衞生署 0–3 歲兒童發展里程碑
   3. 加固試食與食物敏感追蹤
   ========================================================================== */
(function (global) {
  'use strict';

  const DB_NAME = 'baby-tracker-growth.v1';
  const DB_VERSION = 1;
  const STORE_ITEMS = 'items';
  const SYNC_CFG_KEY = 'baby-tracker.sync.v2';
  const THEME_KEY = 'baby-tracker.theme.v2';

  const HK_VACCINE_SCHEDULE = Object.freeze([
    { id: 'vax_bcg', stage: '初生', title: '卡介苗 (BCG)', program: '政府免費' },
    { id: 'vax_hepb_1', stage: '初生', title: '乙型肝炎疫苗 (第 1 劑)', program: '政府免費' },
    { id: 'vax_hepb_2', stage: '1 個月', title: '乙型肝炎疫苗 (第 2 劑)', program: '政府免費' },
    { id: 'vax_dtap_1', stage: '2 個月', title: '五合一混合疫苗 (第 1 劑)', program: '政府免費' },
    { id: 'vax_pcv_1', stage: '2 個月', title: '肺炎球菌疫苗 (第 1 劑)', program: '政府免費' },
    { id: 'vax_rota_1', stage: '2 個月', title: '輪狀病毒口服疫苗 (第 1 劑)', program: '自費選打' },
    { id: 'vax_dtap_2', stage: '4 個月', title: '五合一混合疫苗 (第 2 劑)', program: '政府免費' },
    { id: 'vax_pcv_2', stage: '4 個月', title: '肺炎球菌疫苗 (第 2 劑)', program: '政府免費' },
    { id: 'vax_rota_2', stage: '4 個月', title: '輪狀病毒口服疫苗 (第 2 劑)', program: '自費選打' },
    { id: 'vax_dtap_3', stage: '6 個月', title: '五合一混合疫苗 (第 3 劑)', program: '政府免費' },
    { id: 'vax_hepb_3', stage: '6 個月', title: '乙型肝炎疫苗 (第 3 劑)', program: '政府免費' },
    { id: 'vax_mmr_1', stage: '12 個月', title: '麻疹、流行性腮腺炎及德國麻疹 (MMR 第 1 劑)', program: '政府免費' },
    { id: 'vax_pcv_b', stage: '12 個月', title: '肺炎球菌疫苗 (加強劑)', program: '政府免費' },
    { id: 'vax_var_1', stage: '12 個月', title: '水痘疫苗 (第 1 劑)', program: '政府免費' },
    { id: 'vax_dtap_b', stage: '18 個月', title: '五合一混合疫苗 (加強劑)', program: '政府免費' },
    { id: 'vax_mmrv_2', stage: '18 個月', title: '麻疹、腮腺炎、德國麻疹及水痘 (MMRV 第 2 劑)', program: '政府免費' }
  ]);

  const HK_MILESTONES = Object.freeze([
    { id: 'ms_02_smile', stage: '0–2 個月', area: '社交', title: '對人望住笑（社交性微笑）' },
    { id: 'ms_02_track', stage: '0–2 個月', area: '視覺', title: '眼神追隨移動物件或人臉' },
    { id: 'ms_02_head', stage: '0–2 個月', area: '大肌肉', title: '俯臥 (Tummy Time) 時短暫抬頭' },
    { id: 'ms_04_steady', stage: '3–4 個月', area: '大肌肉', title: '抱起時頸部穩固唔會左搖右擺' },
    { id: 'ms_04_grasp', stage: '3–4 個月', area: '小肌肉', title: '主動伸手拍打或抓握搖鈴玩具' },
    { id: 'ms_04_coo', stage: '3–4 個月', area: '語言', title: '發出「咕咕」聲同大人互動' },
    { id: 'ms_06_roll', stage: '5–6 個月', area: '大肌肉', title: '自己由仰臥翻身去俯臥（轉身）' },
    { id: 'ms_06_hand', stage: '5–6 個月', area: '小肌肉', title: '雙手互傳玩具、放入口探索' },
    { id: 'ms_06_sound', stage: '5–6 個月', area: '聽覺', title: '聽到叫名或聲音會轉頭搵聲源' },
    { id: 'ms_09_sit', stage: '7–9 個月', area: '大肌肉', title: '唔使扶可以自己坐穩' },
    { id: 'ms_09_crawl', stage: '7–9 個月', area: '大肌肉', title: '開始匍匐前進或四肢爬行' },
    { id: 'ms_09_babble', stage: '7–9 個月', area: '語言', title: '發出「ba-ba」「ma-ma」連串音節' },
    { id: 'ms_12_stand', stage: '10–12 個月', area: '大肌肉', title: '扶住傢俬企起身或沿邊行步' },
    { id: 'ms_12_pincer', stage: '10–12 個月', area: '小肌肉', title: '用手指公同食指執起細粒食物' },
    { id: 'ms_12_wave', stage: '10–12 個月', area: '社交', title: '識揮手講拜拜、拍手或聽明「唔好」' },
    { id: 'ms_18_walk', stage: '13–18 個月', area: '大肌肉', title: '自己放手行得穩' },
    { id: 'ms_18_words', stage: '13–18 個月', area: '語言', title: '有意識叫爸爸媽媽及講出數個單字' },
    { id: 'ms_24_phrase', stage: '19–24 個月', area: '語言', title: '開始講兩個字組合詞語（例：飲水水）' },
    { id: 'ms_24_spoon', stage: '19–24 個月', area: '自理', title: '嘗試自己用匙羹食飯、雙腳跳' },
    { id: 'ms_36_sentence', stage: '2–3 歲', area: '語言', title: '講簡單句子溝通、識問「點解」' }
  ]);

  const SOLID_CATEGORIES = Object.freeze({
    grain: '穀物／澱粉',
    veg: '蔬菜',
    fruit: '水果',
    protein: '肉魚蛋豆',
    allergen: '高敏測試'
  });

  const SOLID_REACTIONS = Object.freeze({
    safe: '✅ 正常／安全',
    love: '😍 好鍾意食',
    meh: '😐 唔太鍾意',
    allergy: '🚨 疑似敏感／出疹'
  });

  const SOLID_PRESETS = Object.freeze([
    { name: '白米糊', cat: 'grain' },
    { name: '南瓜蓉', cat: 'veg' },
    { name: '紅蘿蔔蓉', cat: 'veg' },
    { name: '番薯蓉', cat: 'grain' },
    { name: '蘋果蓉', cat: 'fruit' },
    { name: '香蕉蓉', cat: 'fruit' },
    { name: '蛋黃', cat: 'allergen' },
    { name: '蛋白', cat: 'allergen' },
    { name: '三文魚', cat: 'protein' },
    { name: '豆腐', cat: 'protein' },
    { name: '牛肉', cat: 'protein' },
    { name: '蝦', cat: 'allergen' }
  ]);

  function sanitizeText(raw, maxLen) {
    if (raw == null) return '';
    return String(raw).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen || 120);
  }

  function generateId(prefix) {
    const p = prefix || 'gr';
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return p + '_' + crypto.randomUUID().slice(0, 12);
    }
    return p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function toLocalDateKey(input) {
    const d = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(d.getTime())) return '';
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function normalizeGrowthItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const kind = raw.kind === 'vaccine' || raw.kind === 'milestone' || raw.kind === 'solid' ? raw.kind : null;
    if (!kind) return null;

    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : generateId(kind);
    const now = Date.now();
    const updatedAt = Number.isFinite(Number(raw.updatedAt)) && Number(raw.updatedAt) > 0 ? Number(raw.updatedAt) : now;
    const deletedAt = raw.deletedAt != null && Number.isFinite(Number(raw.deletedAt)) && Number(raw.deletedAt) > 0 ? Number(raw.deletedAt) : null;
    const date = typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : '';

    const base = {
      id: id,
      kind: kind,
      date: date,
      title: sanitizeText(raw.title || raw.foodName || '', 80),
      stage: sanitizeText(raw.stage || '', 24),
      note: sanitizeText(raw.note || '', 200),
      updatedAt: updatedAt,
      deletedAt: deletedAt
    };

    if (kind === 'vaccine') {
      base.status = raw.status === 'done' ? 'done' : 'pending';
      base.clinic = sanitizeText(raw.clinic || '', 40);
      base.program = sanitizeText(raw.program || '自訂疫苗', 20);
      base.reactionNote = sanitizeText(raw.reactionNote || '', 120);
      base.vaccinatedAt = Number.isFinite(Number(raw.vaccinatedAt)) && Number(raw.vaccinatedAt) > 0
        ? Number(raw.vaccinatedAt)
        : (base.status === 'done' && date ? new Date(date + 'T10:00:00').getTime() : 0);
      return base;
    }

    if (kind === 'milestone') {
      base.status = raw.status === 'done' ? 'done' : 'pending';
      base.area = sanitizeText(raw.area || '成長', 16);
      return base;
    }

    // kind === 'solid'
    base.foodName = sanitizeText(raw.foodName || raw.title || '', 40);
    base.title = base.foodName;
    if (!base.foodName) return null;
    base.foodCategory = Object.prototype.hasOwnProperty.call(SOLID_CATEGORIES, raw.foodCategory) ? raw.foodCategory : 'veg';
    base.trialDay = Math.min(10, Math.max(1, Number.parseInt(raw.trialDay, 10) || 1));
    base.reaction = Object.prototype.hasOwnProperty.call(SOLID_REACTIONS, raw.reaction) ? raw.reaction : 'safe';
    base.status = base.reaction;
    if (!base.date) base.date = toLocalDateKey(now);
    return base;
  }

  function mergeGrowthItems(localList, remoteList) {
    const map = new Map();
    const all = (Array.isArray(localList) ? localList : []).concat(Array.isArray(remoteList) ? remoteList : []);
    for (let i = 0; i < all.length; i += 1) {
      const it = normalizeGrowthItem(all[i]);
      if (!it) continue;
      const prev = map.get(it.id);
      if (!prev || it.updatedAt > prev.updatedAt) {
        map.set(it.id, it);
      }
    }
    return Array.from(map.values()).sort(function (a, b) { return b.updatedAt - a.updatedAt; });
  }

  function getRecentVaccinesWithin48h(items, nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const windowMs = 48 * 3600000;
    return (Array.isArray(items) ? items : []).filter(function (it) {
      if (!it || it.deletedAt || it.kind !== 'vaccine' || it.status !== 'done') return false;
      const ts = Number(it.vaccinatedAt) || (it.date ? new Date(it.date + 'T10:00:00').getTime() : 0);
      if (!ts) return false;
      const diff = now - ts;
      return diff >= -6 * 3600000 && diff <= windowMs;
    });
  }

  function createGrowthStorage() {
    let dbPromise = null;
    const memMap = new Map();

    function openDb() {
      if (dbPromise) return dbPromise;
      if (typeof indexedDB === 'undefined') {
        dbPromise = Promise.resolve(null);
        return dbPromise;
      }
      dbPromise = new Promise(function (resolve) {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = function (e) {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_ITEMS)) {
              db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
            }
          };
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { resolve(null); };
        } catch (_) {
          resolve(null);
        }
      });
      return dbPromise;
    }

    async function loadAll() {
      const db = await openDb();
      if (!db) {
        return Array.from(memMap.values()).map(normalizeGrowthItem).filter(Boolean);
      }
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(STORE_ITEMS, 'readonly');
          const req = tx.objectStore(STORE_ITEMS).getAll();
          req.onsuccess = function () {
            const list = Array.isArray(req.result) ? req.result.map(normalizeGrowthItem).filter(Boolean) : [];
            list.forEach(function (it) { memMap.set(it.id, it); });
            resolve(list);
          };
          req.onerror = function () { resolve(Array.from(memMap.values())); };
        } catch (_) {
          resolve(Array.from(memMap.values()));
        }
      });
    }

    async function putItem(item) {
      const clean = normalizeGrowthItem(item);
      if (!clean) return null;
      memMap.set(clean.id, clean);
      const db = await openDb();
      if (!db) return clean;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(STORE_ITEMS, 'readwrite');
          tx.objectStore(STORE_ITEMS).put(clean);
          tx.oncomplete = function () { resolve(clean); };
          tx.onerror = function () { resolve(clean); };
        } catch (_) {
          resolve(clean);
        }
      });
    }

    async function putMany(items) {
      const cleanList = (Array.isArray(items) ? items : []).map(normalizeGrowthItem).filter(Boolean);
      cleanList.forEach(function (it) { memMap.set(it.id, it); });
      const db = await openDb();
      if (!db) return cleanList;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(STORE_ITEMS, 'readwrite');
          const store = tx.objectStore(STORE_ITEMS);
          cleanList.forEach(function (it) { store.put(it); });
          tx.oncomplete = function () { resolve(cleanList); };
          tx.onerror = function () { resolve(cleanList); };
        } catch (_) {
          resolve(cleanList);
        }
      });
    }

    function readSharedSyncConfig() {
      try {
        const raw = typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(SYNC_CFG_KEY) : null;
        if (!raw) return null;
        const p = JSON.parse(raw);
        if (p && typeof p.url === 'string' && /^https:\/\/script\.google\.com\//.test(p.url.trim()) && p.secret) {
          return { url: p.url.trim(), secret: String(p.secret), deviceName: p.deviceName || '' };
        }
      } catch (_) {}
      return null;
    }

    function readSharedTheme() {
      try {
        const t = typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(THEME_KEY) : null;
        return (t === 'dark' || t === 'light') ? t : null;
      } catch (_) {
        return null;
      }
    }

    return {
      loadAll: loadAll,
      putItem: putItem,
      putMany: putMany,
      readSharedSyncConfig: readSharedSyncConfig,
      readSharedTheme: readSharedTheme
    };
  }

  const BabyGrowthDB = {
    DB_NAME: DB_NAME,
    HK_VACCINE_SCHEDULE: HK_VACCINE_SCHEDULE,
    HK_MILESTONES: HK_MILESTONES,
    SOLID_CATEGORIES: SOLID_CATEGORIES,
    SOLID_REACTIONS: SOLID_REACTIONS,
    SOLID_PRESETS: SOLID_PRESETS,
    generateId: generateId,
    toLocalDateKey: toLocalDateKey,
    sanitizeText: sanitizeText,
    normalizeGrowthItem: normalizeGrowthItem,
    mergeGrowthItems: mergeGrowthItems,
    getRecentVaccinesWithin48h: getRecentVaccinesWithin48h,
    createGrowthStorage: createGrowthStorage
  };

  global.BabyGrowthDB = BabyGrowthDB;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BabyGrowthDB;
  }
})(typeof window !== 'undefined' ? window : globalThis);
