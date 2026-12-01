/**
 * BB成長記錄表 — Google Sheets 免費 5 人同步後端 (Apps Script)
 * 設定方法：
 * 1. 喺 Google Drive 開一張新嘅 Google 試算表
 * 2. 頂部選單按「擴充功能」→「Apps Script」
 * 3. 清空預設內容，貼上本檔全部程式碼，並修改下面 FAMILY_SECRET 做你嘅家庭密碼
 * 4. 按右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *    - 執行身分：我 (Me)
 *    - 誰可以存取：所有人 (Anyone)
 * 5. 按「部署」並授權，複製生成嘅「網頁應用程式網址」，貼入 App 右上角「☁️ 同步」即可！
 */

const FAMILY_SECRET = '123456'; // ← 建議改成你哋家庭專用嘅 6–12 位密碼

const SHEET_RECORDS = 'Records';
const SHEET_STATE = 'State';

function doGet(e) {
  return jsonOut({ ok: true, message: 'BB成長記錄表同步服務運作中 (請透過 App POST 同步)' });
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
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const recSheet = ensureRecordsSheet_(ss);
    const stateSheet = ensureStateSheet_(ss);

    // 1. Read existing records from sheet
    const serverMap = readRecordsMap_(recSheet);

    // 2. Merge incoming records (Last-Write-Wins by updatedAt, preserves deletedAt soft-deletes)
    const incoming = Array.isArray(body.records) ? body.records : [];
    let dirtyRecords = false;

    for (var i = 0; i < incoming.length; i++) {
      var item = incoming[i];
      if (!item || typeof item.id !== 'string' || !item.id) continue;
      var incUpdated = Number(item.updatedAt) || 0;
      var existing = serverMap[item.id];
      if (!existing || incUpdated > (Number(existing.updatedAt) || 0)) {
        serverMap[item.id] = item;
        dirtyRecords = true;
      }
    }

    if (dirtyRecords) {
      writeRecordsMap_(recSheet, serverMap);
    }

    // 3. Merge timers (cross-device handoff) & custom types
    const serverState = readState_(stateSheet);
    const timerMergeRes = mergeTimers_(serverState.timers, body.timers);
    const mergedTimers = timerMergeRes.timers;
    const mergedCustom = mergeCustomTypes_(serverState.customTypes, body.customTypes);
    writeState_(stateSheet, { timers: mergedTimers, customTypes: mergedCustom });

    // 4. Return authoritative merged snapshot
    const allRecords = Object.keys(serverMap).map(function (k) { return serverMap[k]; });
    return jsonOut({
      ok: true,
      serverTime: Date.now(),
      records: allRecords,
      timers: mergedTimers,
      customTypes: mergedCustom,
      conflictWarning: timerMergeRes.conflictWarning || ''
    });
  } catch (err) {
    return jsonOut({ ok: false, error: '同步處理失敗：' + String(err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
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
  var result = { timers: {}, customTypes: [] };
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return result;
  var vals = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  for (var i = 0; i < vals.length; i++) {
    try {
      if (vals[i][0] === 'timers' && vals[i][1]) result.timers = JSON.parse(vals[i][1]);
      if (vals[i][0] === 'customTypes' && vals[i][1]) result.customTypes = JSON.parse(vals[i][1]);
    } catch (_) {}
  }
  return result;
}

function writeState_(sheet, state) {
  sheet.clearContents();
  sheet.appendRow(['key', 'json']);
  sheet.getRange(2, 1, 2, 2).setValues([
    ['timers', JSON.stringify(state.timers || {})],
    ['customTypes', JSON.stringify(state.customTypes || [])]
  ]);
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

  // Enforce mutual exclusion: feed & sleep can NEVER both be running simultaneously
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
