/**
 * BB成長記錄表 — Google Sheets 多人免費同步後端 (Apps Script v0.9)
 * 支援：
 * 1. 日常記錄同步（Records 分頁）＋雙計時互斥＋交更便條（State 分頁）
 * 2. 一鍵封存舊記錄及徹底清除軟刪除殘留（action: 'archivePurge'，含跨機防復活 purgeMeta）
 * 3. 換片相片自動存取 Google Drive（BB成長記錄_換片相片 資料夾）
 * 4. 獨立成長檔案模組同步（Growth 分頁：疫苗接種・發展里程碑・加固試食）
 *
 * 更新方法（已設定過同步者）：
 * 1. 貼上本檔覆蓋程式碼.gs，記得保留你原本設定嘅 FAMILY_SECRET 家庭密碼
 * 2. 按儲存 → 右上角「部署」→「管理部署作業」→ 鉛筆編輯 →「版本」揀「新版本」→ 拉落底按「部署」
 * （沿用現有試算表與 Drive 權限，無須更改同步網址或重連家人手機）
 */

const FAMILY_SECRET = '123456'; // ← 改成你哋家庭專用嘅 6–12 位密碼（切勿將真實密碼公開放上 GitHub）

const SHEET_RECORDS = 'Records';
const SHEET_STATE = 'State';
const SHEET_GROWTH = 'Growth';

