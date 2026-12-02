/* ==========================================================================
   BB成長記錄表 v1.0 — core/photo.js（換片相片壓縮・LRU 快取・存落相簿）
   ========================================================================== */

import { generateId, toLocalDateKey, formatTimeHM } from './utils.js';

export function createPhotoManager({ db, getSync }) {
  /**
   * Compress image file client-side via Canvas (max side 1200px, JPEG 0.8)
   */
  function compressImageFile(file, maxSide = 1200) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('未選擇相片'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('讀取相片失敗'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('無法解讀相片格式'));
        img.onload = () => {
          let w = img.naturalWidth || img.width || 1;
          let h = img.naturalHeight || img.height || 1;
          if (w > maxSide || h > maxSide) {
            if (w >= h) {
              h = Math.max(1, Math.round((h * maxSide) / w));
              w = maxSide;
            } else {
              w = Math.max(1, Math.round((w * maxSide) / h));
              h = maxSide;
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
            dataUrl,
            base64,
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

  /**
   * Compress & save diaper photo to Unified IndexedDB photoCache (marked pendingUpload)
   */
  async function saveLocalDiaperPhoto(file, recordTimestamp) {
    const compressed = await compressImageFile(file, 1200);
    const ts = Number.isFinite(Number(recordTimestamp)) ? Number(recordTimestamp) : Date.now();
    const datePart = toLocalDateKey(ts) || 'date';
    const timePart = formatTimeHM(ts).replace(':', '');
    const photoId = 'dp_' + datePart.replace(/-/g, '') + '_' + timePart + '_' + generateId('p').slice(0, 6);
    const fileName = 'diaper_' + datePart + '_' + timePart + '_' + photoId.slice(-6) + '.jpg';

    await db.putPhoto({
      photoId,
      fileName,
      dataUrl: compressed.dataUrl,
      mimeType: compressed.mimeType,
      pendingUpload: true,
      createdAt: Date.now()
    });

    return {
      photoId,
      fileName,
      dataUrl: compressed.dataUrl
    };
  }

  /**
   * Load photo Data URL: check IndexedDB photoCache first -> fallback to Google Drive
   */
  async function loadPhotoDataUrl(photoId) {
    if (!photoId) return { ok: false, dataUrl: '', error: '沒有相片編號' };

    const cached = await db.getPhoto(photoId);
    if (cached && cached.dataUrl) {
      return { ok: true, dataUrl: cached.dataUrl, fromCache: true };
    }

    const sync = typeof getSync === 'function' ? getSync() : null;
    if (!sync || !sync.isConfigured()) {
      return { ok: false, dataUrl: '', error: '本機快取已清除，且尚未連線 Google Drive 同步' };
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { ok: false, dataUrl: '', error: '目前處於離線狀態，無法從 Google Drive 讀取相片' };
    }

    const remote = await sync.fetchPhoto(photoId);
    if (!remote.ok || !remote.dataUrl) {
      return { ok: false, dataUrl: '', error: remote.error || '無法從 Google Drive 讀取該相片' };
    }

    await db.putPhoto({
      photoId,
      dataUrl: remote.dataUrl,
      driveFileId: remote.fileId || '',
      pendingUpload: false,
      cachedAt: Date.now()
    });

    return { ok: true, dataUrl: remote.dataUrl, fromCache: false };
  }

  /**
   * Save photo to phone album / share via Web Share API (with download fallback)
   */
  async function shareOrSavePhoto(dataUrl, fileName) {
    if (!dataUrl) return { ok: false, error: '沒有可儲存嘅相片' };
    const safeName = fileName || 'bb-diaper-photo.jpg';
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], safeName, { type: blob.type || 'image/jpeg' });

      if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'BB 換片相片'
        });
        return { ok: true, method: 'share' };
      }

      // Fallback anchor download
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      return { ok: true, method: 'download' };
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, cancelled: true };
      return { ok: false, error: '儲存相片失敗，可長按圖片直接存入相簿' };
    }
  }

  return {
    compressImageFile,
    saveLocalDiaperPhoto,
    loadPhotoDataUrl,
    shareOrSavePhoto
  };
}