/* ==========================================================================
   BB成長記錄表 — photo.js（獨立相片離線暫存與快取模組・IndexedDB）
   ========================================================================== */
(function (global) {
  'use strict';

  const DB_NAME = 'baby-tracker-photos.v1';
  const DB_VERSION = 1;
  const STORE_NAME = 'photos';

  function createPhotoEngine() {
    let dbPromise = null;
    const memStore = new Map();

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
            if (!db.objectStoreNames.contains(STORE_NAME)) {
              db.createObjectStore(STORE_NAME, { keyPath: 'photoId' });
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

    async function putEntry(entry) {
      if (!entry || !entry.photoId) return false;
      memStore.set(entry.photoId, entry);
      const db = await openDb();
      if (!db) return true;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(entry);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(true); };
        } catch (_) {
          resolve(true);
        }
      });
    }

    async function getEntry(photoId) {
      if (!photoId) return null;
      if (memStore.has(photoId)) return memStore.get(photoId);
      const db = await openDb();
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(photoId);
          req.onsuccess = function () {
            const val = req.result || null;
            if (val) memStore.set(photoId, val);
            resolve(val);
          };
          req.onerror = function () { resolve(null); };
        } catch (_) {
          resolve(null);
        }
      });
    }

    async function getPendingUploads() {
      const db = await openDb();
      if (!db) {
        return Array.from(memStore.values()).filter(function (x) { return x && x.pendingUpload && x.dataUrl; });
      }
      return new Promise(function (resolve) {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).getAll();
          req.onsuccess = function () {
            const all = Array.isArray(req.result) ? req.result : [];
            resolve(all.filter(function (x) { return x && x.pendingUpload && x.dataUrl; }));
          };
          req.onerror = function () { resolve([]); };
        } catch (_) {
          resolve([]);
        }
      });
    }

    async function markUploaded(photoId, driveFileId) {
      const existing = await getEntry(photoId);
      if (!existing) return;
      const updated = Object.assign({}, existing, {
        pendingUpload: false,
        driveFileId: driveFileId || existing.driveFileId || '',
        uploadedAt: Date.now()
      });
      await putEntry(updated);
    }

    async function cacheRemoteImage(photoId, dataUrl, driveFileId) {
      if (!photoId || !dataUrl) return;
      await putEntry({
        photoId: photoId,
        dataUrl: dataUrl,
        driveFileId: driveFileId || '',
        pendingUpload: false,
        cachedAt: Date.now()
      });
    }

    function compressImageFile(file, maxSide) {
      const cap = maxSide || 1200;
      return new Promise(function (resolve, reject) {
        if (!file) { reject(new Error('未選擇相片')); return; }
        const reader = new FileReader();
        reader.onerror = function () { reject(new Error('讀取相片失敗')); };
        reader.onload = function () {
          const img = new Image();
          img.onerror = function () { reject(new Error('無法解讀相片格式')); };
          img.onload = function () {
            let w = img.naturalWidth || img.width || 1;
            let h = img.naturalHeight || img.height || 1;
            if (w > cap || h > cap) {
              if (w >= h) {
                h = Math.max(1, Math.round((h * cap) / w));
                w = cap;
              } else {
                w = Math.max(1, Math.round((w * cap) / h));
                h = cap;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
            const base64 = dataUrl.indexOf(',') > -1 ? dataUrl.split(',')[1] : '';
            resolve({
              dataUrl: dataUrl,
              base64: base64,
              mimeType: 'image/jpeg',
              width: w,
              height: h
            });
          };
          img.src = String(reader.result || '');
        };
        reader.readAsDataURL(file);
      });
    }

    return {
      putEntry: putEntry,
      getEntry: getEntry,
      getPendingUploads: getPendingUploads,
      markUploaded: markUploaded,
      cacheRemoteImage: cacheRemoteImage,
      compressImageFile: compressImageFile
    };
  }

  global.BabyPhoto = { createPhotoEngine: createPhotoEngine };
})(typeof window !== 'undefined' ? window : globalThis);