function doGet(e) {
  return jsonOut({ ok: true, version: 'v0.9', message: 'BB成長記錄表同步服務運作中 (請透過 App POST 同步)' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonOut({ ok: false, error: '伺服器忙碌，請幾秒後自動重試' });
  }

  try {
    const rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(rawBody);

    if (!body || String(body.secret || '') !== String(FAMILY_SECRET)) {
      return jsonOut({ ok: false, error: '家庭同步密碼錯誤' });
    }

    if (body.action === 'uploadPhoto') return handleUploadPhoto_(body);
    if (body.action === 'getPhoto') return handleGetPhoto_(body);
    if (body.action === 'archivePurge') return handleArchivePurge_(body);
    if (body.action === 'syncGrowth') return handleSyncGrowth_(body);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const recSheet = ensureRecordsSheet_(ss);
    const stateSheet = ensureStateSheet_(ss);

    // 1. Read existing records & state (including purgeMeta to stop stale clients resurrecting purged rows)
    const serverMap = readRecordsMap_(recSheet);
    const serverState = readState_(stateSheet);
    const purgeMeta = serverState.purgeMeta || { purgedAt: 0, cutoffMs: 0 };

    // 2. Merge incoming records (Last-Write-Wins by updatedAt; skip items already purged by archivePurge)
    const incoming = Array.isArray(body.records) ? body.records : [];
    let dirtyRecords = false;

    for (var i = 0; i < incoming.length; i++) {
      var item = incoming[i];
      if (!item || typeof item.id !== 'string' || !item.id) continue;
      var incUpdated = Number(item.updatedAt) || 0;

      // Prevent stale phones from re-uploading purged tombstones or archived old records
      if (purgeMeta.purgedAt > 0 && incUpdated <= purgeMeta.purgedAt) {
        if (item.deletedAt) continue;
        var itemRefTs = Number(item.endTime || item.timestamp) || 0;
        if (purgeMeta.cutoffMs > 0 && itemRefTs < purgeMeta.cutoffMs) continue;
      }

      var existing = serverMap[item.id];
      if (!existing || incUpdated > (Number(existing.updatedAt) || 0)) {
        serverMap[item.id] = item;
        dirtyRecords = true;
      }
    }

    if (dirtyRecords) {
      writeRecordsMap_(recSheet, serverMap);
    }

    // 3. Merge timers (cross-device handoff), custom types & handover note
    const timerMergeRes = mergeTimers_(serverState.timers, body.timers);
    const mergedTimers = timerMergeRes.timers;
    const mergedCustom = mergeCustomTypes_(serverState.customTypes, body.customTypes);
    const mergedHandover = mergeHandover_(serverState.handover, body.handover);

    writeState_(stateSheet, {
      timers: mergedTimers,
      customTypes: mergedCustom,
      handover: mergedHandover,
      purgeMeta: purgeMeta
    });

    // 4. Return authoritative merged snapshot
    const allRecords = Object.keys(serverMap).map(function (k) { return serverMap[k]; });
    return jsonOut({
      ok: true,
      serverTime: Date.now(),
      records: allRecords,
      timers: mergedTimers,
      customTypes: mergedCustom,
      handover: mergedHandover,
      purgeMeta: purgeMeta,
      conflictWarning: timerMergeRes.conflictWarning || ''
    });
  } catch (err) {
    return jsonOut({ ok: false, error: '同步處理失敗：' + String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

function handleArchivePurge_(body) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var recSheet = ensureRecordsSheet_(ss);
  var stateSheet = ensureStateSheet_(ss);

  var serverMap = readRecordsMap_(recSheet);
  var serverState = readState_(stateSheet);
  var cutoffMs = Number(body.cutoffMs) || 0;
  var now = Date.now();

  var keptMap = {};
  var removedOld = 0;
  var removedDeleted = 0;

  Object.keys(serverMap).forEach(function (k) {
    var rec = serverMap[k];
    if (!rec) return;
    if (rec.deletedAt) {
      removedDeleted += 1;
      return;
    }
    var refTs = Number(rec.endTime || rec.timestamp) || 0;
    if (cutoffMs > 0 && refTs < cutoffMs) {
      removedOld += 1;
      return;
    }
    keptMap[k] = rec;
  });

  writeRecordsMap_(recSheet, keptMap);

  var newPurgeMeta = {
    purgedAt: now,
    cutoffMs: cutoffMs,
    by: String(body.deviceName || '未命名裝置').slice(0, 24)
  };
  writeState_(stateSheet, {
    timers: serverState.timers || {},
    customTypes: serverState.customTypes || [],
    handover: serverState.handover || { text: '', author: '', done: false, updatedAt: 0 },
    purgeMeta: newPurgeMeta
  });

  var keptList = Object.keys(keptMap).map(function (k) { return keptMap[k]; });
  return jsonOut({
    ok: true,
    serverTime: now,
    records: keptList,
    purgeMeta: newPurgeMeta,
    removedOldCount: removedOld,
    removedDeletedCount: removedDeleted
  });
}

function handleSyncGrowth_(body) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ensureGrowthSheet_(ss);
  var serverMap = readGrowthMap_(sheet);
  var incoming = Array.isArray(body.items) ? body.items : [];
  var dirty = false;

  for (var i = 0; i < incoming.length; i++) {
    var item = incoming[i];
    if (!item || typeof item.id !== 'string' || !item.id) continue;
    var incUpd = Number(item.updatedAt) || 0;
    var prev = serverMap[item.id];
    if (!prev || incUpd > (Number(prev.updatedAt) || 0)) {
      serverMap[item.id] = item;
      dirty = true;
    }
  }

  if (dirty) {
    writeGrowthMap_(sheet, serverMap);
  }

  var allItems = Object.keys(serverMap).map(function (k) { return serverMap[k]; });
  return jsonOut({
    ok: true,
    serverTime: Date.now(),
    items: allItems
  });
}

function ensureRecordsSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_RECORDS);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_RECORDS);
    sheet.appendRow(['id', 'category', 'localDate', 'localTime', 'summary', 'updatedAt', 'deletedAt', 'json']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureStateSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_STATE);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_STATE);
    sheet.appendRow(['key', 'json']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureGrowthSheet_(ss) {
  var sheet = ss.getSheetByName(SHEET_GROWTH);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_GROWTH);
    sheet.appendRow(['id', 'kind', 'date', 'title', 'status', 'updatedAt', 'deletedAt', 'json']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readRecordsMap_(sheet) {
  var map = {};
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return map;
  var values = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
  for (var i = 0; i < values.length; i++) {
    var jsonStr = values[i][7];
    if (!jsonStr) continue;
    try {
      var rec = JSON.parse(jsonStr);
      if (rec && rec.id) map[rec.id] = rec;
    } catch (_) {}
  }
  return map;
}

function writeRecordsMap_(sheet, map) {
  var list = Object.keys(map).map(function (k) { return map[k]; });
  list.sort(function (a, b) { return (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0); });

  var tz = Session.getScriptTimeZone() || 'Asia/Hong_Kong';
  var rows = list.map(function (rec) {
    var d = new Date(Number(rec.timestamp) || Date.now());
    var dateStr = Utilities.formatDate(d, tz, 'yyyy-MM-dd');
    var timeStr = Utilities.formatDate(d, tz, 'HH:mm');
    var summary = buildRowSummary_(rec);
    return [
      rec.id,
      rec.category || '',
      dateStr,
      timeStr,
      summary,
      Number(rec.updatedAt) || 0,
      rec.deletedAt ? Number(rec.deletedAt) : '',
      JSON.stringify(rec)
    ];
  });

  sheet.clearContents();
  sheet.appendRow(['id', 'category', 'localDate', 'localTime', 'summary', 'updatedAt', 'deletedAt', 'json']);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 8).setValues(rows);
  }
}

