/* ==========================================================================
   BB成長記錄表 v1.0 — tests/tests.js（原生 ES Module 瀏覽器自動化測試套件）
   ========================================================================== */

import * as Utils from '../core/utils.js';
import { createUnifiedDB } from '../core/db.js';

const tests = [];

function test(name, fn) {
  tests.push({ name, fn });
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || '斷言失敗');
}

function assertEqual(actual, expected, msg) {
  if (actual !== expected) {
    throw new Error((msg || '數值不相符') + '：預期 ' + JSON.stringify(expected) + '，實際 ' + JSON.stringify(actual));
  }
}

/* ==================== 1. Core Version & Validation ==================== */

test('01. 版本號必須正確為 v1.1 且資料庫名稱鎖定 baby-tracker-unified.v1', () => {
  assertEqual(Utils.APP_VERSION, 'v1.1');
  assertEqual(Utils.UNIFIED_DB_NAME, 'baby-tracker-unified.v1');
});

test('02. 瓶餵奶量驗證：接受 1–500 整數，拒絕 0、小數、超上限；親餵允許 0', () => {
  assertEqual(Utils.validateAmount('120', 'formula').valid, true);
  assertEqual(Utils.validateAmount('0', 'formula').valid, false);
  assertEqual(Utils.validateAmount('12.5', 'formula').valid, false);
  assertEqual(Utils.validateAmount('501', 'formula').valid, false);
  assertEqual(Utils.validateAmount('', 'direct').valid, true);
  assertEqual(Utils.validateAmount('0', 'direct').amountMl, 0);
});

test('03. 親餵左右邊記錄標準化與摘要顯示', () => {
  const rec = Utils.normalizeRecord({
    category: 'feed',
    feedMode: 'breast',
    breastSide: 'right',
    timestamp: Date.now()
  });
  assert(rec && rec.feedMode === 'breast' && rec.milkType === 'direct' && rec.breastSide === 'right');
  assert(Utils.formatRecordShortSummary(rec).includes('親餵（右邊）'));
});

test('04. 換片尿屎異常警報欄位標準化與 photoId 100% 保留', () => {
  const rec = Utils.normalizeRecord({
    category: 'diaper',
    diaperType: 'both',
    urineColor: 'dark_yellow',
    poopColor: 'abnormal',
    photoId: 'dp_20261202_0930_abc123',
    timestamp: Date.now()
  });
  assertEqual(rec.urineColor, 'dark_yellow');
  assertEqual(rec.poopColor, 'abnormal');
  assertEqual(rec.photoId, 'dp_20261202_0930_abc123');
});

test('05. 更多 → 筆記支援 500 字上限，一般類別限制 120 字', () => {
  const longText = '字'.repeat(480);
  const noteRec = Utils.normalizeRecord({
    category: 'more',
    subType: 'note_entry',
    note: longText,
    timestamp: Date.now()
  });
  const feedRec = Utils.normalizeRecord({
    category: 'feed',
    amountMl: 90,
    note: longText,
    timestamp: Date.now()
  });
  assertEqual(noteRec.note.length, 480);
  assertEqual(feedRec.note.length, 120);
});

/* ==================== 2. Midnight Splitting & 24H Proportional Layout ==================== */

test('06. 跨午夜瞓覺自動拆分為兩日獨立片段', () => {
  const start = new Date(2026, 11, 1, 22, 30, 0).getTime();
  const end = new Date(2026, 11, 2, 2, 15, 0).getTime();
  const sleepRec = Utils.normalizeRecord({
    id: 's1',
    category: 'sleep',
    startTime: start,
    endTime: end,
    timestamp: end
  });
  const segs = Utils.splitSleepByLocalDay(sleepRec);
  assertEqual(segs.length, 2);
  assertEqual(segs[0].dateKey, '2026-12-01');
  assertEqual(segs[0].endLabel, '24:00');
  assertEqual(segs[1].dateKey, '2026-12-02');
  assertEqual(segs[1].startLabel, '00:00');
});

