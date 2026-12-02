/* ==========================================================================
   BB成長記錄表 v1.0 — core/db.js（統一 IndexedDB 資料大腦）
   單一資料庫：baby-tracker-unified.v1
   Object Stores：records / growth / state / syncQueue / photoCache / archiveCache
   內置：v0.9 localStorage ＋ 舊 growth.v1 ＋ 舊 photos.v1 全自動無損遷移
   ========================================================================== */

import {
  UNIFIED_DB_NAME,
  PHOTO_CACHE_LIMIT,
  normalizeRecord,
  normalizeGrowthItem,
  normalizeCustomType,
  normalizeHandover,
  sanitizeTimersBundle,
  createDefaultTimers,
  createEmptyHandover,
  sortRecordsDesc,
  validateStoreEnvelope,
  mergeRecordsById,
  mergeGrowthItems
} from './utils.js';

const DB_VERSION = 1;
const STORES = {
  records: 'records',
  growth: 'growth',
  state: 'state',
  syncQueue: 'syncQueue',
  photoCache: 'photoCache',
  archiveCache: 'archiveCache'
};

const ARCHIVE_CACHE_MAX_MONTHS = 6;

// Legacy v0.9 keys for lossless migration
const V09_LS_KEYS = {
  records: 'baby-tracker.records.v2',
  backup: 'baby-tracker.backup.v2',
  timers: 'baby-tracker.timers.v2',
  customTypes: 'baby-tracker.custom-types.v2',
  handover: 'baby-tracker.handover.v2',
  theme: 'baby-tracker.theme.v2',
  sync: 'baby-tracker.sync.v2'
};

const LEGACY_MILK_KEYS = [
  'baby-milk.records.v1',
  'baby_milk_records_v2',
  'baby_milk_records_v1',
  'baby_milk_records',
  'babyMilkRecords',
  'babyMilkLog'
];

