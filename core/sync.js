/* ==========================================================================
   BB成長記錄表 v1.0 — core/sync.js（Google Sheets 即時同步＋Drive 冷封存引擎）
   100% 沿用現有 /exec 網址與權限，零重新授權，離線先寫 IndexedDB、連網即補傳
   ========================================================================== */

import {
  mergeRecordsById,
  mergeGrowthItems,
  mergeTimers,
  mergeCustomTypes,
  mergeHandover,
  applyRemotePurgeMeta,
  pruneRecordsForArchive,
  createEmptyHandover
} from './utils.js';

export function createSyncEngine({ db, getState, onMerged, onStatusChange }) {
  let syncing = false;
  let intervalId = null;
  let debounceTimer = null;
  let lastError = '';
  let cachedConfig = { url: '', secret: '', deviceName: '', lastSyncAt: 0, lastPurgedAt: 0, lastBackupAt: 0, dirty: false, growthDirty: false };

  function isConfigured(cfg) {
    const c = cfg || cachedConfig;
    return Boolean(c && c.url && /^https:\/\/script\.google\.com\//.test(c.url) && c.secret);
  }

  function emitStatus(state, text) {
    if (typeof onStatusChange === 'function') {
      onStatusChange({ state, text, lastError });
    }
  }

  async function loadConfigFromDb() {
    cachedConfig = await db.getSyncConfig();
    return cachedConfig;
  }

  function refreshBadge() {
    if (!isConfigured(cachedConfig)) {
      emitStatus('offline', '單機離線');
      return;
    }
    if (syncing) {
      emitStatus('syncing', '同步中…');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      emitStatus('pending', (cachedConfig.dirty || cachedConfig.growthDirty) ? '離線待傳' : '離線');
      return;
    }
    if (lastError) {
      emitStatus('error', '同步異常');
      return;
    }
    if (cachedConfig.dirty || cachedConfig.growthDirty) {
      emitStatus('pending', '待補傳');
      return;
    }
    emitStatus('synced', '已同步');
  }

  async function postGas(payload) {
    const cfg = cachedConfig;
    if (!isConfigured(cfg)) {
      throw new Error('尚未設定 Google 同步網址或密碼');
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('目前處於離線狀態');
    }
    const resp = await fetch(cfg.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, secret: cfg.secret }),
      redirect: 'follow'
    });
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const data = await resp.json();
    if (!data || !data.ok) {
      throw new Error((data && data.error) || '伺服器回應格式無效');
    }
    return data;
  }

  async function markDirtyAndSchedule(opts = {}) {
    await loadConfigFromDb();
    if (!isConfigured(cachedConfig)) return;
    if (opts.growth) cachedConfig.growthDirty = true;
    else cachedConfig.dirty = true;
    await db.saveSyncConfig(cachedConfig);
    refreshBadge();

    if (debounceTimer) window.clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      syncNow({ silent: true });
    }, 900);
  }

  async function syncNow(opts = {}) {
    await loadConfigFromDb();
    if (!isConfigured(cachedConfig)) {
      refreshBadge();
      return { ok: false, reason: 'not_configured', error: '尚未設定 Google 同步網址或密碼' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      refreshBadge();
      return { ok: false, reason: 'offline', error: '目前處於離線狀態，資料已安全存於本機 IndexedDB，連網會自動補傳' };
    }
    if (syncing) {
      return { ok: false, reason: 'busy', error: '正在同步中…' };
    }

    syncing = true;
    lastError = '';
    refreshBadge();

    try {
      // 1. Upload pending diaper photos to Google Drive first
      const pendingPhotos = await db.getPendingPhotoUploads();
      for (let i = 0; i < pendingPhotos.length; i += 1) {
        const ph = pendingPhotos[i];
        if (!ph || !ph.dataUrl) continue;
        const b64 = ph.dataUrl.indexOf(',') > -1 ? ph.dataUrl.split(',')[1] : '';
        if (!b64) continue;
        try {
          const upRes = await postGas({
            action: 'uploadPhoto',
            photoId: ph.photoId,
            fileName: ph.fileName || (ph.photoId + '.jpg'),
            mimeType: 'image/jpeg',
            base64: b64
          });
          if (upRes && upRes.ok) {
            await db.markPhotoUploaded(ph.photoId, upRes.fileId || '');
          }
        } catch (_) {
          // Non-fatal: keep photo marked pendingUpload and retry next sync
        }
      }

      // 2. Sync hot daily records & shared state
      const snapshot = getState();
      const data = await postGas({
        deviceName: cachedConfig.deviceName || '未命名裝置',
        clientTime: Date.now(),
        records: snapshot.records,
        timers: snapshot.timers,
        customTypes: snapshot.customTypes,
        handover: snapshot.handover || createEmptyHandover(0)
      });

      const latestLocal = getState();
      let baseLocalRecords = latestLocal.records;
      const remotePurge = data && data.purgeMeta ? data.purgeMeta : null;
      if (remotePurge && Number(remotePurge.purgedAt) > (Number(cachedConfig.lastPurgedAt) || 0)) {
        baseLocalRecords = applyRemotePurgeMeta(baseLocalRecords, remotePurge);
        cachedConfig.lastPurgedAt = Number(remotePurge.purgedAt);
      }

      const mergedRecs = mergeRecordsById(baseLocalRecords, data.records || []);
      const mergedTimers = mergeTimers(latestLocal.timers, data.timers || {});
      const mergedCustom = mergeCustomTypes(latestLocal.customTypes, data.customTypes || []);
      const mergedHandover = mergeHandover(latestLocal.handover, data.handover || {});

      // 3. Sync Growth tab items
      let mergedGrowth = latestLocal.growth || [];
      try {
        const growthData = await postGas({
          action: 'syncGrowth',
          items: mergedGrowth
        });
        if (growthData && Array.isArray(growthData.items)) {
          mergedGrowth = mergeGrowthItems(mergedGrowth, growthData.items);
        }
      } catch (_) {
        // Growth sync failure should not block daily record sync
      }

      // Persist all merged data into Unified IndexedDB
      await db.replaceAllRecords(mergedRecs.records);
      await db.replaceAllGrowth(mergedGrowth);
      await db.saveTimers({ feed: mergedTimers.feed, sleep: mergedTimers.sleep });
      await db.saveCustomTypes(mergedCustom);
      await db.saveHandover(mergedHandover);

      cachedConfig.lastSyncAt = Date.now();
      cachedConfig.dirty = false;
      cachedConfig.growthDirty = false;
      await db.saveSyncConfig(cachedConfig);

      const conflictWarning = (data && data.conflictWarning) || mergedTimers.conflictMessage || '';
      if (typeof onMerged === 'function') {
        onMerged({
          records: mergedRecs.records,
          growth: mergedGrowth,
          timers: { feed: mergedTimers.feed, sleep: mergedTimers.sleep },
          customTypes: mergedCustom,
          handover: mergedHandover,
          added: mergedRecs.added,
          updated: mergedRecs.updated,
          conflictWarning,
          silent: Boolean(opts.silent)
        });
      }

      syncing = false;
      lastError = '';
      refreshBadge();
      return { ok: true, added: mergedRecs.added, updated: mergedRecs.updated };
    } catch (err) {
      syncing = false;
      lastError = err && err.message ? err.message : '網路或權限錯誤';
      refreshBadge();
      return { ok: false, reason: 'network', error: lastError };
    }
  }

  /* ---- Photo Remote Fetch ---- */
  async function fetchPhoto(photoId) {
    try {
      const data = await postGas({ action: 'getPhoto', photoId });
      return { ok: true, dataUrl: data.dataUrl || '', fileId: data.fileId || '' };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '讀取雲端相片失敗' };
    }
  }

  /* ---- Cold Archive to Google Drive + Purge Hot Records ---- */
  async function archiveToDriveAndPurge(cutoffDays) {
    await loadConfigFromDb();
    const days = Math.max(7, Number(cutoffDays) || 60);
    const cutoffMs = Date.now() - days * 86400 * 1000;
    const localSnapshot = getState();

    if (!isConfigured(cachedConfig)) {
      return { ok: false, error: '請先設定 Google 同步，先可以將舊資料自動封存上 Google Drive' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, error: '封存需要連線 Google Drive，請於連網時再執行' };
    }

    try {
      const res = await postGas({
        action: 'archivePurge',
        cutoffMs,
        saveToDrive: true,
        deviceName: cachedConfig.deviceName || '未命名裝置',
        records: localSnapshot.records
      });

      const serverKept = Array.isArray(res.records)
        ? res.records
        : pruneRecordsForArchive(localSnapshot.records, cutoffMs).kept;

      await db.replaceAllRecords(serverKept);
      await db.clearArchiveCache();

      if (res.purgeMeta && res.purgeMeta.purgedAt) {
        cachedConfig.lastPurgedAt = Number(res.purgeMeta.purgedAt);
      }
      if (res.backupInfo && res.backupInfo.updatedAt) {
        cachedConfig.lastBackupAt = Number(res.backupInfo.updatedAt);
      }
      cachedConfig.lastSyncAt = Date.now();
      cachedConfig.dirty = false;
      await db.saveSyncConfig(cachedConfig);

      if (typeof onMerged === 'function') {
        onMerged({
          records: serverKept,
          growth: localSnapshot.growth,
          timers: localSnapshot.timers,
          customTypes: localSnapshot.customTypes,
          handover: localSnapshot.handover,
          added: 0,
          updated: 0,
          conflictWarning: '',
          silent: true
        });
      }

      refreshBadge();
      return {
        ok: true,
        removedOldCount: Number(res.removedOldCount) || 0,
        removedDeletedCount: Number(res.removedDeletedCount) || 0,
        archivedMonths: Array.isArray(res.archivedMonths) ? res.archivedMonths : [],
        backupInfo: res.backupInfo || null
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '雲端封存失敗' };
    }
  }

  /* ---- Instant Full Cloud Snapshot to Drive (Zero Local Backup File) ---- */
  async function runCloudBackup() {
    await loadConfigFromDb();
    if (!isConfigured(cachedConfig)) {
      return { ok: false, error: '尚未設定 Google 同步，無法寫入 Google Drive' };
    }
    // Push latest local edits first so snapshot is 100% up-to-date
    await syncNow({ silent: true });
    try {
      const res = await postGas({
        action: 'cloudBackup',
        deviceName: cachedConfig.deviceName || '未命名裝置'
      });
      cachedConfig.lastBackupAt = Number(res.updatedAt) || Date.now();
      await db.saveSyncConfig(cachedConfig);
      return {
        ok: true,
        folderName: res.folderName || 'BB成長記錄_雲端資料庫',
        fileName: res.fileName || 'backup-latest.json',
        recordCount: Number(res.recordCount) || 0,
        growthCount: Number(res.growthCount) || 0,
        updatedAt: cachedConfig.lastBackupAt
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : '雲端備份失敗' };
    }
  }

  /* ---- List & Fetch Monthly Cold Archives from Drive ---- */
  async function listDriveArchives() {
    await loadConfigFromDb();
    if (!isConfigured(cachedConfig)) {
      return { ok: false, archives: [], error: '尚未設定 Google 同步' };
    }
    try {
      const res = await postGas({ action: 'listArchives' });
      return {
        ok: true,
        folderName: res.folderName || 'BB成長記錄_雲端資料庫',
        archives: Array.isArray(res.archives) ? res.archives : [],
        backupMeta: res.backupMeta || null
      };
    } catch (err) {
      return { ok: false, archives: [], error: err && err.message ? err.message : '讀取封存清單失敗' };
    }
  }

  async function fetchDriveArchiveMonth(month, forceRefresh = false) {
    if (!forceRefresh) {
      const cached = await db.getCachedArchive(month);
      if (cached && Array.isArray(cached.records)) {
        return { ok: true, month, records: cached.records, fromCache: true };
      }
    }
    try {
      const res = await postGas({ action: 'getArchive', month });
      const saved = await db.putCachedArchive(month, res.records || []);
      return { ok: true, month, records: saved, fromCache: false };
    } catch (err) {
      return { ok: false, month, records: [], error: err && err.message ? err.message : '讀取歷史月份失敗' };
    }
  }

  async function startAutoSync() {
    await loadConfigFromDb();
    if (intervalId) window.clearInterval(intervalId);
    intervalId = window.setInterval(() => {
      if (!document.hidden && isConfigured(cachedConfig)) {
        syncNow({ silent: true });
      }
    }, 30000);

    window.addEventListener('online', () => {
      refreshBadge();
      if (isConfigured(cachedConfig)) syncNow({ silent: true });
    });

    window.addEventListener('offline', () => {
      refreshBadge();
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && isConfigured(cachedConfig)) {
        syncNow({ silent: true });
      }
    });

    refreshBadge();
    if (isConfigured(cachedConfig)) {
      syncNow({ silent: true });
    }
  }

  return {
    isConfigured: () => isConfigured(cachedConfig),
    getConfig: () => ({ ...cachedConfig }),
    loadConfigFromDb,
    saveConfig: async (nextCfg) => {
      cachedConfig = await db.saveSyncConfig(nextCfg);
      lastError = '';
      refreshBadge();
    },
    disconnect: async () => {
      cachedConfig = await db.saveSyncConfig({
        url: '', secret: '', deviceName: '', lastSyncAt: 0, lastPurgedAt: 0, lastBackupAt: 0, dirty: false, growthDirty: false
      });
      lastError = '';
      refreshBadge();
    },
    markDirtyAndSchedule,
    syncNow,
    fetchPhoto,
    archiveToDriveAndPurge,
    runCloudBackup,
    listDriveArchives,
    fetchDriveArchiveMonth,
    startAutoSync,
    refreshBadge,
    getLastError: () => lastError
  };
}