test('07. 跨午夜計時食奶：兩日時間線均顯示色塊，但奶量 ml 只計入完成日', () => {
  const start = new Date(2026, 11, 1, 23, 50, 0).getTime();
  const end = new Date(2026, 11, 2, 0, 15, 0).getTime();
  const rec = Utils.normalizeRecord({
    id: 'f_cross',
    category: 'feed',
    amountMl: 150,
    milkType: 'formula',
    startTime: start,
    endTime: end,
    timestamp: end
  });
  const d1 = Utils.getTimelineDataForDate([rec], '2026-12-01');
  const d2 = Utils.getTimelineDataForDate([rec], '2026-12-02');
  assertEqual(d1.events.length, 1);
  assertEqual(d1.summary.totalMilkMl, 0);
  assertEqual(d2.events.length, 1);
  assertEqual(d2.summary.totalMilkMl, 150);
});

test('08. 24H 統一時間線重疊事件自動左右並排，無重疊佔滿 100%', () => {
  const laid = Utils.layoutTimelineEvents([
    { hasDuration: true, startHour: 10, endHour: 11 },
    { hasDuration: false, startHour: 10.5, endHour: 10.5 },
    { hasDuration: false, startHour: 14, endHour: 14 }
  ], 44);
  assertEqual(laid[0].colCount, 2);
  assertEqual(laid[1].colCount, 2);
  assertEqual(laid[2].colCount, 1);
});

/* ==================== 3. Dual-Timer Mutex & History Ordering ==================== */

test('09. 食奶／瞓覺計時器絕對互斥與離線雙開衝突仲裁（保留較早開始項）', () => {
  const t1 = 1700000000000;
  const t2 = 1700000060000;
  const timers = {
    feed: Utils.startTimer(t1),
    sleep: Utils.createIdleTimer(0)
  };
  assertEqual(Utils.canStartTimer(timers, 'sleep').allowed, false);

  const conflict = Utils.resolveDualRunningTimers({
    feed: Utils.startTimer(t1),
    sleep: Utils.startTimer(t2)
  }, t2 + 1000);
  assertEqual(conflict.conflictResolved, true);
  assertEqual(conflict.feed.status, 'running');
  assertEqual(conflict.sleep.status, 'idle');
});

test('10. 過往清單分組：最新日子排最頂，同日由早到晚排序', () => {
  const r1 = Utils.normalizeRecord({ id: 'a', category: 'feed', amountMl: 60, timestamp: new Date(2026, 11, 2, 14, 0).getTime() });
  const r2 = Utils.normalizeRecord({ id: 'b', category: 'feed', amountMl: 90, timestamp: new Date(2026, 11, 2, 8, 0).getTime() });
  const r3 = Utils.normalizeRecord({ id: 'c', category: 'feed', amountMl: 120, timestamp: new Date(2026, 11, 1, 20, 0).getTime() });
  const groups = Utils.groupHistoryByDay([r1, r2, r3]);
  assertEqual(groups[0].dateKey, '2026-12-02');
  assertEqual(groups[0].records[0].id, 'b');
  assertEqual(groups[0].records[1].id, 'a');
  assertEqual(groups[1].dateKey, '2026-12-01');
});

test('11. 當日換片相簿篩選：按時間由早到晚只抽取附相片記錄', () => {
  const d1 = Utils.normalizeRecord({ id: 'd1', category: 'diaper', diaperType: 'wet', photoId: 'p2', timestamp: new Date(2026, 11, 2, 16, 0).getTime() });
  const d2 = Utils.normalizeRecord({ id: 'd2', category: 'diaper', diaperType: 'dirty', photoId: 'p1', timestamp: new Date(2026, 11, 2, 9, 0).getTime() });
  const d3 = Utils.normalizeRecord({ id: 'd3', category: 'diaper', diaperType: 'wet', timestamp: new Date(2026, 11, 2, 12, 0).getTime() });
  const photos = Utils.getDiaperPhotosForDate([d1, d2, d3], '2026-12-02');
  assertEqual(photos.length, 2);
  assertEqual(photos[0].photoId, 'p1');
  assertEqual(photos[1].photoId, 'p2');
});

/* ==================== 4. Soft-Delete, Merge, Archive Purge & 48h Vaccine ==================== */

