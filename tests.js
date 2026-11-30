/* ==========================================================================
   初生嬰兒食奶記錄表 — tests.js
   Zero-dependency test suite (runs in browser via tests.html or Node.js)
   ========================================================================== */
(function (global) {
  'use strict';

  const Core = typeof module !== 'undefined' && module.exports
    ? require('./app.js')
    : global.BabyMilkCore;

  const tests = [];

  function test(name, fn) {
    tests.push({ name: name, fn: fn });
  }

  function assert(condition, msg) {
    if (!condition) {
      throw new Error(msg || 'Assertion failed');
    }
  }

  function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
      throw new Error((msg ? msg + ' — ' : '') + 'Expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
    }
  }

  function makeMockStorage(opts) {
    const options = opts || {};
    const map = new Map(Object.entries(options.initial || {}));
    return {
      getItem: function (k) {
        if (options.throwOnGet) throw options.throwOnGet;
        return map.has(k) ? map.get(k) : null;
      },
      setItem: function (k, v) {
        if (options.throwOnSet) throw options.throwOnSet;
        map.set(k, String(v));
      },
      removeItem: function (k) {
        if (options.throwOnRemove) throw options.throwOnRemove;
        map.delete(k);
      },
      _dump: function () { return map; }
    };
  }

  /* --- 1. Date Filtering & Midnight Rollover --- */
  test('Midnight rollover: 23:59 and 00:01 local time map to separate local dates', function () {
    const lateNight = new Date(2026, 10, 29, 23, 59, 30).getTime();
    const afterMidnight = new Date(2026, 10, 30, 0, 1, 10).getTime();

    assertEqual(Core.toLocalDateKey(lateNight), '2026-11-29', '23:59 should stay on Nov 29');
    assertEqual(Core.toLocalDateKey(afterMidnight), '2026-11-30', '00:01 should roll to Nov 30');

    const recs = [
      Core.normalizeRecord({ id: 'a', amountMl: 90, milkType: 'formula', timestamp: lateNight }),
      Core.normalizeRecord({ id: 'b', amountMl: 110, milkType: 'formula', timestamp: afterMidnight })
    ];

    const nowNov30 = new Date(2026, 10, 30, 0, 15, 0).getTime();
    const today = Core.filterRecords(recs, 'today', null, nowNov30);
    const yesterday = Core.filterRecords(recs, 'yesterday', null, nowNov30);
    const specific = Core.filterRecords(recs, 'date', '2026-11-29', nowNov30);

    assertEqual(today.length, 1, 'Today should contain only 00:01 feed');
    assertEqual(today[0].id, 'b');
    assertEqual(yesterday.length, 1, 'Yesterday should contain only 23:59 feed');
    assertEqual(yesterday[0].id, 'a');
    assertEqual(specific.length, 1, 'Specific date filter matches 2026-11-29');
    assertEqual(specific[0].id, 'a');
  });

  test('Date filtering: 7d and all modes include expected boundaries', function () {
    const now = new Date(2026, 10, 30, 14, 0, 0).getTime();
    const d0 = new Date(2026, 10, 30, 9, 0, 0).getTime();
    const d6 = new Date(2026, 10, 24, 9, 0, 0).getTime();
    const d7 = new Date(2026, 10, 23, 23, 50, 0).getTime();

    const recs = [
      Core.normalizeRecord({ id: 'r0', amountMl: 80, milkType: 'formula', timestamp: d0 }),
      Core.normalizeRecord({ id: 'r6', amountMl: 80, milkType: 'formula', timestamp: d6 }),
      Core.normalizeRecord({ id: 'r7', amountMl: 80, milkType: 'formula', timestamp: d7 })
    ];

    const sevenDay = Core.filterRecords(recs, '7d', null, now);
    const all = Core.filterRecords(recs, 'all', null, now);

    assertEqual(sevenDay.length, 2, '7d should include today through 6 days ago (7 calendar days)');
    assertEqual(all.length, 3, 'all should include every record');
  });

  /* --- 2. DST Transitions --- */
  test('DST transitions: shiftDateKey stays exact across spring-forward and fall-back dates', function () {
    // Classic US/EU DST transition months (March & Oct/Nov) + Leap Day
    assertEqual(Core.shiftDateKey('2026-03-08', 1), '2026-03-09');
    assertEqual(Core.shiftDateKey('2026-03-09', -1), '2026-03-08');
    assertEqual(Core.shiftDateKey('2026-11-01', 1), '2026-11-02');
    assertEqual(Core.shiftDateKey('2026-11-02', -1), '2026-11-01');
    assertEqual(Core.shiftDateKey('2024-02-28', 1), '2024-02-29');
    assertEqual(Core.shiftDateKey('2024-02-29', 1), '2024-03-01');

    // Elapsed timestamp math uses epoch ms, invariant across DST jumps
    const startEpoch = Date.UTC(2026, 2, 8, 6, 50, 0);
    const endEpoch = startEpoch + 25 * 60 * 1000;
    const tState = Core.stopTimer(Core.startTimer(startEpoch), endEpoch);
    assertEqual(Core.getTimerElapsedMs(tState, endEpoch), 25 * 60 * 1000, '25 min epoch delta stays exact');
  });

  /* --- 3. Timer Recovery After Refresh & Backgrounding --- */
  test('Timer recovery: persists {startTime, endTime} and derives elapsed time after refresh/lock', function () {
    const mock = makeMockStorage();
    const store1 = Core.createSafeStorage(mock);

    const t0 = 1764480000000;
    const started = Core.startTimer(t0);
    store1.saveTimer(started);

    // Simulate page reload / new app boot 18 minutes 35 seconds later
    const store2 = Core.createSafeStorage(mock);
    const recovered = store2.loadTimer();
    assertEqual(recovered.status, 'running');
    assertEqual(recovered.startTime, t0);
    assertEqual(recovered.endTime, null);

    const afterLock = t0 + (18 * 60 + 35) * 1000;
    assertEqual(Core.getTimerElapsedMs(recovered, afterLock), (18 * 60 + 35) * 1000);
    assertEqual(Core.formatTimerClock(Core.getTimerElapsedMs(recovered, afterLock)), '18:35');

    // Stop timer after 45 minutes backgrounding
    const stopAt = t0 + 45 * 60 * 1000;
    const stopped = Core.stopTimer(recovered, stopAt);
    store2.saveTimer(stopped);

    const reloadedStopped = store2.loadTimer();
    assertEqual(reloadedStopped.status, 'stopped');
    assertEqual(reloadedStopped.endTime, stopAt);
    // Further time passing must NOT change stopped elapsed duration
    assertEqual(Core.getTimerElapsedMs(reloadedStopped, stopAt + 999999), 45 * 60 * 1000);

    // Clock-skew protection (if device clock jumps backwards)
    assertEqual(Core.getTimerElapsedMs(started, t0 - 5000), 0, 'Clock skew must never return negative ms');
  });

  /* --- 4. Storage Validation, Corruption, Auto-Backup, Quota & Privacy Mode --- */
  test('Invalid storage: recovers automatically from backup when primary JSON is corrupt', function () {
    const validBackup = JSON.stringify({
      version: 1,
      updatedAt: 1764480000000,
      records: [
        { id: 'bk-1', version: 1, amountMl: 120, milkType: 'formula', note: '備份正常', timestamp: 1764480000000 }
      ]
    });

    const mock = makeMockStorage({
      initial: {
        [Core.STORAGE_KEY]: '{corrupt-json!!!',
        [Core.BACKUP_KEY]: validBackup
      }
    });

    const store = Core.createSafeStorage(mock);
    const loaded = store.loadRecords();
    assertEqual(loaded.recoveredFromBackup, true, 'Should recover from backup');
    assertEqual(loaded.records.length, 1);
    assertEqual(loaded.records[0].id, 'bk-1');
    assertEqual(loaded.records[0].amountMl, 120);
  });

  test('Invalid storage: handles QuotaExceededError and Privacy Mode SecurityError gracefully', function () {
    const quotaErr = new Error('Quota exceeded');
    quotaErr.name = 'QuotaExceededError';
    const quotaStore = Core.createSafeStorage(makeMockStorage({ throwOnSet: quotaErr }));

    const rec = Core.normalizeRecord({ id: 'q1', amountMl: 90, milkType: 'formula', timestamp: Date.now() });
    const saveRes = quotaStore.saveRecords([rec]);
    assertEqual(saveRes.ok, false);
    assertEqual(saveRes.errorCode, 'quota');
    assert(saveRes.warning.length > 0, 'Should return human-readable quota warning');

    const secErr = new Error('Private mode blocked');
    secErr.name = 'SecurityError';
    const privacyStore = Core.createSafeStorage(makeMockStorage({ throwOnGet: secErr, throwOnSet: secErr }));
    const loadRes = privacyStore.loadRecords();
    assertEqual(loadRes.errorCode, 'privacy');
    assertEqual(loadRes.records.length, 0);
  });

  test('Invalid storage: drops malformed entries while keeping valid records', function () {
    const mixed = {
      version: 1,
      records: [
        { id: 'ok1', amountMl: 90, milkType: 'formula', timestamp: 1764480000000 },
        { id: 'bad1', amountMl: 9999, milkType: 'formula', timestamp: 1764480000000 },
        { id: 'bad2', amountMl: 'abc', milkType: 'formula', timestamp: 1764480000000 },
        null
      ]
    };
    const checked = Core.validateStoreEnvelope(mixed);
    assertEqual(checked.valid, true);
    assertEqual(checked.records.length, 1);
    assertEqual(checked.droppedCount, 3);
  });

  /* --- 5. Milk Volume Validation & Calculations --- */
  test('Data validation: rejects decimals, negatives, junk strings, and clamps range 1–500', function () {
    assertEqual(Core.validateAmount('90', 'formula').valid, true);
    assertEqual(Core.validateAmount('90.5', 'formula').valid, false, 'Reject decimals');
    assertEqual(Core.validateAmount('-10', 'formula').valid, false, 'Reject negative');
    assertEqual(Core.validateAmount('1e2', 'formula').valid, false, 'Reject scientific notation');
    assertEqual(Core.validateAmount('90ml', 'formula').valid, false, 'Reject letters');
    assertEqual(Core.validateAmount('0', 'formula').valid, false, 'Reject 0 for formula');
    assertEqual(Core.validateAmount('501', 'formula').valid, false, 'Reject > 500');
    assertEqual(Core.validateAmount('', 'direct').valid, true, 'Allow empty for 親餵');
    assertEqual(Core.validateAmount('0', 'direct').amountMl, 0, 'Allow 0 for 親餵');

    assertEqual(Core.clampMl(-20), 0);
    assertEqual(Core.clampMl(650), 500);
    assertEqual(Core.sanitizeNote('   掃風好   '), '掃風好');
    assertEqual(Core.sanitizeNote('a'.repeat(200)).length, Core.MAX_NOTE_LEN);
  });

  test('Milk-volume calculations: daily total, average (excluding 0ml direct feeds), and yesterday total', function () {
    const now = new Date(2026, 10, 30, 14, 0, 0).getTime();
    const recs = [
      Core.normalizeRecord({ id: '1', amountMl: 90, milkType: 'formula', timestamp: new Date(2026, 10, 30, 8, 0).getTime() }),
      Core.normalizeRecord({ id: '2', amountMl: 120, milkType: 'breast_bottle', timestamp: new Date(2026, 10, 30, 11, 30).getTime() }),
      Core.normalizeRecord({ id: '3', amountMl: 0, milkType: 'direct', timestamp: new Date(2026, 10, 30, 13, 0).getTime() }),
      Core.normalizeRecord({ id: '4', amountMl: 150, milkType: 'formula', timestamp: new Date(2026, 10, 29, 22, 0).getTime() })
    ];

    const summary = Core.computeSummary(recs, now);
    assertEqual(summary.todayMl, 210, 'Today total should be 90 + 120 = 210');
    assertEqual(summary.todayCount, 3, 'Today count includes direct feed = 3');
    assertEqual(summary.todayAvgMl, 105, 'Average ml divides by bottle feeds (210/2 = 105)');
    assertEqual(summary.yesterdayMl, 150, 'Yesterday total = 150');
  });

  /* --- 6. Duplicate-Submit Protection --- */
  test('Duplicate-submit protection: blocks rapid double-tap within lock window', function () {
    const guard = Core.createSubmitGuard(1200);
    assertEqual(guard.tryAcquire(10000), true, 'First submit succeeds');
    guard.releaseInFlight();

    assertEqual(guard.tryAcquire(10150), false, 'Second submit 150ms later is blocked');
    assertEqual(guard.tryAcquire(11199), false, 'Submit at 1199ms is still blocked');
    assertEqual(guard.tryAcquire(11200), true, 'Submit after 1200ms lock expires succeeds');
    guard.releaseInFlight();
  });

  /* --- 7. Security & Merge by ID --- */
  test('Security & Merge: escapes HTML, blocks CSV formula injection, and merges by ID', function () {
    const xss = '<img src=x onerror="alert(1)">';
    const escaped = Core.escapeHtml(xss);
    assert(escaped.indexOf('<img') === -1, 'HTML tags must be escaped');

    const r1 = Core.normalizeRecord({ id: 'same-id', amountMl: 90, milkType: 'formula', note: '=CMD()', timestamp: 1764480000000, updatedAt: 100 });
    const r2 = Core.normalizeRecord({ id: 'same-id', amountMl: 110, milkType: 'formula', note: 'updated', timestamp: 1764480000000, updatedAt: 200 });
    const r3 = Core.normalizeRecord({ id: 'new-id', amountMl: 80, milkType: 'mixed', note: '', timestamp: 1764483600000, updatedAt: 150 });

    const csv = Core.buildCsv([r1]);
    assert(csv.indexOf("'=CMD()") !== -1, 'CSV must neutralize leading = formula');

    const merged = Core.mergeRecords([r1], [r2, r3]);
    assertEqual(merged.records.length, 2);
    assertEqual(merged.added, 1);
    assertEqual(merged.updated, 1);
    const updatedRec = merged.records.find(function (x) { return x.id === 'same-id'; });
    assertEqual(updatedRec.amountMl, 110, 'Newer updatedAt wins on same ID');
  });

  /* --- Runner --- */
  function runAll() {
    let passed = 0;
    let failed = 0;
    const results = [];

    for (let i = 0; i < tests.length; i += 1) {
      const t = tests[i];
      try {
        t.fn();
        passed += 1;
        results.push({ name: t.name, ok: true, error: '' });
      } catch (err) {
        failed += 1;
        results.push({ name: t.name, ok: false, error: err && err.message ? err.message : String(err) });
      }
    }

    if (typeof document !== 'undefined') {
      const summaryEl = document.getElementById('test-summary');
      const listEl = document.getElementById('test-results');
      if (summaryEl && listEl) {
        summaryEl.className = 'summary ' + (failed === 0 ? 'pass' : 'fail');
        summaryEl.textContent =
          (failed === 0 ? '✅ 全部通過：' : '❌ 發現失敗：') +
          passed + ' / ' + tests.length + ' 項測試通過' +
          (failed > 0 ? '（' + failed + ' 項失敗）' : '');

        while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
        results.forEach(function (r) {
          const li = document.createElement('li');
          li.className = r.ok ? 'pass' : 'fail';
          li.textContent = (r.ok ? '✅ ' : '❌ ') + r.name;
          if (!r.ok) {
            const span = document.createElement('span');
            span.className = 'err';
            span.textContent = r.error;
            li.appendChild(span);
          }
          listEl.appendChild(li);
        });
      }
    } else {
      results.forEach(function (r) {
        console.log((r.ok ? 'PASS: ' : 'FAIL: ') + r.name + (r.ok ? '' : ' -> ' + r.error));
      });
      console.log('\nTotal: ' + passed + '/' + tests.length + ' passed.');
      if (failed > 0 && typeof process !== 'undefined') process.exit(1);
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', runAll);
    } else {
      runAll();
    }
  } else {
    runAll();
  }
})(typeof window !== 'undefined' ? window : globalThis);