function readGrowthMap_(sheet) {
  var map = {};
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return map;
  var values = sheet.getRange(2, 1, lastRow - 1, 8).getValues();
  for (var i = 0; i < values.length; i++) {
    var jsonStr = values[i][7];
    if (!jsonStr) continue;
    try {
      var item = JSON.parse(jsonStr);
      if (item && item.id) map[item.id] = item;
    } catch (_) {}
  }
  return map;
}

function writeGrowthMap_(sheet, map) {
  var list = Object.keys(map).map(function (k) { return map[k]; });
  list.sort(function (a, b) { return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0); });

  var rows = list.map(function (it) {
    return [
      it.id,
      it.kind || '',
      it.date || '',
      it.title || it.foodName || '',
      it.deletedAt ? '[已刪除]' : (it.status || it.reaction || ''),
      Number(it.updatedAt) || 0,
      it.deletedAt ? Number(it.deletedAt) : '',
      JSON.stringify(it)
    ];
  });

  sheet.clearContents();
  sheet.appendRow(['id', 'kind', 'date', 'title', 'status', 'updatedAt', 'deletedAt', 'json']);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, 8).setValues(rows);
  }
}

function buildRowSummary_(r) {
  if (r.deletedAt) return '[已刪除]';
  if (r.category === 'feed') return (r.amountMl > 0 ? r.amountMl + 'ml' : '親餵') + (r.note ? ' ' + r.note : '');
  if (r.category === 'sleep') return '瞓覺 ' + Math.round((Number(r.durationSec) || 0) / 60) + '分';
  if (r.category === 'diaper') return '換片:' + (r.diaperType || '') + (r.poopColor ? '(' + r.poopColor + ')' : '');
  if (r.category === 'health') {
    var p = [];
    if (r.tempC) p.push(r.tempC + '°C');
    if (r.weightKg) p.push(r.weightKg + 'kg');
    if (r.heightCm) p.push(r.heightCm + 'cm');
    if (r.headCm) p.push('頭' + r.headCm + 'cm');
    return p.join(' ');
  }
  return (r.subLabel || r.subType || '更多') + (r.detailText ? ' ' + r.detailText : '');
}

function readState_(sheet) {
  var result = {
    timers: {},
    customTypes: [],
    handover: { text: '', author: '', done: false, updatedAt: 0 },
    purgeMeta: { purgedAt: 0, cutoffMs: 0 }
  };
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return result;
  var vals = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (var i = 0; i < vals.length; i++) {
    try {
      if (vals[i][0] === 'timers' && vals[i][1]) result.timers = JSON.parse(vals[i][1]);
      if (vals[i][0] === 'customTypes' && vals[i][1]) result.customTypes = JSON.parse(vals[i][1]);
      if (vals[i][0] === 'handover' && vals[i][1]) result.handover = JSON.parse(vals[i][1]);
      if (vals[i][0] === 'purgeMeta' && vals[i][1]) result.purgeMeta = JSON.parse(vals[i][1]);
    } catch (_) {}
  }
  return result;
}

function writeState_(sheet, state) {
  sheet.clearContents();
  sheet.appendRow(['key', 'json']);
  sheet.getRange(2, 1, 4, 2).setValues([
    ['timers', JSON.stringify(state.timers || {})],
    ['customTypes', JSON.stringify(state.customTypes || [])],
    ['handover', JSON.stringify(state.handover || { text: '', author: '', done: false, updatedAt: 0 })],
    ['purgeMeta', JSON.stringify(state.purgeMeta || { purgedAt: 0, cutoffMs: 0 })]
  ]);
}