test('12. 軟刪除、8 秒復原與 Last-Write-Wins 跨機合併', () => {
  const rec = Utils.normalizeRecord({ id: 'x1', category: 'feed', amountMl: 90, timestamp: 1000, updatedAt: 1000 });
  const del = Utils.softDeleteRecord([rec], 'x1', 2000);
  assertEqual(del.deleted.deletedAt, 2000);
  const merged = Utils.mergeRecordsById([rec], [del.deleted]);
  assertEqual(merged.records[0].deletedAt, 2000);
  const restored = Utils.restoreSoftDeletedRecord(merged.records, 'x1', 3000);
  assertEqual(restored[0].deletedAt, null);
});

test('13. 熱冷封存清理與 purgeMeta 防舊機復活機制', () => {
  const now = Date.now();
  const oldTs = now - 90 * 86400 * 1000;
  const rOld = Utils.normalizeRecord({ id: 'old1', category: 'feed', amountMl: 60, timestamp: oldTs, updatedAt: oldTs });
  const rNew = Utils.normalizeRecord({ id: 'new1', category: 'feed', amountMl: 120, timestamp: now - 1000, updatedAt: now - 1000 });
  const rDel = Utils.normalizeRecord({ id: 'del1', category: 'feed', amountMl: 60, timestamp: now - 5000, updatedAt: now - 5000, deletedAt: now - 5000 });

  const cutoff = now - 60 * 86400 * 1000;
  const pruned = Utils.pruneRecordsForArchive([rOld, rNew, rDel], cutoff);
  assertEqual(pruned.kept.length, 1);
  assertEqual(pruned.removedOldCount, 1);
  assertEqual(pruned.removedDeletedCount, 1);

  const afterPurge = Utils.applyRemotePurgeMeta([rOld, rNew, rDel], { purgedAt: now, cutoffMs: cutoff });
  assertEqual(afterPurge.length, 1);
  assertEqual(afterPurge[0].id, 'new1');
});

test('14. 香港疫苗 48 小時針後觀察提示自動偵測', () => {
  const now = Date.now();
  const vac = Utils.normalizeGrowthItem({
    id: 'vac_dtap_1',
    kind: 'vaccine',
    title: '混合疫苗第一次',
    done: true,
    date: Utils.toLocalDateKey(now - 6 * 3600 * 1000),
    vaccinatedAt: now - 6 * 3600 * 1000,
    updatedAt: now
  });
  const alerts = Utils.getRecentVaccine48hAlerts([vac], now);
  assertEqual(alerts.length, 1);
  assert(alerts[0].hoursLeft > 0 && alerts[0].hoursLeft <= 48);
});

test('15. 家庭邀請碼編解碼驗證 (BBSYNC1:)', () => {
  const url = 'https://script.google.com/macros/s/AKfycbTest123/exec';
  const code = Utils.encodeFamilyInvite(url, 'secret888');
  assert(code.startsWith('BBSYNC1:'));
  const decoded = Utils.decodeFamilyInvite(code);
  assertEqual(decoded.valid, true);
  assertEqual(decoded.url, url);
  assertEqual(decoded.secret, 'secret888');
});

/* ==================== 5. Unified IndexedDB & LRU Photo Cache ==================== */

test('16. 統一 IndexedDB：讀寫日常記錄、成長檔案、相片 30 張 LRU 淘汰且保護待上傳相片', async () => {
  const testDbName = 'baby-tracker-test-' + Date.now();
  const db = createUnifiedDB(testDbName);
  await db.openDb();

  await db.putRecord({ id: 't_rec_1', category: 'feed', amountMl: 120, timestamp: Date.now() });
  const recs = await db.getAllRecords();
  assertEqual(recs.length, 1);
  assertEqual(recs[0].amountMl, 120);

  await db.putGrowthItem({ id: 'vac_bcg', kind: 'vaccine', title: '卡介苗', done: true, date: '2026-12-01' });
  const grs = await db.getAllGrowth();
  assertEqual(grs.length, 1);

  // Put 1 pendingUpload photo + 32 uploaded photos -> LRU must keep pending + 30 uploaded
  await db.putPhoto({ photoId: 'p_pending', dataUrl: 'data:image/jpeg;base64,AA', pendingUpload: true });
  for (let i = 0; i < 32; i += 1) {
    await db.putPhoto({
      photoId: 'p_up_' + i,
      dataUrl: 'data:image/jpeg;base64,BB',
      pendingUpload: false,
      cachedAt: 1000 + i
    });
  }
  const stats = await db.getPhotoCacheStats();
  assertEqual(stats.pendingCount, 1, '未上傳相片絕不可被 LRU 清除');
  assert(stats.uploadedCount <= 30, '已上傳相片快取應受 30 張上限約束');

  const cleared = await db.clearUploadedPhotoCache();
  assert(cleared > 0);
  const statsAfter = await db.getPhotoCacheStats();
  assertEqual(statsAfter.uploadedCount, 0);
  assertEqual(statsAfter.pendingCount, 1, '一鍵清空快取必須保留未上傳相片');

  if (typeof indexedDB !== 'undefined') {
    try { indexedDB.deleteDatabase(testDbName); } catch (_) {}
  }
});

