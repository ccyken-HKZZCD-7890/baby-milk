/* ==========================================================================
   初生嬰兒食奶記錄表 — app.js
   Pure core logic (BabyMilkCore) + Accessible DOM UI (BabyMilkApp)
   ========================================================================== */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------------
     1. Pure Core Module (Test-friendly, zero DOM dependencies)
     ------------------------------------------------------------------------ */
  const DATA_VERSION = 1;
  const STORAGE_KEY = 'baby-milk.records.v1';
  const BACKUP_KEY = 'baby-milk.backup.v1';
  const TIMER_KEY = 'baby-milk.timer.v1';
  const THEME_KEY = 'baby-milk.theme.v1';
  const LEGACY_KEYS = [
    'baby_milk_records_v2',
    'baby_milk_records_v1',
    'baby_milk_records',
    'babyMilkRecords',
    'babyMilkLog'
  ];

  const MIN_ML = 1;
  const MAX_ML = 500;
  const MAX_DURATION_MIN = 240;
  const MAX_NOTE_LEN = 120;
  const SUBMIT_LOCK_MS = 1200;

  const MILK_TYPES = Object.freeze({
    formula: '配方奶',
    breast_bottle: '母乳瓶餵',
    mixed: '混合',
    direct: '親餵'
  });

  function isValidMilkType(val) {
    return Object.prototype.hasOwnProperty.call(MILK_TYPES, val);
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'bm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) {
    return String(Math.floor(Math.abs(n))).padStart(2, '0');
  }

  function toLocalDateKey(input) {
    const d = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseLocalDateKey(dateKey) {
    if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
    const parts = dateKey.split('-').map(Number);
    // Construct at local noon (12:00) to avoid DST midnight ambiguity
    const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    if (
      d.getFullYear() !== parts[0] ||
      d.getMonth() !== parts[1] - 1 ||
      d.getDate() !== parts[2]
    ) {
      return null;
    }
    return d;
  }

  function shiftDateKey(dateKey, deltaDays) {
    const base = parseLocalDateKey(dateKey);
    if (!base) return '';
    // Using local noon ensures DST 23h/25h transitions never skip or repeat a day
    const shifted = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() + deltaDays,
      12, 0, 0, 0
    );
    return toLocalDateKey(shifted);
  }

  function formatTimeHM(ms) {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '--:--';
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatTimerClock(elapsedMs) {
    const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (hrs > 0) {
      return pad2(hrs) + ':' + pad2(mins) + ':' + pad2(secs);
    }
    return pad2(mins) + ':' + pad2(secs);
  }

  function formatDurationLabel(durationSec) {
    if (!Number.isFinite(durationSec) || durationSec <= 0) return '';
    const totalSec = Math.round(durationSec);
    if (totalSec < 60) return totalSec + ' 秒';
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return m > 0 ? h + ' 小時 ' + m + ' 分' : h + ' 小時';
    }
    return secs >= 30 ? mins + ' 分 ' + secs + ' 秒' : mins + ' 分鐘';
  }

  function formatSinceLabel(lastTimestamp, nowMs) {
    if (!Number.isFinite(lastTimestamp)) return '--';
    const diffMs = Math.max(0, nowMs - lastTimestamp);
    const totalMin = Math.floor(diffMs / 60000);
    if (totalMin < 1) return '剛剛';
    if (totalMin < 60) return totalMin + ' 分鐘前';
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h >= 24) {
      const days = Math.floor(h / 24);
      return days + ' 日前';
    }
    return m > 0 ? h + 'h ' + m + 'm' : h + ' 小時';
  }

  function clampMl(num) {
    if (!Number.isFinite(num)) return 0;
    return Math.min(MAX_ML, Math.max(0, Math.round(num)));
  }

  function sanitizeNote(raw) {
    if (raw == null) return '';
    const cleaned = String(raw)
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .trim();
    return cleaned.slice(0, MAX_NOTE_LEN);
  }

  function validateAmount(rawValue, milkType) {
    const str = rawValue == null ? '' : String(rawValue).trim();
    const isDirect = milkType === 'direct';

    if (str === '') {
      if (isDirect) {
        return { valid: true, amountMl: 0, error: '' };
      }
      return {
        valid: false,
        amountMl: null,
        error: '請輸入食奶量（1–500 ml），或改選「親餵」'
      };
    }

    // Strictly reject decimals, negative signs, scientific notation, letters, spaces
    if (!/^\d+$/.test(str)) {
      return {
        valid: false,
        amountMl: null,
        error: '奶量只接受整數數字，不可輸入小數點或符號'
      };
    }

    const parsed = Number.parseInt(str, 10);
    if (!Number.isSafeInteger(parsed)) {
      return { valid: false, amountMl: null, error: '奶量數值無效' };
    }

    if (parsed === 0 && isDirect) {
      return { valid: true, amountMl: 0, error: '' };
    }

    if (parsed < MIN_ML || parsed > MAX_ML) {
      return {
        valid: false,
        amountMl: null,
        error: '奶量必須介乎 ' + MIN_ML + ' 至 ' + MAX_ML + ' ml 之間'
      };
    }

    return { valid: true, amountMl: parsed, error: '' };
  }

  function validateDurationMinutes(rawValue) {
    const str = rawValue == null ? '' : String(rawValue).trim();
    if (str === '') {
      return { valid: true, durationSec: null, error: '' };
    }
    if (!/^\d+$/.test(str)) {
      return { valid: false, durationSec: null, error: '食奶時長請輸入整數分鐘' };
    }
    const mins = Number.parseInt(str, 10);
    if (mins < 0 || mins > MAX_DURATION_MIN) {
      return {
        valid: false,
        durationSec: null,
        error: '食奶時長須介乎 0 至 ' + MAX_DURATION_MIN + ' 分鐘'
      };
    }
    return { valid: true, durationSec: mins === 0 ? null : mins * 60, error: '' };
  }

  function normalizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;

    // Support legacy shapes (e.g., ml / amount / ts / time / type)
    let rawMl = raw.amountMl;
    if (rawMl === undefined) rawMl = raw.ml;
    if (rawMl === undefined) rawMl = raw.amount;

    const milkType = isValidMilkType(raw.milkType)
      ? raw.milkType
      : isValidMilkType(raw.type)
        ? raw.type
        : 'formula';

    let amountMl = 0;
    if (typeof rawMl === 'number' && Number.isFinite(rawMl)) {
      const rounded = Math.round(rawMl);
      if (rounded < 0 || rounded > MAX_ML) return null;
      if (rounded === 0 && milkType !== 'direct') return null;
      amountMl = rounded;
    } else {
      const check = validateAmount(rawMl, milkType);
      if (!check.valid) return null;
      amountMl = check.amountMl;
    }

    let timestamp = Number(raw.timestamp);
    if (!Number.isFinite(timestamp) || timestamp <= 0) {
      timestamp = Number(raw.endTime || raw.ts || raw.createdAt);
    }
    if (!Number.isFinite(timestamp) || timestamp <= 0) return null;

    let startTime = raw.startTime != null ? Number(raw.startTime) : null;
    let endTime = raw.endTime != null ? Number(raw.endTime) : null;
    let durationSec = raw.durationSec != null ? Number(raw.durationSec) : null;

    if (!Number.isFinite(startTime) || startTime <= 0) startTime = null;
    if (!Number.isFinite(endTime) || endTime <= 0) endTime = null;

    if (startTime !== null && endTime !== null && endTime >= startTime) {
      durationSec = Math.round((endTime - startTime) / 1000);
    } else if (Number.isFinite(durationSec) && durationSec > 0) {
      durationSec = Math.min(MAX_DURATION_MIN * 60, Math.round(durationSec));
      if (endTime === null) endTime = timestamp;
      if (startTime === null) startTime = endTime - durationSec * 1000;
    } else {
      startTime = null;
      endTime = null;
      durationSec = null;
    }

    const id =
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim().slice(0, 80)
        : generateId();

    const createdAt = Number.isFinite(Number(raw.createdAt)) ? Number(raw.createdAt) : timestamp;
    const updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : createdAt;

    return {
      id: id,
      version: DATA_VERSION,
      amountMl: amountMl,
      milkType: milkType,
      note: sanitizeNote(raw.note),
      timestamp: timestamp,
      startTime: startTime,
      endTime: endTime,
      durationSec: durationSec,
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  function sortRecordsDesc(records) {
    return records.slice().sort(function (a, b) {
      if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
      return b.createdAt - a.createdAt;
    });
  }

  function validateStoreEnvelope(parsed) {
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
      if (seen.has(normalized.id)) {
        normalized.id = generateId();
      }
      seen.add(normalized.id);
      validRecords.push(normalized);
    }

    return {
      valid: true,
      version: version,
      updatedAt: Number.isFinite(Number(parsed.updatedAt)) ? Number(parsed.updatedAt) : Date.now(),
      records: sortRecordsDesc(validRecords),
      droppedCount: droppedCount
    };
  }

  function mergeRecords(existing, incoming) {
    const map = new Map();
    const allExisting = Array.isArray(existing) ? existing : [];
    const allIncoming = Array.isArray(incoming) ? incoming : [];

    for (let i = 0; i < allExisting.length; i += 1) {
      const rec = normalizeRecord(allExisting[i]);
      if (rec) map.set(rec.id, rec);
    }

    let added = 0;
    let updated = 0;
    let skipped = 0;

    for (let i = 0; i < allIncoming.length; i += 1) {
      const rec = normalizeRecord(allIncoming[i]);
      if (!rec) {
        skipped += 1;
        continue;
      }
      const prev = map.get(rec.id);
      if (!prev) {
        map.set(rec.id, rec);
        added += 1;
      } else if (rec.updatedAt > prev.updatedAt) {
        map.set(rec.id, rec);
        updated += 1;
      } else {
        skipped += 1;
      }
    }

    return {
      records: sortRecordsDesc(Array.from(map.values())),
      added: added,
      updated: updated,
      skipped: skipped
    };
  }

  /* ------------------------------------------------------------------------
     Safe Storage Engine (Quota, Privacy Mode, Corruption, Auto-Backup, Migration)
     ------------------------------------------------------------------------ */
  function createSafeStorage(storageImpl) {
    const memoryFallback = new Map();
    let storageAvailable = true;

    function resolveStorage() {
      if (storageImpl) return storageImpl;
      try {
        return typeof window !== 'undefined' ? window.localStorage : null;
      } catch (_) {
        return null;
      }
    }

    function classifyError(err) {
      if (!err) return 'unknown';
      const name = String(err.name || '');
      if (
        name === 'QuotaExceededError' ||
        name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        err.code === 22 ||
        err.code === 1014
      ) {
        return 'quota';
      }
      if (name === 'SecurityError' || name === 'InvalidAccessError') {
        return 'privacy';
      }
      return 'unavailable';
    }

    function rawGet(key) {
      const s = resolveStorage();
      if (!s) {
        storageAvailable = false;
        return { ok: false, errorCode: 'unavailable', value: memoryFallback.get(key) || null };
      }
      try {
        return { ok: true, errorCode: null, value: s.getItem(key) };
      } catch (err) {
        storageAvailable = false;
        return { ok: false, errorCode: classifyError(err), value: memoryFallback.get(key) || null };
      }
    }

    function rawSet(key, value) {
      memoryFallback.set(key, value);
      const s = resolveStorage();
      if (!s) {
        storageAvailable = false;
        return { ok: false, errorCode: 'unavailable' };
      }
      try {
        s.setItem(key, value);
        storageAvailable = true;
        return { ok: true, errorCode: null };
      } catch (err) {
        storageAvailable = false;
        return { ok: false, errorCode: classifyError(err) };
      }
    }

    function rawRemove(key) {
      memoryFallback.delete(key);
      const s = resolveStorage();
      if (!s) return { ok: false, errorCode: 'unavailable' };
      try {
        s.removeItem(key);
        return { ok: true, errorCode: null };
      } catch (err) {
        return { ok: false, errorCode: classifyError(err) };
      }
    }

    function tryParseEnvelope(rawStr) {
      if (!rawStr) return { empty: true, valid: false, records: [] };
      try {
        const parsed = JSON.parse(rawStr);
        const validated = validateStoreEnvelope(parsed);
        return {
          empty: false,
          valid: validated.valid,
          records: validated.records,
          droppedCount: validated.droppedCount,
          updatedAt: validated.updatedAt
        };
      } catch (_) {
        return { empty: false, valid: false, corrupt: true, records: [] };
      }
    }

    function loadRecords() {
      const primaryRead = rawGet(STORAGE_KEY);
      if (!primaryRead.ok) {
        return {
          records: [],
          warning: primaryRead.errorCode === 'privacy'
            ? '瀏覽器處於私密瀏覽模式，資料只會暫存於今次畫面，關閉後可能會遺失。'
            : '無法讀取本機儲存空間，資料暫存於記憶體中。',
          errorCode: primaryRead.errorCode,
          recoveredFromBackup: false,
          migratedCount: 0
        };
      }

      if (primaryRead.value != null) {
        const parsed = tryParseEnvelope(primaryRead.value);
        if (parsed.valid) {
          const warning = parsed.droppedCount > 0
            ? '偵測到 ' + parsed.droppedCount + ' 筆損壞資料已自動略過。'
            : '';
          return {
            records: parsed.records,
            warning: warning,
            errorCode: null,
            recoveredFromBackup: false,
            migratedCount: 0
          };
        }

        // Primary data is corrupt — try automatic backup!
        const backupRead = rawGet(BACKUP_KEY);
        if (backupRead.ok && backupRead.value) {
          const backupParsed = tryParseEnvelope(backupRead.value);
          if (backupParsed.valid) {
            saveRecords(backupParsed.records, { skipBackup: true });
            return {
              records: backupParsed.records,
              warning: '原本記錄檔損壞，已自動從備份還原 ' + backupParsed.records.length + ' 筆記錄。',
              errorCode: 'corrupt',
              recoveredFromBackup: true,
              migratedCount: 0
            };
          }
        }

        return {
          records: [],
          warning: '本機儲存資料格式損壞且未有可用備份，已重設為空白清單。',
          errorCode: 'corrupt',
          recoveredFromBackup: false,
          migratedCount: 0
        };
      }

      // Primary key empty — attempt safe legacy migration
      for (let i = 0; i < LEGACY_KEYS.length; i += 1) {
        const legacyRead = rawGet(LEGACY_KEYS[i]);
        if (legacyRead.ok && legacyRead.value) {
          const legacyParsed = tryParseEnvelope(legacyRead.value);
          if (legacyParsed.valid && legacyParsed.records.length > 0) {
            saveRecords(legacyParsed.records);
            return {
              records: legacyParsed.records,
              warning: '',
              errorCode: null,
              recoveredFromBackup: false,
              migratedCount: legacyParsed.records.length
            };
          }
        }
      }

      return {
        records: [],
        warning: '',
        errorCode: null,
        recoveredFromBackup: false,
        migratedCount: 0
      };
    }

    function saveRecords(records, opts) {
      const options = opts || {};
      const clean = sortRecordsDesc(
        (Array.isArray(records) ? records : []).map(normalizeRecord).filter(Boolean)
      );
      const envelope = {
        version: DATA_VERSION,
        updatedAt: Date.now(),
        records: clean
      };
      const serialized = JSON.stringify(envelope);
      const res = rawSet(STORAGE_KEY, serialized);

      if (!res.ok) {
        const msg = res.errorCode === 'quota'
          ? '本機儲存空間已滿，無法寫入！建議即刻匯出 JSON 備份。'
          : '無法寫入本機儲存（可能係私密瀏覽模式），資料只暫存於今次畫面。';
        return { ok: false, errorCode: res.errorCode, warning: msg, records: clean };
      }

      // Automatic backup snapshot whenever non-empty
      if (!options.skipBackup && clean.length > 0) {
        rawSet(BACKUP_KEY, serialized);
      }

      return { ok: true, errorCode: null, warning: '', records: clean };
    }

    function getBackupMeta() {
      const backupRead = rawGet(BACKUP_KEY);
      if (!backupRead.ok || !backupRead.value) return null;
      const parsed = tryParseEnvelope(backupRead.value);
      if (!parsed.valid) return null;
      return {
        count: parsed.records.length,
        updatedAt: parsed.updatedAt,
        records: parsed.records
      };
    }

    function loadTimer() {
      const res = rawGet(TIMER_KEY);
      if (!res.ok || !res.value) return createIdleTimer();
      try {
        const parsed = JSON.parse(res.value);
        return sanitizeTimerState(parsed);
      } catch (_) {
        return createIdleTimer();
      }
    }

    function saveTimer(state) {
      const clean = sanitizeTimerState(state);
      if (clean.status === 'idle') {
        rawRemove(TIMER_KEY);
        return { ok: true };
      }
      return rawSet(TIMER_KEY, JSON.stringify(clean));
    }

    function loadTheme() {
      const res = rawGet(THEME_KEY);
      if (!res.ok) return null;
      if (res.value === 'light' || res.value === 'dark') return res.value;
      return null;
    }

    function saveTheme(theme) {
      if (theme !== 'light' && theme !== 'dark') return { ok: false };
      return rawSet(THEME_KEY, theme);
    }

    return {
      isStorageAvailable: function () { return storageAvailable; },
      loadRecords: loadRecords,
      saveRecords: saveRecords,
      getBackupMeta: getBackupMeta,
      loadTimer: loadTimer,
      saveTimer: saveTimer,
      loadTheme: loadTheme,
      saveTheme: saveTheme
    };
  }

  /* ------------------------------------------------------------------------
     Timestamp-Based Timer Engine (Resilient to Lock Screen / Backgrounding)
     ------------------------------------------------------------------------ */
  function createIdleTimer() {
    return { status: 'idle', startTime: null, endTime: null };
  }

  function sanitizeTimerState(raw) {
    if (!raw || typeof raw !== 'object') return createIdleTimer();
    const startTime = Number(raw.startTime);
    const endTime = Number(raw.endTime);

    if (raw.status === 'running' && Number.isFinite(startTime) && startTime > 0) {
      return { status: 'running', startTime: startTime, endTime: null };
    }
    if (
      raw.status === 'stopped' &&
      Number.isFinite(startTime) && startTime > 0 &&
      Number.isFinite(endTime) && endTime >= startTime
    ) {
      return { status: 'stopped', startTime: startTime, endTime: endTime };
    }
    return createIdleTimer();
  }

  function startTimer(nowMs) {
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    return { status: 'running', startTime: t, endTime: null };
  }

  function stopTimer(state, nowMs) {
    const clean = sanitizeTimerState(state);
    if (clean.status !== 'running') return clean;
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    const safeEnd = Math.max(clean.startTime, t);
    return { status: 'stopped', startTime: clean.startTime, endTime: safeEnd };
  }

  function getTimerElapsedMs(state, nowMs) {
    const clean = sanitizeTimerState(state);
    if (clean.status === 'idle') return 0;
    if (clean.status === 'running') {
      const t = Number.isFinite(nowMs) ? nowMs : Date.now();
      return Math.max(0, t - clean.startTime);
    }
    return Math.max(0, clean.endTime - clean.startTime);
  }

  /* ------------------------------------------------------------------------
     Filtering, Analytics & Duplicate-Submit Protection
     ------------------------------------------------------------------------ */
  function filterRecords(records, mode, selectedDateKey, nowMs) {
    const list = Array.isArray(records) ? records : [];
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const todayKey = toLocalDateKey(now);

    if (mode === 'all') {
      return sortRecordsDesc(list);
    }
    if (mode === 'today') {
      return sortRecordsDesc(list.filter(function (r) {
        return toLocalDateKey(r.timestamp) === todayKey;
      }));
    }
    if (mode === 'yesterday') {
      const yKey = shiftDateKey(todayKey, -1);
      return sortRecordsDesc(list.filter(function (r) {
        return toLocalDateKey(r.timestamp) === yKey;
      }));
    }
    if (mode === '3d') {
      const minKey = shiftDateKey(todayKey, -2);
      return sortRecordsDesc(list.filter(function (r) {
        const k = toLocalDateKey(r.timestamp);
        return k >= minKey && k <= todayKey;
      }));
    }
    if (mode === '7d') {
      const minKey = shiftDateKey(todayKey, -6);
      return sortRecordsDesc(list.filter(function (r) {
        const k = toLocalDateKey(r.timestamp);
        return k >= minKey && k <= todayKey;
      }));
    }
    if (mode === 'date' || mode === 'selected') {
      const target = parseLocalDateKey(selectedDateKey) ? selectedDateKey : todayKey;
      return sortRecordsDesc(list.filter(function (r) {
        return toLocalDateKey(r.timestamp) === target;
      }));
    }
    return sortRecordsDesc(list);
  }

  function computeSummary(records, nowMs) {
    const list = sortRecordsDesc(Array.isArray(records) ? records : []);
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const todayKey = toLocalDateKey(now);
    const yesterdayKey = shiftDateKey(todayKey, -1);

    let todayMl = 0;
    let todayCount = 0;
    let todayMlCount = 0;
    let todayDurationSec = 0;
    let yesterdayMl = 0;

    for (let i = 0; i < list.length; i += 1) {
      const r = list[i];
      const key = toLocalDateKey(r.timestamp);
      if (key === todayKey) {
        todayCount += 1;
        todayMl += r.amountMl;
        if (r.amountMl > 0) todayMlCount += 1;
        if (Number.isFinite(r.durationSec) && r.durationSec > 0) {
          todayDurationSec += r.durationSec;
        }
      } else if (key === yesterdayKey) {
        yesterdayMl += r.amountMl;
      }
    }

    const todayAvgMl = todayMlCount > 0 ? Math.round(todayMl / todayMlCount) : 0;
    const latest = list.length > 0 ? list[0] : null;

    return {
      todayKey: todayKey,
      todayMl: todayMl,
      todayCount: todayCount,
      todayAvgMl: todayAvgMl,
      todayDurationSec: todayDurationSec,
      yesterdayMl: yesterdayMl,
      latest: latest,
      sinceLabel: latest ? formatSinceLabel(latest.timestamp, now) : '--'
    };
  }

  function computeFilteredStats(records) {
    const list = Array.isArray(records) ? records : [];
    let totalMl = 0;
    let mlCount = 0;
    let totalDurationSec = 0;

    for (let i = 0; i < list.length; i += 1) {
      totalMl += list[i].amountMl;
      if (list[i].amountMl > 0) mlCount += 1;
      if (Number.isFinite(list[i].durationSec) && list[i].durationSec > 0) {
        totalDurationSec += list[i].durationSec;
      }
    }

    return {
      count: list.length,
      totalMl: totalMl,
      avgMl: mlCount > 0 ? Math.round(totalMl / mlCount) : 0,
      totalDurationSec: totalDurationSec
    };
  }

  function createSubmitGuard(lockMs) {
    const duration = Number.isFinite(lockMs) ? lockMs : SUBMIT_LOCK_MS;
    let lockedUntil = 0;
    let inFlight = false;

    return {
      tryAcquire: function (nowMs) {
        const now = Number.isFinite(nowMs) ? nowMs : Date.now();
        if (inFlight || now < lockedUntil) return false;
        inFlight = true;
        lockedUntil = now + duration;
        return true;
      },
      releaseInFlight: function () {
        inFlight = false;
      },
      isLocked: function (nowMs) {
        const now = Number.isFinite(nowMs) ? nowMs : Date.now();
        return inFlight || now < lockedUntil;
      }
    };
  }

  /* ------------------------------------------------------------------------
     Export / Share / Sync Serializers
     ------------------------------------------------------------------------ */
  function buildShareText(records, rangeLabel) {
    const list = sortRecordsDesc(records);
    if (list.length === 0) {
      return '🍼 初生嬰兒食奶記錄表（' + rangeLabel + '）\n暫無食奶記錄。';
    }
    const stats = computeFilteredStats(list);
    const lines = [
      '🍼 初生嬰兒食奶記錄表（' + rangeLabel + '）',
      '總計：' + stats.totalMl + ' ml｜共 ' + stats.count + ' 次｜平均 ' + stats.avgMl + ' ml' +
        (stats.totalDurationSec > 0 ? '｜總食奶 ' + formatDurationLabel(stats.totalDurationSec) : ''),
      '————————————'
    ];

    let currentDay = '';
    for (let i = 0; i < list.length; i += 1) {
      const r = list[i];
      const dayKey = toLocalDateKey(r.timestamp);
      if (dayKey !== currentDay) {
        currentDay = dayKey;
        lines.push('📅 ' + dayKey);
      }
      const timeStr = r.startTime && r.endTime
        ? formatTimeHM(r.startTime) + '–' + formatTimeHM(r.endTime)
        : formatTimeHM(r.timestamp);
      const volStr = r.amountMl > 0 ? r.amountMl + ' ml' : '親餵';
      const durStr = r.durationSec ? '（' + formatDurationLabel(r.durationSec) + '）' : '';
      const typeStr = MILK_TYPES[r.milkType] || '配方奶';
      const noteStr = r.note ? '｜' + r.note : '';
      lines.push('• ' + timeStr + '  ' + volStr + ' [' + typeStr + ']' + durStr + noteStr);
    }

    return lines.join('\n');
  }

  function csvEscape(val) {
    let s = String(val == null ? '' : val);
    // Prevent CSV formula injection in Excel
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function buildCsv(records) {
    const list = sortRecordsDesc(records);
    const header = ['記錄ID', '日期', '開始時間', '完成時間', '食奶時長(秒)', '奶量(ml)', '奶類', '備註'];
    const rows = [header.map(csvEscape).join(',')];

    for (let i = 0; i < list.length; i += 1) {
      const r = list[i];
      rows.push([
        r.id,
        toLocalDateKey(r.timestamp),
        r.startTime ? formatTimeHM(r.startTime) : '',
        formatTimeHM(r.endTime || r.timestamp),
        r.durationSec || '',
        r.amountMl,
        MILK_TYPES[r.milkType] || r.milkType,
        r.note
      ].map(csvEscape).join(','));
    }

    // UTF-8 BOM ensures Hong Kong Excel / Numbers opens Traditional Chinese cleanly
    return '\uFEFF' + rows.join('\r\n');
  }

  function encodeSyncCode(records) {
    const payload = JSON.stringify({
      version: DATA_VERSION,
      updatedAt: Date.now(),
      records: sortRecordsDesc(records)
    });
    if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
      const bytes = new TextEncoder().encode(payload);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 1) {
        bin += String.fromCharCode(bytes[i]);
      }
      return 'BMV1:' + btoa(bin);
    }
    return payload;
  }

  function decodeSyncInput(rawText) {
    const trimmed = String(rawText == null ? '' : rawText).trim();
    if (!trimmed) return { valid: false, records: [], error: '請先貼上同步碼或 JSON 內容' };

    let jsonStr = trimmed;
    if (trimmed.indexOf('BMV1:') === 0) {
      try {
        const b64 = trimmed.slice(5).trim();
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) {
          bytes[i] = bin.charCodeAt(i);
        }
        jsonStr = new TextDecoder().decode(bytes);
      } catch (_) {
        return { valid: false, records: [], error: '同步碼格式無效，請確認完整複製' };
      }
    }

    try {
      const parsed = JSON.parse(jsonStr);
      const checked = validateStoreEnvelope(parsed);
      if (!checked.valid) {
        return { valid: false, records: [], error: '檔案或同步碼結構無效' };
      }
      return { valid: true, records: checked.records, error: '' };
    } catch (_) {
      return { valid: false, records: [], error: '無法解析 JSON 內容' };
    }
  }

  const BabyMilkCore = {
    DATA_VERSION: DATA_VERSION,
    STORAGE_KEY: STORAGE_KEY,
    BACKUP_KEY: BACKUP_KEY,
    TIMER_KEY: TIMER_KEY,
    THEME_KEY: THEME_KEY,
    MIN_ML: MIN_ML,
    MAX_ML: MAX_ML,
    MAX_NOTE_LEN: MAX_NOTE_LEN,
    SUBMIT_LOCK_MS: SUBMIT_LOCK_MS,
    MILK_TYPES: MILK_TYPES,
    generateId: generateId,
    escapeHtml: escapeHtml,
    toLocalDateKey: toLocalDateKey,
    parseLocalDateKey: parseLocalDateKey,
    shiftDateKey: shiftDateKey,
    formatTimeHM: formatTimeHM,
    formatTimerClock: formatTimerClock,
    formatDurationLabel: formatDurationLabel,
    formatSinceLabel: formatSinceLabel,
    clampMl: clampMl,
    sanitizeNote: sanitizeNote,
    validateAmount: validateAmount,
    validateDurationMinutes: validateDurationMinutes,
    normalizeRecord: normalizeRecord,
    validateStoreEnvelope: validateStoreEnvelope,
    mergeRecords: mergeRecords,
    createSafeStorage: createSafeStorage,
    createIdleTimer: createIdleTimer,
    sanitizeTimerState: sanitizeTimerState,
    startTimer: startTimer,
    stopTimer: stopTimer,
    getTimerElapsedMs: getTimerElapsedMs,
    filterRecords: filterRecords,
    computeSummary: computeSummary,
    computeFilteredStats: computeFilteredStats,
    createSubmitGuard: createSubmitGuard,
    buildShareText: buildShareText,
    buildCsv: buildCsv,
    encodeSyncCode: encodeSyncCode,
    decodeSyncInput: decodeSyncInput
  };

  global.BabyMilkCore = BabyMilkCore;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BabyMilkCore;
  }

  /* ------------------------------------------------------------------------
     2. Accessible Browser UI Controller (Zero raw innerHTML for user values)
     ------------------------------------------------------------------------ */
  function initApp() {
    if (typeof document === 'undefined' || !document.getElementById('feed-form')) {
      return;
    }

    const storage = createSafeStorage();
    const submitGuard = createSubmitGuard(SUBMIT_LOCK_MS);

    let records = [];
    let timerState = createIdleTimer();
    let selectedMilkType = 'formula';
    let historyFilter = 'today';
    let selectedDateKey = toLocalDateKey(Date.now());
    let shareRange = 'today';

    let timerIntervalId = null;
    let sinceIntervalId = null;
    let toastTimeoutId = null;
    let pendingUndo = null;
    let pendingConfirmAction = null;
    let lastFocusedElement = null;

    // Cache DOM refs
    const dom = {
      srAnnouncer: document.getElementById('sr-announcer'),
      storageWarning: document.getElementById('storage-warning'),
      metaThemeColor: document.getElementById('meta-theme-color'),
      btnOpenShare: document.getElementById('btn-open-share'),
      btnThemeToggle: document.getElementById('btn-theme-toggle'),
      themeIcon: document.getElementById('theme-icon'),
      themeText: document.getElementById('theme-text'),

      statSince: document.getElementById('stat-since'),
      statTodayMl: document.getElementById('stat-today-ml'),
      statTodayCount: document.getElementById('stat-today-count'),
      statTodayAvg: document.getElementById('stat-today-avg'),

      tabRecord: document.getElementById('tab-record'),
      tabHistory: document.getElementById('tab-history'),
      tabTimerBadge: document.getElementById('tab-timer-badge'),
      tabTimerText: document.getElementById('tab-timer-text'),
      panelRecord: document.getElementById('panel-record'),
      panelHistory: document.getElementById('panel-history'),

      feedForm: document.getElementById('feed-form'),
      timerCard: document.getElementById('timer-card'),
      timerStateBadge: document.getElementById('timer-state-badge'),
      timerDisplay: document.getElementById('timer-display'),
      timerMeta: document.getElementById('timer-meta'),
      btnTimerStart: document.getElementById('btn-timer-start'),
      btnTimerStop: document.getElementById('btn-timer-stop'),
      btnTimerCancel: document.getElementById('btn-timer-cancel'),

      btnMlMinus: document.getElementById('btn-ml-minus'),
      btnMlPlus: document.getElementById('btn-ml-plus'),
      inputMl: document.getElementById('input-ml'),
      mlChips: Array.from(document.querySelectorAll('.ml-chip')),
      typeChips: Array.from(document.querySelectorAll('.type-chip')),
      inputNote: document.getElementById('input-note'),
      noteCounter: document.getElementById('note-counter'),
      formError: document.getElementById('form-error'),
      btnSaveRecord: document.getElementById('btn-save-record'),
      saveHint: document.getElementById('save-hint'),
      btnLastPreview: document.getElementById('btn-last-preview'),
      lastPreviewText: document.getElementById('last-preview-text'),

      filterPills: Array.from(document.querySelectorAll('.filter-pill')),
      btnDatePrev: document.getElementById('btn-date-prev'),
      inputFilterDate: document.getElementById('input-filter-date'),
      btnDateNext: document.getElementById('btn-date-next'),
      btnDateToday: document.getElementById('btn-date-today'),
      btnOpenBackfill: document.getElementById('btn-open-backfill'),
      historySummary: document.getElementById('history-summary'),
      historyList: document.getElementById('history-list'),

      modalEdit: document.getElementById('modal-edit'),
      modalEditTitle: document.getElementById('modal-edit-title'),
      btnCloseEdit: document.getElementById('btn-close-edit'),
      btnCancelEdit: document.getElementById('btn-cancel-edit'),
      editForm: document.getElementById('edit-form'),
      editId: document.getElementById('edit-id'),
      editDate: document.getElementById('edit-date'),
      editTime: document.getElementById('edit-time'),
      editMl: document.getElementById('edit-ml'),
      editDuration: document.getElementById('edit-duration'),
      editMilkType: document.getElementById('edit-milk-type'),
      editNote: document.getElementById('edit-note'),
      editError: document.getElementById('edit-error'),

      modalShare: document.getElementById('modal-share'),
      btnCloseShare: document.getElementById('btn-close-share'),
      sharePills: Array.from(document.querySelectorAll('.share-pill')),
      shareRangeInfo: document.getElementById('share-range-info'),
      btnCopyText: document.getElementById('btn-copy-text'),
      btnNativeShare: document.getElementById('btn-native-share'),
      btnExportPng: document.getElementById('btn-export-png'),
      btnExportCsv: document.getElementById('btn-export-csv'),
      pngPreviewWrap: document.getElementById('png-preview-wrap'),
      pngPreviewImg: document.getElementById('png-preview-img'),
      btnDownloadPng: document.getElementById('btn-download-png'),
      btnExportJson: document.getElementById('btn-export-json'),
      btnCopySync: document.getElementById('btn-copy-sync'),
      inputImportFile: document.getElementById('input-import-file'),
      inputSyncCode: document.getElementById('input-sync-code'),
      btnImportSync: document.getElementById('btn-import-sync'),
      autoBackupInfo: document.getElementById('auto-backup-info'),
      btnRestoreBackup: document.getElementById('btn-restore-backup'),

      modalConfirm: document.getElementById('modal-confirm'),
      modalConfirmTitle: document.getElementById('modal-confirm-title'),
      modalConfirmDesc: document.getElementById('modal-confirm-desc'),
      btnCloseConfirm: document.getElementById('btn-close-confirm'),
      btnConfirmCancel: document.getElementById('btn-confirm-cancel'),
      btnConfirmOk: document.getElementById('btn-confirm-ok'),

      toast: document.getElementById('toast'),
      toastMsg: document.getElementById('toast-msg'),
      toastUndo: document.getElementById('toast-undo')
    };

    /* --- Helpers --- */
    function announce(msg) {
      dom.srAnnouncer.textContent = '';
      window.setTimeout(function () {
        dom.srAnnouncer.textContent = msg;
      }, 20);
    }

    function showStorageWarning(msg) {
      if (msg) {
        dom.storageWarning.textContent = '⚠ ' + msg;
        dom.storageWarning.hidden = false;
      } else {
        dom.storageWarning.textContent = '';
        dom.storageWarning.hidden = true;
      }
    }

    function showToast(message, undoHandler) {
      if (toastTimeoutId) {
        window.clearTimeout(toastTimeoutId);
        toastTimeoutId = null;
      }
      pendingUndo = typeof undoHandler === 'function' ? undoHandler : null;
      dom.toastMsg.textContent = message;
      dom.toastUndo.hidden = !pendingUndo;
      dom.toast.hidden = false;

      const duration = pendingUndo ? 8000 : 3200;
      toastTimeoutId = window.setTimeout(function () {
        dom.toast.hidden = true;
        pendingUndo = null;
      }, duration);
    }

    dom.toastUndo.addEventListener('click', function () {
      if (typeof pendingUndo === 'function') {
        const fn = pendingUndo;
        pendingUndo = null;
        if (toastTimeoutId) window.clearTimeout(toastTimeoutId);
        dom.toast.hidden = true;
        fn();
      }
    });

    /* --- Theme Management --- */
    const darkMediaQuery = window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)')
      : null;

    function applyTheme(theme) {
      const isDark = theme === 'dark';
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
      dom.btnThemeToggle.setAttribute('aria-pressed', String(isDark));
      dom.btnThemeToggle.setAttribute(
        'aria-label',
        isDark ? '切換至日間模式' : '切換至夜間模式'
      );
      dom.themeIcon.textContent = isDark ? '☀️' : '🌙';
      dom.themeText.textContent = isDark ? '日間' : '夜間';
      if (dom.metaThemeColor) {
        dom.metaThemeColor.setAttribute('content', isDark ? '#161210' : '#fff7f0');
      }
    }

    function initTheme() {
      const saved = storage.loadTheme();
      if (saved) {
        applyTheme(saved);
      } else {
        const prefersDark = Boolean(darkMediaQuery && darkMediaQuery.matches);
        applyTheme(prefersDark ? 'dark' : 'light');
      }

      if (darkMediaQuery && typeof darkMediaQuery.addEventListener === 'function') {
        darkMediaQuery.addEventListener('change', function (e) {
          // Only auto-follow system changes if user has not saved an explicit override
          if (!storage.loadTheme()) {
            applyTheme(e.matches ? 'dark' : 'light');
          }
        });
      }
    }

    dom.btnThemeToggle.addEventListener('click', function () {
      const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      const next = current === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      storage.saveTheme(next);
      announce(next === 'dark' ? '已切換至夜間模式' : '已切換至日間模式');
    });

    /* --- Accessible Modals --- */
    function openModal(modalEl, focusTarget) {
      lastFocusedElement = document.activeElement;
      modalEl.hidden = false;
      if (focusTarget && typeof focusTarget.focus === 'function') {
        focusTarget.focus();
      }
    }

    function closeModal(modalEl) {
      modalEl.hidden = true;
      if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
        lastFocusedElement.focus();
      }
      lastFocusedElement = null;
    }

    function openConfirm(title, desc, confirmLabel, onConfirm) {
      dom.modalConfirmTitle.textContent = title;
      dom.modalConfirmDesc.textContent = desc;
      dom.btnConfirmOk.textContent = confirmLabel || '確認';
      pendingConfirmAction = onConfirm;
      openModal(dom.modalConfirm, dom.btnConfirmCancel);
    }

    function closeConfirm() {
      pendingConfirmAction = null;
      closeModal(dom.modalConfirm);
    }

    dom.btnCloseConfirm.addEventListener('click', closeConfirm);
    dom.btnConfirmCancel.addEventListener('click', closeConfirm);
    dom.btnConfirmOk.addEventListener('click', function () {
      const action = pendingConfirmAction;
      closeConfirm();
      if (typeof action === 'function') action();
    });

    [dom.modalEdit, dom.modalShare, dom.modalConfirm].forEach(function (backdrop) {
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) {
          if (backdrop === dom.modalConfirm) closeConfirm();
          else closeModal(backdrop);
        }
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!dom.modalConfirm.hidden) closeConfirm();
        else if (!dom.modalEdit.hidden) closeModal(dom.modalEdit);
        else if (!dom.modalShare.hidden) closeModal(dom.modalShare);
      }
    });

    /* --- Accessible Tabs --- */
    const tabs = [dom.tabRecord, dom.tabHistory];

    function activateTab(tabName) {
      const isRecord = tabName === 'record';
      dom.tabRecord.setAttribute('aria-selected', String(isRecord));
      dom.tabRecord.tabIndex = isRecord ? 0 : -1;
      dom.panelRecord.hidden = !isRecord;

      dom.tabHistory.setAttribute('aria-selected', String(!isRecord));
      dom.tabHistory.tabIndex = isRecord ? -1 : 0;
      dom.panelHistory.hidden = isRecord;

      if (!isRecord) {
        renderHistory();
      }
    }

    dom.tabRecord.addEventListener('click', function () { activateTab('record'); });
    dom.tabHistory.addEventListener('click', function () { activateTab('history'); });
    dom.btnLastPreview.addEventListener('click', function () { activateTab('history'); });

    tabs.forEach(function (tab, idx) {
      tab.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const nextIdx = (idx + 1) % tabs.length;
          tabs[nextIdx].focus();
          activateTab(nextIdx === 0 ? 'record' : 'history');
        } else if (e.key === 'Home') {
          e.preventDefault();
          tabs[0].focus();
          activateTab('record');
        } else if (e.key === 'End') {
          e.preventDefault();
          tabs[1].focus();
          activateTab('history');
        }
      });
    });

    /* --- Timer Rendering & Lifecycle (Timestamp-Derived + visibilitychange) --- */
    function stopTimerTicker() {
      if (timerIntervalId) {
        window.clearInterval(timerIntervalId);
        timerIntervalId = null;
      }
    }

    function startTimerTicker() {
      stopTimerTicker();
      if (timerState.status === 'running' && !document.hidden) {
        timerIntervalId = window.setInterval(renderTimer, 500);
      }
    }

    function renderTimer() {
      const now = Date.now();
      const elapsedMs = getTimerElapsedMs(timerState, now);
      const clockText = formatTimerClock(elapsedMs);

      dom.timerCard.setAttribute('data-state', timerState.status);
      dom.timerDisplay.textContent = clockText;

      if (timerState.status === 'idle') {
        dom.timerStateBadge.textContent = '○ 待機';
        dom.timerMeta.textContent = '開始餵奶可按「開始」，或直接填奶量儲存';
        dom.btnTimerStart.hidden = false;
        dom.btnTimerStop.hidden = true;
        dom.btnTimerCancel.hidden = true;
        dom.tabTimerBadge.hidden = true;

        dom.btnSaveRecord.disabled = false;
        dom.btnSaveRecord.textContent = '✅ 儲存今餐記錄';
        dom.saveHint.textContent = '';
      } else if (timerState.status === 'running') {
        dom.timerStateBadge.textContent = '● 計時中';
        dom.timerMeta.textContent = '開始時間：' + formatTimeHM(timerState.startTime) + '（鎖屏亦會準確計時）';
        dom.btnTimerStart.hidden = true;
        dom.btnTimerStop.hidden = false;
        dom.btnTimerCancel.hidden = false;

        dom.tabTimerBadge.hidden = false;
        dom.tabTimerText.textContent = clockText;

        // Clearly separate Stop Timer and Save Feeding actions
        dom.btnSaveRecord.disabled = true;
        dom.btnSaveRecord.textContent = '⏳ 計時進行中…';
        dom.saveHint.textContent = '請先按上方「⏹ 完成」結束計時，再按此儲存記錄';
      } else {
        const durText = formatDurationLabel(Math.round(elapsedMs / 1000)) || '不足 1 分鐘';
        dom.timerStateBadge.textContent = '✓ 已完成';
        dom.timerMeta.textContent =
          formatTimeHM(timerState.startTime) + ' – ' + formatTimeHM(timerState.endTime) +
          '（共 ' + durText + '）';
        dom.btnTimerStart.hidden = true;
        dom.btnTimerStop.hidden = true;
        dom.btnTimerCancel.hidden = false;
        dom.tabTimerBadge.hidden = true;

        dom.btnSaveRecord.disabled = false;
        dom.btnSaveRecord.textContent = '✅ 儲存今餐記錄（含食奶時長）';
        dom.saveHint.textContent = '已鎖定計時時長，選擇奶量後按上方按鈕儲存';
      }
    }

    dom.btnTimerStart.addEventListener('click', function () {
      timerState = startTimer(Date.now());
      storage.saveTimer(timerState);
      renderTimer();
      startTimerTicker();
      announce('已開始餵奶計時');
    });

    dom.btnTimerStop.addEventListener('click', function () {
      timerState = stopTimer(timerState, Date.now());
      storage.saveTimer(timerState);
      stopTimerTicker();
      renderTimer();
      announce('已完成餵奶計時，請確認奶量後儲存記錄');
      dom.inputMl.focus();
    });

    dom.btnTimerCancel.addEventListener('click', function () {
      if (timerState.status === 'running') {
        openConfirm(
          '取消進行中嘅計時？',
          '目前已計時 ' + formatTimerClock(getTimerElapsedMs(timerState, Date.now())) + '，取消後今次計時將不會保留。',
          '確認取消計時',
          function () {
            timerState = createIdleTimer();
            storage.saveTimer(timerState);
            stopTimerTicker();
            renderTimer();
            showToast('已取消計時');
          }
        );
      } else {
        timerState = createIdleTimer();
        storage.saveTimer(timerState);
        stopTimerTicker();
        renderTimer();
        showToast('已重設計時器');
      }
    });

    // Immediately recalculate timer & "time since last feed" after lock screen / suspension
    function handleResumeFromBackground() {
      if (document.hidden) {
        stopTimerTicker();
        return;
      }
      renderTimer();
      renderStats();
      startTimerTicker();
    }

    document.addEventListener('visibilitychange', handleResumeFromBackground);
    window.addEventListener('pageshow', handleResumeFromBackground);
    window.addEventListener('focus', handleResumeFromBackground);

    /* --- Record Form Controls & Validation --- */
    function setFormError(msg) {
      if (msg) {
        dom.formError.textContent = msg;
        dom.formError.hidden = false;
        dom.inputMl.setAttribute('aria-invalid', 'true');
      } else {
        dom.formError.textContent = '';
        dom.formError.hidden = true;
        dom.inputMl.removeAttribute('aria-invalid');
      }
    }

    function syncQuickMlPressed() {
      const current = dom.inputMl.value.trim();
      dom.mlChips.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.ml === current));
      });
    }

    function syncMilkTypePressed() {
      dom.typeChips.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.milk === selectedMilkType));
      });
    }

    function updateNoteCounter() {
      dom.noteCounter.textContent = dom.inputNote.value.length + '/' + MAX_NOTE_LEN;
    }

    dom.mlChips.forEach(function (btn) {
      btn.addEventListener('click', function () {
        dom.inputMl.value = btn.dataset.ml || '';
        setFormError('');
        syncQuickMlPressed();
      });
    });

    dom.btnMlMinus.addEventListener('click', function () {
      const current = /^\d+$/.test(dom.inputMl.value.trim())
        ? Number.parseInt(dom.inputMl.value.trim(), 10)
        : 0;
      const next = clampMl(current - 10);
      dom.inputMl.value = next > 0 ? String(next) : '';
      setFormError('');
      syncQuickMlPressed();
    });

    dom.btnMlPlus.addEventListener('click', function () {
      const current = /^\d+$/.test(dom.inputMl.value.trim())
        ? Number.parseInt(dom.inputMl.value.trim(), 10)
        : 0;
      const next = clampMl(current + 10);
      dom.inputMl.value = String(next);
      setFormError('');
      syncQuickMlPressed();
    });

    dom.inputMl.addEventListener('input', function () {
      setFormError('');
      syncQuickMlPressed();
    });

    dom.typeChips.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const val = btn.dataset.milk;
        if (isValidMilkType(val)) {
          selectedMilkType = val;
          syncMilkTypePressed();
          setFormError('');
        }
      });
    });

    dom.inputNote.addEventListener('input', updateNoteCounter);

    function persistRecords(nextRecords) {
      const res = storage.saveRecords(nextRecords);
      records = res.records;
      if (!res.ok) {
        showStorageWarning(res.warning);
      } else {
        showStorageWarning('');
      }
      renderStats();
      renderLastPreview();
      if (!dom.panelHistory.hidden) {
        renderHistory();
      }
      return res;
    }

    dom.feedForm.addEventListener('submit', function (e) {
      e.preventDefault();

      if (timerState.status === 'running') {
        setFormError('餵奶計時仲進行緊，請先按上方「⏹ 完成」再儲存');
        return;
      }

      if (!submitGuard.tryAcquire(Date.now())) {
        return;
      }

      try {
        const amountCheck = validateAmount(dom.inputMl.value, selectedMilkType);
        if (!amountCheck.valid) {
          setFormError(amountCheck.error);
          dom.inputMl.focus();
          return;
        }

        const now = Date.now();
        const hasCompletedTimer = timerState.status === 'stopped' && timerState.startTime && timerState.endTime;
        const startTime = hasCompletedTimer ? timerState.startTime : null;
        const endTime = hasCompletedTimer ? timerState.endTime : null;
        const durationSec = hasCompletedTimer
          ? Math.max(1, Math.round((endTime - startTime) / 1000))
          : null;

        const newRecord = normalizeRecord({
          id: generateId(),
          version: DATA_VERSION,
          amountMl: amountCheck.amountMl,
          milkType: selectedMilkType,
          note: sanitizeNote(dom.inputNote.value),
          timestamp: endTime || now,
          startTime: startTime,
          endTime: endTime,
          durationSec: durationSec,
          createdAt: now,
          updatedAt: now
        });

        if (!newRecord) {
          setFormError('記錄資料無效，請檢查後重試');
          return;
        }

        persistRecords([newRecord].concat(records));

        // Reset ONLY expected fields: ml, note, and completed timer (preserve preferred milk type)
        dom.inputMl.value = '';
        dom.inputNote.value = '';
        updateNoteCounter();
        setFormError('');
        syncQuickMlPressed();

        if (hasCompletedTimer) {
          timerState = createIdleTimer();
          storage.saveTimer(timerState);
          renderTimer();
        }

        // Brief visual submit lock feedback
        dom.btnSaveRecord.disabled = true;
        dom.btnSaveRecord.textContent = '✓ 已儲存！';
        window.setTimeout(function () {
          renderTimer();
        }, 700);

        const msg = '已記錄 ' + (newRecord.amountMl > 0 ? newRecord.amountMl + ' ml' : '親餵') +
          '（' + formatTimeHM(newRecord.timestamp) + '）';
        showToast(msg);
        announce(msg);
      } finally {
        submitGuard.releaseInFlight();
      }
    });

    /* --- Stats & Last Feed Preview --- */
    function renderStats() {
      const summary = computeSummary(records, Date.now());
      dom.statSince.textContent = summary.sinceLabel;
      dom.statTodayMl.textContent = summary.todayMl + ' ml';
      dom.statTodayCount.textContent = summary.todayCount + ' 次';
      dom.statTodayAvg.textContent = summary.todayAvgMl + ' / ' + summary.yesterdayMl;
    }

    function renderLastPreview() {
      if (records.length === 0) {
        dom.lastPreviewText.textContent = '未有記錄・按此查看過往記錄';
        return;
      }
      const last = records[0];
      const vol = last.amountMl > 0 ? last.amountMl + ' ml' : '親餵';
      const dur = last.durationSec ? ' · ' + formatDurationLabel(last.durationSec) : '';
      dom.lastPreviewText.textContent =
        '上餐：' + toLocalDateKey(last.timestamp) + ' ' + formatTimeHM(last.timestamp) +
        ' · ' + vol + ' (' + (MILK_TYPES[last.milkType] || '') + ')' + dur;
    }

    /* --- History Panel (Safe DOM Creation — Zero innerHTML) --- */
    function syncFilterControls() {
      dom.filterPills.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.filter === historyFilter));
      });
      dom.inputFilterDate.value = selectedDateKey;
    }

    dom.filterPills.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const nextFilter = btn.dataset.filter;
        if (!nextFilter) return;
        historyFilter = nextFilter;
        if (historyFilter === 'today') {
          selectedDateKey = toLocalDateKey(Date.now());
        } else if (historyFilter === 'yesterday') {
          selectedDateKey = shiftDateKey(toLocalDateKey(Date.now()), -1);
        }
        syncFilterControls();
        renderHistory();
      });
    });

    dom.inputFilterDate.addEventListener('change', function () {
      if (parseLocalDateKey(dom.inputFilterDate.value)) {
        selectedDateKey = dom.inputFilterDate.value;
        historyFilter = 'date';
        syncFilterControls();
        renderHistory();
      }
    });

    dom.btnDatePrev.addEventListener('click', function () {
      const base = parseLocalDateKey(selectedDateKey) ? selectedDateKey : toLocalDateKey(Date.now());
      selectedDateKey = shiftDateKey(base, -1);
      historyFilter = 'date';
      syncFilterControls();
      renderHistory();
    });

    dom.btnDateNext.addEventListener('click', function () {
      const base = parseLocalDateKey(selectedDateKey) ? selectedDateKey : toLocalDateKey(Date.now());
      selectedDateKey = shiftDateKey(base, 1);
      historyFilter = 'date';
      syncFilterControls();
      renderHistory();
    });

    dom.btnDateToday.addEventListener('click', function () {
      selectedDateKey = toLocalDateKey(Date.now());
      historyFilter = 'today';
      syncFilterControls();
      renderHistory();
    });

    function clearElement(el) {
      while (el.firstChild) {
        el.removeChild(el.firstChild);
      }
    }

    function createRecordCard(rec, prevRec) {
      const card = document.createElement('article');
      card.className = 'record-card';
      card.dataset.recordId = rec.id;

      const main = document.createElement('div');
      main.className = 'record-main';

      const top = document.createElement('div');
      top.className = 'record-top';

      const timeEl = document.createElement('span');
      timeEl.className = 'record-time';
      timeEl.textContent = rec.startTime && rec.endTime
        ? formatTimeHM(rec.startTime) + '–' + formatTimeHM(rec.endTime)
        : formatTimeHM(rec.timestamp);

      const mlEl = document.createElement('span');
      mlEl.className = 'record-ml';
      mlEl.textContent = rec.amountMl > 0 ? rec.amountMl + ' ml' : '親餵';

      const badgeEl = document.createElement('span');
      badgeEl.className = 'record-badge';
      badgeEl.textContent = MILK_TYPES[rec.milkType] || '配方奶';

      top.appendChild(timeEl);
      top.appendChild(mlEl);
      top.appendChild(badgeEl);
      main.appendChild(top);

      const metaParts = [];
      if (rec.durationSec) {
        metaParts.push('食奶 ' + formatDurationLabel(rec.durationSec));
      }
      if (prevRec && rec.timestamp > prevRec.timestamp) {
        const gapMin = Math.round((rec.timestamp - prevRec.timestamp) / 60000);
        if (gapMin > 0 && gapMin < 24 * 60) {
          const gh = Math.floor(gapMin / 60);
          const gm = gapMin % 60;
          metaParts.push('距上餐 ' + (gh > 0 ? gh + '小時' : '') + (gm > 0 ? gm + '分' : ''));
        }
      }

      if (metaParts.length > 0) {
        const metaEl = document.createElement('div');
        metaEl.className = 'record-meta';
        metaEl.textContent = metaParts.join(' · ');
        main.appendChild(metaEl);
      }

      if (rec.note) {
        const noteEl = document.createElement('p');
        noteEl.className = 'record-note';
        noteEl.textContent = rec.note;
        main.appendChild(noteEl);
      }

      const actions = document.createElement('div');
      actions.className = 'record-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn-row-action';
      editBtn.textContent = '改';
      editBtn.setAttribute('aria-label', '編輯 ' + formatTimeHM(rec.timestamp) + ' 記錄');
      editBtn.addEventListener('click', function () {
        openEditModal(rec.id);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn-row-action btn-row-delete';
      delBtn.textContent = '刪';
      delBtn.setAttribute('aria-label', '刪除 ' + formatTimeHM(rec.timestamp) + ' 記錄');
      delBtn.addEventListener('click', function () {
        requestDeleteRecord(rec.id);
      });

      actions.appendChild(editBtn);
      actions.appendChild(delBtn);

      card.appendChild(main);
      card.appendChild(actions);
      return card;
    }

    function renderHistory() {
      const filtered = filterRecords(records, historyFilter, selectedDateKey, Date.now());
      const stats = computeFilteredStats(filtered);

      const labelMap = {
        today: '今日',
        yesterday: '昨日',
        '7d': '最近 7 日',
        all: '全部記錄',
        date: selectedDateKey
      };
      const rangeTitle = labelMap[historyFilter] || selectedDateKey;

      dom.historySummary.textContent =
        rangeTitle + '：共 ' + stats.count + ' 次 · 總計 ' + stats.totalMl + ' ml' +
        (stats.avgMl > 0 ? ' · 平均 ' + stats.avgMl + ' ml' : '') +
        (stats.totalDurationSec > 0 ? ' · 總食奶 ' + formatDurationLabel(stats.totalDurationSec) : '');

      clearElement(dom.historyList);

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = rangeTitle + ' 暫時未有食奶記錄。可按「+ 補錄」手動新增。';
        dom.historyList.appendChild(empty);
        return;
      }

      // Group filtered records by local date key
      const groups = new Map();
      for (let i = 0; i < filtered.length; i += 1) {
        const key = toLocalDateKey(filtered[i].timestamp);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(filtered[i]);
      }

      // Also build full sorted index by ID to find chronologically previous feed accurately
      const fullSorted = sortRecordsDesc(records);
      const prevById = new Map();
      for (let i = 0; i < fullSorted.length - 1; i += 1) {
        prevById.set(fullSorted[i].id, fullSorted[i + 1]);
      }

      groups.forEach(function (dayRecords, dayKey) {
        const section = document.createElement('div');
        section.className = 'day-group';

        const dayStats = computeFilteredStats(dayRecords);
        const header = document.createElement('div');
        header.className = 'day-header';

        const dayLabel = document.createElement('span');
        dayLabel.textContent = '📅 ' + dayKey;
        const dayTotal = document.createElement('span');
        dayTotal.textContent = dayStats.count + ' 次 · ' + dayStats.totalMl + ' ml';

        header.appendChild(dayLabel);
        header.appendChild(dayTotal);
        section.appendChild(header);

        for (let i = 0; i < dayRecords.length; i += 1) {
          const rec = dayRecords[i];
          section.appendChild(createRecordCard(rec, prevById.get(rec.id) || null));
        }

        dom.historyList.appendChild(section);
      });
    }

    /* --- Delete with Confirmation + Undo by Record ID --- */
    function requestDeleteRecord(recordId) {
      const target = records.find(function (r) { return r.id === recordId; });
      if (!target) return;

      const summary =
        toLocalDateKey(target.timestamp) + ' ' + formatTimeHM(target.timestamp) + ' · ' +
        (target.amountMl > 0 ? target.amountMl + ' ml' : '親餵');

      openConfirm(
        '確定刪除呢筆記錄？',
        '即將刪除：' + summary + '（刪除後 8 秒內可按「復原」取回）。',
        '刪除記錄',
        function () {
          const removed = records.find(function (r) { return r.id === recordId; });
          if (!removed) return;
          const remaining = records.filter(function (r) { return r.id !== recordId; });
          persistRecords(remaining);

          showToast('已刪除記錄', function () {
            if (!records.some(function (r) { return r.id === removed.id; })) {
              persistRecords([removed].concat(records));
              showToast('已復原剛才刪除嘅記錄');
              announce('已復原食奶記錄');
            }
          });
          announce('已刪除記錄，可按復原');
        }
      );
    }

    /* --- Edit / Backfill Modal --- */
    function setEditError(msg) {
      if (msg) {
        dom.editError.textContent = msg;
        dom.editError.hidden = false;
      } else {
        dom.editError.textContent = '';
        dom.editError.hidden = true;
      }
    }

    function openEditModal(recordId) {
      setEditError('');
      if (recordId) {
        const rec = records.find(function (r) { return r.id === recordId; });
        if (!rec) return;
        dom.modalEditTitle.textContent = '編輯食奶記錄';
        dom.editId.value = rec.id;
        dom.editDate.value = toLocalDateKey(rec.timestamp);
        dom.editTime.value = formatTimeHM(rec.timestamp);
        dom.editMl.value = rec.amountMl > 0 ? String(rec.amountMl) : '';
        dom.editDuration.value = rec.durationSec ? String(Math.max(1, Math.round(rec.durationSec / 60))) : '';
        dom.editMilkType.value = rec.milkType;
        dom.editNote.value = rec.note || '';
      } else {
        const now = Date.now();
        dom.modalEditTitle.textContent = '補錄食奶記錄';
        dom.editId.value = '';
        dom.editDate.value = historyFilter === 'date' && parseLocalDateKey(selectedDateKey)
          ? selectedDateKey
          : toLocalDateKey(now);
        dom.editTime.value = formatTimeHM(now);
        dom.editMl.value = '';
        dom.editDuration.value = '';
        dom.editMilkType.value = selectedMilkType;
        dom.editNote.value = '';
      }
      openModal(dom.modalEdit, dom.editMl);
    }

    dom.btnOpenBackfill.addEventListener('click', function () { openEditModal(null); });
    dom.btnCloseEdit.addEventListener('click', function () { closeModal(dom.modalEdit); });
    dom.btnCancelEdit.addEventListener('click', function () { closeModal(dom.modalEdit); });

    dom.editForm.addEventListener('submit', function (e) {
      e.preventDefault();
      setEditError('');

      const dateVal = dom.editDate.value;
      const timeVal = dom.editTime.value;
      if (!parseLocalDateKey(dateVal) || !/^\d{2}:\d{2}$/.test(timeVal)) {
        setEditError('請填寫有效日期及時間');
        return;
      }

      const milkType = isValidMilkType(dom.editMilkType.value) ? dom.editMilkType.value : 'formula';
      const amountCheck = validateAmount(dom.editMl.value, milkType);
      if (!amountCheck.valid) {
        setEditError(amountCheck.error);
        return;
      }

      const durCheck = validateDurationMinutes(dom.editDuration.value);
      if (!durCheck.valid) {
        setEditError(durCheck.error);
        return;
      }

      const dParts = dateVal.split('-').map(Number);
      const tParts = timeVal.split(':').map(Number);
      const ts = new Date(dParts[0], dParts[1] - 1, dParts[2], tParts[0], tParts[1], 0, 0).getTime();
      if (Number.isNaN(ts)) {
        setEditError('日期時間無效');
        return;
      }

      const durationSec = durCheck.durationSec;
      const endTime = durationSec ? ts : null;
      const startTime = durationSec ? ts - durationSec * 1000 : null;
      const now = Date.now();
      const editingId = dom.editId.value.trim();

      if (editingId) {
        const idx = records.findIndex(function (r) { return r.id === editingId; });
        if (idx === -1) {
          closeModal(dom.modalEdit);
          return;
        }
        const existing = records[idx];
        const updated = normalizeRecord({
          id: existing.id,
          version: DATA_VERSION,
          amountMl: amountCheck.amountMl,
          milkType: milkType,
          note: sanitizeNote(dom.editNote.value),
          timestamp: ts,
          startTime: startTime,
          endTime: endTime,
          durationSec: durationSec,
          createdAt: existing.createdAt,
          updatedAt: now
        });
        const nextList = records.slice();
        nextList[idx] = updated;
        persistRecords(nextList);
        closeModal(dom.modalEdit);
        showToast('已更新記錄');
      } else {
        const added = normalizeRecord({
          id: generateId(),
          version: DATA_VERSION,
          amountMl: amountCheck.amountMl,
          milkType: milkType,
          note: sanitizeNote(dom.editNote.value),
          timestamp: ts,
          startTime: startTime,
          endTime: endTime,
          durationSec: durationSec,
          createdAt: now,
          updatedAt: now
        });
        persistRecords([added].concat(records));
        closeModal(dom.modalEdit);
        showToast('已補錄記錄');
      }
    });

    /* --- Share, Offline PNG, CSV, JSON Backup & Sync Modal --- */
    function getShareSubset() {
      const now = Date.now();
      const labelMap = {
        today: '今日 ' + toLocalDateKey(now),
        '3d': '最近 3 日',
        selected: '指定日子 ' + selectedDateKey,
        all: '全部記錄'
      };
      return {
        label: labelMap[shareRange] || '今日',
        list: filterRecords(records, shareRange, selectedDateKey, now)
      };
    }

    function refreshShareModal() {
      dom.sharePills.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.range === shareRange));
      });
      const subset = getShareSubset();
      const stats = computeFilteredStats(subset.list);
      dom.shareRangeInfo.textContent =
        subset.label + '：共 ' + stats.count + ' 筆，總奶量 ' + stats.totalMl + ' ml';

      const backup = storage.getBackupMeta();
      if (backup) {
        dom.autoBackupInfo.textContent =
          '自動備份：' + backup.count + ' 筆（更新於 ' +
          toLocalDateKey(backup.updatedAt) + ' ' + formatTimeHM(backup.updatedAt) + '）';
        dom.btnRestoreBackup.disabled = false;
      } else {
        dom.autoBackupInfo.textContent = '自動備份：尚未建立';
        dom.btnRestoreBackup.disabled = true;
      }
    }

    dom.btnOpenShare.addEventListener('click', function () {
      dom.pngPreviewWrap.hidden = true;
      refreshShareModal();
      openModal(dom.modalShare, dom.btnCloseShare);
    });

    dom.btnCloseShare.addEventListener('click', function () {
      closeModal(dom.modalShare);
    });

    dom.sharePills.forEach(function (btn) {
      btn.addEventListener('click', function () {
        shareRange = btn.dataset.range || 'today';
        dom.pngPreviewWrap.hidden = true;
        refreshShareModal();
      });
    });

    function copyToClipboard(text, successMsg) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(function () {
          showToast(successMsg);
        }).catch(function () {
          fallbackCopy(text, successMsg);
        });
      } else {
        fallbackCopy(text, successMsg);
      }
    }

    function fallbackCopy(text, successMsg) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast(successMsg);
      } catch (_) {
        showToast('未能自動複製，請手動匯出檔案');
      }
      document.body.removeChild(ta);
    }

    dom.btnCopyText.addEventListener('click', function () {
      const subset = getShareSubset();
      copyToClipboard(buildShareText(subset.list, subset.label), '已複製文字，可直接貼落 WhatsApp');
    });

    dom.btnNativeShare.addEventListener('click', function () {
      const subset = getShareSubset();
      const text = buildShareText(subset.list, subset.label);
      if (navigator.share) {
        navigator.share({ title: '初生嬰兒食奶記錄表', text: text }).catch(function () {});
      } else {
        copyToClipboard(text, '瀏覽器未支援系統分享，已為你複製文字');
      }
    });

    function triggerDownload(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }

    dom.btnExportCsv.addEventListener('click', function () {
      const subset = getShareSubset();
      const csv = buildCsv(subset.list);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      triggerDownload(blob, 'bb-milk-log-' + toLocalDateKey(Date.now()) + '.csv');
      showToast('已匯出 CSV 檔案');
    });

    dom.btnExportJson.addEventListener('click', function () {
      const payload = JSON.stringify({
        version: DATA_VERSION,
        updatedAt: Date.now(),
        records: sortRecordsDesc(records)
      }, null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
      triggerDownload(blob, 'bb-milk-backup-' + toLocalDateKey(Date.now()) + '.json');
      showToast('已匯出 JSON 備份');
    });

    dom.btnCopySync.addEventListener('click', function () {
      copyToClipboard(encodeSyncCode(records), '已複製同步碼，可傳畀家人貼上合併');
    });

    dom.btnExportPng.addEventListener('click', function () {
      const subset = getShareSubset();
      const dataUrl = renderPngCard(subset.list, subset.label);
      dom.pngPreviewImg.src = dataUrl;
      dom.btnDownloadPng.href = dataUrl;
      dom.btnDownloadPng.download = 'bb-milk-' + toLocalDateKey(Date.now()) + '.png';
      dom.pngPreviewWrap.hidden = false;
      showToast('已離線生成 PNG 圖片');
    });

    function renderPngCard(list, rangeLabel) {
      const rows = list.slice(0, 30);
      const stats = computeFilteredStats(list);
      const width = 900;
      const rowH = 58;
      const headerH = 190;
      const footerH = 70;
      const height = headerH + Math.max(1, rows.length) * rowH + footerH;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');

      ctx.fillStyle = '#fff7f0';
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = '#d97744';
      ctx.fillRect(0, 0, width, 118);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px -apple-system, "PingFang HK", sans-serif';
      ctx.fillText('🍼 初生嬰兒食奶記錄表', 36, 56);

      ctx.font = '22px -apple-system, "PingFang HK", sans-serif';
      ctx.fillText(rangeLabel + '  ·  生成於 ' + toLocalDateKey(Date.now()) + ' ' + formatTimeHM(Date.now()), 36, 95);

      ctx.fillStyle = '#2a1f1a';
      ctx.font = 'bold 24px -apple-system, "PingFang HK", sans-serif';
      ctx.fillText(
        '總計 ' + stats.totalMl + ' ml  ｜  共 ' + stats.count + ' 次  ｜  平均 ' + stats.avgMl + ' ml',
        36,
        162
      );

      if (rows.length === 0) {
        ctx.fillStyle = '#69554a';
        ctx.font = '24px -apple-system, "PingFang HK", sans-serif';
        ctx.fillText('此範圍內暫無食奶記錄。', 36, headerH + 34);
      } else {
        for (let i = 0; i < rows.length; i += 1) {
          const r = rows[i];
          const y = headerH + i * rowH;
          ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#fdf1e6';
          ctx.fillRect(24, y, width - 48, rowH - 6);

          ctx.fillStyle = '#2a1f1a';
          ctx.font = 'bold 22px ui-monospace, Menlo, monospace';
          const dateTimeStr = toLocalDateKey(r.timestamp).slice(5) + ' ' +
            (r.startTime && r.endTime
              ? formatTimeHM(r.startTime) + '–' + formatTimeHM(r.endTime)
              : formatTimeHM(r.timestamp));
          ctx.fillText(dateTimeStr, 42, y + 34);

          ctx.fillStyle = '#c9622e';
          ctx.fillText(r.amountMl > 0 ? r.amountMl + ' ml' : '親餵', 300, y + 34);

          ctx.fillStyle = '#4a3b32';
          ctx.font = '21px -apple-system, "PingFang HK", sans-serif';
          const dur = r.durationSec ? ' (' + formatDurationLabel(r.durationSec) + ')' : '';
          const detail = (MILK_TYPES[r.milkType] || '') + dur + (r.note ? ' · ' + r.note : '');
          ctx.fillText(detail.slice(0, 34), 430, y + 34);
        }
      }

      ctx.fillStyle = '#69554a';
      ctx.font = '18px -apple-system, "PingFang HK", sans-serif';
      const noteMore = list.length > 30 ? '（圖片僅顯示最新 30 筆，完整記錄請用 CSV/JSON）' : '本圖片於手機 100% 離線生成';
      ctx.fillText(noteMore, 36, height - 26);

      return canvas.toDataURL('image/png');
    }

    function applyImportedRecords(rawText) {
      const parsed = decodeSyncInput(rawText);
      if (!parsed.valid) {
        showToast('匯入失敗：' + parsed.error);
        return;
      }
      const merged = mergeRecords(records, parsed.records);
      persistRecords(merged.records);
      refreshShareModal();
      showToast('匯入完成：新增 ' + merged.added + ' 筆，更新 ' + merged.updated + ' 筆');
    }

    dom.btnImportSync.addEventListener('click', function () {
      applyImportedRecords(dom.inputSyncCode.value);
      dom.inputSyncCode.value = '';
    });

    dom.inputImportFile.addEventListener('change', function () {
      const file = dom.inputImportFile.files && dom.inputImportFile.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        applyImportedRecords(String(reader.result || ''));
        dom.inputImportFile.value = '';
      };
      reader.onerror = function () {
        showToast('讀取檔案失敗');
      };
      reader.readAsText(file, 'UTF-8');
    });

    dom.btnRestoreBackup.addEventListener('click', function () {
      const backup = storage.getBackupMeta();
      if (!backup) return;
      openConfirm(
        '還原最近自動備份？',
        '將會合併自動備份內嘅 ' + backup.count + ' 筆記錄到目前清單（不會覆蓋較新資料）。',
        '確認還原',
        function () {
          const merged = mergeRecords(records, backup.records);
          persistRecords(merged.records);
          refreshShareModal();
          showToast('已從自動備份還原並合併（新增 ' + merged.added + ' 筆）');
        }
      );
    });

    /* --- Register Service Worker for Offline / Airplane Mode PWA --- */
    function registerServiceWorker() {
      if ('serviceWorker' in navigator && window.location.protocol.indexOf('http') === 0) {
        navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
      }
    }

    /* --- Boot Sequence --- */
    initTheme();

    const loaded = storage.loadRecords();
    records = loaded.records;
    if (loaded.warning) {
      showStorageWarning(loaded.warning);
    } else if (loaded.migratedCount > 0) {
      showToast('已自動保留你原有嘅 ' + loaded.migratedCount + ' 筆食奶記錄');
    }

    timerState = storage.loadTimer();
    syncMilkTypePressed();
    syncQuickMlPressed();
    syncFilterControls();
    updateNoteCounter();
    renderStats();
    renderLastPreview();
    renderTimer();
    startTimerTicker();

    sinceIntervalId = window.setInterval(function () {
      if (!document.hidden) renderStats();
    }, 30000);

    registerServiceWorker();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initApp);
    } else {
      initApp();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
