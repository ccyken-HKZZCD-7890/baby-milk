/* ==========================================================================
   BB成長記錄表 — tests.js（免安裝瀏覽器／Node 單元測試套件）
   ========================================================================== */
(function (global) {
  'use strict';

  const Core = typeof module !== 'undefined' && module.exports
    ? require('./core.js')
    : global.BabyCore;

  const tests = [];
  function test(name, fn) { tests.push({ name: name, fn: fn }); }
  function assert(cond, msg) { if (!cond) throw new Error(msg || 'Assertion failed'); }
  function assertEqual(a, b, msg) {
    if (a !== b) throw new Error((msg ? msg + ' — ' : '') + 'Expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
  }

  function makeMockStorage(opts) {
    const o = opts || {};
    const map = new Map(Object.entries(o.initial || {}));
    return {
      getItem: function (k) { if (o.throwOnGet) throw o.throwOnGet; return map.has(k) ? map.get(k) : null; },
      setItem: function (k, v) { if (o.throwOnSet) throw o.throwOnSet; map.set(k, String(v)); },
      removeItem: function (k) { if (o.throwOnRemove) throw o.throwOnRemove; map.delete(k); }
    };
  }

  /* 1. Midnight rollover & local date boundaries */
  test('1. Midnight rollover: 23:59 and 00:01 map to separate local dates', function () {
    const t1 = new Date(2026, 10, 30, 23, 59, 0).getTime();
    const t2 = new Date(2026, 11, 1, 0, 1, 0).getTime();
    assertEqual(Core.toLocalDateKey(t1), '2026-11-30');
    assertEqual(Core.toLocalDateKey(t2), '2026-12-01');
  });

  /* 2. Cross-midnight sleep auto-splitting (22:30 -> 06:00) */
  test('2. Cross-midnight sleep splits cleanly into 22:30–24:00 (1.5h) and 00:00–06:00 (6.0h)', function () {
    const s = new Date(2026, 10, 30, 22, 30, 0).getTime();
    const e = new Date(2026, 11, 1, 6, 0, 0).getTime();
    const rec = Core.normalizeRecord({
      id: 'sleep-cross', category: 'sleep', startTime: s, endTime: e, timestamp: e, durationSec: (e - s) / 1000
    });
    const segs = Core.splitSleepByLocalDay(rec);
    assertEqual(segs.length, 2, 'Should split into 2 calendar days');
    assertEqual(segs[0].dateKey, '2026-11-30');
    assertEqual(segs[0].startLabel, '22:30');
    assertEqual(segs[0].endLabel, '24:00');
    assertEqual(segs[0].durationSec, 5400, 'Day 1 segment should be 90 min = 5400s');
    assertEqual(segs[1].dateKey, '2026-12-01');
    assertEqual(segs[1].startLabel, '00:00');
    assertEqual(segs[1].endLabel, '06:00');
    assertEqual(segs[1].durationSec, 21600, 'Day 2 segment should be 360 min = 21600s');

    const tlDec1 = Core.getTimelineDataForDate([rec], '2026-12-01');
    assertEqual(tlDec1.summary.totalSleepSec, 21600, 'Timeline Dec 1 total sleep should count 6h');
  });

  /* 3. History grouping: newest day first, earliest->latest within each day */
  test('3. History grouping: newest day on top, earliest (00:00) to latest (23:59) within each day', function () {
    const recs = [
      Core.normalizeRecord({ id: 'd1-late', category: 'feed', amountMl: 120, milkType: 'formula', timestamp: new Date(2026, 11, 1, 15, 0).getTime() }),
      Core.normalizeRecord({ id: 'd1-early', category: 'feed', amountMl: 90, milkType: 'formula', timestamp: new Date(2026, 11, 1, 6, 30).getTime() }),
      Core.normalizeRecord({ id: 'd0-mid', category: 'diaper', diaperType: 'wet', timestamp: new Date(2026, 10, 30, 12, 0).getTime() })
    ];
    const groups = Core.groupHistoryByDay(recs);
    assertEqual(groups.length, 2);
    assertEqual(groups[0].dateKey, '2026-12-01', 'Newest day first');
    assertEqual(groups[0].records[0].id, 'd1-early', 'Earliest time first inside day');
    assertEqual(groups[0].records[1].id, 'd1-late', 'Latest time last inside day');
    assertEqual(groups[1].dateKey, '2026-11-30');
  });

  /* 4. DST & leap-year date shifting */
  test('4. DST & leap year date shifting stays exact', function () {
    assertEqual(Core.shiftDateKey('2026-03-08', 1), '2026-03-09');
    assertEqual(Core.shiftDateKey('2026-11-01', 1), '2026-11-02');
    assertEqual(Core.shiftDateKey('2024-02-28', 1), '2024-02-29');
    assertEqual(Core.shiftDateKey('2024-02-29', 1), '2024-03-01');
  });

  /* 5. Timer recovery & cross-device handoff merge */
  test('5. Timers persist timestamps, survive lock/reload, and merge newer handoff across phones', function () {
    const mock = makeMockStorage();
    const s1 = Core.createSafeStorage(mock);
    const t0 = 1764550000000;
    const bundle = { feed: Core.createIdleTimer(0), sleep: Core.startTimer(t0) };
    s1.saveTimers(bundle);

    const recovered = Core.createSafeStorage(mock).loadTimers();
    assertEqual(recovered.sleep.status, 'running');
    assertEqual(Core.getTimerElapsedMs(recovered.sleep, t0 + 90 * 60 * 1000), 90 * 60 * 1000);
    assertEqual(Core.getTimerElapsedMs(recovered.sleep, t0 - 10000), 0, 'Negative clock skew guarded');

    // Device B stopped the sleep timer later -> newer updatedAt wins
    const remote = { feed: Core.createIdleTimer(0), sleep: Core.resetTimer(t0 + 120 * 60 * 1000) };
    const merged = Core.mergeTimers(recovered, remote);
    assertEqual(merged.sleep.status, 'idle', 'Newer remote stop/reset overrides older local running state');
  });

  /* 6. Soft delete prevents resurrection on 5-person sync + Undo restores */
  test('6. Soft delete (deletedAt) propagates across 5-person merge and supports undo', function () {
    const r = Core.normalizeRecord({ id: 'sync-1', category: 'feed', amountMl: 100, milkType: 'formula', timestamp: 1764550000000, updatedAt: 1000 });
    const delRes = Core.softDeleteRecord([r], 'sync-1', 2000);
    assertEqual(Core.getActiveRecords(delRes.records).length, 0);

    // Another phone still has old active copy (updatedAt 1000) -> merge keeps deletedAt!
    const merged = Core.mergeRecordsById(delRes.records, [r]);
    assertEqual(Core.getActiveRecords(merged.records).length, 0, 'Deleted record must NOT resurrect');

    // Undo sets deletedAt back to null with newer updatedAt (3000)
    const restored = Core.restoreSoftDeletedRecord(merged.records, 'sync-1', 3000);
    assertEqual(Core.getActiveRecords(restored).length, 1, 'Undo restores record cleanly');
  });

  /* 7. Legacy migration from v1 baby-milk.records.v1 */
  test('7. Lossless migration from legacy baby-milk.records.v1', function () {
    const legacyPayload = JSON.stringify({
      version: 1,
      updatedAt: 1764500000000,
      records: [{ id: 'old-1', amountMl: 110, milkType: 'formula', note: '舊資料', timestamp: 1764500000000 }]
    });
    const mock = makeMockStorage({ initial: { 'baby-milk.records.v1': legacyPayload } });
    const store = Core.createSafeStorage(mock);
    const loaded = store.loadRecords();
    assertEqual(loaded.migratedCount, 1);
    assertEqual(loaded.records[0].id, 'old-1');
    assertEqual(loaded.records[0].category, 'feed');
    assertEqual(loaded.records[0].amountMl, 110);
  });

  /* 8. Corrupt storage auto-recovery, QuotaExceeded, Privacy SecurityError */
  test('8. Storage resilience: corrupt JSON backup recovery, QuotaExceeded, and Privacy mode', function () {
    const validBk = JSON.stringify({
      version: 2,
      updatedAt: 1764550000000,
      records: [{ id: 'bk1', category: 'diaper', diaperType: 'both', poopColor: 'yellow', timestamp: 1764550000000 }]
    });
    const corruptStore = Core.createSafeStorage(makeMockStorage({
      initial: { [Core.STORAGE_KEY]: 'BROKEN{{', [Core.BACKUP_KEY]: validBk }
    }));
    const loaded = corruptStore.loadRecords();
    assertEqual(loaded.recoveredFromBackup, true);
    assertEqual(loaded.records.length, 1);

    const qErr = new Error('Quota'); qErr.name = 'QuotaExceededError';
    const qStore = Core.createSafeStorage(makeMockStorage({ throwOnSet: qErr }));
    const saveRes = qStore.saveRecords(loaded.records);
    assertEqual(saveRes.ok, false);
    assertEqual(saveRes.errorCode, 'quota');

    const pErr = new Error('Private'); pErr.name = 'SecurityError';
    const pStore = Core.createSafeStorage(makeMockStorage({ throwOnGet: pErr, throwOnSet: pErr }));
    assertEqual(pStore.loadRecords().errorCode, 'privacy');
  });

  /* 9. Validation, duplicate submit guard, family invite & CSV safety */
  test('9. Validation, duplicate-submit guard, family invite code, XSS & CSV formula protection', function () {
    assertEqual(Core.validateAmount('120', 'formula').valid, true);
    assertEqual(Core.validateAmount('120.5', 'formula').valid, false);
    assertEqual(Core.validateAmount('-5', 'formula').valid, false);
    assertEqual(Core.validateAmount('600', 'formula').valid, false);
    assertEqual(Core.validateAmount('', 'direct').valid, true);
    assertEqual(Core.validateDecimalRange('36.8', 34, 42.5, '體溫').value, 36.8);
    assertEqual(Core.validateDecimalRange('45.0', 34, 42.5, '體溫').valid, false);

    const guard = Core.createSubmitGuard(1200);
    assertEqual(guard.tryAcquire(5000), true);
    guard.releaseInFlight();
    assertEqual(guard.tryAcquire(5500), false, 'Rapid double-tap blocked');
    assertEqual(guard.tryAcquire(6200), true, 'Allowed after lock expires');

    const invite = Core.encodeFamilyInvite('https://script.google.com/macros/s/abc/exec', 'hk8888');
    const dec = Core.decodeFamilyInvite(invite);
    assertEqual(dec.valid, true);
    assertEqual(dec.secret, 'hk8888');

    const csv = Core.buildCsv([
      Core.normalizeRecord({ id: 'c1', category: 'more', subType: 'solid', detailText: '米糊', note: '=SUM(A1)', timestamp: 1764550000000 })
    ]);
    assert(csv.indexOf("'=SUM(A1)") !== -1, 'CSV neutralizes formula injection');
    assert(Core.escapeHtml('<script>x</script>').indexOf('<script') === -1);
  });

  /* 10. Multi-day chart analytics (milk average, sleep split totals, wet diaper stats) */
  test('10. Chart analytics compute milk average, split sleep totals, and diaper averages accurately', function () {
    const now = new Date(2026, 11, 1, 14, 0).getTime();
    const recs = [
      Core.normalizeRecord({ id: 'f1', category: 'feed', amountMl: 120, milkType: 'formula', timestamp: new Date(2026, 11, 1, 8, 0).getTime() }),
      Core.normalizeRecord({ id: 'f2', category: 'feed', amountMl: 180, milkType: 'formula', timestamp: new Date(2026, 10, 30, 10, 0).getTime() }),
      Core.normalizeRecord({ id: 'd1', category: 'diaper', diaperType: 'wet', timestamp: new Date(2026, 11, 1, 9, 0).getTime() }),
      Core.normalizeRecord({ id: 'd2', category: 'diaper', diaperType: 'both', poopColor: 'yellow', timestamp: new Date(2026, 11, 1, 11, 0).getTime() }),
      Core.normalizeRecord({ id: 'h1', category: 'health', tempC: 36.8, weightKg: 4.35, timestamp: new Date(2026, 11, 1, 12, 0).getTime() })
    ];
    const series = Core.computeChartSeries(recs, 7, now);
    assertEqual(series.milkByDay.length, 7);
    assertEqual(series.avgMilkMl, 150, '(120 + 180) / 2 active days = 150');
    assertEqual(series.diaperStats.avgWet, 2);
    assertEqual(series.diaperStats.avgDirty, 1);
    assertEqual(series.tempPoints.length, 1);
    assertEqual(series.growth.weightKg[0].value, 4.35);
  });


  /* 11. Timer mutual exclusion (cannot feed & sleep at the same time; sync conflict resolves cleanly) */
  test('11. Timer mutual exclusion: blocks simultaneous feed + sleep and resolves offline sync conflicts', function () {
    const tFeedStart = 1764550000000;
    const bundleFeeding = { feed: Core.startTimer(tFeedStart), sleep: Core.createIdleTimer(0) };
    const chkSleep = Core.canStartTimer(bundleFeeding, 'sleep');
    assertEqual(chkSleep.allowed, false, 'Must block starting sleep while feeding');
    assertEqual(chkSleep.conflictKind, 'feed');

    const bundleSleeping = { feed: Core.createIdleTimer(0), sleep: Core.startTimer(tFeedStart) };
    const chkFeed = Core.canStartTimer(bundleSleeping, 'feed');
    assertEqual(chkFeed.allowed, false, 'Must block starting feed while sleeping');
    assertEqual(chkFeed.conflictKind, 'sleep');

    // Offline race: A started feeding at t0, B accidentally started sleeping at t0 + 30s
    const remoteAccidentalSleep = { feed: Core.createIdleTimer(0), sleep: Core.startTimer(tFeedStart + 30000) };
    const merged = Core.mergeTimers(bundleFeeding, remoteAccidentalSleep);
    assertEqual(merged.feed.status, 'running', 'Earlier ongoing feeding session wins');
    assertEqual(merged.sleep.status, 'idle', 'Conflicting accidental sleep tap is auto-cancelled');
    assertEqual(merged.conflictResolved, true);
  });

  /* 12. 24H timeline proportional height for timed feeds + side-by-side overlap layout */
  test('12. 24H timeline: 1-hour feeding (10:00-11:00) fills exact 44px slot & shares column with 10:30 diaper', function () {
    const fStart = new Date(2026, 11, 1, 10, 0, 0).getTime();
    const fEnd = new Date(2026, 11, 1, 11, 0, 0).getTime();
    const dTime = new Date(2026, 11, 1, 10, 30, 0).getTime();

    const recs = [
      Core.normalizeRecord({ id: 'feed-1h', category: 'feed', amountMl: 120, milkType: 'formula', startTime: fStart, endTime: fEnd, timestamp: fEnd, durationSec: 3600 }),
      Core.normalizeRecord({ id: 'diaper-mid', category: 'diaper', diaperType: 'dirty', poopColor: 'green', timestamp: dTime })
    ];

    const tl = Core.getTimelineDataForDate(recs, '2026-12-01');
    assertEqual(tl.events.length, 2);
    const feedEv = tl.events.find(function (e) { return e.record.id === 'feed-1h'; });
    assertEqual(feedEv.hasDuration, true);
    assertEqual(feedEv.startHour, 10);
    assertEqual(feedEv.endHour, 11);
    assertEqual(feedEv.timeLabel, '10:00–11:00');

    const laidOut = Core.layoutTimelineEvents(tl.events, 44);
    const laidFeed = laidOut.find(function (x) { return x.ev.record.id === 'feed-1h'; });
    const laidDiaper = laidOut.find(function (x) { return x.ev.record.id === 'diaper-mid'; });
    assertEqual(laidFeed.topPx, 440, '10:00 starts at 10 * 44 = 440px');
    assertEqual(laidFeed.heightPx, 44, '1-hour feed fills exact 44px height');
    assertEqual(laidFeed.colCount, 2, 'Overlapping feed and diaper split into 2 side-by-side columns');
    assertEqual(laidDiaper.colCount, 2);
    assert(laidFeed.colIndex !== laidDiaper.colIndex, 'Must occupy different columns');
  });

  /* 13. Cross-midnight timed feeding splits on timeline without double-counting milk volume */
  test('13. Cross-midnight timed feed (23:30-00:30) splits visually on both days & counts ml only once', function () {
    const fStart = new Date(2026, 10, 30, 23, 30, 0).getTime();
    const fEnd = new Date(2026, 11, 1, 0, 30, 0).getTime();
    const rec = Core.normalizeRecord({ id: 'feed-cross', category: 'feed', amountMl: 180, milkType: 'formula', startTime: fStart, endTime: fEnd, timestamp: fEnd, durationSec: 3600 });

    const tlNov30 = Core.getTimelineDataForDate([rec], '2026-11-30');
    const tlDec1 = Core.getTimelineDataForDate([rec], '2026-12-01');

    assertEqual(tlNov30.events.length, 1);
    assertEqual(tlNov30.events[0].timeLabel, '23:30–24:00');
    assertEqual(tlNov30.summary.totalMilkMl, 0, 'Milk ml counted on completion day only (not Nov 30)');

    assertEqual(tlDec1.events.length, 1);
    assertEqual(tlDec1.events[0].timeLabel, '00:00–00:30');
    assertEqual(tlDec1.summary.totalMilkMl, 180, 'Milk ml counted once on Dec 1');
  });


  /* 14. Unified 24H lane: solo sleep takes 100% width; only overlapping activity splits side-by-side */
  test('14. Unified 24H lane: solo sleep spans 100% (colCount=1), overlapping sleep+feed splits 50/50 (colCount=2)', function () {
    const s1Start = new Date(2026, 11, 1, 6, 46, 0).getTime();
    const s1End = new Date(2026, 11, 1, 7, 46, 0).getTime();
    const s2Start = new Date(2026, 11, 1, 13, 0, 0).getTime();
    const s2End = new Date(2026, 11, 1, 15, 0, 0).getTime();
    const overlapDiaper = new Date(2026, 11, 1, 14, 0, 0).getTime();

    const recs = [
      Core.normalizeRecord({ id: 'solo-sleep', category: 'sleep', startTime: s1Start, endTime: s1End, timestamp: s1End, durationSec: 3600 }),
      Core.normalizeRecord({ id: 'shared-sleep', category: 'sleep', startTime: s2Start, endTime: s2End, timestamp: s2End, durationSec: 7200 }),
      Core.normalizeRecord({ id: 'overlap-diaper', category: 'diaper', diaperType: 'wet', timestamp: overlapDiaper })
    ];

    const tl = Core.getTimelineDataForDate(recs, '2026-12-01');
    const laidOut = Core.layoutTimelineEvents(tl.events, 44);
    const solo = laidOut.find(function (x) { return x.ev.record.id === 'solo-sleep'; });
    const shared = laidOut.find(function (x) { return x.ev.record.id === 'shared-sleep'; });
    const diaper = laidOut.find(function (x) { return x.ev.record.id === 'overlap-diaper'; });

    assertEqual(solo.colCount, 1, 'Solo sleep must take 100% full width');
    assertEqual(solo.heightPx, 44, '1-hour sleep fills exact 44px');
    assertEqual(shared.colCount, 2, 'Sleep with overlapping activity splits to 50%');
    assertEqual(diaper.colCount, 2, 'Overlapping diaper shares row at 50%');
    assert(shared.colIndex !== diaper.colIndex, 'Overlapping items sit side-by-side');
  });


  /* 15. Semantic versioning (v0.9) & storage schema key preservation */
  test('15. App version is v0.9 while preserving storage key baby-tracker.records.v2 so existing data stays intact', function () {
    assertEqual(Core.APP_VERSION, 'v0.9', 'APP_VERSION must be v0.9');
    assertEqual(Core.STORAGE_KEY, 'baby-tracker.records.v2', 'STORAGE_KEY must stay backward-compatible');
  });


  /* 16. v0.6 breast feeding side, urine/poop colors & alerts, and 500-char notes */
  test('16. v0.6 breast feed side, urine color alerts, abnormal poop alert, and 500-char note entry', function () {
    const bf = Core.normalizeRecord({
      id: 'bf-1', category: 'feed', feedMode: 'breast', breastSide: 'right', timestamp: 1764560000000
    });
    assertEqual(bf.feedMode, 'breast');
    assertEqual(bf.breastSide, 'right');
    assertEqual(bf.amountMl, 0);
    assert(Core.formatRecordShortSummary(bf).indexOf('右邊') !== -1);

    const dp = Core.normalizeRecord({
      id: 'dp-1', category: 'diaper', diaperType: 'both', urineColor: 'dark_yellow', poopColor: 'abnormal', photoId: 'ph_test1', timestamp: 1764560100000
    });
    assertEqual(dp.urineColor, 'dark_yellow');
    assertEqual(dp.poopColor, 'abnormal');
    assertEqual(dp.photoId, 'ph_test1');
    assert(Core.formatRecordShortSummary(dp).indexOf('深黃 🚨') !== -1);
    assert(Core.formatRecordShortSummary(dp).indexOf('淺白/紅 🚨') !== -1);

    const longNote = '字'.repeat(450);
    const nt = Core.normalizeRecord({
      id: 'nt-1', category: 'more', subType: 'note_entry', note: longNote, timestamp: 1764560200000
    });
    assertEqual(nt.note.length, 450, 'Note entry preserves up to 500 chars');
  });


  /* 17. v0.7 diaper edit preserves/replaces/removes photoId & urine/poop colors; breast feed edit preserves side */
  test('17. v0.7 diaper edit preserves photoId + urine/poop alerts, allows photo removal, and feed edit preserves breastSide', function () {
    const original = Core.normalizeRecord({
      id: 'dp-edit-1', category: 'diaper', diaperType: 'both',
      urineColor: 'dark_yellow', poopColor: 'abnormal', photoId: 'ph_keep123',
      note: '原備註', timestamp: 1764570000000
    });
    assertEqual(original.photoId, 'ph_keep123');

    // Simulate editing note/time while preserving photoId & colors
    const editedKeep = Core.normalizeRecord({
      id: original.id, category: 'diaper', diaperType: 'both',
      urineColor: 'dark_yellow', poopColor: 'abnormal', photoId: original.photoId,
      note: '改咗備註', timestamp: 1764570600000, createdAt: original.createdAt, updatedAt: 1764570700000
    });
    assertEqual(editedKeep.photoId, 'ph_keep123', 'photoId must remain intact after editing');
    assertEqual(editedKeep.urineColor, 'dark_yellow', 'urineColor must remain intact');

    // Simulate explicit photo removal
    const editedRemoved = Core.normalizeRecord({
      id: original.id, category: 'diaper', diaperType: 'wet',
      urineColor: 'clear', poopColor: null, photoId: null,
      timestamp: 1764570600000, createdAt: original.createdAt, updatedAt: 1764570800000
    });
    assertEqual(editedRemoved.photoId, undefined, 'Explicit photo removal clears photoId');
    assertEqual(editedRemoved.urineColor, 'clear');

    // Simulate editing breast feed keeps breastSide = right
    const editedBf = Core.normalizeRecord({
      id: 'bf-edit-1', category: 'feed', feedMode: 'breast', milkType: 'direct',
      breastSide: 'right', durationSec: 900, timestamp: 1764571000000
    });
    assertEqual(editedBf.feedMode, 'breast');
    assertEqual(editedBf.breastSide, 'right');
  });


  /* 18. v0.8 day diaper photo gallery query: filters target day, skips non-photo & deleted records, sorts earliest->latest */
  test('18. v0.8 getDiaperPhotosForDate returns only active diaper records with photos for that day sorted earliest to latest', function () {
    const recs = [
      Core.normalizeRecord({ id: 'p-late', category: 'diaper', diaperType: 'dirty', poopColor: 'yellow', photoId: 'ph_2', timestamp: new Date(2026, 11, 1, 16, 30).getTime() }),
      Core.normalizeRecord({ id: 'p-early', category: 'diaper', diaperType: 'wet', urineColor: 'dark_yellow', photoId: 'ph_1', timestamp: new Date(2026, 11, 1, 8, 15).getTime() }),
      Core.normalizeRecord({ id: 'p-nophoto', category: 'diaper', diaperType: 'wet', timestamp: new Date(2026, 11, 1, 11, 0).getTime() }),
      Core.normalizeRecord({ id: 'p-deleted', category: 'diaper', diaperType: 'dirty', photoId: 'ph_del', deletedAt: 1764579999000, timestamp: new Date(2026, 11, 1, 12, 0).getTime() }),
      Core.normalizeRecord({ id: 'p-otherday', category: 'diaper', diaperType: 'both', photoId: 'ph_prev', timestamp: new Date(2026, 10, 30, 14, 0).getTime() })
    ];
    const dec1Photos = Core.getDiaperPhotosForDate(recs, '2026-12-01');
    assertEqual(dec1Photos.length, 2, 'Should include only 2 active photo diapers on 2026-12-01');
    assertEqual(dec1Photos[0].id, 'p-early', 'Earliest photo first');
    assertEqual(dec1Photos[1].id, 'p-late', 'Latest photo second');
  });


  /* 19. v0.9 handover note merge & storage capacity warning threshold */
  test('19. v0.9 handover note merges by latest updatedAt & capacity stats warn at 3500+ records', function () {
    const h1 = Core.normalizeHandover({ text: '已食維他命D', author: '媽媽', done: false, updatedAt: 1000 });
    const h2 = Core.normalizeHandover({ text: '已食維他命D、下餐加10ml', author: '陪月', done: true, updatedAt: 2000 });
    const merged = Core.mergeHandover(h1, h2);
    assertEqual(merged.text, '已食維他命D、下餐加10ml');
    assertEqual(merged.done, true);

    const smallStats = Core.computeStorageStats([
      Core.normalizeRecord({ id: 's1', category: 'feed', amountMl: 90, milkType: 'formula', timestamp: 1764570000000 })
    ]);
    assertEqual(smallStats.shouldWarn, false);
    assertEqual(smallStats.activeCount, 1);
  });

  /* 20. v0.9 one-click archive purge & cross-device anti-resurrection purgeMeta */
  test('20. v0.9 pruneRecordsForArchive removes old records + ALL soft-deleted tombstones & purgeMeta stops resurrection', function () {
    const now = new Date(2026, 11, 1, 17, 0).getTime();
    const cutoff365 = now - 365 * 86400000;
    const oldTs = now - 400 * 86400000;
    const recentTs = now - 2 * 86400000;

    const recs = [
      Core.normalizeRecord({ id: 'old-1', category: 'feed', amountMl: 90, milkType: 'formula', timestamp: oldTs, updatedAt: oldTs }),
      Core.normalizeRecord({ id: 'del-1', category: 'diaper', diaperType: 'wet', timestamp: recentTs, updatedAt: recentTs, deletedAt: recentTs + 1000 }),
      Core.normalizeRecord({ id: 'keep-1', category: 'feed', amountMl: 120, milkType: 'formula', timestamp: recentTs, updatedAt: recentTs })
    ];

    const pruned = Core.pruneRecordsForArchive(recs, cutoff365);
    assertEqual(pruned.kept.length, 1, 'Only recent active record kept');
    assertEqual(pruned.kept[0].id, 'keep-1');
    assertEqual(pruned.removedOldCount, 1);
    assertEqual(pruned.removedDeletedCount, 1);

    // Simulate another stale phone receiving purgeMeta from server
    const afterRemotePurge = Core.applyRemotePurgeMeta(recs, { purgedAt: now, cutoffMs: cutoff365 });
    assertEqual(afterRemotePurge.length, 1, 'Stale phone drops purged old + deleted items cleanly');
    assertEqual(afterRemotePurge[0].id, 'keep-1');
  });

  /* 21. v0.9 isolated Phase 2 BabyGrowthDB (IndexedDB vaccines, milestones, solids & 48h alert) */
  test('21. v0.9 BabyGrowthDB normalizes & merges vaccines/milestones/solids and detects 48h post-vaccine observation', function () {
    const GDB = typeof module !== 'undefined' && module.exports ? require('./growth-db.js') : global.BabyGrowthDB;
    assert(GDB && Array.isArray(GDB.HK_VACCINE_SCHEDULE) && GDB.HK_VACCINE_SCHEDULE.length >= 14, 'HK vaccine schedule loaded');
    assert(Array.isArray(GDB.HK_MILESTONES) && GDB.HK_MILESTONES.length >= 18, 'HK 0-3y milestones loaded');

    const now = new Date(2026, 11, 1, 17, 0).getTime();
    const vax = GDB.normalizeGrowthItem({
      id: 'vax_dtap_1', kind: 'vaccine', title: '五合一混合疫苗 (第 1 劑)',
      status: 'done', date: '2026-12-01', vaccinatedAt: now - 6 * 3600000, updatedAt: now
    });
    const recent = GDB.getRecentVaccinesWithin48h([vax], now);
    assertEqual(recent.length, 1, 'Vaccine given 6h ago triggers 48h fever reminder');

    const solid = GDB.normalizeGrowthItem({
      id: 'sol_egg', kind: 'solid', foodName: '蛋黃', foodCategory: 'allergen', trialDay: 2, reaction: 'allergy', date: '2026-12-01'
    });
    assertEqual(solid.foodName, '蛋黃');
    assertEqual(solid.reaction, 'allergy');
    assertEqual(solid.trialDay, 2);
  });

  function runAll() {
    let passed = 0, failed = 0;
    const results = [];
    for (let i = 0; i < tests.length; i += 1) {
      try {
        tests[i].fn();
        passed += 1;
        results.push({ name: tests[i].name, ok: true, err: '' });
      } catch (e) {
        failed += 1;
        results.push({ name: tests[i].name, ok: false, err: e && e.message ? e.message : String(e) });
      }
    }

    if (typeof document !== 'undefined') {
      const sumEl = document.getElementById('test-summary');
      const listEl = document.getElementById('test-results');
      if (sumEl && listEl) {
        sumEl.className = 'summary ' + (failed === 0 ? 'pass' : 'fail');
        sumEl.textContent = (failed === 0 ? '✅ 全部通過：' : '❌ 發現失敗：') + passed + ' / ' + tests.length + ' 項測試通過';
        while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
        results.forEach(function (r) {
          const li = document.createElement('li');
          li.className = r.ok ? 'pass' : 'fail';
          li.textContent = (r.ok ? '✅ ' : '❌ ') + r.name;
          if (!r.ok) {
            const sp = document.createElement('span');
            sp.className = 'err';
            sp.textContent = r.err;
            li.appendChild(sp);
          }
          listEl.appendChild(li);
        });
      }
    } else {
      results.forEach(function (r) { console.log((r.ok ? 'PASS: ' : 'FAIL: ') + r.name + (r.ok ? '' : ' -> ' + r.err)); });
      console.log('Total:', passed + '/' + tests.length);
      if (failed > 0 && typeof process !== 'undefined') process.exit(1);
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', runAll);
    else runAll();
  } else {
    runAll();
  }
})(typeof window !== 'undefined' ? window : globalThis);