/* ==================== 6. Growth Module, Rich Solid Food & Timeline/History Bridge ==================== */

test('17. 分頁一「更多」合併去重：隱藏獨立打針／加固／里程碑，避免與成長檔案重複', () => {
  assert(Array.isArray(Utils.RECORD_MORE_HIDDEN_IDS));
  assert(Utils.RECORD_MORE_HIDDEN_IDS.includes('vaccine'));
  assert(Utils.RECORD_MORE_HIDDEN_IDS.includes('solid'));
  assert(Utils.RECORD_MORE_HIDDEN_IDS.includes('milestone'));
});

test('18. 成長檔案加固試食完整欄位：12 種食材、質地、7 大致敏原與試食日數保留', () => {
  assert(Utils.SOLID_FOOD_PRESETS.length >= 12, '應保留 12 種常用加固食材');
  assert(Utils.SOLID_TEXTURES.length >= 6, '應保留質地與份量標籤');
  assert(Utils.SOLID_ALLERGENS.length >= 7, '應保留 7 大常見食物致敏原');

  const item = Utils.normalizeGrowthItem({
    id: 'solid_egg_01',
    kind: 'solid',
    foodName: '蛋黃',
    texture: '糊狀/蓉狀・1–2 匙',
    allergen: '雞蛋',
    trialDays: 3,
    reaction: 'watch',
    date: '2026-12-02',
    time: '12:30',
    note: '食完精神好'
  });
  assertEqual(item.foodName, '蛋黃');
  assertEqual(item.texture, '糊狀/蓉狀・1–2 匙');
  assertEqual(item.allergen, '雞蛋');
  assertEqual(item.trialDays, 3);
  assertEqual(item.reaction, 'watch');
  assertEqual(item.date, '2026-12-02');
  assertEqual(item.time, '12:30');
});

test('19. 成長檔案自動連動 24H 時間線與過往清單（新增、更新與取消同步軟刪除）', () => {
  const now = new Date(2026, 11, 2, 14, 0, 0).getTime();

  // 1) Completed vaccine -> deterministic linked daily record
  const vacLinked = Utils.buildLinkedRecordFromGrowth({
    id: 'vac_dtap_1',
    kind: 'vaccine',
    stage: '2 個月',
    title: '混合疫苗第一次',
    done: true,
    date: '2026-12-02',
    time: '10:15',
    note: '母嬰健康院'
  }, null, now);
  assert(vacLinked && vacLinked.id === 'gr_rec_vac_dtap_1');
  assertEqual(vacLinked.category, 'more');
  assertEqual(vacLinked.subType, 'vaccine');
  assertEqual(vacLinked.growthId, 'vac_dtap_1');
  assertEqual(Utils.formatTimeHM(vacLinked.timestamp), '10:15');

  // 2) Solid food -> linked record with reaction, texture, allergen & trial days
  const solidLinked = Utils.buildLinkedRecordFromGrowth({
    id: 'solid_egg_01',
    kind: 'solid',
    foodName: '蛋黃',
    texture: '糊狀/蓉狀',
    allergen: '雞蛋',
    trialDays: 2,
    reaction: 'watch',
    date: '2026-12-02',
    time: '12:30'
  }, null, now);
  assert(solidLinked && solidLinked.id === 'gr_rec_solid_egg_01');
  assertEqual(solidLinked.subType, 'solid');
  assert(solidLinked.detailText.includes('蛋黃（觀察中）'));
  assert(solidLinked.detailText.includes('致敏原:雞蛋'));
  assert(solidLinked.detailText.includes('第2日'));

  // Verify both appear on 2026-12-02 24H Timeline & History List
  const tl = Utils.getTimelineDataForDate([vacLinked, solidLinked], '2026-12-02');
  assertEqual(tl.events.length, 2);

  // 3) Unchecking vaccine -> soft-deletes the linked daily record so it disappears cleanly
  const vacRemoved = Utils.buildLinkedRecordFromGrowth({
    id: 'vac_dtap_1',
    kind: 'vaccine',
    title: '混合疫苗第一次',
    done: false
  }, vacLinked, now + 5000);
  assert(vacRemoved && vacRemoved.deletedAt > 0);
  assertEqual(Utils.getActiveRecords([vacRemoved, solidLinked]).length, 1);
});