function mergeHandover_(serverH, clientH) {
  var s = serverH && typeof serverH === 'object' ? serverH : { text: '', author: '', done: false, updatedAt: 0 };
  var c = clientH && typeof clientH === 'object' ? clientH : { text: '', author: '', done: false, updatedAt: 0 };
  return (Number(c.updatedAt) || 0) > (Number(s.updatedAt) || 0) ? c : s;
}

function mergeTimers_(serverTimers, clientTimers) {
  var out = {};
  var keys = ['feed', 'sleep'];
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var s = serverTimers && serverTimers[k] ? serverTimers[k] : { status: 'idle', startTime: null, endTime: null, updatedAt: 0 };
    var c = clientTimers && clientTimers[k] ? clientTimers[k] : { status: 'idle', startTime: null, endTime: null, updatedAt: 0 };
    out[k] = (Number(c.updatedAt) || 0) > (Number(s.updatedAt) || 0) ? c : s;
  }

  var conflictWarning = '';
  if (out.feed.status === 'running' && out.sleep.status === 'running') {
    var now = Date.now();
    if ((Number(out.feed.startTime) || 0) <= (Number(out.sleep.startTime) || 0)) {
      out.sleep = { status: 'idle', startTime: null, endTime: null, updatedAt: Math.max(now, (Number(out.sleep.updatedAt) || 0) + 1) };
      conflictWarning = '另一位家人正進行餵奶計時，已自動阻止同時開始瞓覺';
    } else {
      out.feed = { status: 'idle', startTime: null, endTime: null, updatedAt: Math.max(now, (Number(out.feed.updatedAt) || 0) + 1) };
      conflictWarning = '另一位家人正進行瞓覺計時，已自動阻止同時開始餵奶';
    }
  }

  return { timers: out, conflictWarning: conflictWarning };
}

function mergeCustomTypes_(serverList, clientList) {
  var map = {};
  var all = (Array.isArray(serverList) ? serverList : []).concat(Array.isArray(clientList) ? clientList : []);
  for (var i = 0; i < all.length; i++) {
    var item = all[i];
    if (!item || !item.id) continue;
    var prev = map[item.id];
    if (!prev || (Number(item.updatedAt) || 0) > (Number(prev.updatedAt) || 0)) {
      map[item.id] = item;
    }
  }
  return Object.keys(map).map(function (k) { return map[k]; });
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function getOrCreatePhotoFolder_() {
  var name = 'BB成長記錄_換片相片';
  var it = DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(name);
}

function handleUploadPhoto_(body) {
  try {
    var photoId = String(body.photoId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!photoId || !body.base64) return jsonOut({ ok: false, error: '相片資料不完整' });
    var folder = getOrCreatePhotoFolder_();
    var fileName = String(body.fileName || (photoId + '.jpg')).replace(/[\\/:*?"<>|]/g, '_');
    var existing = folder.getFilesByName(fileName);
    var file = existing.hasNext() ? existing.next() : folder.createFile(Utilities.newBlob(Utilities.base64Decode(String(body.base64)), String(body.mimeType || 'image/jpeg'), fileName));
    file.setDescription('photoId:' + photoId);
    return jsonOut({ ok: true, photoId: photoId, fileId: file.getId() });
  } catch (err) {
    return jsonOut({ ok: false, error: '上載相片至 Google Drive 失敗：' + String(err && err.message ? err.message : err) });
  }
}

function handleGetPhoto_(body) {
  try {
    var photoId = String(body.photoId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!photoId) return jsonOut({ ok: false, error: '缺少相片編號' });
    var folder = getOrCreatePhotoFolder_();
    var files = folder.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      if ((f.getDescription() || '').indexOf('photoId:' + photoId) !== -1 || (f.getName() || '').indexOf(photoId) !== -1) {
        return jsonOut({
          ok: true,
          photoId: photoId,
          fileId: f.getId(),
          dataUrl: 'data:' + (f.getMimeType() || 'image/jpeg') + ';base64,' + Utilities.base64Encode(f.getBlob().getBytes())
        });
      }
    }
    return jsonOut({ ok: false, error: '搵唔到該張相片' });
  } catch (err) {
    return jsonOut({ ok: false, error: '讀取相片失敗：' + String(err && err.message ? err.message : err) });
  }
}
