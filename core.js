/* ==========================================================================
   BB成長記錄表 — core.js（資料大腦・零 DOM 依賴・可供瀏覽器與單元測試直接載入）
   ========================================================================== */
(function (global) {
  'use strict';

  const APP_VERSION = 'v0.9';
  const DATA_VERSION = 2;
  const STORAGE_KEY = 'baby-tracker.records.v2';
  const BACKUP_KEY = 'baby-tracker.backup.v2';
  const TIMERS_KEY = 'baby-tracker.timers.v2';
  const CUSTOM_TYPES_KEY = 'baby-tracker.custom-types.v2';
  const HANDOVER_KEY = 'baby-tracker.handover.v2';
  const THEME_KEY = 'baby-tracker.theme.v2';
  const SYNC_CFG_KEY = 'baby-tracker.sync.v2';
  const CAPACITY_WARN_RECORDS = 3500;
  const CAPACITY_WARN_BYTES = 1600000;
  const HANDOVER_PRESETS = Object.freeze(['已食維他命D', '已沖涼', '下餐試加10ml', '留意體溫', '已掃風']);

  // Legacy keys for automatic lossless migration from previous milk-only versions
  const LEGACY_RECORD_KEYS = [
    'baby-milk.records.v1',
    'baby_milk_records_v2',
    'baby_milk_records_v1',
    'baby_milk_records',
    'babyMilkRecords',
    'babyMilkLog'
  ];
  const LEGACY_TIMER_KEYS = ['baby-milk.timer.v1'];
  const LEGACY_THEME_KEYS = ['baby-milk.theme.v1'];

  const MIN_ML = 1;
  const MAX_ML = 500;
  const MAX_DURATION_MIN = 1440; // Up to 24h for sleep backfill
  const MAX_NOTE_LEN = 120;
  const SUBMIT_LOCK_MS = 1200;

  const CATEGORIES = Object.freeze({
    feed: '食奶',
    sleep: '瞓覺',
    diaper: '換片',
    health: '體溫生長',
    more: '更多'
  });

  const FEED_MODES = Object.freeze({ bottle: '飲奶量 (ml)', breast: '親餵' });
  const BREAST_SIDES = Object.freeze({ left: '左邊', right: '右邊', both: '兩邊' });
  const MILK_TYPES = Object.freeze({
    formula: '配方奶',
    breast_bottle: '母乳瓶餵',
    mixed: '混合',
    direct: '親餵'
  });
  const DIAPER_TYPES = Object.freeze({ wet: '尿 (濕片)', dirty: '大便', both: '尿＋大便' });
  const URINE_COLORS = Object.freeze({ clear: '透明', pale_yellow: '淡黃', dark_yellow: '深黃 🚨' });
  const POOP_COLORS = Object.freeze({
    yellow: '黃色(正常)',
    green: '綠色(正常)',
    brown: '啡色(正常)',
    abnormal: '淺白/紅 🚨'
  });
  const SLEEP_TAGS = Object.freeze(['溢奶', '哭鬧']);
  const CARE_TAGS = Object.freeze(['臍帶乾爽', '臍帶護理', '搽護臀膏', '剪指甲', '抹面/口腔']);
  const BUILTIN_MORE_TYPES = Object.freeze([
    { id: 'care', label: '日常護理', emoji: '🩹' },
    { id: 'note_entry', label: '筆記', emoji: '📝' },
    { id: 'pump', label: '泵奶', emoji: '🤱' },
    { id: 'med', label: '維他命D/食藥', emoji: '💊' },
    { id: 'bath', label: '沖涼', emoji: '🛁' },
    { id: 'vaccine', label: '打針', emoji: '💉' },
    { id: 'solid', label: '加固/副食品', emoji: '🥣' },
    { id: 'tooth', label: '出牙', emoji: '🦷' },
    { id: 'doctor', label: '睇醫生', emoji: '🩺' }
  ]);

  function hasKey(obj, k) {
    return Object.prototype.hasOwnProperty.call(obj, k);
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'bt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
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
    // Construct at local noon (12:00) so DST transitions never cause off-by-one dates
    const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0, 0);
    if (d.getFullYear() !== parts[0] || d.getMonth() !== parts[1] - 1 || d.getDate() !== parts[2]) {
      return null;
    }
    return d;
  }

  function getLocalDayBounds(dateKey) {
    const base = parseLocalDateKey(dateKey);
    if (!base) return null;
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, 0).getTime();
    const end = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 0, 0, 0, 0).getTime();
    return { start: start, end: end };
  }

  function shiftDateKey(dateKey, deltaDays) {
    const base = parseLocalDateKey(dateKey);
    if (!base) return '';
    const shifted = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays, 12, 0, 0, 0);
    return toLocalDateKey(shifted);
  }

  function formatTimeHM(ms) {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '--:--';
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatTimerClock(elapsedMs, alwaysHours) {
    const totalSec = Math.max(0, Math.floor(elapsedMs / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (alwaysHours || hrs > 0) {
      return pad2(hrs) + ':' + pad2(mins) + ':' + pad2(secs);
    }
    return pad2(mins) + ':' + pad2(secs);
  }

  function formatDurationLabel(durationSec) {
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

  function formatSinceLabel(lastTimestamp, nowMs) {
    if (!Number.isFinite(lastTimestamp)) return '--';
    const diffMs = Math.max(0, nowMs - lastTimestamp);
    const totalMin = Math.floor(diffMs / 60000);
    if (totalMin < 1) return '剛剛';
    if (totalMin < 60) return totalMin + ' 分鐘前';
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    if (h >= 24) return Math.floor(h / 24) + ' 日前';
    return m > 0 ? h + 'h ' + m + 'm' : h + ' 小時';
  }

  function clampMl(num) {
    if (!Number.isFinite(num)) return 0;
    return Math.min(MAX_ML, Math.max(0, Math.round(num)));
  }

  function sanitizeText(raw, maxLen) {
    if (raw == null) return '';
    return String(raw)
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .trim()
      .slice(0, maxLen || MAX_NOTE_LEN);
  }

  function sanitizeNote(raw) {
    return sanitizeText(raw, MAX_NOTE_LEN);
  }

  function validateAmount(rawValue, milkType) {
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

  function validateDecimalRange(rawValue, minVal, maxVal, fieldName) {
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

  function validateDurationMinutes(rawValue, maxMin) {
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

  function classifySleepKind(startMs) {
    const d = new Date(startMs);
    if (Number.isNaN(d.getTime())) return 'nap';
    const h = d.getHours();
    return (h >= 19 || h < 7) ? 'night' : 'nap';
  }

  /* ------------------------------------------------------------------------
     Unified Record Normalization (Supports v2 multi-category + v1 milk migration)
     ------------------------------------------------------------------------ */
  function normalizeRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;

    const category = hasKey(CATEGORIES, raw.category) ? raw.category : 'feed';
    let timestamp = Number(raw.timestamp);
    if (!Number.isFinite(timestamp) || timestamp <= 0) {
      timestamp = Number(raw.endTime || raw.ts || raw.createdAt);
    }
    if (!Number.isFinite(timestamp) || timestamp <= 0) return null;

    const id = typeof raw.id === 'string' && raw.id.trim().length > 0
      ? raw.id.trim().slice(0, 80)
      : generateId();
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
      id: id,
      version: DATA_VERSION,
      category: category,
      timestamp: timestamp,
      note: sanitizeNote(raw.note),
      createdAt: createdAt,
      updatedAt: updatedAt,
      deletedAt: deletedAt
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
    // category === 'more'
    const subType = sanitizeText(raw.subType || 'custom', 40) || 'custom';
    const builtin = BUILTIN_MORE_TYPES.find(function (t) { return t.id === subType; });
    base.subType = subType;
    base.subLabel = sanitizeText(raw.subLabel || (builtin ? builtin.label : '自定義'), 24) || '更多';
    base.subEmoji = sanitizeText(raw.subEmoji || (builtin ? builtin.emoji : '⭐'), 6) || '⭐';
    base.detailText = sanitizeText(raw.detailText || '', 80);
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

  function getActiveRecords(records) {
    return (Array.isArray(records) ? records : []).filter(function (r) {
      return r && !r.deletedAt;
    });
  }

  function sortRecordsDesc(records) {
    return (Array.isArray(records) ? records : []).slice().sort(function (a, b) {
      if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
      return b.createdAt - a.createdAt;
    });
  }

  function sortRecordsAsc(records) {
    return (Array.isArray(records) ? records : []).slice().sort(function (a, b) {
      const aTime = a.category === 'sleep' && a.startTime ? a.startTime : a.timestamp;
      const bTime = b.category === 'sleep' && b.startTime ? b.startTime : b.timestamp;
      if (aTime !== bTime) return aTime - bTime;
      return a.createdAt - b.createdAt;
    });
  }

  /* ------------------------------------------------------------------------
     Midnight Interval Splitting (Sleep + Timed Feeds) & Proportional 24H Layout
     Splits any interval crossing 00:00 into [start -> 24:00] and [00:00 -> end]
     ------------------------------------------------------------------------ */
  function splitIntervalByLocalDay(startTime, endTime) {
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

      // Split segment into night (00:00–07:00, 19:00–24:00) vs day (07:00–19:00) seconds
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
        segEnd: segEnd,
        startHour: startHour,
        endHour: endHour,
        startLabel: formatTimeHM(cursor),
        endLabel: isCrossToNext ? '24:00' : formatTimeHM(segEnd),
        durationSec: totalSec,
        daySec: daySec,
        nightSec: nightSec,
        sleepKind: nightSec >= daySec ? 'night' : 'nap',
        isCrossFromPrev: isCrossFromPrev,
        isCrossToNext: isCrossToNext
      });

      cursor = segEnd;
    }

    return segments;
  }

  function splitSleepByLocalDay(record) {
    if (!record || record.category !== 'sleep' || record.deletedAt) return [];
    return splitIntervalByLocalDay(record.startTime, record.endTime).map(function (seg) {
      return Object.assign({}, seg, {
        recordId: record.id,
        fullDurationSec: record.durationSec,
        note: record.note || ''
      });
    });
  }

  function getTimelineDataForDate(allRecords, dateKey) {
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
        // Count daily milk strictly ONCE on completion day (timestamp)
        if (toLocalDateKey(r.timestamp) === dateKey) {
          feedCount += 1;
          totalMilkMl += r.amountMl || 0;
        }
        // Display timed feed proportionally on each day it spans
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
          hourFloat: hourFloat,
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

    sleepSegments.sort(function (a, b) { return a.segStart - b.segStart; });
    events.sort(function (a, b) {
      if (a.startHour !== b.startHour) return a.startHour - b.startHour;
      return (b.endHour - b.startHour) - (a.endHour - a.startHour);
    });

    return {
      dateKey: dateKey,
      sleepSegments: sleepSegments,
      events: events,
      summary: {
        totalMilkMl: totalMilkMl,
        feedCount: feedCount,
        totalSleepSec: totalSleepSec,
        nightSleepSec: nightSleepSec,
        daySleepSec: daySleepSec,
        wetCount: wetCount,
        dirtyCount: dirtyCount,
        latestTempC: latestTemp ? latestTemp.tempC : null,
        latestWeightKg: latestWeight ? latestWeight.weightKg : null
      }
    };
  }

  /**
   * Computes proportional topPx & heightPx for 24H timeline right-lane events,
   * plus side-by-side column assignment (colIndex / colCount) whenever events overlap in time.
   * Ensures a 1-hour feeding (10:00–11:00) fills the exact 1-hour slot (hourPx tall),
   * and an overlapping instant event (e.g. 10:30 diaper) sits cleanly beside it without shifting to 11:00.
   */
  function layoutTimelineEvents(events, hourPx) {
    const pxPerHour = Number.isFinite(hourPx) && hourPx > 0 ? hourPx : 44;
    const totalH = 24 * pxPerHour;
    const MIN_PILL_H = 24;

    const items = (Array.isArray(events) ? events : []).map(function (ev) {
      let topPx;
      let heightPx;
      if (ev.hasDuration) {
        topPx = Math.round(ev.startHour * pxPerHour);
        const exactH = Math.round((ev.endHour - ev.startHour) * pxPerHour);
        heightPx = Math.max(MIN_PILL_H, exactH);
        if (topPx + heightPx > totalH) {
          topPx = Math.max(0, totalH - heightPx);
        }
      } else {
        heightPx = MIN_PILL_H;
        topPx = Math.max(0, Math.min(totalH - heightPx, Math.round(ev.startHour * pxPerHour) - Math.round(heightPx / 2)));
      }
      return {
        ev: ev,
        topPx: topPx,
        heightPx: heightPx,
        bottomPx: topPx + heightPx,
        colIndex: 0,
        colCount: 1
      };
    });

    items.sort(function (a, b) {
      if (a.topPx !== b.topPx) return a.topPx - b.topPx;
      return b.heightPx - a.heightPx;
    });

    // Partition into overlapping clusters, assign greedy columns within each cluster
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

  function formatRecordShortSummary(r) {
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

  /* ------------------------------------------------------------------------
     Soft-Delete, Merge, Envelope Validation & Safe Storage
     ------------------------------------------------------------------------ */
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
      if (seen.has(normalized.id)) normalized.id = generateId();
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

  function softDeleteRecord(records, recordId, nowMs) {
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    let target = null;
    const next = (Array.isArray(records) ? records : []).map(function (r) {
      if (r.id === recordId) {
        target = Object.assign({}, r, { deletedAt: t, updatedAt: t });
        return target;
      }
      return r;
    });
    return { records: next, deleted: target };
  }

  function restoreSoftDeletedRecord(records, recordId, nowMs) {
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    const next = (Array.isArray(records) ? records : []).map(function (r) {
      if (r.id === recordId) {
        return Object.assign({}, r, { deletedAt: null, updatedAt: t });
      }
      return r;
    });
    return next;
  }

  function mergeRecordsById(existing, incoming) {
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
      added: added,
      updated: updated,
      skipped: skipped
    };
  }

  /* ------------------------------------------------------------------------
     Timers Engine (Feed + Sleep, Timestamp-Based + Cross-Device Merge)
     ------------------------------------------------------------------------ */
  function createIdleTimer(updatedAt) {
    return { status: 'idle', startTime: null, endTime: null, updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0 };
  }

  function sanitizeTimerState(raw) {
    if (!raw || typeof raw !== 'object') return createIdleTimer(0);
    const startTime = Number(raw.startTime);
    const endTime = Number(raw.endTime);
    const updatedAt = Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0;

    if (raw.status === 'running' && Number.isFinite(startTime) && startTime > 0) {
      return { status: 'running', startTime: startTime, endTime: null, updatedAt: updatedAt || startTime };
    }
    if (raw.status === 'stopped' && Number.isFinite(startTime) && startTime > 0 && Number.isFinite(endTime) && endTime >= startTime) {
      return { status: 'stopped', startTime: startTime, endTime: endTime, updatedAt: updatedAt || endTime };
    }
    return createIdleTimer(updatedAt);
  }

  function createDefaultTimers() {
    return { feed: createIdleTimer(0), sleep: createIdleTimer(0) };
  }

  function sanitizeTimersBundle(raw) {
    if (!raw || typeof raw !== 'object') return createDefaultTimers();
    return {
      feed: sanitizeTimerState(raw.feed),
      sleep: sanitizeTimerState(raw.sleep)
    };
  }

  function startTimer(nowMs) {
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    return { status: 'running', startTime: t, endTime: null, updatedAt: t };
  }

  function stopTimer(state, nowMs) {
    const clean = sanitizeTimerState(state);
    if (clean.status !== 'running') return clean;
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    const safeEnd = Math.max(clean.startTime, t);
    return { status: 'stopped', startTime: clean.startTime, endTime: safeEnd, updatedAt: safeEnd };
  }

  function resetTimer(nowMs) {
    const t = Number.isFinite(nowMs) ? nowMs : Date.now();
    return createIdleTimer(t);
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

  function canStartTimer(timers, targetKind) {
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

  function resolveDualRunningTimers(bundle, nowMs) {
    const clean = sanitizeTimersBundle(bundle);
    if (clean.feed.status === 'running' && clean.sleep.status === 'running') {
      const t = Number.isFinite(nowMs) ? nowMs : Date.now();
      // Protect whichever active session started earlier from an accidental overlapping tap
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

  function mergeTimers(localTimers, remoteTimers) {
    const loc = sanitizeTimersBundle(localTimers);
    const rem = sanitizeTimersBundle(remoteTimers);
    const merged = {
      feed: rem.feed.updatedAt > loc.feed.updatedAt ? rem.feed : loc.feed,
      sleep: rem.sleep.updatedAt > loc.sleep.updatedAt ? rem.sleep : loc.sleep
    };
    return resolveDualRunningTimers(merged, Date.now());
  }

  /* ------------------------------------------------------------------------
     Custom More Types Management
     ------------------------------------------------------------------------ */
  function normalizeCustomType(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const label = sanitizeText(raw.label, 16);
    if (!label) return null;
    const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 40) : 'custom_' + generateId().slice(0, 8);
    return {
      id: id,
      label: label,
      emoji: sanitizeText(raw.emoji || '⭐', 4) || '⭐',
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
      deletedAt: raw.deletedAt != null && Number.isFinite(Number(raw.deletedAt)) ? Number(raw.deletedAt) : null
    };
  }

  function mergeCustomTypes(localList, remoteList) {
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

  /* ------------------------------------------------------------------------
     Handover Note, Capacity Warning & Archive/Purge Engine (v0.9)
     ------------------------------------------------------------------------ */
  function createEmptyHandover(updatedAt) {
    return {
      text: '',
      author: '',
      done: false,
      updatedAt: Number.isFinite(Number(updatedAt)) ? Number(updatedAt) : 0
    };
  }

  function normalizeHandover(raw) {
    if (!raw || typeof raw !== 'object') return createEmptyHandover(0);
    return {
      text: sanitizeText(raw.text || '', MAX_NOTE_LEN),
      author: sanitizeText(raw.author || '', 24),
      done: Boolean(raw.done),
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0
    };
  }

  function mergeHandover(localH, remoteH) {
    const loc = normalizeHandover(localH);
    const rem = normalizeHandover(remoteH);
    return rem.updatedAt > loc.updatedAt ? rem : loc;
  }

  function computeStorageStats(allRecords) {
    const list = Array.isArray(allRecords) ? allRecords : [];
    let activeCount = 0;
    let softDeletedCount = 0;
    for (let i = 0; i < list.length; i += 1) {
      if (!list[i]) continue;
      if (list[i].deletedAt) softDeletedCount += 1;
      else activeCount += 1;
    }
    let approxBytes = 0;
    try {
      approxBytes = JSON.stringify(list).length * 2; // UTF-16 localStorage footprint (single copy)
    } catch (_) {
      approxBytes = list.length * 420;
    }
    // Dual copy (primary + backup) inside ~5MB Safari localStorage -> safe budget ~2.3MB per copy
    const pctByCount = Math.round((list.length / 5000) * 100);
    const pctByBytes = Math.round((approxBytes / 2300000) * 100);
    const usagePct = Math.min(100, Math.max(pctByCount, pctByBytes));
    const shouldWarn = list.length >= CAPACITY_WARN_RECORDS || approxBytes >= CAPACITY_WARN_BYTES;
    const warningText = shouldWarn
      ? '記錄已累積 ' + list.length + ' 筆（約佔安全空間 ' + usagePct + '%），建議到「分享 → 一鍵封存」備份並清理舊資料。'
      : '';
    return {
      totalCount: list.length,
      activeCount: activeCount,
      softDeletedCount: softDeletedCount,
      approxBytes: approxBytes,
      approxKb: Math.max(1, Math.round(approxBytes / 1024)),
      usagePct: usagePct,
      shouldWarn: shouldWarn,
      warningText: warningText
    };
  }

  function pruneRecordsForArchive(allRecords, cutoffMs) {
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
      removedOldCount: removedOldCount,
      removedDeletedCount: removedDeletedCount,
      totalRemoved: removedOldCount + removedDeletedCount
    };
  }

  function applyRemotePurgeMeta(allRecords, purgeMeta) {
    if (!purgeMeta || typeof purgeMeta !== 'object') return Array.isArray(allRecords) ? allRecords : [];
    const purgedAt = Number(purgeMeta.purgedAt) || 0;
    const cutoffMs = Number(purgeMeta.cutoffMs) || 0;
    if (purgedAt <= 0) return Array.isArray(allRecords) ? allRecords : [];

    return (Array.isArray(allRecords) ? allRecords : []).filter(function (r) {
      if (!r) return false;
      const upd = Number(r.updatedAt) || 0;
      if (r.deletedAt && upd <= purgedAt) return false;
      const refTs = Number(r.endTime || r.timestamp) || 0;
      if (!r.deletedAt && cutoffMs > 0 && refTs < cutoffMs && upd <= purgedAt) return false;
      return true;
    });
  }

  /* ------------------------------------------------------------------------
     Safe Storage Engine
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
      if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22 || err.code === 1014) {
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
      const primary = rawGet(STORAGE_KEY);
      if (!primary.ok) {
        return {
          records: [],
          warning: primary.errorCode === 'privacy'
            ? '瀏覽器處於私密瀏覽模式，資料只會暫存於今次畫面，關閉後可能會遺失。'
            : '無法讀取本機儲存空間，資料暫存於記憶體中。',
          errorCode: primary.errorCode,
          recoveredFromBackup: false,
          migratedCount: 0
        };
      }

      if (primary.value != null) {
        const parsed = tryParseEnvelope(primary.value);
        if (parsed.valid) {
          return {
            records: parsed.records,
            warning: parsed.droppedCount > 0 ? '偵測到 ' + parsed.droppedCount + ' 筆損壞資料已自動略過。' : '',
            errorCode: null,
            recoveredFromBackup: false,
            migratedCount: 0
          };
        }

        const backup = rawGet(BACKUP_KEY);
        if (backup.ok && backup.value) {
          const bParsed = tryParseEnvelope(backup.value);
          if (bParsed.valid) {
            saveRecords(bParsed.records, { skipBackup: true });
            return {
              records: bParsed.records,
              warning: '原本記錄檔損壞，已自動從備份還原 ' + getActiveRecords(bParsed.records).length + ' 筆記錄。',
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

      // Automatic lossless migration from legacy milk-only storage keys
      for (let i = 0; i < LEGACY_RECORD_KEYS.length; i += 1) {
        const legacy = rawGet(LEGACY_RECORD_KEYS[i]);
        if (legacy.ok && legacy.value) {
          const lParsed = tryParseEnvelope(legacy.value);
          if (lParsed.valid && lParsed.records.length > 0) {
            saveRecords(lParsed.records);
            return {
              records: lParsed.records,
              warning: '',
              errorCode: null,
              recoveredFromBackup: false,
              migratedCount: lParsed.records.length
            };
          }
        }
      }

      return { records: [], warning: '', errorCode: null, recoveredFromBackup: false, migratedCount: 0 };
    }

    function saveRecords(records, opts) {
      const options = opts || {};
      const clean = sortRecordsDesc((Array.isArray(records) ? records : []).map(normalizeRecord).filter(Boolean));
      const envelope = { version: DATA_VERSION, updatedAt: Date.now(), records: clean };
      const serialized = JSON.stringify(envelope);
      const res = rawSet(STORAGE_KEY, serialized);

      if (!res.ok) {
        const msg = res.errorCode === 'quota'
          ? '本機儲存空間已滿，無法寫入！建議即刻匯出 JSON 備份。'
          : '無法寫入本機儲存（可能係私密瀏覽模式），資料只暫存於今次畫面。';
        return { ok: false, errorCode: res.errorCode, warning: msg, records: clean };
      }

      if (!options.skipBackup && (getActiveRecords(clean).length > 0 || options.forceUpdateBackup)) {
        rawSet(BACKUP_KEY, serialized);
      }
      return { ok: true, errorCode: null, warning: '', records: clean };
    }

    function getBackupMeta() {
      const res = rawGet(BACKUP_KEY);
      if (!res.ok || !res.value) return null;
      const parsed = tryParseEnvelope(res.value);
      if (!parsed.valid) return null;
      return {
        count: getActiveRecords(parsed.records).length,
        updatedAt: parsed.updatedAt,
        records: parsed.records
      };
    }

    function loadTimers() {
      const res = rawGet(TIMERS_KEY);
      if (res.ok && res.value) {
        try { return sanitizeTimersBundle(JSON.parse(res.value)); } catch (_) {}
      }
      // Migrate legacy running feed timer if any
      for (let i = 0; i < LEGACY_TIMER_KEYS.length; i += 1) {
        const leg = rawGet(LEGACY_TIMER_KEYS[i]);
        if (leg.ok && leg.value) {
          try {
            const t = sanitizeTimerState(JSON.parse(leg.value));
            return { feed: t, sleep: createIdleTimer(0) };
          } catch (_) {}
        }
      }
      return createDefaultTimers();
    }

    function saveTimers(bundle) {
      return rawSet(TIMERS_KEY, JSON.stringify(sanitizeTimersBundle(bundle)));
    }

    function loadCustomTypes() {
      const res = rawGet(CUSTOM_TYPES_KEY);
      if (!res.ok || !res.value) return [];
      try {
        const parsed = JSON.parse(res.value);
        return Array.isArray(parsed) ? parsed.map(normalizeCustomType).filter(Boolean) : [];
      } catch (_) {
        return [];
      }
    }

    function saveCustomTypes(list) {
      const clean = (Array.isArray(list) ? list : []).map(normalizeCustomType).filter(Boolean);
      return rawSet(CUSTOM_TYPES_KEY, JSON.stringify(clean));
    }

    function loadTheme() {
      const res = rawGet(THEME_KEY);
      if (res.ok && (res.value === 'light' || res.value === 'dark')) return res.value;
      for (let i = 0; i < LEGACY_THEME_KEYS.length; i += 1) {
        const leg = rawGet(LEGACY_THEME_KEYS[i]);
        if (leg.ok && (leg.value === 'light' || leg.value === 'dark')) return leg.value;
      }
      return null;
    }

    function saveTheme(theme) {
      if (theme !== 'light' && theme !== 'dark') return { ok: false };
      return rawSet(THEME_KEY, theme);
    }

    function loadHandover() {
      const res = rawGet(HANDOVER_KEY);
      if (!res.ok || !res.value) return createEmptyHandover(0);
      try { return normalizeHandover(JSON.parse(res.value)); } catch (_) { return createEmptyHandover(0); }
    }

    function saveHandover(h) {
      return rawSet(HANDOVER_KEY, JSON.stringify(normalizeHandover(h)));
    }

    function loadSyncConfig() {
      const res = rawGet(SYNC_CFG_KEY);
      if (!res.ok || !res.value) {
        return { url: '', secret: '', deviceName: '', lastSyncAt: 0, lastPurgedAt: 0, dirty: false };
      }
      try {
        const p = JSON.parse(res.value);
        return {
          url: typeof p.url === 'string' ? p.url.trim() : '',
          secret: typeof p.secret === 'string' ? p.secret : '',
          deviceName: typeof p.deviceName === 'string' ? p.deviceName.trim() : '',
          lastSyncAt: Number.isFinite(Number(p.lastSyncAt)) ? Number(p.lastSyncAt) : 0,
          lastPurgedAt: Number.isFinite(Number(p.lastPurgedAt)) ? Number(p.lastPurgedAt) : 0,
          dirty: Boolean(p.dirty)
        };
      } catch (_) {
        return { url: '', secret: '', deviceName: '', lastSyncAt: 0, lastPurgedAt: 0, dirty: false };
      }
    }

    function saveSyncConfig(cfg) {
      return rawSet(SYNC_CFG_KEY, JSON.stringify({
        url: typeof cfg.url === 'string' ? cfg.url.trim() : '',
        secret: typeof cfg.secret === 'string' ? cfg.secret : '',
        deviceName: typeof cfg.deviceName === 'string' ? cfg.deviceName.trim() : '',
        lastSyncAt: Number.isFinite(Number(cfg.lastSyncAt)) ? Number(cfg.lastSyncAt) : 0,
        lastPurgedAt: Number.isFinite(Number(cfg.lastPurgedAt)) ? Number(cfg.lastPurgedAt) : 0,
        dirty: Boolean(cfg.dirty)
      }));
    }

    return {
      isStorageAvailable: function () { return storageAvailable; },
      loadRecords: loadRecords,
      saveRecords: saveRecords,
      getBackupMeta: getBackupMeta,
      loadTimers: loadTimers,
      saveTimers: saveTimers,
      loadCustomTypes: loadCustomTypes,
      saveCustomTypes: saveCustomTypes,
      loadHandover: loadHandover,
      saveHandover: saveHandover,
      loadTheme: loadTheme,
      saveTheme: saveTheme,
      loadSyncConfig: loadSyncConfig,
      saveSyncConfig: saveSyncConfig
    };
  }

  /* ------------------------------------------------------------------------
     Filtering, History Grouping (Earliest -> Latest within each day) & Charts
     ------------------------------------------------------------------------ */
  function filterRecords(allRecords, options) {
    const opts = options || {};
    const active = getActiveRecords(allRecords);
    const category = opts.category || 'all';
    const range = opts.range || 'today';
    const selectedDateKey = opts.selectedDateKey || '';
    const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
    const todayKey = toLocalDateKey(nowMs);

    return active.filter(function (r) {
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

  /**
   * Group history records by date:
   * - Day groups ordered NEWEST DATE FIRST (so today is always at top)
   * - Within each day, records ordered EARLIEST (00:00) TO LATEST (23:59) per user spec
   */
  function getDiaperPhotosForDate(allRecords, dateKey) {
    const active = getActiveRecords(allRecords);
    const target = parseLocalDateKey(dateKey) ? dateKey : toLocalDateKey(Date.now());
    return sortRecordsAsc(active.filter(function (r) {
      return r.category === 'diaper' && Boolean(r.photoId) && toLocalDateKey(r.timestamp) === target;
    }));
  }

  function groupHistoryByDay(filteredRecords) {
    const map = new Map();
    const list = Array.isArray(filteredRecords) ? filteredRecords : [];

    for (let i = 0; i < list.length; i += 1) {
      const r = list[i];
      const dayKey = toLocalDateKey(r.timestamp);
      if (!map.has(dayKey)) map.set(dayKey, []);
      map.get(dayKey).push(r);
    }

    const sortedDayKeys = Array.from(map.keys()).sort(function (a, b) {
      return a < b ? 1 : (a > b ? -1 : 0);
    });

    return sortedDayKeys.map(function (dayKey) {
      return {
        dateKey: dayKey,
        records: sortRecordsAsc(map.get(dayKey))
      };
    });
  }

  function computeDashboardSummary(allRecords, timers, nowMs) {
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
      todayKey: todayKey,
      sinceFeedLabel: latestFeed ? formatSinceLabel(latestFeed.timestamp, now) : '--',
      sleepStateLabel: sleepStateLabel,
      todayMl: todayMl,
      todayFeedCount: todayFeedCount,
      todayWet: todayWet,
      todayDirty: todayDirty,
      latestBreast: latestBreast,
      latestRecord: active.length > 0 ? active[0] : null,
      latestWeight: latestWeight,
      latestHeight: latestHeight
    };
  }

  function computeChartSeries(allRecords, daysCount, nowMs) {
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
      sleepByDay.push({ dateKey: dk, label: dk.slice(5), nightH: nightH, dayH: dayH, totalH: totH });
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

    // Temperature points within range
    const minDateKey = dateKeys[0];
    const tempPoints = active
      .filter(function (r) {
        return r.category === 'health' && r.tempC != null && toLocalDateKey(r.timestamp) >= minDateKey;
      })
      .sort(function (a, b) { return a.timestamp - b.timestamp; })
      .map(function (r) {
        return { dateKey: toLocalDateKey(r.timestamp), label: toLocalDateKey(r.timestamp).slice(5), value: r.tempC };
      });

    // Growth points (use ALL history up to latest 12 measurements for meaningful growth trend)
    function extractGrowth(metricKey) {
      return active
        .filter(function (r) { return r.category === 'health' && r[metricKey] != null; })
        .sort(function (a, b) { return a.timestamp - b.timestamp; })
        .slice(-12)
        .map(function (r) {
          return { dateKey: toLocalDateKey(r.timestamp), label: toLocalDateKey(r.timestamp).slice(5), value: r[metricKey] };
        });
    }

    return {
      days: days,
      milkByDay: milkByDay,
      avgMilkMl: milkDaysActive > 0 ? Math.round(totalMilk / milkDaysActive) : 0,
      sleepByDay: sleepByDay,
      avgSleepHrs: sleepDaysActive > 0 ? Math.round((totalSleepHrs / sleepDaysActive) * 10) / 10 : 0,
      tempPoints: tempPoints,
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

  /* ------------------------------------------------------------------------
     Duplicate-Submit Guard & Export / Sync Serializers
     ------------------------------------------------------------------------ */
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
      releaseInFlight: function () { inFlight = false; },
      isLocked: function (nowMs) {
        const now = Number.isFinite(nowMs) ? nowMs : Date.now();
        return inFlight || now < lockedUntil;
      }
    };
  }

  function buildShareText(allRecords, rangeLabel) {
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

  function buildCsv(allRecords) {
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
    return typeof Buffer !== 'undefined' ? Buffer.from(str, 'utf8').toString('base64') : str;
  }

  function base64DecodeUtf8(b64) {
    if (typeof atob === 'function' && typeof TextDecoder !== 'undefined') {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return typeof Buffer !== 'undefined' ? Buffer.from(b64, 'base64').toString('utf8') : b64;
  }

  function encodeOfflineSyncCode(records) {
    const payload = JSON.stringify({
      version: DATA_VERSION,
      updatedAt: Date.now(),
      records: sortRecordsDesc(records)
    });
    return 'BMV2:' + base64EncodeUtf8(payload);
  }

  function decodeOfflineSyncInput(rawText) {
    const trimmed = String(rawText == null ? '' : rawText).trim();
    if (!trimmed) return { valid: false, records: [], error: '請先貼上同步碼或 JSON 內容' };
    let jsonStr = trimmed;
    if (trimmed.indexOf('BMV2:') === 0 || trimmed.indexOf('BMV1:') === 0) {
      try {
        jsonStr = base64DecodeUtf8(trimmed.slice(5).trim());
      } catch (_) {
        return { valid: false, records: [], error: '同步碼格式無效，請確認完整複製' };
      }
    }
    try {
      const parsed = JSON.parse(jsonStr);
      const checked = validateStoreEnvelope(parsed);
      if (!checked.valid) return { valid: false, records: [], error: '資料結構無效' };
      return { valid: true, records: checked.records, error: '' };
    } catch (_) {
      return { valid: false, records: [], error: '無法解析 JSON 內容' };
    }
  }

  function encodeFamilyInvite(url, secret) {
    const cleanUrl = String(url || '').trim();
    const cleanSecret = String(secret || '').trim();
    if (!cleanUrl || !cleanSecret) return '';
    return 'BBSYNC1:' + base64EncodeUtf8(JSON.stringify({ url: cleanUrl, secret: cleanSecret }));
  }

  function decodeFamilyInvite(code) {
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

  const BabyCore = {
    APP_VERSION: APP_VERSION,
    DATA_VERSION: DATA_VERSION,
    STORAGE_KEY: STORAGE_KEY,
    BACKUP_KEY: BACKUP_KEY,
    TIMERS_KEY: TIMERS_KEY,
    CUSTOM_TYPES_KEY: CUSTOM_TYPES_KEY,
    HANDOVER_KEY: HANDOVER_KEY,
    THEME_KEY: THEME_KEY,
    SYNC_CFG_KEY: SYNC_CFG_KEY,
    CAPACITY_WARN_RECORDS: CAPACITY_WARN_RECORDS,
    CAPACITY_WARN_BYTES: CAPACITY_WARN_BYTES,
    HANDOVER_PRESETS: HANDOVER_PRESETS,
    MIN_ML: MIN_ML,
    MAX_ML: MAX_ML,
    MAX_NOTE_LEN: MAX_NOTE_LEN,
    SUBMIT_LOCK_MS: SUBMIT_LOCK_MS,
    CATEGORIES: CATEGORIES,
    FEED_MODES: FEED_MODES,
    BREAST_SIDES: BREAST_SIDES,
    MILK_TYPES: MILK_TYPES,
    DIAPER_TYPES: DIAPER_TYPES,
    URINE_COLORS: URINE_COLORS,
    POOP_COLORS: POOP_COLORS,
    SLEEP_TAGS: SLEEP_TAGS,
    CARE_TAGS: CARE_TAGS,
    BUILTIN_MORE_TYPES: BUILTIN_MORE_TYPES,
    generateId: generateId,
    escapeHtml: escapeHtml,
    pad2: pad2,
    toLocalDateKey: toLocalDateKey,
    parseLocalDateKey: parseLocalDateKey,
    getLocalDayBounds: getLocalDayBounds,
    shiftDateKey: shiftDateKey,
    formatTimeHM: formatTimeHM,
    formatTimerClock: formatTimerClock,
    formatDurationLabel: formatDurationLabel,
    formatSinceLabel: formatSinceLabel,
    clampMl: clampMl,
    sanitizeText: sanitizeText,
    sanitizeNote: sanitizeNote,
    validateAmount: validateAmount,
    validateDecimalRange: validateDecimalRange,
    validateDurationMinutes: validateDurationMinutes,
    classifySleepKind: classifySleepKind,
    normalizeRecord: normalizeRecord,
    getActiveRecords: getActiveRecords,
    sortRecordsDesc: sortRecordsDesc,
    sortRecordsAsc: sortRecordsAsc,
    splitIntervalByLocalDay: splitIntervalByLocalDay,
    splitSleepByLocalDay: splitSleepByLocalDay,
    getTimelineDataForDate: getTimelineDataForDate,
    layoutTimelineEvents: layoutTimelineEvents,
    formatRecordShortSummary: formatRecordShortSummary,
    validateStoreEnvelope: validateStoreEnvelope,
    softDeleteRecord: softDeleteRecord,
    restoreSoftDeletedRecord: restoreSoftDeletedRecord,
    mergeRecordsById: mergeRecordsById,
    createIdleTimer: createIdleTimer,
    createDefaultTimers: createDefaultTimers,
    sanitizeTimerState: sanitizeTimerState,
    sanitizeTimersBundle: sanitizeTimersBundle,
    startTimer: startTimer,
    stopTimer: stopTimer,
    resetTimer: resetTimer,
    getTimerElapsedMs: getTimerElapsedMs,
    canStartTimer: canStartTimer,
    resolveDualRunningTimers: resolveDualRunningTimers,
    mergeTimers: mergeTimers,
    normalizeCustomType: normalizeCustomType,
    mergeCustomTypes: mergeCustomTypes,
    createEmptyHandover: createEmptyHandover,
    normalizeHandover: normalizeHandover,
    mergeHandover: mergeHandover,
    computeStorageStats: computeStorageStats,
    pruneRecordsForArchive: pruneRecordsForArchive,
    applyRemotePurgeMeta: applyRemotePurgeMeta,
    createSafeStorage: createSafeStorage,
    filterRecords: filterRecords,
    getDiaperPhotosForDate: getDiaperPhotosForDate,
    groupHistoryByDay: groupHistoryByDay,
    computeDashboardSummary: computeDashboardSummary,
    computeChartSeries: computeChartSeries,
    createSubmitGuard: createSubmitGuard,
    buildShareText: buildShareText,
    buildCsv: buildCsv,
    encodeOfflineSyncCode: encodeOfflineSyncCode,
    decodeOfflineSyncInput: decodeOfflineSyncInput,
    encodeFamilyInvite: encodeFamilyInvite,
    decodeFamilyInvite: decodeFamilyInvite
  };

  global.BabyCore = BabyCore;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BabyCore;
  }
})(typeof window !== 'undefined' ? window : globalThis);
