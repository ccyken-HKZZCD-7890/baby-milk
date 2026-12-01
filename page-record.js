/* ==========================================================================
   BB成長記錄表 — page-record.js（分頁一：快記主頁＋5大模式＋更多項目）
   ========================================================================== */
(function (global) {
  'use strict';

  const VACCINE_PRESETS = ['五合一混合疫苗', '肺炎球菌疫苗', '輪狀病毒口服', '乙型肝炎疫苗', '卡介苗'];
  const SOLID_REACTIONS = ['正常', '好鍾意', '唔太鍾意', '少少敏/出疹'];

  function createRecordPage(ctx) {
    const Core = ctx.Core;
    const submitGuard = Core.createSubmitGuard(Core.SUBMIT_LOCK_MS);

    let activeMode = 'feed';
    let selectedFeedMode = 'bottle';
    let selectedBreastSide = 'left';
    let selectedMilkType = 'formula';
    let selectedDiaperType = 'wet';
    let selectedUrineColor = 'pale_yellow';
    let selectedPoopColor = 'yellow';
    let pendingDiaperPhoto = null;
    let activeMoreItem = null;

    const dom = {
      modeBtns: Array.from(document.querySelectorAll('.mode-btn')),
      panels: {
        feed: document.getElementById('mode-feed'),
        sleep: document.getElementById('mode-sleep'),
        diaper: document.getElementById('mode-diaper'),
        health: document.getElementById('mode-health'),
        more: document.getElementById('mode-more')
      },

      // Feed
      feedConflictBar: document.getElementById('feed-conflict-bar'),
      feedConflictText: document.getElementById('feed-conflict-text'),
      btnGotoSleepFromFeed: document.getElementById('btn-goto-sleep-from-feed'),
      feedForm: document.getElementById('feed-form'),
      feedTimerCard: document.getElementById('feed-timer-card'),
      feedTimerBadge: document.getElementById('feed-timer-badge'),
      feedTimerDisplay: document.getElementById('feed-timer-display'),
      feedTimerMeta: document.getElementById('feed-timer-meta'),
      btnFeedStart: document.getElementById('btn-feed-start'),
      btnFeedStop: document.getElementById('btn-feed-stop'),
      btnFeedCancel: document.getElementById('btn-feed-cancel'),
      feedModeBtns: Array.from(document.querySelectorAll('.feed-mode-btn')),
      bottleVolumeSection: document.getElementById('bottle-volume-section'),
      breastSideSection: document.getElementById('breast-side-section'),
      lastBreastHint: document.getElementById('last-breast-hint'),
      breastSideBtns: Array.from(document.querySelectorAll('.breast-side-btn')),
      bottleMilkTypeRow: document.getElementById('bottle-milk-type-row'),
      btnMlMinus: document.getElementById('btn-ml-minus'),
      btnMlPlus: document.getElementById('btn-ml-plus'),
      inputMl: document.getElementById('input-ml'),
      mlChips: Array.from(document.querySelectorAll('.ml-chip')),
      milkChips: Array.from(document.querySelectorAll('.milk-chip')),
      inputFeedNote: document.getElementById('input-feed-note'),
      feedNoteCounter: document.getElementById('feed-note-counter'),
      feedError: document.getElementById('feed-error'),
      btnSaveFeed: document.getElementById('btn-save-feed'),
      feedSaveHint: document.getElementById('feed-save-hint'),

      // Sleep
      sleepConflictBar: document.getElementById('sleep-conflict-bar'),
      sleepConflictText: document.getElementById('sleep-conflict-text'),
      btnGotoFeedFromSleep: document.getElementById('btn-goto-feed-from-sleep'),
      sleepTimerCard: document.getElementById('sleep-timer-card'),
      sleepTimerBadge: document.getElementById('sleep-timer-badge'),
      sleepKindAuto: document.getElementById('sleep-kind-auto'),
      sleepTimerDisplay: document.getElementById('sleep-timer-display'),
      sleepTimerMeta: document.getElementById('sleep-timer-meta'),
      btnSleepStart: document.getElementById('btn-sleep-start'),
      btnSleepStop: document.getElementById('btn-sleep-stop'),
      btnSleepCancel: document.getElementById('btn-sleep-cancel'),
      sleepTagBtns: Array.from(document.querySelectorAll('.quick-tag-btn')),
      inputSleepNote: document.getElementById('input-sleep-note'),
      btnSleepBackfill: document.getElementById('btn-sleep-backfill'),

      // Diaper
      diaperForm: document.getElementById('diaper-form'),
      diaperBtns: Array.from(document.querySelectorAll('.diaper-type-btn')),
      urineSection: document.getElementById('urine-color-section'),
      urineBtns: Array.from(document.querySelectorAll('.urine-color-btn')),
      urineAlertBanner: document.getElementById('urine-alert-banner'),
      poopSection: document.getElementById('poop-color-section'),
      poopBtns: Array.from(document.querySelectorAll('.poop-color-btn')),
      poopAlertBanner: document.getElementById('poop-alert-banner'),
      inputDiaperPhoto: document.getElementById('input-diaper-photo'),
      diaperPhotoStatus: document.getElementById('diaper-photo-status'),
      btnClearDiaperPhoto: document.getElementById('btn-clear-diaper-photo'),
      diaperPhotoThumbWrap: document.getElementById('diaper-photo-thumb-wrap'),
      diaperPhotoThumb: document.getElementById('diaper-photo-thumb'),
      inputDiaperNote: document.getElementById('input-diaper-note'),
      diaperError: document.getElementById('diaper-error'),
      btnDiaperBackfill: document.getElementById('btn-diaper-backfill'),

      // Health
      healthForm: document.getElementById('health-form'),
      inputTemp: document.getElementById('input-temp'),
      tempStatusHint: document.getElementById('temp-status-hint'),
      inputWeight: document.getElementById('input-weight'),
      weightLastHint: document.getElementById('weight-last-hint'),
      inputHeight: document.getElementById('input-height'),
      heightLastHint: document.getElementById('height-last-hint'),
      inputHead: document.getElementById('input-head'),
      inputHealthNote: document.getElementById('input-health-note'),
      healthError: document.getElementById('health-error'),

      // More & Custom Manager
      moreGrid: document.getElementById('more-grid'),
      moreActiveCard: document.getElementById('more-active-card'),
      moreActiveTitle: document.getElementById('more-active-title'),
      btnCloseMoreCard: document.getElementById('btn-close-more-card'),
      moreForm: document.getElementById('more-form'),
      moreDynamicFields: document.getElementById('more-dynamic-fields'),
      inputMoreNote: document.getElementById('input-more-note'),
      moreError: document.getElementById('more-error'),
      btnOpenCustomMgr: document.getElementById('btn-open-custom-mgr'),

      modalCustom: document.getElementById('modal-custom'),
      btnCloseCustom: document.getElementById('btn-close-custom'),
      customAddForm: document.getElementById('custom-add-form'),
      inputCustomName: document.getElementById('input-custom-name'),
      inputCustomEmoji: document.getElementById('input-custom-emoji'),
      customError: document.getElementById('custom-error'),
      customItemsList: document.getElementById('custom-items-list')
    };

    function clearEl(el) {
      while (el.firstChild) el.removeChild(el.firstChild);
    }

    function setError(el, msg) {
      if (msg) {
        el.textContent = msg;
        el.hidden = false;
      } else {
        el.textContent = '';
        el.hidden = true;
      }
    }

    /* --- 1. Mode Switcher --- */
    function switchMode(mode) {
      if (!dom.panels[mode]) return;
      activeMode = mode;
      dom.modeBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode));
      });
      Object.keys(dom.panels).forEach(function (k) {
        dom.panels[k].hidden = (k !== mode);
      });
      if (mode === 'more') renderMoreGrid();
      if (mode === 'health') renderHealthHints();
    }

    dom.modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchMode(btn.dataset.mode);
      });
    });

    /* --- 2. Feed Mode & Feed Timer --- */
    function syncMlChips() {
      const cur = dom.inputMl.value.trim();
      dom.mlChips.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.ml === cur));
      });
    }

    function syncMilkChips() {
      dom.milkChips.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.milk === selectedMilkType));
      });
    }

    dom.mlChips.forEach(function (btn) {
      btn.addEventListener('click', function () {
        dom.inputMl.value = btn.dataset.ml || '';
        setError(dom.feedError, '');
        syncMlChips();
      });
    });

    dom.btnMlMinus.addEventListener('click', function () {
      const cur = /^\d+$/.test(dom.inputMl.value.trim()) ? Number.parseInt(dom.inputMl.value.trim(), 10) : 0;
      const next = Core.clampMl(cur - 10);
      dom.inputMl.value = next > 0 ? String(next) : '';
      setError(dom.feedError, '');
      syncMlChips();
    });

    dom.btnMlPlus.addEventListener('click', function () {
      const cur = /^\d+$/.test(dom.inputMl.value.trim()) ? Number.parseInt(dom.inputMl.value.trim(), 10) : 0;
      dom.inputMl.value = String(Core.clampMl(cur + 10));
      setError(dom.feedError, '');
      syncMlChips();
    });

    dom.inputMl.addEventListener('input', function () {
      setError(dom.feedError, '');
      syncMlChips();
    });

    function syncFeedModeUi() {
      const isBreast = selectedFeedMode === 'breast';
      dom.feedModeBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.feedMode === selectedFeedMode));
      });
      dom.bottleVolumeSection.hidden = isBreast;
      dom.bottleMilkTypeRow.hidden = isBreast;
      dom.breastSideSection.hidden = !isBreast;

      if (isBreast) {
        const sum = Core.computeDashboardSummary(ctx.getRecords(), ctx.getTimers(), Date.now());
        if (sum.latestBreast && sum.latestBreast.breastSide) {
          const lastSide = Core.BREAST_SIDES[sum.latestBreast.breastSide] || '';
          const recSide = sum.latestBreast.breastSide === 'left' ? '右邊' : (sum.latestBreast.breastSide === 'right' ? '左邊' : '左／右');
          dom.lastBreastHint.textContent = '上次：' + lastSide + '（建議今次：' + recSide + '）';
        } else {
          dom.lastBreastHint.textContent = '尚未有親餵記錄';
        }
        dom.breastSideBtns.forEach(function (btn) {
          btn.setAttribute('aria-pressed', String(btn.dataset.side === selectedBreastSide));
        });
      }
    }

    dom.feedModeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedFeedMode = btn.dataset.feedMode === 'breast' ? 'breast' : 'bottle';
        setError(dom.feedError, '');
        syncFeedModeUi();
      });
    });

    dom.breastSideBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedBreastSide = btn.dataset.side || 'left';
        syncFeedModeUi();
      });
    });

    dom.milkChips.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedMilkType = btn.dataset.milk || 'formula';
        syncMilkChips();
        setError(dom.feedError, '');
      });
    });

    dom.inputFeedNote.addEventListener('input', function () {
      dom.feedNoteCounter.textContent = dom.inputFeedNote.value.length + '/' + Core.MAX_NOTE_LEN;
    });

    dom.btnGotoSleepFromFeed.addEventListener('click', function () {
      switchMode('sleep');
    });

    dom.btnGotoFeedFromSleep.addEventListener('click', function () {
      switchMode('feed');
    });

    dom.btnFeedStart.addEventListener('click', function () {
      const current = ctx.getTimers();
      const check = Core.canStartTimer(current, 'feed');
      if (!check.allowed) {
        ctx.showToast('⚠ ' + check.message);
        ctx.announce(check.message);
        return;
      }
      const timers = Object.assign({}, current);
      timers.feed = Core.startTimer(Date.now());
      ctx.updateTimers(timers);
      ctx.announce('已開始餵奶計時');
    });

    dom.btnFeedStop.addEventListener('click', function () {
      const timers = Object.assign({}, ctx.getTimers());
      timers.feed = Core.stopTimer(timers.feed, Date.now());
      ctx.updateTimers(timers);
      ctx.announce('已完成餵奶計時，請確認奶量後儲存');
      dom.inputMl.focus();
    });

    dom.btnFeedCancel.addEventListener('click', function () {
      const ft = ctx.getTimers().feed;
      if (ft.status === 'running') {
        ctx.openConfirm(
          '取消進行中嘅餵奶計時？',
          '目前已計時 ' + Core.formatTimerClock(Core.getTimerElapsedMs(ft, Date.now())) + '，取消後將不會保留今次計時。',
          '確認取消',
          function () {
            const timers = Object.assign({}, ctx.getTimers());
            timers.feed = Core.resetTimer(Date.now());
            ctx.updateTimers(timers);
            ctx.showToast('已取消餵奶計時');
          }
        );
      } else {
        const timers = Object.assign({}, ctx.getTimers());
        timers.feed = Core.resetTimer(Date.now());
        ctx.updateTimers(timers);
        ctx.showToast('已重設餵奶計時器');
      }
    });

    dom.feedForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const ft = ctx.getTimers().feed;
      if (ft.status === 'running') {
        setError(dom.feedError, '餵奶計時仲進行緊，請先按上方「⏹ 完成」再儲存');
        return;
      }
      if (!submitGuard.tryAcquire(Date.now())) return;

      try {
        const isBreast = selectedFeedMode === 'breast';
        let finalAmountMl = 0;
        let finalMilkType = selectedMilkType;
        let finalBreastSide = null;

        if (isBreast) {
          finalMilkType = 'direct';
          finalBreastSide = selectedBreastSide;
          finalAmountMl = 0;
        } else {
          const chk = Core.validateAmount(dom.inputMl.value, selectedMilkType);
          if (!chk.valid) {
            setError(dom.feedError, chk.error);
            dom.inputMl.focus();
            return;
          }
          finalAmountMl = chk.amountMl;
        }

        const now = Date.now();
        const hasTimer = ft.status === 'stopped' && ft.startTime && ft.endTime;
        const startTime = hasTimer ? ft.startTime : null;
        const endTime = hasTimer ? ft.endTime : null;
        const durationSec = hasTimer ? Math.max(1, Math.round((endTime - startTime) / 1000)) : null;

        const rec = Core.normalizeRecord({
          id: Core.generateId(),
          category: 'feed',
          feedMode: isBreast ? 'breast' : 'bottle',
          breastSide: finalBreastSide,
          amountMl: finalAmountMl,
          milkType: finalMilkType,
          note: Core.sanitizeNote(dom.inputFeedNote.value),
          timestamp: endTime || now,
          startTime: startTime,
          endTime: endTime,
          durationSec: durationSec,
          createdAt: now,
          updatedAt: now
        });

        ctx.addRecord(rec);

        dom.inputMl.value = '';
        dom.inputFeedNote.value = '';
        dom.feedNoteCounter.textContent = '0/' + Core.MAX_NOTE_LEN;
        setError(dom.feedError, '');
        syncMlChips();
        syncFeedModeUi();

        if (hasTimer) {
          const timers = Object.assign({}, ctx.getTimers());
          timers.feed = Core.resetTimer(now);
          ctx.updateTimers(timers);
        }

        const msg = isBreast
          ? '已記錄親餵（' + (Core.BREAST_SIDES[finalBreastSide] || '左邊') + '）'
          : '已記錄 ' + finalAmountMl + ' ml（' + Core.formatTimeHM(rec.timestamp) + '）';
        ctx.showToast(msg);
        ctx.announce(msg);
      } finally {
        submitGuard.releaseInFlight();
      }
    });

    /* --- 3. Sleep Mode & Cross-Device Sleep Timer --- */
    dom.btnSleepStart.addEventListener('click', function () {
      const current = ctx.getTimers();
      const check = Core.canStartTimer(current, 'sleep');
      if (!check.allowed) {
        ctx.showToast('⚠ ' + check.message);
        ctx.announce(check.message);
        return;
      }
      const timers = Object.assign({}, current);
      timers.sleep = Core.startTimer(Date.now());
      ctx.updateTimers(timers);
      ctx.showToast('已開始記錄 BB 瞓覺（跨手機亦可撳起身）');
      ctx.announce('已開始瞓覺計時');
    });

    dom.btnSleepStop.addEventListener('click', function () {
      if (!submitGuard.tryAcquire(Date.now())) return;
      try {
        const timers = Object.assign({}, ctx.getTimers());
        const st = timers.sleep;
        if (st.status !== 'running' || !st.startTime) return;

        const now = Date.now();
        const safeEnd = Math.max(st.startTime + 1000, now);
        const rec = Core.normalizeRecord({
          id: Core.generateId(),
          category: 'sleep',
          startTime: st.startTime,
          endTime: safeEnd,
          timestamp: safeEnd,
          durationSec: Math.round((safeEnd - st.startTime) / 1000),
          sleepKind: Core.classifySleepKind(st.startTime),
          note: Core.sanitizeNote(dom.inputSleepNote.value),
          createdAt: now,
          updatedAt: now
        });

        timers.sleep = Core.resetTimer(now);
        ctx.updateTimers(timers);
        if (rec) {
          ctx.addRecord(rec);
          dom.inputSleepNote.value = '';
          const msg = '已記錄瞓覺 ' + Core.formatDurationLabel(rec.durationSec);
          ctx.showToast(msg);
          ctx.announce(msg);
        }
      } finally {
        submitGuard.releaseInFlight();
      }
    });

    dom.btnSleepCancel.addEventListener('click', function () {
      const st = ctx.getTimers().sleep;
      ctx.openConfirm(
        '取消進行中嘅瞓覺計時？',
        '目前已計時 ' + Core.formatTimerClock(Core.getTimerElapsedMs(st, Date.now()), true) + '，取消後將不會儲存此段睡眠。',
        '確認取消',
        function () {
          const timers = Object.assign({}, ctx.getTimers());
          timers.sleep = Core.resetTimer(Date.now());
          ctx.updateTimers(timers);
          ctx.showToast('已取消瞓覺計時');
        }
      );
    });

    dom.sleepTagBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const tag = btn.dataset.sleepTag || '';
        if (!tag) return;
        const cur = dom.inputSleepNote.value.trim();
        const parts = cur ? cur.split(/[、,，\s]+/).filter(Boolean) : [];
        const idx = parts.indexOf(tag);
        if (idx === -1) {
          parts.push(tag);
          btn.setAttribute('aria-pressed', 'true');
        } else {
          parts.splice(idx, 1);
          btn.setAttribute('aria-pressed', 'false');
        }
        dom.inputSleepNote.value = parts.join('、').slice(0, Core.MAX_NOTE_LEN);
      });
    });

    dom.inputSleepNote.addEventListener('input', function () {
      const txt = dom.inputSleepNote.value;
      dom.sleepTagBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(txt.indexOf(btn.dataset.sleepTag || '') !== -1));
      });
    });

    dom.btnSleepBackfill.addEventListener('click', function () {
      ctx.openEditModal(null, 'sleep');
    });

    /* --- 4. Diaper Mode (Urine Color + Dark Yellow Alert + Poop 🚨 Alert + Photo) --- */
    function clearPendingPhoto() {
      pendingDiaperPhoto = null;
      dom.inputDiaperPhoto.value = '';
      dom.diaperPhotoStatus.textContent = '未附相片（可選）';
      dom.btnClearDiaperPhoto.hidden = true;
      dom.diaperPhotoThumbWrap.hidden = true;
      dom.diaperPhotoThumb.removeAttribute('src');
    }

    dom.inputDiaperPhoto.addEventListener('change', async function () {
      const file = dom.inputDiaperPhoto.files && dom.inputDiaperPhoto.files[0];
      if (!file) return;
      if (!ctx.photoEngine) {
        setError(dom.diaperError, '相片模組尚未就緒');
        return;
      }
      dom.diaperPhotoStatus.textContent = '正在壓縮相片…';
      try {
        const compressed = await ctx.photoEngine.compressImageFile(file, 1200);
        const photoId = 'ph_' + Core.generateId().replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
        pendingDiaperPhoto = {
          photoId: photoId,
          dataUrl: compressed.dataUrl,
          base64: compressed.base64,
          mimeType: compressed.mimeType,
          fileName: Core.toLocalDateKey(Date.now()) + '_' + Core.formatTimeHM(Date.now()).replace(':', '') + '_' + selectedDiaperType + '.jpg'
        };
        dom.diaperPhotoThumb.src = compressed.dataUrl;
        dom.diaperPhotoThumbWrap.hidden = false;
        dom.diaperPhotoStatus.textContent = '已附相片（已壓縮，連網自動存 Drive）';
        dom.btnClearDiaperPhoto.hidden = false;
        setError(dom.diaperError, '');
      } catch (err) {
        clearPendingPhoto();
        setError(dom.diaperError, err && err.message ? err.message : '處理相片失敗');
      }
    });

    dom.btnClearDiaperPhoto.addEventListener('click', clearPendingPhoto);

    function syncDiaperUi() {
      dom.diaperBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.diaper === selectedDiaperType));
      });
      const hasUrine = selectedDiaperType === 'wet' || selectedDiaperType === 'both';
      const showPoop = selectedDiaperType === 'dirty' || selectedDiaperType === 'both';

      dom.urineSection.hidden = !hasUrine;
      dom.urineBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.urine === selectedUrineColor));
      });
      dom.urineAlertBanner.hidden = !(hasUrine && selectedUrineColor === 'dark_yellow');

      dom.poopSection.hidden = !showPoop;
      dom.poopBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.color === selectedPoopColor));
      });
      dom.poopAlertBanner.hidden = !(showPoop && selectedPoopColor === 'abnormal');
    }

    dom.diaperBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedDiaperType = btn.dataset.diaper || 'wet';
        syncDiaperUi();
      });
    });

    dom.urineBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedUrineColor = btn.dataset.urine || 'pale_yellow';
        syncDiaperUi();
      });
    });

    dom.poopBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedPoopColor = btn.dataset.color || 'yellow';
        syncDiaperUi();
      });
    });

    dom.diaperForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!submitGuard.tryAcquire(Date.now())) return;
      try {
        const now = Date.now();
        const hasUrine = selectedDiaperType === 'wet' || selectedDiaperType === 'both';
        const hasPoop = selectedDiaperType === 'dirty' || selectedDiaperType === 'both';
        let photoId = null;

        if (pendingDiaperPhoto && ctx.photoEngine) {
          photoId = pendingDiaperPhoto.photoId;
          await ctx.photoEngine.putEntry({
            photoId: photoId,
            dataUrl: pendingDiaperPhoto.dataUrl,
            fileName: pendingDiaperPhoto.fileName,
            pendingUpload: true,
            createdAt: now
          });
        }

        const rec = Core.normalizeRecord({
          id: Core.generateId(),
          category: 'diaper',
          diaperType: selectedDiaperType,
          urineColor: hasUrine ? selectedUrineColor : null,
          poopColor: hasPoop ? selectedPoopColor : null,
          photoId: photoId,
          note: Core.sanitizeNote(dom.inputDiaperNote.value),
          timestamp: now,
          createdAt: now,
          updatedAt: now
        });
        ctx.addRecord(rec);
        dom.inputDiaperNote.value = '';
        clearPendingPhoto();
        setError(dom.diaperError, '');

        const alertSuffix = ((hasUrine && selectedUrineColor === 'dark_yellow') || (hasPoop && selectedPoopColor === 'abnormal')) ? ' 🚨' : '';
        const msg = '已記錄換片：' + Core.DIAPER_TYPES[rec.diaperType] + alertSuffix;
        ctx.showToast(msg);
        ctx.announce(msg);
      } finally {
        submitGuard.releaseInFlight();
      }
    });

    dom.btnDiaperBackfill.addEventListener('click', function () {
      ctx.openEditModal(null, 'diaper');
    });

    /* --- 5. Health & Growth Mode --- */
    function updateTempLiveHint() {
      const raw = dom.inputTemp.value.trim();
      dom.tempStatusHint.className = 'health-sub';
      if (!raw) {
        dom.tempStatusHint.textContent = '正常參考 < 37.5°C';
        return;
      }
      const chk = Core.validateDecimalRange(raw, 34, 42.5, '體溫');
      if (!chk.valid) {
        dom.tempStatusHint.textContent = chk.error;
        dom.tempStatusHint.classList.add('fever');
        return;
      }
      if (chk.value >= 37.5) {
        dom.tempStatusHint.textContent = '⚠ 偏高 / 發燒 (≥ 37.5°C)';
        dom.tempStatusHint.classList.add('fever');
      } else {
        dom.tempStatusHint.textContent = '✓ 正常體溫 (< 37.5°C)';
        dom.tempStatusHint.classList.add('normal');
      }
    }

    function renderHealthHints() {
      const summary = Core.computeDashboardSummary(ctx.getRecords(), ctx.getTimers(), Date.now());
      dom.weightLastHint.textContent = summary.latestWeight
        ? '上次：' + summary.latestWeight.weightKg + ' kg（' + Core.toLocalDateKey(summary.latestWeight.timestamp) + '）'
        : '尚未有體重記錄';
      dom.heightLastHint.textContent = summary.latestHeight
        ? '上次：' + summary.latestHeight.heightCm + ' cm（' + Core.toLocalDateKey(summary.latestHeight.timestamp) + '）'
        : '尚未有身高記錄';
      updateTempLiveHint();
    }

    dom.inputTemp.addEventListener('input', function () {
      setError(dom.healthError, '');
      updateTempLiveHint();
    });

    dom.healthForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!submitGuard.tryAcquire(Date.now())) return;
      try {
        const cTemp = Core.validateDecimalRange(dom.inputTemp.value, 34, 42.5, '體溫');
        const cWeight = Core.validateDecimalRange(dom.inputWeight.value, 0.5, 30, '體重');
        const cHeight = Core.validateDecimalRange(dom.inputHeight.value, 25, 130, '身高');
        const cHead = Core.validateDecimalRange(dom.inputHead.value, 20, 65, '頭圍');

        const firstErr = !cTemp.valid ? cTemp.error
          : !cWeight.valid ? cWeight.error
            : !cHeight.valid ? cHeight.error
              : !cHead.valid ? cHead.error : '';
        if (firstErr) {
          setError(dom.healthError, firstErr);
          return;
        }
        if (cTemp.value === null && cWeight.value === null && cHeight.value === null && cHead.value === null) {
          setError(dom.healthError, '請至少填寫體溫、體重、身高或頭圍其中一項');
          return;
        }

        const now = Date.now();
        const rec = Core.normalizeRecord({
          id: Core.generateId(),
          category: 'health',
          tempC: cTemp.value,
          weightKg: cWeight.value,
          heightCm: cHeight.value,
          headCm: cHead.value,
          note: Core.sanitizeNote(dom.inputHealthNote.value),
          timestamp: now,
          createdAt: now,
          updatedAt: now
        });
        ctx.addRecord(rec);
        dom.inputTemp.value = '';
        dom.inputWeight.value = '';
        dom.inputHeight.value = '';
        dom.inputHead.value = '';
        dom.inputHealthNote.value = '';
        setError(dom.healthError, '');
        renderHealthHints();

        const msg = '已儲存：' + Core.formatRecordShortSummary(rec);
        ctx.showToast(msg);
        ctx.announce(msg);
      } finally {
        submitGuard.releaseInFlight();
      }
    });

    /* --- 6. More Mode (8 Built-in + Custom Items) --- */
    function buildField(id, labelText, inputType, placeholder, inputMode, defaultVal) {
      const wrap = document.createElement('div');
      wrap.className = 'form-field';
      const lbl = document.createElement('label');
      lbl.setAttribute('for', id);
      lbl.textContent = labelText;
      const inp = document.createElement('input');
      inp.id = id;
      inp.type = inputType || 'text';
      inp.autocomplete = 'off';
      if (placeholder) inp.placeholder = placeholder;
      if (inputMode) inp.setAttribute('inputmode', inputMode);
      if (defaultVal) inp.value = defaultVal;
      wrap.appendChild(lbl);
      wrap.appendChild(inp);
      return { wrap: wrap, input: inp };
    }

    function openMoreEntry(item) {
      activeMoreItem = item;
      dom.moreActiveTitle.textContent = item.emoji + ' 記錄：' + item.label;
      dom.moreActiveCard.hidden = false;
      dom.inputMoreNote.value = '';
      setError(dom.moreError, '');
      clearEl(dom.moreDynamicFields);

      if (item.id === 'pump') {
        const grid = document.createElement('div');
        grid.className = 'modal-grid-2';
        const left = buildField('more-pump-left', '左邊奶量 (ml)', 'text', '例：60', 'numeric');
        const right = buildField('more-pump-right', '右邊奶量 (ml)', 'text', '例：60', 'numeric');
        grid.appendChild(left.wrap);
        grid.appendChild(right.wrap);
        dom.moreDynamicFields.appendChild(grid);
        const total = buildField('more-pump-total', '或直接填總量 (ml)', 'text', '留空則自動加總左右邊', 'numeric');
        dom.moreDynamicFields.appendChild(total.wrap);
      } else if (item.id === 'med') {
        const f1 = buildField('more-med-name', '名稱（預設維他命 D）', 'text', '維他命 D / 退燒藥 / 益生菌', null, '維他命 D');
        const f2 = buildField('more-med-dose', '份量／劑量（選填）', 'text', '例：1 滴 / 400 IU / 2.5 ml');
        dom.moreDynamicFields.appendChild(f1.wrap);
        dom.moreDynamicFields.appendChild(f2.wrap);
      } else if (item.id === 'vaccine') {
        const f1 = buildField('more-vax-name', '疫苗名稱', 'text', '可撳下方香港常見針名或自行輸入');
        const presets = document.createElement('div');
        presets.className = 'preset-chips';
        VACCINE_PRESETS.forEach(function (v) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'preset-chip';
          b.textContent = v;
          b.addEventListener('click', function () { f1.input.value = v; });
          presets.appendChild(b);
        });
        dom.moreDynamicFields.appendChild(f1.wrap);
        dom.moreDynamicFields.appendChild(presets);
      } else if (item.id === 'solid') {
        const f1 = buildField('more-solid-food', '食物名稱', 'text', '例：米糊、南瓜蓉、蘋果蓉');
        const f2 = buildField('more-solid-react', 'BB 反應', 'text', '正常 / 好鍾意 / 唔太鍾意', null, '正常');
        const chips = document.createElement('div');
        chips.className = 'preset-chips';
        SOLID_REACTIONS.forEach(function (r) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'preset-chip';
          b.textContent = r;
          b.addEventListener('click', function () { f2.input.value = r; });
          chips.appendChild(b);
        });
        dom.moreDynamicFields.appendChild(f1.wrap);
        dom.moreDynamicFields.appendChild(f2.wrap);
        dom.moreDynamicFields.appendChild(chips);
      } else if (item.id === 'tooth') {
        const f1 = buildField('more-tooth-pos', '出牙位置（選填）', 'text', '例：下門牙左、上門牙右');
        dom.moreDynamicFields.appendChild(f1.wrap);
      } else if (item.id === 'doctor') {
        const f1 = buildField('more-doc-clinic', '診所／健康院（選填）', 'text', '例：母嬰健康院 / 兒科診所');
        const f2 = buildField('more-doc-diag', '重點／醫囑（選填）', 'text', '例：覆診正常、開咗收鼻水藥');
        dom.moreDynamicFields.appendChild(f1.wrap);
        dom.moreDynamicFields.appendChild(f2.wrap);
      } else if (item.id === 'care') {
        const f1 = buildField('more-care-detail', '護理項目（可點下方快捷標籤）', 'text', '例：臍帶乾爽');
        const chips = document.createElement('div');
        chips.className = 'preset-chips';
        Core.CARE_TAGS.forEach(function (t) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'preset-chip';
          b.textContent = t;
          b.addEventListener('click', function () {
            const cur = f1.input.value.trim();
            const arr = cur ? cur.split(/[、,，\s]+/).filter(Boolean) : [];
            if (arr.indexOf(t) === -1) arr.push(t);
            f1.input.value = arr.join('、');
          });
          chips.appendChild(b);
        });
        dom.moreDynamicFields.appendChild(f1.wrap);
        dom.moreDynamicFields.appendChild(chips);
      } else if (item.id === 'note_entry') {
        dom.inputMoreNote.maxLength = 500;
        dom.inputMoreNote.placeholder = '寫低筆記（最多 500 字，例：覆診問題、陪月交帶、成長里程碑…）';
        const hint = document.createElement('p');
        hint.className = 'helper-text';
        hint.textContent = '專為較長筆記而設（上限 500 字），可直接喺下方「備註」輸入。';
        dom.moreDynamicFields.appendChild(hint);
      } else if (item.id === 'bath') {
        const hint = document.createElement('p');
        hint.className = 'helper-text';
        hint.textContent = '直接按下方按鈕即可記錄沖涼時間，亦可在備註寫上水溫或搽潤膚膏情況。';
        dom.moreDynamicFields.appendChild(hint);
      } else {
        const f1 = buildField('more-custom-detail', '簡短內容（選填）', 'text', '例：10 分鐘 / 完成');
        dom.moreDynamicFields.appendChild(f1.wrap);
      }

      renderMoreGrid();
    }

    function renderMoreGrid() {
      clearEl(dom.moreGrid);
      const customList = ctx.getCustomTypes();
      const allItems = Core.BUILTIN_MORE_TYPES.map(function (b) {
        return { id: b.id, label: b.label, emoji: b.emoji, isCustom: false };
      }).concat(customList.map(function (c) {
        return { id: c.id, label: c.label, emoji: c.emoji, isCustom: true };
      }));

      allItems.forEach(function (item) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'more-item-btn';
        btn.setAttribute('aria-pressed', String(Boolean(activeMoreItem && activeMoreItem.id === item.id)));

        const em = document.createElement('span');
        em.className = 'more-item-emoji';
        em.setAttribute('aria-hidden', 'true');
        em.textContent = item.emoji;

        const nm = document.createElement('span');
        nm.className = 'more-item-name';
        nm.textContent = item.label;

        btn.appendChild(em);
        btn.appendChild(nm);
        btn.addEventListener('click', function () {
          openMoreEntry(item);
        });
        dom.moreGrid.appendChild(btn);
      });

      // Always append "+ 自定義項目" tile
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'more-item-btn';
      const emAdd = document.createElement('span');
      emAdd.className = 'more-item-emoji';
      emAdd.setAttribute('aria-hidden', 'true');
      emAdd.textContent = '➕';
      const nmAdd = document.createElement('span');
      nmAdd.className = 'more-item-name';
      nmAdd.textContent = '自定義項目';
      addBtn.appendChild(emAdd);
      addBtn.appendChild(nmAdd);
      addBtn.addEventListener('click', openCustomManager);
      dom.moreGrid.appendChild(addBtn);
    }

    dom.btnCloseMoreCard.addEventListener('click', function () {
      activeMoreItem = null;
      dom.inputMoreNote.maxLength = Core.MAX_NOTE_LEN;
      dom.inputMoreNote.placeholder = '輸入補充資料（選填）';
      dom.moreActiveCard.hidden = true;
      renderMoreGrid();
    });

    dom.moreForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!activeMoreItem) return;
      if (!submitGuard.tryAcquire(Date.now())) return;

      try {
        setError(dom.moreError, '');
        const now = Date.now();
        const extra = {
          id: Core.generateId(),
          category: 'more',
          subType: activeMoreItem.id,
          subLabel: activeMoreItem.label,
          subEmoji: activeMoreItem.emoji,
          detailText: '',
          note: Core.sanitizeNote(dom.inputMoreNote.value),
          timestamp: now,
          createdAt: now,
          updatedAt: now
        };

        if (activeMoreItem.id === 'pump') {
          const lRaw = (document.getElementById('more-pump-left') || {}).value || '';
          const rRaw = (document.getElementById('more-pump-right') || {}).value || '';
          const tRaw = (document.getElementById('more-pump-total') || {}).value || '';
          const lNum = /^\d+$/.test(lRaw.trim()) ? Number.parseInt(lRaw.trim(), 10) : 0;
          const rNum = /^\d+$/.test(rRaw.trim()) ? Number.parseInt(rRaw.trim(), 10) : 0;
          const tNum = /^\d+$/.test(tRaw.trim()) ? Number.parseInt(tRaw.trim(), 10) : (lNum + rNum);
          if ((lRaw.trim() && !/^\d+$/.test(lRaw.trim())) || (rRaw.trim() && !/^\d+$/.test(rRaw.trim())) || (tRaw.trim() && !/^\d+$/.test(tRaw.trim()))) {
            setError(dom.moreError, '泵奶量只接受整數 ml');
            return;
          }
          if (tNum <= 0 || tNum > 1000) {
            setError(dom.moreError, '請輸入有效泵奶量（1–1000 ml）');
            return;
          }
          extra.leftMl = lNum;
          extra.rightMl = rNum;
          extra.amountMl = tNum;
          extra.detailText = tNum + ' ml' + (lNum || rNum ? ' (左' + lNum + '/右' + rNum + ')' : '');
        } else if (activeMoreItem.id === 'med') {
          const name = Core.sanitizeText((document.getElementById('more-med-name') || {}).value || '維他命 D', 40);
          const dose = Core.sanitizeText((document.getElementById('more-med-dose') || {}).value || '', 30);
          extra.detailText = name + (dose ? ' ' + dose : '');
        } else if (activeMoreItem.id === 'vaccine') {
          const v = Core.sanitizeText((document.getElementById('more-vax-name') || {}).value || '', 40);
          if (!v) {
            setError(dom.moreError, '請選擇或輸入疫苗名稱');
            return;
          }
          extra.detailText = v;
        } else if (activeMoreItem.id === 'solid') {
          const food = Core.sanitizeText((document.getElementById('more-solid-food') || {}).value || '', 40);
          const react = Core.sanitizeText((document.getElementById('more-solid-react') || {}).value || '', 24);
          if (!food) {
            setError(dom.moreError, '請輸入食物名稱');
            return;
          }
          extra.detailText = food + (react ? '（' + react + '）' : '');
        } else if (activeMoreItem.id === 'tooth') {
          extra.detailText = Core.sanitizeText((document.getElementById('more-tooth-pos') || {}).value || '新出牙仔', 40);
        } else if (activeMoreItem.id === 'doctor') {
          const c = Core.sanitizeText((document.getElementById('more-doc-clinic') || {}).value || '', 30);
          const d = Core.sanitizeText((document.getElementById('more-doc-diag') || {}).value || '', 40);
          extra.detailText = [c, d].filter(Boolean).join(' · ') || '覆診 / 睇醫生';
        } else if (activeMoreItem.id === 'care') {
          extra.detailText = Core.sanitizeText((document.getElementById('more-care-detail') || {}).value || '日常護理', 50);
        } else if (activeMoreItem.id === 'note_entry') {
          extra.note = Core.sanitizeText(dom.inputMoreNote.value, 500);
          extra.detailText = extra.note ? extra.note.slice(0, 28) + (extra.note.length > 28 ? '…' : '') : '日常筆記';
        } else if (activeMoreItem.id === 'bath') {
          extra.detailText = '完成沖涼';
        } else {
          extra.detailText = Core.sanitizeText((document.getElementById('more-custom-detail') || {}).value || '', 50);
        }

        const rec = Core.normalizeRecord(extra);
        ctx.addRecord(rec);
        activeMoreItem = null;
        dom.inputMoreNote.maxLength = Core.MAX_NOTE_LEN;
        dom.inputMoreNote.placeholder = '輸入補充資料（選填）';
        dom.moreActiveCard.hidden = true;
        renderMoreGrid();
        const msg = '已記錄：' + Core.formatRecordShortSummary(rec);
        ctx.showToast(msg);
        ctx.announce(msg);
      } finally {
        submitGuard.releaseInFlight();
      }
    });

    /* --- Custom Items Manager Modal --- */
    function renderCustomManagerList() {
      clearEl(dom.customItemsList);
      const list = ctx.getCustomTypes();
      if (list.length === 0) {
        const p = document.createElement('p');
        p.className = 'helper-text';
        p.textContent = '尚未新增任何自定義按鈕（例如：Tummy Time、曬太陽、剪指甲）。';
        dom.customItemsList.appendChild(p);
        return;
      }
      list.forEach(function (item) {
        const row = document.createElement('div');
        row.className = 'custom-row';
        const span = document.createElement('span');
        span.textContent = item.emoji + ' ' + item.label;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn-row-action btn-row-delete';
        del.textContent = '刪';
        del.setAttribute('aria-label', '刪除自定義項目 ' + item.label);
        del.addEventListener('click', function () {
          const now = Date.now();
          const all = ctx.getAllCustomTypes().map(function (c) {
            return c.id === item.id ? Object.assign({}, c, { deletedAt: now, updatedAt: now }) : c;
          });
          ctx.saveCustomTypes(all);
          if (activeMoreItem && activeMoreItem.id === item.id) {
            activeMoreItem = null;
            dom.moreActiveCard.hidden = true;
          }
          renderCustomManagerList();
          renderMoreGrid();
          ctx.showToast('已刪除自定義項目：' + item.label);
        });
        row.appendChild(span);
        row.appendChild(del);
        dom.customItemsList.appendChild(row);
      });
    }

    function openCustomManager() {
      setError(dom.customError, '');
      dom.inputCustomName.value = '';
      dom.inputCustomEmoji.value = '';
      renderCustomManagerList();
      ctx.openModal(dom.modalCustom, dom.inputCustomName);
    }

    dom.btnOpenCustomMgr.addEventListener('click', openCustomManager);
    dom.btnCloseCustom.addEventListener('click', function () { ctx.closeModal(dom.modalCustom); });

    dom.customAddForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const name = Core.sanitizeText(dom.inputCustomName.value, 16);
      const emoji = Core.sanitizeText(dom.inputCustomEmoji.value, 4) || '⭐';
      if (!name) {
        setError(dom.customError, '請輸入自定義項目名稱');
        return;
      }
      const now = Date.now();
      const newItem = Core.normalizeCustomType({
        id: 'custom_' + Core.generateId().slice(0, 8),
        label: name,
        emoji: emoji,
        updatedAt: now,
        deletedAt: null
      });
      ctx.saveCustomTypes(ctx.getAllCustomTypes().concat([newItem]));
      dom.inputCustomName.value = '';
      dom.inputCustomEmoji.value = '';
      setError(dom.customError, '');
      renderCustomManagerList();
      renderMoreGrid();
      ctx.showToast('已新增自定義按鈕：' + name);
    });

    /* --- Public Render Hooks called by App Shell --- */
    function renderTimers() {
      const now = Date.now();
      const timers = ctx.getTimers();

      const ft = timers.feed;
      const st = timers.sleep;
      const feedBlocked = st.status === 'running';
      const sleepBlocked = ft.status === 'running';

      // Mutual-exclusion conflict banners
      if (feedBlocked && ft.status === 'idle') {
        dom.feedConflictText.textContent = '🌙 BB 瞓緊覺（' + Core.formatTimeHM(st.startTime) + ' 開始），請先起身先開始餵奶計時';
        dom.feedConflictBar.hidden = false;
      } else {
        dom.feedConflictBar.hidden = true;
      }

      if (sleepBlocked && st.status === 'idle') {
        dom.sleepConflictText.textContent = '🍼 正進行餵奶計時（' + Core.formatTimeHM(ft.startTime) + ' 開始），請先完成餵奶先開始瞓覺';
        dom.sleepConflictBar.hidden = false;
      } else {
        dom.sleepConflictBar.hidden = true;
      }

      // 1. Feed timer
      const fElapsed = Core.getTimerElapsedMs(ft, now);
      dom.feedTimerCard.setAttribute('data-state', ft.status);
      dom.feedTimerDisplay.textContent = Core.formatTimerClock(fElapsed, false);

      if (ft.status === 'idle') {
        dom.feedTimerBadge.textContent = feedBlocked ? '🔒 瞓覺中鎖定' : '○ 待機';
        dom.feedTimerMeta.textContent = feedBlocked
          ? 'BB 瞓緊覺，為免矛盾已鎖定餵奶計時（仍可補錄／直接記奶）'
          : '餵奶前可按「開始」，或直接揀奶量即記';
        dom.btnFeedStart.hidden = false;
        dom.btnFeedStart.disabled = feedBlocked;
        dom.btnFeedStop.hidden = true;
        dom.btnFeedCancel.hidden = true;
        dom.btnSaveFeed.disabled = false;
        dom.btnSaveFeed.textContent = '✅ 儲存今餐食奶記錄';
        dom.feedSaveHint.textContent = '';
      } else if (ft.status === 'running') {
        dom.feedTimerBadge.textContent = '● 計時中';
        dom.feedTimerMeta.textContent = '開始於 ' + Core.formatTimeHM(ft.startTime) + '（鎖屏及跨機照計）';
        dom.btnFeedStart.hidden = true;
        dom.btnFeedStart.disabled = false;
        dom.btnFeedStop.hidden = false;
        dom.btnFeedCancel.hidden = false;
        dom.btnSaveFeed.disabled = true;
        dom.btnSaveFeed.textContent = '⏳ 餵奶計時中…';
        dom.feedSaveHint.textContent = '請先按上方「⏹ 完成」，再儲存食奶記錄';
      } else {
        dom.feedTimerBadge.textContent = '✓ 已完成';
        dom.feedTimerMeta.textContent =
          Core.formatTimeHM(ft.startTime) + ' – ' + Core.formatTimeHM(ft.endTime) +
          '（共 ' + (Core.formatDurationLabel(Math.round(fElapsed / 1000)) || '不足1分') + '）';
        dom.btnFeedStart.hidden = true;
        dom.btnFeedStart.disabled = false;
        dom.btnFeedStop.hidden = true;
        dom.btnFeedCancel.hidden = false;
        dom.btnSaveFeed.disabled = false;
        dom.btnSaveFeed.textContent = '✅ 儲存今餐食奶（含食奶時長）';
        dom.feedSaveHint.textContent = '已鎖定食奶時長，揀好奶量按掣即記';
      }

      // 2. Sleep timer
      const sElapsed = Core.getTimerElapsedMs(st, now);
      dom.sleepTimerCard.setAttribute('data-state', st.status);
      dom.sleepTimerDisplay.textContent = Core.formatTimerClock(sElapsed, true);

      if (st.status === 'running') {
        dom.sleepTimerBadge.textContent = '● 瞓緊覺';
        const kind = Core.classifySleepKind(st.startTime) === 'night' ? '夜晚長睡' : '日頭小睡';
        dom.sleepKindAuto.textContent = '自動分類：' + kind;
        dom.sleepTimerMeta.textContent = '開始瞓：' + Core.toLocalDateKey(st.startTime) + ' ' + Core.formatTimeHM(st.startTime) + '（鎖屏照計，任何家人手機均可撳起身）';
        dom.btnSleepStart.hidden = true;
        dom.btnSleepStart.disabled = false;
        dom.btnSleepStop.hidden = false;
        dom.btnSleepCancel.hidden = false;
      } else {
        dom.sleepTimerBadge.textContent = sleepBlocked ? '🔒 餵奶中鎖定' : '○ 清醒中';
        dom.sleepKindAuto.textContent = '跨午夜會自動拆兩段';
        dom.sleepTimerMeta.textContent = sleepBlocked
          ? '目前有家人正為 BB 計時餵奶，為免同時出現餵奶及瞓覺衝突已暫時鎖定'
          : 'BB 瞓著時按「開始瞓覺」，就算鎖屏或由另一位家人部機撳起身都準確計時';
        dom.btnSleepStart.hidden = false;
        dom.btnSleepStart.disabled = sleepBlocked;
        dom.btnSleepStart.textContent = sleepBlocked ? '🔒 餵奶計時中（已鎖定）' : '🌙 開始瞓覺';
        dom.btnSleepStop.hidden = true;
        dom.btnSleepCancel.hidden = true;
      }
    }

    function render() {
      syncFeedModeUi();
      syncMilkChips();
      syncMlChips();
      syncDiaperUi();
      renderTimers();
      if (activeMode === 'health') renderHealthHints();
      if (activeMode === 'more') renderMoreGrid();
    }

    // Initial state
    switchMode('feed');
    render();

    return { render: render, renderTimers: renderTimers };
  }

  global.BabyPageRecord = { createRecordPage: createRecordPage };
})(typeof window !== 'undefined' ? window : globalThis);
