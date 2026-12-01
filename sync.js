/* ==========================================================================
   BB成長記錄表 — sync.js（獨立 Google Sheets 多人免費同步模組）
   離線優先：先存本機，有網自動補傳；支援跨手機計時交接與軟刪除同步
   ========================================================================== */
(function (global) {
  'use strict';

  function createSyncEngine(deps) {
    const Core = deps.Core;
    const storage = deps.storage;
    const getState = deps.getState;
    const photoEngine = deps.photoEngine || null;
    const onMerged = deps.onMerged;
    const onStatusChange = deps.onStatusChange;

    let syncing = false;
    let intervalId = null;
    let debounceTimer = null;
    let lastError = '';

    function isConfigured(cfg) {
      const c = cfg || storage.loadSyncConfig();
      return Boolean(c.url && /^https:\/\/script\.google\.com\//.test(c.url) && c.secret);
    }

    function emitStatus(state, text) {
      if (typeof onStatusChange === 'function') {
        onStatusChange({ state: state, text: text, lastError: lastError });
      }
    }

    function refreshBadge() {
      const cfg = storage.loadSyncConfig();
      if (!isConfigured(cfg)) {
        emitStatus('offline', '單機離線');
        return;
      }
      if (syncing) {
        emitStatus('syncing', '同步中…');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        emitStatus('pending', cfg.dirty ? '離線待傳' : '離線');
        return;
      }
      if (lastError) {
        emitStatus('error', '同步異常');
        return;
      }
      if (cfg.dirty) {
        emitStatus('pending', '待補傳');
        return;
      }
      emitStatus('synced', '已同步');
    }

    function markDirtyAndSchedule() {
      const cfg = storage.loadSyncConfig();
      if (!isConfigured(cfg)) return;
      cfg.dirty = true;
      storage.saveSyncConfig(cfg);
      refreshBadge();

      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(function () {
        syncNow({ silent: true });
      }, 900);
    }

    async function syncNow(opts) {
      const options = opts || {};
      const cfg = storage.loadSyncConfig();
      if (!isConfigured(cfg)) {
        refreshBadge();
        return { ok: false, reason: 'not_configured', error: '尚未設定 Google 同步網址或密碼' };
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        refreshBadge();
        return { ok: false, reason: 'offline', error: '目前處於離線狀態，已暫存於手機，連網後會自動補傳' };
      }
      if (syncing) {
        return { ok: false, reason: 'busy', error: '正在同步中…' };
      }

      syncing = true;
      lastError = '';
      refreshBadge();

      try {
        if (photoEngine && typeof photoEngine.getPendingUploads === 'function') {
          const pendingPhotos = await photoEngine.getPendingUploads();
          for (let p = 0; p < pendingPhotos.length; p += 1) {
            const ph = pendingPhotos[p];
            if (!ph || !ph.dataUrl) continue;
            const b64 = ph.dataUrl.indexOf(',') > -1 ? ph.dataUrl.split(',')[1] : '';
            if (!b64) continue;
            const upRes = await fetch(cfg.url, {
              method: 'POST',
              headers: { 'Content-Type': 'text/plain;charset=utf-8' },
              body: JSON.stringify({
                secret: cfg.secret,
                action: 'uploadPhoto',
                photoId: ph.photoId,
                fileName: ph.fileName || (ph.photoId + '.jpg'),
                mimeType: 'image/jpeg',
                base64: b64
              }),
              redirect: 'follow'
            });
            if (upRes.ok) {
              const upJson = await upRes.json();
              if (upJson && upJson.ok) await photoEngine.markUploaded(ph.photoId, upJson.fileId || '');
            }
          }
        }
        const snapshot = getState();
        const payload = {
          secret: cfg.secret,
          deviceName: cfg.deviceName || '未命名裝置',
          clientTime: Date.now(),
          records: snapshot.records,
          timers: snapshot.timers,
          customTypes: snapshot.customTypes,
          handover: snapshot.handover || Core.createEmptyHandover(0)
        };

        // Use text/plain to prevent CORS preflight rejection on Google Apps Script Web Apps
        const response = await fetch(cfg.url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          redirect: 'follow'
        });

        if (!response.ok) {
          throw new Error('HTTP ' + response.status);
        }

        const data = await response.json();
        if (!data || !data.ok) {
          throw new Error((data && data.error) || '伺服器回應格式無效');
        }

        const latestLocal = getState();
        let baseLocalRecords = latestLocal.records;
        let forceUpdateBackup = false;
        const remotePurge = data && data.purgeMeta ? data.purgeMeta : null;
        if (remotePurge && Number(remotePurge.purgedAt) > (Number(cfg.lastPurgedAt) || 0)) {
          baseLocalRecords = Core.applyRemotePurgeMeta(baseLocalRecords, remotePurge);
          cfg.lastPurgedAt = Number(remotePurge.purgedAt);
          forceUpdateBackup = true;
        }

        const mergedRecs = Core.mergeRecordsById(baseLocalRecords, data.records || []);
        const mergedTimers = Core.mergeTimers(latestLocal.timers, data.timers || {});
        const mergedCustom = Core.mergeCustomTypes(latestLocal.customTypes, data.customTypes || []);
        const mergedHandover = Core.mergeHandover(latestLocal.handover, data.handover || {});

        cfg.lastSyncAt = Date.now();
        cfg.dirty = false;
        storage.saveSyncConfig(cfg);

        const conflictWarning = (data && data.conflictWarning) || mergedTimers.conflictMessage || '';
        if (typeof onMerged === 'function') {
          onMerged({
            records: mergedRecs.records,
            timers: { feed: mergedTimers.feed, sleep: mergedTimers.sleep },
            customTypes: mergedCustom,
            handover: mergedHandover,
            forceUpdateBackup: forceUpdateBackup,
            added: mergedRecs.added,
            updated: mergedRecs.updated,
            conflictWarning: conflictWarning,
            silent: Boolean(options.silent)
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

    function startAutoSync() {
      if (intervalId) window.clearInterval(intervalId);
      intervalId = window.setInterval(function () {
        if (!document.hidden && isConfigured()) {
          syncNow({ silent: true });
        }
      }, 30000);

      window.addEventListener('online', function () {
        refreshBadge();
        if (isConfigured()) {
          syncNow({ silent: true });
        }
      });

      window.addEventListener('offline', function () {
        refreshBadge();
      });

      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && isConfigured()) {
          syncNow({ silent: true });
        }
      });

      refreshBadge();
      if (isConfigured()) {
        syncNow({ silent: true });
      }
    }

    return {
      isConfigured: isConfigured,
      getConfig: function () { return storage.loadSyncConfig(); },
      saveConfig: function (nextCfg) {
        storage.saveSyncConfig(nextCfg);
        lastError = '';
        refreshBadge();
      },
      disconnect: function () {
        storage.saveSyncConfig({ url: '', secret: '', deviceName: '', lastSyncAt: 0, dirty: false });
        lastError = '';
        refreshBadge();
      },
      archivePurgeRemote: async function (cutoffMs) {
        const cfg = storage.loadSyncConfig();
        if (!isConfigured(cfg)) {
          return { ok: false, reason: 'not_configured', error: '單機模式（已清理本機）' };
        }
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          return { ok: false, reason: 'offline', error: '目前離線，未能同步清理 Google Sheets' };
        }
        try {
          const resp = await fetch(cfg.url, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              secret: cfg.secret,
              action: 'archivePurge',
              cutoffMs: Number(cutoffMs) || 0,
              deviceName: cfg.deviceName || '未命名裝置'
            }),
            redirect: 'follow'
          });
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          const data = await resp.json();
          if (!data || !data.ok) throw new Error((data && data.error) || '雲端清理回應異常');
          if (data.purgeMeta && data.purgeMeta.purgedAt) {
            cfg.lastPurgedAt = Number(data.purgeMeta.purgedAt);
            cfg.lastSyncAt = Date.now();
            cfg.dirty = false;
            storage.saveSyncConfig(cfg);
          }
          return {
            ok: true,
            records: Array.isArray(data.records) ? data.records : null,
            removedOldCount: Number(data.removedOldCount) || 0,
            removedDeletedCount: Number(data.removedDeletedCount) || 0
          };
        } catch (err) {
          return { ok: false, reason: 'network', error: err && err.message ? err.message : '雲端清理失敗' };
        }
      },
      markDirtyAndSchedule: markDirtyAndSchedule,
      syncNow: syncNow,
      startAutoSync: startAutoSync,
      refreshBadge: refreshBadge,
      getLastError: function () { return lastError; }
    };
  }

  global.BabySync = { createSyncEngine: createSyncEngine };
})(typeof window !== 'undefined' ? window : globalThis);