export function createUnifiedDB(customDbName) {
  const dbName = customDbName || UNIFIED_DB_NAME;
  let dbPromise = null;
  let idbAvailable = true;

  // In-memory fallback if IndexedDB is blocked in strict private mode
  const mem = {
    records: new Map(),
    growth: new Map(),
    state: new Map(),
    syncQueue: new Map(),
    photoCache: new Map(),
    archiveCache: new Map()
  };

  function openDb() {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') {
      idbAvailable = false;
      dbPromise = Promise.resolve(null);
      return dbPromise;
    }
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(dbName, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORES.records)) {
            const s = db.createObjectStore(STORES.records, { keyPath: 'id' });
            s.createIndex('timestamp', 'timestamp', { unique: false });
            s.createIndex('category', 'category', { unique: false });
            s.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.growth)) {
            const g = db.createObjectStore(STORES.growth, { keyPath: 'id' });
            g.createIndex('kind', 'kind', { unique: false });
            g.createIndex('updatedAt', 'updatedAt', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.state)) {
            db.createObjectStore(STORES.state, { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains(STORES.syncQueue)) {
            db.createObjectStore(STORES.syncQueue, { keyPath: 'qid' });
          }
          if (!db.objectStoreNames.contains(STORES.photoCache)) {
            const p = db.createObjectStore(STORES.photoCache, { keyPath: 'photoId' });
            p.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
            p.createIndex('pendingUpload', 'pendingUpload', { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.archiveCache)) {
            db.createObjectStore(STORES.archiveCache, { keyPath: 'month' });
          }
        };
        req.onsuccess = () => {
          idbAvailable = true;
          resolve(req.result);
        };
        req.onerror = () => {
          idbAvailable = false;
          resolve(null);
        };
      } catch (_) {
        idbAvailable = false;
        resolve(null);
      }
    });
    return dbPromise;
  }

  /* ---- Generic Low-Level Store Helpers ---- */

  async function storeGetAll(storeName) {
    const db = await openDb();
    if (!db) return Array.from(mem[storeName].values());
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve(Array.from(mem[storeName].values()));
      } catch (_) {
        resolve(Array.from(mem[storeName].values()));
      }
    });
  }

  async function storeGet(storeName, key) {
    const db = await openDb();
    if (!db) return mem[storeName].get(key) || null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readonly');
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(mem[storeName].get(key) || null);
      } catch (_) {
        resolve(mem[storeName].get(key) || null);
      }
    });
  }

  async function storePut(storeName, item, keyProp) {
    if (keyProp && item && item[keyProp] !== undefined) {
      mem[storeName].set(item[keyProp], item);
    }
    const db = await openDb();
    if (!db) return true;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).put(item);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function storeDelete(storeName, key) {
    mem[storeName].delete(key);
    const db = await openDb();
    if (!db) return true;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function storeReplaceAll(storeName, items, keyProp) {
    mem[storeName].clear();
    const list = Array.isArray(items) ? items : [];
    for (let i = 0; i < list.length; i += 1) {
      if (list[i] && list[i][keyProp] !== undefined) {
        mem[storeName].set(list[i][keyProp], list[i]);
      }
    }
    const db = await openDb();
    if (!db) return true;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, 'readwrite');
        const os = tx.objectStore(storeName);
        os.clear();
        for (let i = 0; i < list.length; i += 1) {
          if (list[i]) os.put(list[i]);
        }
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  /* ========================================================================
     1. Records API (Hot Daily Records)
     ======================================================================== */

  async function getAllRecords() {
    const raw = await storeGetAll(STORES.records);
    return sortRecordsDesc(raw.map(normalizeRecord).filter(Boolean));
  }

  async function putRecord(rawRecord) {
    const clean = normalizeRecord(rawRecord);
    if (!clean) return null;
    await storePut(STORES.records, clean, 'id');
    return clean;
  }

  async function replaceAllRecords(records) {
    const clean = sortRecordsDesc((Array.isArray(records) ? records : []).map(normalizeRecord).filter(Boolean));
    await storeReplaceAll(STORES.records, clean, 'id');
    return clean;
  }

  /* ========================================================================
     2. Growth API (Vaccines, Milestones, Solid Foods)
     ======================================================================== */

  async function getAllGrowth() {
    const raw = await storeGetAll(STORES.growth);
    return raw.map(normalizeGrowthItem).filter(Boolean);
  }

  async function putGrowthItem(rawItem) {
    const clean = normalizeGrowthItem(rawItem);
    if (!clean) return null;
    await storePut(STORES.growth, clean, 'id');
    return clean;
  }

  async function replaceAllGrowth(items) {
    const clean = (Array.isArray(items) ? items : []).map(normalizeGrowthItem).filter(Boolean);
    await storeReplaceAll(STORES.growth, clean, 'id');
    return clean;
  }

  /* ========================================================================
     3. State API (Timers, Handover, Custom Types, Theme, Sync Config)
     ======================================================================== */

  async function getStateValue(key, fallback) {
    const row = await storeGet(STORES.state, key);
    return row && row.value !== undefined ? row.value : fallback;
  }

  async function setStateValue(key, value) {
    return storePut(STORES.state, { key, value, updatedAt: Date.now() }, 'key');
  }

  async function getTimers() {
    const v = await getStateValue('timers', null);
    return v ? sanitizeTimersBundle(v) : createDefaultTimers();
  }

  async function saveTimers(bundle) {
    const clean = sanitizeTimersBundle(bundle);
    await setStateValue('timers', clean);
    return clean;
  }

  async function getCustomTypes() {
    const v = await getStateValue('customTypes', []);
    return Array.isArray(v) ? v.map(normalizeCustomType).filter(Boolean) : [];
  }

  async function saveCustomTypes(list) {
    const clean = (Array.isArray(list) ? list : []).map(normalizeCustomType).filter(Boolean);
    await setStateValue('customTypes', clean);
    return clean;
  }

  async function getHandover() {
    const v = await getStateValue('handover', null);
    return v ? normalizeHandover(v) : createEmptyHandover(0);
  }

  async function saveHandover(h) {
    const clean = normalizeHandover(h);
    await setStateValue('handover', clean);
    return clean;
  }

  async function getTheme() {
    const v = await getStateValue('theme', null);
    return v === 'light' || v === 'dark' ? v : null;
  }

  async function saveTheme(theme) {
    if (theme !== 'light' && theme !== 'dark') return false;
    return setStateValue('theme', theme);
  }

  async function getSyncConfig() {
    const p = await getStateValue('syncConfig', null);
    if (!p || typeof p !== 'object') {
      return { url: '', secret: '', deviceName: '', lastSyncAt: 0, lastPurgedAt: 0, lastBackupAt: 0, dirty: false, growthDirty: false };
    }
    return {
      url: typeof p.url === 'string' ? p.url.trim() : '',
      secret: typeof p.secret === 'string' ? p.secret : '',
      deviceName: typeof p.deviceName === 'string' ? p.deviceName.trim() : '',
      lastSyncAt: Number.isFinite(Number(p.lastSyncAt)) ? Number(p.lastSyncAt) : 0,
      lastPurgedAt: Number.isFinite(Number(p.lastPurgedAt)) ? Number(p.lastPurgedAt) : 0,
      lastBackupAt: Number.isFinite(Number(p.lastBackupAt)) ? Number(p.lastBackupAt) : 0,
      dirty: Boolean(p.dirty),
      growthDirty: Boolean(p.growthDirty)
    };
  }

  async function saveSyncConfig(cfg) {
    const safe = {
      url: typeof cfg.url === 'string' ? cfg.url.trim() : '',
      secret: typeof cfg.secret === 'string' ? cfg.secret : '',
      deviceName: typeof cfg.deviceName === 'string' ? cfg.deviceName.trim() : '',
      lastSyncAt: Number.isFinite(Number(cfg.lastSyncAt)) ? Number(cfg.lastSyncAt) : 0,
      lastPurgedAt: Number.isFinite(Number(cfg.lastPurgedAt)) ? Number(cfg.lastPurgedAt) : 0,
      lastBackupAt: Number.isFinite(Number(cfg.lastBackupAt)) ? Number(cfg.lastBackupAt) : 0,
      dirty: Boolean(cfg.dirty),
      growthDirty: Boolean(cfg.growthDirty)
    };
    await setStateValue('syncConfig', safe);
    return safe;
  }

  /* ========================================================================
     4. Sync Queue API (Offline Pending Markers)
     ======================================================================== */

  async function enqueueSyncJob(job) {
    if (!job || !job.qid) return false;
    return storePut(STORES.syncQueue, { ...job, queuedAt: Date.now() }, 'qid');
  }

  async function getSyncQueue() {
    return storeGetAll(STORES.syncQueue);
  }

  async function removeSyncJob(qid) {
    return storeDelete(STORES.syncQueue, qid);
  }

  /* ========================================================================
     5. Photo Cache API (Offline Pending Queue + 30-Photo LRU Eviction)
     ======================================================================== */

  async function trimPhotoCacheLRU(limit) {
    const cap = Number.isFinite(limit) ? limit : PHOTO_CACHE_LIMIT;
    const all = await storeGetAll(STORES.photoCache);
    // NEVER evict photos that are still pending upload to Google Drive!
    const uploadedOnly = all.filter((x) => x && !x.pendingUpload);
    if (uploadedOnly.length <= cap) return 0;

    uploadedOnly.sort((a, b) => (Number(a.lastAccessedAt || a.cachedAt || 0) - Number(b.lastAccessedAt || b.cachedAt || 0)));
    const excess = uploadedOnly.length - cap;
    let evicted = 0;
    for (let i = 0; i < excess; i += 1) {
      await storeDelete(STORES.photoCache, uploadedOnly[i].photoId);
      evicted += 1;
    }
    return evicted;
  }

  async function putPhoto(entry) {
    if (!entry || !entry.photoId) return false;
    const enriched = {
      ...entry,
      lastAccessedAt: Date.now()
    };
    await storePut(STORES.photoCache, enriched, 'photoId');
    if (!enriched.pendingUpload) {
      await trimPhotoCacheLRU(PHOTO_CACHE_LIMIT);
    }
    return true;
  }

  async function getPhoto(photoId) {
    if (!photoId) return null;
    const item = await storeGet(STORES.photoCache, photoId);
    if (item) {
      // Touch LRU access timestamp asynchronously
      storePut(STORES.photoCache, { ...item, lastAccessedAt: Date.now() }, 'photoId');
    }
    return item;
  }

  async function getPendingPhotoUploads() {
    const all = await storeGetAll(STORES.photoCache);
    return all.filter((x) => x && x.pendingUpload && x.dataUrl);
  }

  async function markPhotoUploaded(photoId, driveFileId) {
    const existing = await storeGet(STORES.photoCache, photoId);
    if (!existing) return false;
    const updated = {
      ...existing,
      pendingUpload: false,
      driveFileId: driveFileId || existing.driveFileId || '',
      uploadedAt: Date.now(),
      lastAccessedAt: Date.now()
    };
    await storePut(STORES.photoCache, updated, 'photoId');
    await trimPhotoCacheLRU(PHOTO_CACHE_LIMIT);
    return true;
  }

  async function clearUploadedPhotoCache() {
    const all = await storeGetAll(STORES.photoCache);
    let cleared = 0;
    for (let i = 0; i < all.length; i += 1) {
      const p = all[i];
      // Protect unsynced offline photos
      if (p && !p.pendingUpload) {
        await storeDelete(STORES.photoCache, p.photoId);
        cleared += 1;
      }
    }
    return cleared;
  }

  async function getPhotoCacheStats() {
    const all = await storeGetAll(STORES.photoCache);
    let uploadedCount = 0;
    let pendingCount = 0;
    let approxBytes = 0;
    for (let i = 0; i < all.length; i += 1) {
      const p = all[i];
      if (!p) continue;
      if (p.pendingUpload) pendingCount += 1;
      else uploadedCount += 1;
      if (typeof p.dataUrl === 'string') approxBytes += p.dataUrl.length;
    }
    return {
      totalCount: all.length,
      uploadedCount,
      pendingCount,
      limit: PHOTO_CACHE_LIMIT,
      approxMb: Math.round((approxBytes / (1024 * 1024)) * 100) / 100
    };
  }

  /* ========================================================================
     6. Archive Cache API (Temporary Cold Data Viewer Cache)
     ======================================================================== */

  async function getCachedArchive(month) {
    const row = await storeGet(STORES.archiveCache, month);
    return row || null;
  }

  async function putCachedArchive(month, records) {
    const clean = sortRecordsDesc((Array.isArray(records) ? records : []).map(normalizeRecord).filter(Boolean));
    await storePut(STORES.archiveCache, { month, records: clean, cachedAt: Date.now() }, 'month');

    // Keep archiveCache small
    const all = await storeGetAll(STORES.archiveCache);
    if (all.length > ARCHIVE_CACHE_MAX_MONTHS) {
      all.sort((a, b) => (Number(a.cachedAt) || 0) - (Number(b.cachedAt) || 0));
      for (let i = 0; i < all.length - ARCHIVE_CACHE_MAX_MONTHS; i += 1) {
        await storeDelete(STORES.archiveCache, all[i].month);
      }
    }
    return clean;
  }

  async function clearArchiveCache() {
    return storeReplaceAll(STORES.archiveCache, [], 'month');
  }

  /* ========================================================================
     7. Storage Diagnostics Report
     ======================================================================== */

  async function getStorageReport() {
    const records = await getAllRecords();
    const growth = await getAllGrowth();
    const photoStats = await getPhotoCacheStats();
    let activeRecords = 0;
    let softDeletedRecords = 0;
    for (let i = 0; i < records.length; i += 1) {
      if (records[i].deletedAt) softDeletedRecords += 1;
      else activeRecords += 1;
    }
    let textBytes = 0;
    try {
      textBytes = new Blob([JSON.stringify(records), JSON.stringify(growth)]).size;
    } catch (_) {
      textBytes = (records.length + growth.length) * 360;
    }
    return {
      idbAvailable,
      totalRecords: records.length,
      activeRecords,
      softDeletedRecords,
      growthCount: growth.filter((g) => !g.deletedAt).length,
      textKb: Math.max(1, Math.round(textBytes / 1024)),
      photoStats
    };
  }

  /* ========================================================================
     8. Lossless Automatic Migration from v0.9 (localStorage + Legacy IDBs)
     ======================================================================== */

  function safeLsGet(key) {
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }

  async function readLegacyIndexedDbAll(legacyName) {
    if (typeof indexedDB === 'undefined') return [];
    // If browser supports indexedDB.databases(), avoid creating empty phantom DBs
    if (typeof indexedDB.databases === 'function') {
      try {
        const dbs = await indexedDB.databases();
        if (!dbs.some((d) => d && d.name === legacyName)) return [];
      } catch (_) {}
    }

    return new Promise((resolve) => {
      try {
        let existed = true;
        const req = indexedDB.open(legacyName);
        req.onupgradeneeded = () => {
          // DB did not exist before; abort so we don't leave a blank DB behind
          existed = false;
          try { req.transaction.abort(); } catch (_) {}
        };
        req.onerror = () => resolve([]);
        req.onsuccess = () => {
          const legacyDb = req.result;
          if (!existed || !legacyDb.objectStoreNames || legacyDb.objectStoreNames.length === 0) {
            try { legacyDb.close(); } catch (_) {}
            resolve([]);
            return;
          }
          const storeNames = Array.from(legacyDb.objectStoreNames);
          const collected = [];
          let pending = storeNames.length;
          for (let i = 0; i < storeNames.length; i += 1) {
            try {
              const tx = legacyDb.transaction(storeNames[i], 'readonly');
              const gReq = tx.objectStore(storeNames[i]).getAll();
              gReq.onsuccess = () => {
                if (Array.isArray(gReq.result)) collected.push(...gReq.result);
                pending -= 1;
                if (pending === 0) {
                  try { legacyDb.close(); } catch (_) {}
                  resolve(collected);
                }
              };
              gReq.onerror = () => {
                pending -= 1;
                if (pending === 0) {
                  try { legacyDb.close(); } catch (_) {}
                  resolve(collected);
                }
              };
            } catch (_) {
              pending -= 1;
              if (pending === 0) {
                try { legacyDb.close(); } catch (_) {}
                resolve(collected);
              }
            }
          }
        };
      } catch (_) {
        resolve([]);
      }
    });
  }

  async function migrateFromV09IfNeeded() {
    const doneMeta = await getStateValue('migrationMeta', null);
    if (doneMeta && doneMeta.completed) {
      return { migrated: false, alreadyDone: true, meta: doneMeta };
    }

    let migratedRecords = 0;
    let migratedGrowth = 0;
    let migratedPhotos = 0;
    let migratedConfig = false;

    // 1. Migrate v0.9 localStorage records (primary -> backup -> legacy keys)
    let rawRecStr = safeLsGet(V09_LS_KEYS.records) || safeLsGet(V09_LS_KEYS.backup);
    if (!rawRecStr) {
      for (let i = 0; i < LEGACY_MILK_KEYS.length; i += 1) {
        const candidate = safeLsGet(LEGACY_MILK_KEYS[i]);
        if (candidate) { rawRecStr = candidate; break; }
      }
    }
    if (rawRecStr) {
      try {
        const parsed = JSON.parse(rawRecStr);
        const checked = validateStoreEnvelope(parsed);
        if (checked.valid && checked.records.length > 0) {
          const existing = await getAllRecords();
          const merged = mergeRecordsById(existing, checked.records);
          await replaceAllRecords(merged.records);
          migratedRecords = checked.records.length;
        }
      } catch (_) {}
    }

    // 2. Migrate timers, customTypes, handover, theme, syncConfig
    const rawTimers = safeLsGet(V09_LS_KEYS.timers);
    if (rawTimers) {
      try { await saveTimers(JSON.parse(rawTimers)); } catch (_) {}
    }
    const rawCustom = safeLsGet(V09_LS_KEYS.customTypes);
    if (rawCustom) {
      try { await saveCustomTypes(JSON.parse(rawCustom)); } catch (_) {}
    }
    const rawHandover = safeLsGet(V09_LS_KEYS.handover);
    if (rawHandover) {
      try { await saveHandover(JSON.parse(rawHandover)); } catch (_) {}
    }
    const rawTheme = safeLsGet(V09_LS_KEYS.theme);
    if (rawTheme === 'light' || rawTheme === 'dark') {
      await saveTheme(rawTheme);
    }
    const rawSync = safeLsGet(V09_LS_KEYS.sync);
    if (rawSync) {
      try {
        const parsedSync = JSON.parse(rawSync);
        if (parsedSync && parsedSync.url) {
          await saveSyncConfig(parsedSync);
          migratedConfig = true;
        }
      } catch (_) {}
    }

    // 3. Migrate v0.9 Growth IndexedDB (baby-tracker-growth.v1)
    const oldGrowth = await readLegacyIndexedDbAll('baby-tracker-growth.v1');
    if (oldGrowth.length > 0) {
      const existingG = await getAllGrowth();
      const mergedG = mergeGrowthItems(existingG, oldGrowth);
      await replaceAllGrowth(mergedG);
      migratedGrowth = oldGrowth.length;
    }

    // 4. Migrate v0.9 Photos IndexedDB (baby-tracker-photos.v1)
    const oldPhotos = await readLegacyIndexedDbAll('baby-tracker-photos.v1');
    if (oldPhotos.length > 0) {
      for (let i = 0; i < oldPhotos.length; i += 1) {
        const p = oldPhotos[i];
        if (p && p.photoId && p.dataUrl) {
          await putPhoto(p);
          migratedPhotos += 1;
        }
      }
    }

    const meta = {
      completed: true,
      migratedAt: Date.now(),
      fromVersion: 'v0.9',
      migratedRecords,
      migratedGrowth,
      migratedPhotos,
      migratedConfig
    };
    await setStateValue('migrationMeta', meta);

    return {
      migrated: migratedRecords > 0 || migratedGrowth > 0 || migratedPhotos > 0 || migratedConfig,
      alreadyDone: false,
      meta
    };
  }

  return {
    openDb,
    isIdbAvailable: () => idbAvailable,
    getAllRecords,
    putRecord,
    replaceAllRecords,
    getAllGrowth,
    putGrowthItem,
    replaceAllGrowth,
    getStateValue,
    setStateValue,
    getTimers,
    saveTimers,
    getCustomTypes,
    saveCustomTypes,
    getHandover,
    saveHandover,
    getTheme,
    saveTheme,
    getSyncConfig,
    saveSyncConfig,
    enqueueSyncJob,
    getSyncQueue,
    removeSyncJob,
    putPhoto,
    getPhoto,
    getPendingPhotoUploads,
    markPhotoUploaded,
    clearUploadedPhotoCache,
    getPhotoCacheStats,
    trimPhotoCacheLRU,
    getCachedArchive,
    putCachedArchive,
    clearArchiveCache,
    getStorageReport,
    migrateFromV09IfNeeded
  };
}