/* ==================== 7. v1.1 Additions: Unified Date, HK Vaccines & Location ==================== */

test('20. 跨裝置統一中文日期格式：2026-12-02 永遠顯示「2026年12月2日 (三)」', () => {
  assertEqual(Utils.formatDateChineseWithWeekday('2026-12-02'), '2026年12月2日 (三)');
  assertEqual(Utils.formatDateChineseWithWeekday('2026-01-04'), '2026年1月4日 (日)');
});

test('21. 香港兒童免疫接種計劃完整核對：0–18 個月 14 針＋小學階段 4 針＋自費快捷鍵', () => {
  const infantVacs = Utils.HK_VACCINE_SCHEDULE.filter((v) => v.group === 'infant');
  const schoolVacs = Utils.HK_VACCINE_SCHEDULE.filter((v) => v.group === 'school');
  assertEqual(infantVacs.length, 14);
  assertEqual(schoolVacs.length, 4);
  assert(Utils.HK_PRIVATE_VACCINE_PRESETS.length >= 7);
});

test('22. 疫苗詳情完整欄位保留（改名、地點、座標、48H反應）並連動至時間線／清單', () => {
  const now = new Date(2026, 11, 2, 10, 30, 0).getTime();
  const vac = Utils.normalizeGrowthItem({
    id: 'vac_dtap_1',
    kind: 'vaccine',
    stage: '2 個月',
    title: '六合一混合疫苗（私家）',
    done: true,
    date: '2026-12-02',
    time: '10:30',
    location: '西九龍母嬰健康院',
    locationCoords: { lat: 22.3265, lng: 114.1592 },
    reaction48h: '針口微紅、37.4°C',
    note: '左大腿接種'
  });
  assertEqual(vac.title, '六合一混合疫苗（私家）');
  assertEqual(vac.location, '西九龍母嬰健康院');
  assertEqual(vac.locationCoords.lat, 22.3265);
  assertEqual(vac.reaction48h, '針口微紅、37.4°C');

  const linked = Utils.buildLinkedRecordFromGrowth(vac, null, now);
  assert(linked.detailText.includes('六合一混合疫苗（私家）'));
  assert(linked.detailText.includes('西九龍母嬰健康院'));
  assert(linked.note.includes('48H反應：針口微紅、37.4°C'));
});

/* ==================== Runner ==================== */

async function runAll() {
  const listEl = document.getElementById('test-list');
  const sumEl = document.getElementById('test-summary');
  let passed = 0;
  let failed = 0;

  for (let i = 0; i < tests.length; i += 1) {
    const t = tests[i];
    const row = document.createElement('div');
    const left = document.createElement('div');
    const title = document.createElement('div');
    title.textContent = t.name;
    left.appendChild(title);

    const tag = document.createElement('span');
    tag.className = 'tag';

    try {
      await t.fn();
      passed += 1;
      row.className = 'row pass';
      tag.textContent = '✅ PASS';
    } catch (err) {
      failed += 1;
      row.className = 'row fail';
      tag.textContent = '❌ FAIL';
      const errBox = document.createElement('div');
      errBox.className = 'err';
      errBox.textContent = err && err.message ? err.message : String(err);
      left.appendChild(errBox);
    }

    row.appendChild(left);
    row.appendChild(tag);
    listEl.appendChild(row);
  }

  sumEl.className = 'summary ' + (failed === 0 ? 'pass' : 'fail');
  sumEl.textContent = failed === 0
    ? '🎉 全部 ' + passed + ' / ' + tests.length + ' 項測試全數通過！(' + Utils.APP_VERSION + ')'
    : '⚠️ 測試完成：通過 ' + passed + ' 項，失敗 ' + failed + ' 項';
}

runAll();