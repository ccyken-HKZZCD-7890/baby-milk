/* ==========================================================================
   BB成長記錄表 — app.js（共用外殼總控：協調 4 大獨立分頁、同步、主題、分享與彈窗）
   ========================================================================== */
(function () {
  'use strict';

  function boot() {
    if (!window.BabyCore || !document.getElementById('panel-record')) return;

    const Core = window.BabyCore;
    const storage = Core.createSafeStorage();
    const photoEngine = window.BabyPhoto && typeof window.BabyPhoto.createPhotoEngine === 'function'
      ? window.BabyPhoto.createPhotoEngine()
      : null;

    // Shared reactive app state
    let records = [];
    let timers = Core.createDefaultTimers();
    let customTypes = [];
    let handover = Core.createEmptyHandover(0);
    let selectedDateKey = Core.toLocalDateKey(Date.now());
    let activeTab = 'record';
    let shareRange = 'today';
    let archiveDays = 365;

    let tickerId = null;
    let sinceTimerId = null;
    let toastTimerId = null;
    let pendingUndo = null;
    let pendingConfirmFn = null;
    const modalStack = [];

    const dom = {
      srAnnouncer: document.getElementById('sr-announcer'),
      versionBadge: document.getElementById('app-version-badge'),
      storageWarning: document.getElementById('storage-warning'),
      capacityWarning: document.getElementById('capacity-warning'),
      capacityWarningText: document.getElementById('capacity-warning-text'),
      btnCapacityArchive: document.getElementById('btn-capacity-archive'),
      metaThemeColor: document.getElementById('meta-theme-color'),

      // Handover Note Bar & Modal
      handoverBar: document.getElementById('handover-bar'),
      btnHandoverDone: document.getElementById('btn-handover-done'),
      btnOpenHandover: document.getElementById('btn-open-handover'),
      btnEditHandover: document.getElementById('btn-edit-handover'),
      handoverText: document.getElementById('handover-text'),
      handoverMeta: document.getElementById('handover-meta'),
      modalHandover: document.getElementById('modal-handover'),
      btnCloseHandover: document.getElementById('btn-close-handover'),
      handoverForm: document.getElementById('handover-form'),
      inputHandoverText: document.getElementById('input-handover-text'),
      btnClearHandover: document.getElementById('btn-clear-handover'),
      handoverPresetBtns: Array.from(document.querySelectorAll('.handover-preset-btn')),

      btnOpenSync: document.getElementById('btn-open-sync'),
      syncDot: document.getElementById('sync-dot'),
      syncStatusLabel: document.getElementById('sync-status-label'),
      btnOpenShare: document.getElementById('btn-open-share'),
      btnThemeToggle: document.getElementById('btn-theme-toggle'),
      themeIcon: document.getElementById('theme-icon'),
      themeText: document.getElementById('theme-text'),

      statSince: document.getElementById('stat-since'),
      statSleepState: document.getElementById('stat-sleep-state'),
      statTodayMl: document.getElementById('stat-today-ml'),
      statTodayDiaper: document.getElementById('stat-today-diaper'),
      btnLastPreview: document.getElementById('btn-last-preview'),
      lastPreviewText: document.getElementById('last-preview-text'),

      tabs: {
        record: document.getElementById('tab-record'),
        timeline: document.getElementById('tab-timeline'),
        history: document.getElementById('tab-history'),
        charts: document.getElementById('tab-charts')
      },
      tabLiveDot: document.getElementById('tab-live-dot'),
      panels: {
        record: document.getElementById('panel-record'),
        timeline: document.getElementById('panel-timeline'),
        history: document.getElementById('panel-history'),
        charts: document.getElementById('panel-charts')
      },

      // Sync Modal
      modalSync: document.getElementById('modal-sync'),
      btnCloseSync: document.getElementById('btn-close-sync'),
      syncStatusBox: document.getElementById('sync-status-box'),
      inputSyncUrl: document.getElementById('input-sync-url'),
      inputSyncSecret: document.getElementById('input-sync-secret'),
      inputSyncDevice: document.getElementById('input-sync-device'),
      btnSaveSyncCfg: document.getElementById('btn-save-sync-cfg'),
      btnSyncNow: document.getElementById('btn-sync-now'),
      btnCopyInvite: document.getElementById('btn-copy-invite'),
      btnDisconnectSync: document.getElementById('btn-disconnect-sync'),
      inputInviteCode: document.getElementById('input-invite-code'),
      btnApplyInvite: document.getElementById('btn-apply-invite'),

      // Share Modal
      modalShare: document.getElementById('modal-share'),
      btnCloseShare: document.getElementById('btn-close-share'),
      sharePills: Array.from(document.querySelectorAll('.share-range-pill')),
      shareRangeInfo: document.getElementById('share-range-info'),
      btnCopyText: document.getElementById('btn-copy-text'),
      btnNativeShare: document.getElementById('btn-native-share'),
      btnExportPngShare: document.getElementById('btn-export-png-share'),
      btnExportCsv: document.getElementById('btn-export-csv'),
      sharePngWrap: document.getElementById('share-png-wrap'),
      sharePngImg: document.getElementById('share-png-img'),
      btnShareDownloadPng: document.getElementById('btn-share-download-png'),
      btnExportJson: document.getElementById('btn-export-json'),
      btnCopyOfflineSync: document.getElementById('btn-copy-offline-sync'),
      inputImportFile: document.getElementById('input-import-file'),
      inputOfflineSync: document.getElementById('input-offline-sync'),
      btnImportOfflineSync: document.getElementById('btn-import-offline-sync'),
      autoBackupInfo: document.getElementById('auto-backup-info'),
      btnRestoreBackup: document.getElementById('btn-restore-backup'),
      storageUsageInfo: document.getElementById('storage-usage-info'),
      archiveCutoffPills: Array.from(document.querySelectorAll('.archive-cutoff-pill')),
      btnArchivePurge: document.getElementById('btn-archive-purge'),

      // Confirm Modal & Toast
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

    /* --- Notifications & Modals --- */
    function announce(msg) {
      dom.srAnnouncer.textContent = '';
      window.setTimeout(function () { dom.srAnnouncer.textContent = msg; }, 20);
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

    function showToast(msg, undoHandler) {
      if (toastTimerId) window.clearTimeout(toastTimerId);
      pendingUndo = typeof undoHandler === 'function' ? undoHandler : null;
      dom.toastMsg.textContent = msg;
      dom.toastUndo.hidden = !pendingUndo;
      dom.toast.hidden = false;
      toastTimerId = window.setTimeout(function () {
        dom.toast.hidden = true;
        pendingUndo = null;
      }, pendingUndo ? 8000 : 3200);
    }

    dom.toastUndo.addEventListener('click', function () {
      if (typeof pendingUndo === 'function') {
        const fn = pendingUndo;
        pendingUndo = null;
        if (toastTimerId) window.clearTimeout(toastTimerId);
        dom.toast.hidden = true;
        fn();
      }
    });

    function openModal(el, focusEl) {
      if (!el) return;
      const existingIdx = modalStack.findIndex(function (m) { return m.el === el; });
      if (existingIdx !== -1) modalStack.splice(existingIdx, 1);
      modalStack.push({ el: el, prevFocus: document.activeElement });
      el.hidden = false;
      if (focusEl && typeof focusEl.focus === 'function') focusEl.focus();
    }

    function closeModal(el) {
      if (!el) return;
      el.hidden = true;
      let prevFocus = null;
      for (let i = modalStack.length - 1; i >= 0; i -= 1) {
        if (modalStack[i].el === el) {
          prevFocus = modalStack[i].prevFocus;
          modalStack.splice(i, 1);
          break;
        }
      }
      if (prevFocus && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch (_) {}
      }
    }

    function openConfirm(title, desc, okLabel, onConfirm) {
      dom.modalConfirmTitle.textContent = title;
      dom.modalConfirmDesc.textContent = desc;
      dom.btnConfirmOk.textContent = okLabel || '確認';
      pendingConfirmFn = onConfirm;
      openModal(dom.modalConfirm, dom.btnConfirmCancel);
    }

    function closeConfirm() {
      pendingConfirmFn = null;
      closeModal(dom.modalConfirm);
    }

    dom.btnCloseConfirm.addEventListener('click', closeConfirm);
    dom.btnConfirmCancel.addEventListener('click', closeConfirm);
    dom.btnConfirmOk.addEventListener('click', function () {
      const fn = pendingConfirmFn;
      closeConfirm();
      if (typeof fn === 'function') fn();
    });

    Array.from(document.querySelectorAll('.modal-backdrop')).forEach(function (bd) {
      bd.addEventListener('click', function (e) {
        if (e.target === bd) {
          if (bd === dom.modalConfirm) closeConfirm();
          else closeModal(bd);
        }
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!dom.modalConfirm.hidden) { closeConfirm(); return; }
        if (modalStack.length > 0) {
          const top = modalStack[modalStack.length - 1];
          if (top && top.el && !top.el.hidden) {
            closeModal(top.el);
            return;
          }
        }
        Array.from(document.querySelectorAll('.modal-backdrop')).forEach(function (bd) {
          if (!bd.hidden) closeModal(bd);
        });
      }
    });

    /* --- Theme Preferences --- */
    const darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function applyTheme(theme) {
      const isDark = theme === 'dark';
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
      dom.btnThemeToggle.setAttribute('aria-pressed', String(isDark));
      dom.btnThemeToggle.setAttribute('aria-label', isDark ? '切換至日間模式' : '切換至夜間模式');
      dom.themeIcon.textContent = isDark ? '☀️' : '🌙';
      dom.themeText.textContent = isDark ? '日間' : '夜間';
      if (dom.metaThemeColor) dom.metaThemeColor.setAttribute('content', isDark ? '#161210' : '#fff7f0');
    }

    function initTheme() {
      const saved = storage.loadTheme();
      applyTheme(saved || (darkMq && darkMq.matches ? 'dark' : 'light'));
      if (darkMq && typeof darkMq.addEventListener === 'function') {
        darkMq.addEventListener('change', function (e) {
          if (!storage.loadTheme()) applyTheme(e.matches ? 'dark' : 'light');
        });
      }
    }

    dom.btnThemeToggle.addEventListener('click', function () {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      storage.saveTheme(next);
      announce(next === 'dark' ? '已切換至夜間模式' : '已切換至日間模式');
    });

    /* --- Sync Engine (sync.js) --- */
    const syncEngine = window.BabySync.createSyncEngine({
      Core: Core,
      storage: storage,
      photoEngine: photoEngine,
      getState: function () {
        return { records: records, timers: timers, customTypes: customTypes, handover: handover };
      },
      onMerged: function (res) {
        records = res.records;
        timers = res.timers;
        customTypes = res.customTypes;
        if (res.handover) handover = Core.normalizeHandover(res.handover);
        storage.saveRecords(records, { forceUpdateBackup: Boolean(res.forceUpdateBackup) });
        storage.saveTimers(timers);
        storage.saveCustomTypes(customTypes);
        storage.saveHandover(handover);
        refreshAllViews();
        if (res.conflictWarning) {
          showToast('⚠ ' + res.conflictWarning);
        } else if (!res.silent && (res.added > 0 || res.updated > 0)) {
          showToast('同步完成（更新 ' + (res.added + res.updated) + ' 筆）');
        }
      },
      onStatusChange: function (st) {
        dom.syncDot.setAttribute('data-state', st.state);
        dom.syncStatusLabel.textContent = st.text;
        if (!dom.modalSync.hidden) refreshSyncModalBox();
      }
    });

    /* --- State Mutators --- */
    function persistAndNotifyRecords(nextRecords, triggerSync) {
      const res = storage.saveRecords(nextRecords);
      records = res.records;
      showStorageWarning(res.ok ? '' : res.warning);
      if (triggerSync !== false) syncEngine.markDirtyAndSchedule();
      refreshAllViews();
    }

    function addRecord(rec) {
      if (!rec) return;
      persistAndNotifyRecords([rec].concat(records), true);
    }

    function updateRecord(updatedRec) {
      if (!updatedRec) return;
      const next = records.map(function (r) { return r.id === updatedRec.id ? updatedRec : r; });
      persistAndNotifyRecords(next, true);
    }

    function deleteRecordWithUndo(recordId) {
      const target = records.find(function (r) { return r.id === recordId && !r.deletedAt; });
      if (!target) return;
      const desc = '即將刪除：' + Core.toLocalDateKey(target.timestamp) + ' ' +
        Core.formatTimeHM(target.timestamp) + ' · ' + Core.formatRecordShortSummary(target) +
        '（刪除後 8 秒內可按「復原」取回，並會同步至其他家人手機）。';

      openConfirm('確定刪除呢筆記錄？', desc, '刪除記錄', function () {
        const res = Core.softDeleteRecord(records, recordId, Date.now());
        persistAndNotifyRecords(res.records, true);
        showToast('已刪除記錄', function () {
          const restored = Core.restoreSoftDeletedRecord(records, recordId, Date.now());
          persistAndNotifyRecords(restored, true);
          showToast('已復原剛才刪除嘅記錄');
        });
      });
    }

    function updateTimers(nextTimers) {
      timers = Core.sanitizeTimersBundle(nextTimers);
      storage.saveTimers(timers);
      syncEngine.markDirtyAndSchedule();
      renderDashboardStats();
      pages.record.renderTimers();
      syncLiveTicker();
    }

    function saveCustomTypes(nextList) {
      customTypes = Core.mergeCustomTypes(nextList, []);
      storage.saveCustomTypes(customTypes);
      syncEngine.markDirtyAndSchedule();
      pages.record.render();
    }

    /* --- Shared Context Passed to All 4 Isolated Pages --- */
    let pages = {};
    const photoDom = {
      modal: document.getElementById('modal-photo'),
      btnClose: document.getElementById('btn-close-photo'),
      btnDone: document.getElementById('btn-photo-done'),
      meta: document.getElementById('photo-viewer-meta'),
      loading: document.getElementById('photo-viewer-loading'),
      img: document.getElementById('photo-viewer-img'),
      error: document.getElementById('photo-viewer-error')
    };

    async function loadPhotoDataUrl(photoId) {
      if (!photoId) return { ok: false, dataUrl: '', error: '缺少相片編號' };
      if (photoEngine) {
        const cached = await photoEngine.getEntry(photoId);
        if (cached && cached.dataUrl) {
          return { ok: true, dataUrl: cached.dataUrl, fromCache: true, error: '' };
        }
      }

      const cfg = syncEngine.getConfig();
      if (!syncEngine.isConfigured(cfg)) {
        return { ok: false, dataUrl: '', error: '此相片未快取於本機，且尚未連線 Google Sheets 同步。' };
      }

      const resp = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ secret: cfg.secret, action: 'getPhoto', photoId: photoId }),
        redirect: 'follow'
      });
      const json = await resp.json();
      if (!json || !json.ok || !json.dataUrl) {
        return { ok: false, dataUrl: '', error: (json && json.error) || '無法從 Google Drive 載入相片' };
      }

      if (photoEngine) await photoEngine.cacheRemoteImage(photoId, json.dataUrl, json.fileId || '');
      return { ok: true, dataUrl: json.dataUrl, fromCache: false, error: '' };
    }

    async function openPhotoViewer(rec) {
      if (!rec || (!rec.photoId && !rec.previewDataUrl) || !photoDom.modal) return;
      photoDom.meta.textContent = rec.customMetaText || (
        Core.toLocalDateKey(rec.timestamp) + ' ' + Core.formatTimeHM(rec.timestamp) + ' · ' + Core.formatRecordShortSummary(rec)
      );
      photoDom.loading.hidden = false;
      photoDom.img.hidden = true;
      photoDom.img.removeAttribute('src');
      photoDom.error.hidden = true;
      photoDom.error.textContent = '';
      openModal(photoDom.modal, photoDom.btnDone);

      if (rec.previewDataUrl) {
        photoDom.img.src = rec.previewDataUrl;
        photoDom.img.hidden = false;
        photoDom.loading.hidden = true;
        return;
      }

      try {
        const res = await loadPhotoDataUrl(rec.photoId);
        if (!res.ok) {
          photoDom.loading.hidden = true;
          photoDom.error.textContent = res.error;
          photoDom.error.hidden = false;
          return;
        }
        photoDom.img.src = res.dataUrl;
        photoDom.img.hidden = false;
        photoDom.loading.hidden = true;
      } catch (err) {
        photoDom.loading.hidden = true;
        photoDom.error.textContent = err && err.message ? err.message : '載入相片失敗';
        photoDom.error.hidden = false;
      }
    }

    if (photoDom.btnClose) photoDom.btnClose.addEventListener('click', function () { closeModal(photoDom.modal); });
    if (photoDom.btnDone) photoDom.btnDone.addEventListener('click', function () { closeModal(photoDom.modal); });

    const ctx = {
      Core: Core,
      photoEngine: photoEngine,
      loadPhotoDataUrl: loadPhotoDataUrl,
      openPhotoViewer: openPhotoViewer,
      getRecords: function () { return records; },
      getTimers: function () { return timers; },
      getCustomTypes: function () { return customTypes.filter(function (c) { return !c.deletedAt; }); },
      getAllCustomTypes: function () { return customTypes; },
      getSelectedDateKey: function () { return selectedDateKey; },
      setSelectedDateKey: function (dk) { if (Core.parseLocalDateKey(dk)) selectedDateKey = dk; },
      addRecord: addRecord,
      updateRecord: updateRecord,
      deleteRecordWithUndo: deleteRecordWithUndo,
      updateTimers: updateTimers,
      saveCustomTypes: saveCustomTypes,
      activateTab: activateTab,
      openEditModal: function (id, cat) { pages.history.openEditModal(id, cat); },
      openConfirm: openConfirm,
      openModal: openModal,
      closeModal: closeModal,
      showToast: showToast,
      announce: announce
    };

    /* --- Bottom 4-Tab Navigation (WAI-ARIA) --- */
    const tabOrder = ['record', 'timeline', 'history', 'charts'];

    function activateTab(name) {
      if (!dom.tabs[name]) return;
      activeTab = name;
      tabOrder.forEach(function (k) {
        const sel = (k === name);
        dom.tabs[k].setAttribute('aria-selected', String(sel));
        dom.tabs[k].tabIndex = sel ? 0 : -1;
        dom.panels[k].hidden = !sel;
      });
      if (name === 'record' && pages.record) pages.record.render();
      if (name === 'timeline' && pages.timeline) pages.timeline.render();
      if (name === 'history' && pages.history) pages.history.render();
      if (name === 'charts' && pages.charts) pages.charts.render();
    }

    tabOrder.forEach(function (name, idx) {
      const btn = dom.tabs[name];
      btn.addEventListener('click', function () { activateTab(name); });
      btn.addEventListener('keydown', function (e) {
        let nextIdx = null;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabOrder.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabOrder.length) % tabOrder.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabOrder.length - 1;
        if (nextIdx !== null) {
          e.preventDefault();
          const nextName = tabOrder[nextIdx];
          dom.tabs[nextName].focus();
          activateTab(nextName);
        }
      });
    });

    dom.btnLastPreview.addEventListener('click', function () { activateTab('history'); });

    /* --- Top Dashboard Stats & Live Ticker --- */
    function renderDashboardStats() {
      const s = Core.computeDashboardSummary(records, timers, Date.now());
      dom.statSince.textContent = s.sinceFeedLabel;
      dom.statSleepState.textContent = s.sleepStateLabel;
      dom.statTodayMl.textContent = s.todayMl + ' ml';
      dom.statTodayDiaper.textContent = s.todayWet + '尿 ' + s.todayDirty + '屎';

      const anyRunning = timers.feed.status === 'running' || timers.sleep.status === 'running';
      dom.tabLiveDot.hidden = !anyRunning;

      if (s.latestRecord) {
        const lr = s.latestRecord;
        dom.lastPreviewText.textContent = '最新：' + Core.toLocalDateKey(lr.timestamp).slice(5) + ' ' +
          Core.formatTimeHM(lr.timestamp) + ' · ' + Core.formatRecordShortSummary(lr);
      } else {
        dom.lastPreviewText.textContent = '未有記錄・按此查看過往清單';
      }
    }

    function syncLiveTicker() {
      if (tickerId) {
        window.clearInterval(tickerId);
        tickerId = null;
      }
      const anyRunning = timers.feed.status === 'running' || timers.sleep.status === 'running';
      if (anyRunning && !document.hidden) {
        tickerId = window.setInterval(function () {
          pages.record.renderTimers();
          renderDashboardStats();
        }, 500);
      }
    }

    function renderHandoverBar() {
      const hasText = Boolean(handover && handover.text);
      dom.handoverBar.classList.toggle('is-empty', !hasText);
      dom.handoverBar.classList.toggle('is-done', hasText && handover.done);
      dom.btnHandoverDone.hidden = !hasText;
      if (hasText) {
        dom.btnHandoverDone.textContent = handover.done ? '✓' : '○';
        dom.btnHandoverDone.setAttribute('aria-pressed', String(Boolean(handover.done)));
        dom.handoverText.textContent = '📌 交更交帶：' + handover.text;
        const metaParts = [];
        if (handover.author) metaParts.push(handover.author);
        if (handover.updatedAt) {
          metaParts.push(Core.toLocalDateKey(handover.updatedAt).slice(5) + ' ' + Core.formatTimeHM(handover.updatedAt));
        }
        dom.handoverMeta.textContent = metaParts.join(' · ');
        dom.handoverMeta.hidden = metaParts.length === 0;
      } else {
        dom.handoverText.textContent = '📌 交更便條：按此寫低今日交帶（例：已食維他命D、下餐加10ml）';
        dom.handoverMeta.textContent = '';
        dom.handoverMeta.hidden = true;
      }
    }

    function renderCapacityWarning() {
      const st = Core.computeStorageStats(records);
      if (st.shouldWarn) {
        dom.capacityWarningText.textContent = '⚠ ' + st.warningText;
        dom.capacityWarning.hidden = false;
      } else {
        dom.capacityWarningText.textContent = '';
        dom.capacityWarning.hidden = true;
      }
    }

    function saveHandoverState(nextHandover) {
      handover = Core.normalizeHandover(nextHandover);
      storage.saveHandover(handover);
      syncEngine.markDirtyAndSchedule();
      renderHandoverBar();
    }

    function openHandoverModal() {
      dom.inputHandoverText.value = handover.text || '';
      openModal(dom.modalHandover, dom.inputHandoverText);
    }

    dom.btnOpenHandover.addEventListener('click', openHandoverModal);
    dom.btnEditHandover.addEventListener('click', openHandoverModal);
    dom.btnCloseHandover.addEventListener('click', function () { closeModal(dom.modalHandover); });

    dom.btnHandoverDone.addEventListener('click', function () {
      if (!handover.text) return;
      saveHandoverState(Object.assign({}, handover, {
        done: !handover.done,
        updatedAt: Date.now()
      }));
      showToast(handover.done ? '已標記交更交帶為完成' : '已取消完成標記');
    });

    dom.handoverPresetBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const tag = btn.dataset.preset || '';
        if (!tag) return;
        const cur = dom.inputHandoverText.value.trim();
        const parts = cur ? cur.split(/[、,，\r\n]+/).map(function (s) { return s.trim(); }).filter(Boolean) : [];
        if (parts.indexOf(tag) === -1) parts.push(tag);
        dom.inputHandoverText.value = parts.join('、').slice(0, Core.MAX_NOTE_LEN);
      });
    });

    dom.btnClearHandover.addEventListener('click', function () {
      saveHandoverState({ text: '', author: '', done: false, updatedAt: Date.now() });
      closeModal(dom.modalHandover);
      showToast('已清空交更便條');
    });

    dom.handoverForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const txt = Core.sanitizeNote(dom.inputHandoverText.value);
      const cfg = syncEngine.getConfig();
      saveHandoverState({
        text: txt,
        author: cfg.deviceName || '',
        done: false,
        updatedAt: Date.now()
      });
      closeModal(dom.modalHandover);
      showToast(txt ? '已更新交更便條（並同步畀其他家人）' : '已清空交更便條');
    });

    dom.btnCapacityArchive.addEventListener('click', function () {
      dom.sharePngWrap.hidden = true;
      refreshShareModal();
      openModal(dom.modalShare, dom.btnArchivePurge);
    });

    function refreshAllViews() {
      renderDashboardStats();
      renderHandoverBar();
      renderCapacityWarning();
      if (pages.record) pages.record.render();
      if (activeTab === 'timeline' && pages.timeline) pages.timeline.render();
      if (activeTab === 'history' && pages.history) pages.history.render();
      if (activeTab === 'charts' && pages.charts) pages.charts.render();
      syncLiveTicker();
    }

    /* --- Sync Modal Wiring --- */
    function refreshSyncModalBox() {
      const cfg = syncEngine.getConfig();
      if (!syncEngine.isConfigured(cfg)) {
        dom.syncStatusBox.textContent = '目前為純離線單機模式（無須上網亦完全可用）。';
      } else {
        const lastTxt = cfg.lastSyncAt
          ? Core.toLocalDateKey(cfg.lastSyncAt) + ' ' + Core.formatTimeHM(cfg.lastSyncAt)
          : '尚未成功同步';
        const errTxt = syncEngine.getLastError() ? '｜⚠ 錯誤：' + syncEngine.getLastError() : '';
        dom.syncStatusBox.textContent = '已連線 Google Sheets 多人同步｜上次同步：' + lastTxt + errTxt;
      }
    }

    dom.btnOpenSync.addEventListener('click', function () {
      const cfg = syncEngine.getConfig();
      dom.inputSyncUrl.value = cfg.url || '';
      dom.inputSyncSecret.value = cfg.secret || '';
      dom.inputSyncDevice.value = cfg.deviceName || '';
      dom.inputInviteCode.value = '';
      refreshSyncModalBox();
      openModal(dom.modalSync, dom.btnCloseSync);
    });

    dom.btnCloseSync.addEventListener('click', function () { closeModal(dom.modalSync); });

    dom.btnSaveSyncCfg.addEventListener('click', async function () {
      const url = dom.inputSyncUrl.value.trim();
      const secret = dom.inputSyncSecret.value.trim();
      const deviceName = Core.sanitizeText(dom.inputSyncDevice.value, 20);
      if (!/^https:\/\/script\.google\.com\//.test(url)) {
        showToast('請輸入正確嘅 Google Apps Script 網址（https://script.google.com/...）');
        return;
      }
      if (!secret) {
        showToast('請輸入家庭同步密碼');
        return;
      }
      syncEngine.saveConfig({ url: url, secret: secret, deviceName: deviceName, lastSyncAt: 0, dirty: true });
      refreshSyncModalBox();
      const res = await syncEngine.syncNow({ silent: false });
      refreshSyncModalBox();
      if (res.ok) showToast('連線並同步成功！');
      else showToast('同步失敗：' + res.error);
    });

    dom.btnSyncNow.addEventListener('click', async function () {
      const res = await syncEngine.syncNow({ silent: false });
      refreshSyncModalBox();
      if (res.ok) showToast('已完成即時同步');
      else showToast('同步未完成：' + res.error);
    });

    dom.btnDisconnectSync.addEventListener('click', function () {
      openConfirm('停用雲端同步？', '停用後會轉回純離線單機模式，你手機現有嘅全部記錄會完整保留。', '停用同步', function () {
        syncEngine.disconnect();
        dom.inputSyncUrl.value = '';
        dom.inputSyncSecret.value = '';
        refreshSyncModalBox();
        showToast('已切換回單機離線模式');
      });
    });

    dom.btnCopyInvite.addEventListener('click', function () {
      const cfg = syncEngine.getConfig();
      const url = dom.inputSyncUrl.value.trim() || cfg.url;
      const secret = dom.inputSyncSecret.value.trim() || cfg.secret;
      const code = Core.encodeFamilyInvite(url, secret);
      if (!code) {
        showToast('請先填妥並儲存 Google 同步網址及密碼');
        return;
      }
      copyText(code, '已複製家庭邀請碼！直接貼去家庭 WhatsApp 群組畀其他家人連線');
    });

    dom.btnApplyInvite.addEventListener('click', async function () {
      const parsed = Core.decodeFamilyInvite(dom.inputInviteCode.value);
      if (!parsed.valid) {
        showToast(parsed.error);
        return;
      }
      dom.inputSyncUrl.value = parsed.url;
      dom.inputSyncSecret.value = parsed.secret;
      const deviceName = Core.sanitizeText(dom.inputSyncDevice.value, 20);
      syncEngine.saveConfig({ url: parsed.url, secret: parsed.secret, deviceName: deviceName, lastSyncAt: 0, dirty: true });
      dom.inputInviteCode.value = '';
      refreshSyncModalBox();
      const res = await syncEngine.syncNow({ silent: false });
      refreshSyncModalBox();
      if (res.ok) showToast('成功透過家庭邀請碼連線並同步！');
      else showToast('已套用設定，但同步暫時失敗：' + res.error);
    });

    /* --- Share, Backup & Offline Import Modal --- */
    function getShareSubset() {
      const now = Date.now();
      const labels = {
        today: '今日 ' + Core.toLocalDateKey(now),
        '3d': '最近 3 日',
        selected: '指定日子 ' + selectedDateKey,
        all: '全部記錄'
      };
      return {
        label: labels[shareRange] || '今日',
        list: Core.filterRecords(records, { category: 'all', range: shareRange, selectedDateKey: selectedDateKey, nowMs: now })
      };
    }

    function refreshShareModal() {
      dom.sharePills.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.range === shareRange));
      });
      const sub = getShareSubset();
      dom.shareRangeInfo.textContent = sub.label + '：共 ' + sub.list.length + ' 筆記錄';
      const bk = storage.getBackupMeta();
      if (bk) {
        dom.autoBackupInfo.textContent = '自動備份：' + bk.count + ' 筆（' + Core.toLocalDateKey(bk.updatedAt) + ' ' + Core.formatTimeHM(bk.updatedAt) + '）';
        dom.btnRestoreBackup.disabled = false;
      } else {
        dom.autoBackupInfo.textContent = '自動備份：尚未建立';
        dom.btnRestoreBackup.disabled = true;
      }

      const st = Core.computeStorageStats(records);
      const cutoffMs = Date.now() - archiveDays * 86400000;
      const previewPrune = Core.pruneRecordsForArchive(records, cutoffMs);
      dom.storageUsageInfo.textContent =
        '目前手機儲存：' + st.activeCount + ' 筆有效、' + st.softDeletedCount + ' 筆已刪除殘留（共約 ' + st.approxKb + ' KB / ' + st.usagePct + '%）';

      dom.archiveCutoffPills.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.days) === archiveDays));
      });
      const rangeWord = archiveDays === 180 ? '半年前' : '一年前';
      dom.btnArchivePurge.textContent =
        '📦 一鍵封存' + rangeWord + '資料（將清 ' + previewPrune.removedOldCount + ' 舊＋' + previewPrune.removedDeletedCount + ' 已刪）';
    }

    dom.archiveCutoffPills.forEach(function (btn) {
      btn.addEventListener('click', function () {
        archiveDays = Number(btn.dataset.days) === 180 ? 180 : 365;
        refreshShareModal();
      });
    });

    dom.btnArchivePurge.addEventListener('click', function () {
      const now = Date.now();
      const cutoffMs = now - archiveDays * 86400000;
      const cutoffKey = Core.toLocalDateKey(cutoffMs);
      const preview = Core.pruneRecordsForArchive(records, cutoffMs);
      const rangeWord = archiveDays === 180 ? '180 日（半年）' : '365 日（1 年）';

      if (preview.totalRemoved === 0) {
        showToast('目前冇超過 ' + rangeWord + ' 嘅舊記錄，亦冇已刪除殘留需要清理');
        return;
      }

      const desc =
        '即將先自動下載完整 JSON 備份（請順手存入 Google Drive 留底），然後徹底清除：\n' +
        '• ' + cutoffKey + ' 之前嘅舊記錄：' + preview.removedOldCount + ' 筆\n' +
        '• 已刪除嘅軟刪除殘留：' + preview.removedDeletedCount + ' 筆\n' +
        '（共釋放 ' + preview.totalRemoved + ' 筆；如有連線 Google Sheets 亦會同步清理雲端及防止其他手機舊資料回流。）';

      openConfirm('確定執行一鍵封存及清理？', desc, '下載備份並清理', async function () {
        // 1. Auto-download full JSON backup before deleting anything
        const payload = JSON.stringify({
          version: Core.DATA_VERSION,
          archivedAt: now,
          cutoffDate: cutoffKey,
          records: records
        }, null, 2);
        const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
        downloadBlob(blob, 'bb-growth-archive-' + Core.toLocalDateKey(now) + '.json');

        // 2. Prune locally & update backup key cleanly
        const pruned = Core.pruneRecordsForArchive(records, cutoffMs);
        const saveRes = storage.saveRecords(pruned.kept, { forceUpdateBackup: true });
        records = saveRes.records;
        showStorageWarning(saveRes.ok ? '' : saveRes.warning);

        // 3. Synchronously purge Google Sheets Records & broadcast purgeMeta
        let cloudMsg = '';
        if (syncEngine.isConfigured()) {
          const remoteRes = await syncEngine.archivePurgeRemote(cutoffMs);
          if (remoteRes.ok) {
            if (Array.isArray(remoteRes.records)) {
              const mergedAfter = Core.mergeRecordsById(records, remoteRes.records);
              const s2 = storage.saveRecords(mergedAfter.records, { forceUpdateBackup: true });
              records = s2.records;
            }
            cloudMsg = '，Google Sheets 已同步清理完成';
          } else {
            cloudMsg = '（注意：雲端未清理：' + remoteRes.error + '）';
          }
        }

        refreshAllViews();
        refreshShareModal();
        showToast('已下載備份並清除 ' + pruned.totalRemoved + ' 筆舊／已刪資料' + cloudMsg);
      });
    });

    dom.btnOpenShare.addEventListener('click', function () {
      dom.sharePngWrap.hidden = true;
      refreshShareModal();
      openModal(dom.modalShare, dom.btnCloseShare);
    });

    dom.btnCloseShare.addEventListener('click', function () { closeModal(dom.modalShare); });

    dom.sharePills.forEach(function (btn) {
      btn.addEventListener('click', function () {
        shareRange = btn.dataset.range || 'today';
        dom.sharePngWrap.hidden = true;
        refreshShareModal();
      });
    });

    function copyText(text, successMsg) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(function () { showToast(successMsg); }).catch(function () { fallbackCopy(text, successMsg); });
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
      try { document.execCommand('copy'); showToast(successMsg); } catch (_) { showToast('未能自動複製，請改用匯出檔案'); }
      document.body.removeChild(ta);
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    }

    dom.btnCopyText.addEventListener('click', function () {
      const sub = getShareSubset();
      copyText(Core.buildShareText(sub.list, sub.label), '已複製文字，可直接貼落 WhatsApp');
    });

    dom.btnNativeShare.addEventListener('click', function () {
      const sub = getShareSubset();
      const txt = Core.buildShareText(sub.list, sub.label);
      if (navigator.share) navigator.share({ title: 'BB成長記錄表', text: txt }).catch(function () {});
      else copyText(txt, '瀏覽器未支援系統分享，已為你複製文字');
    });

    dom.btnExportPngShare.addEventListener('click', function () {
      const dk = shareRange === 'selected' ? selectedDateKey : Core.toLocalDateKey(Date.now());
      const url = pages.timeline.renderTimelinePngDataUrl(dk);
      dom.sharePngImg.src = url;
      dom.btnShareDownloadPng.href = url;
      dom.btnShareDownloadPng.download = 'bb-24h-' + dk + '.png';
      dom.sharePngWrap.hidden = false;
      showToast('已生成 ' + dk + ' 時間表圖片');
    });

    dom.btnExportCsv.addEventListener('click', function () {
      const sub = getShareSubset();
      const blob = new Blob([Core.buildCsv(sub.list)], { type: 'text/csv;charset=utf-8;' });
      downloadBlob(blob, 'bb-growth-log-' + Core.toLocalDateKey(Date.now()) + '.csv');
      showToast('已匯出 CSV（Excel 開啟繁體中文無亂碼）');
    });

    dom.btnExportJson.addEventListener('click', function () {
      const payload = JSON.stringify({ version: Core.DATA_VERSION, updatedAt: Date.now(), records: records }, null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
      downloadBlob(blob, 'bb-growth-backup-' + Core.toLocalDateKey(Date.now()) + '.json');
      showToast('已匯出 JSON 備份');
    });

    dom.btnCopyOfflineSync.addEventListener('click', function () {
      copyText(Core.encodeOfflineSyncCode(records), '已複製離線同步碼');
    });

    function handleOfflineImport(rawText) {
      const parsed = Core.decodeOfflineSyncInput(rawText);
      if (!parsed.valid) { showToast('匯入失敗：' + parsed.error); return; }
      const merged = Core.mergeRecordsById(records, parsed.records);
      persistAndNotifyRecords(merged.records, true);
      refreshShareModal();
      showToast('匯入合併完成：新增 ' + merged.added + ' 筆，更新 ' + merged.updated + ' 筆');
    }

    dom.btnImportOfflineSync.addEventListener('click', function () {
      handleOfflineImport(dom.inputOfflineSync.value);
      dom.inputOfflineSync.value = '';
    });

    dom.inputImportFile.addEventListener('change', function () {
      const file = dom.inputImportFile.files && dom.inputImportFile.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        handleOfflineImport(String(reader.result || ''));
        dom.inputImportFile.value = '';
      };
      reader.onerror = function () { showToast('讀取檔案失敗'); };
      reader.readAsText(file, 'UTF-8');
    });

    dom.btnRestoreBackup.addEventListener('click', function () {
      const bk = storage.getBackupMeta();
      if (!bk) return;
      openConfirm('還原自動備份？', '將會合併自動備份內嘅 ' + bk.count + ' 筆記錄（不會覆蓋較新記錄）。', '確認還原', function () {
        const merged = Core.mergeRecordsById(records, bk.records);
        persistAndNotifyRecords(merged.records, true);
        refreshShareModal();
        showToast('已還原自動備份（新增 ' + merged.added + ' 筆）');
      });
    });

    /* --- Background / Lock Screen Resume --- */
    function onResume() {
      if (document.hidden) {
        if (tickerId) { window.clearInterval(tickerId); tickerId = null; }
        return;
      }
      renderDashboardStats();
      pages.record.renderTimers();
      syncLiveTicker();
    }

    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('pageshow', onResume);
    window.addEventListener('focus', onResume);

    /* --- Boot Sequence --- */
    if (dom.versionBadge && Core.APP_VERSION) {
      dom.versionBadge.textContent = Core.APP_VERSION;
      dom.versionBadge.setAttribute('aria-label', '目前版本 ' + Core.APP_VERSION);
    }
    initTheme();

    const loaded = storage.loadRecords();
    records = loaded.records;
    timers = storage.loadTimers();
    customTypes = storage.loadCustomTypes();
    handover = storage.loadHandover();

    if (loaded.warning) {
      showStorageWarning(loaded.warning);
    } else if (loaded.migratedCount > 0) {
      showToast('已自動無損保留你舊版嘅 ' + loaded.migratedCount + ' 筆食奶記錄！');
    }

    pages = {
      record: window.BabyPageRecord.createRecordPage(ctx),
      timeline: window.BabyPageTimeline.createTimelinePage(ctx),
      history: window.BabyPageHistory.createHistoryPage(ctx),
      charts: window.BabyPageCharts.createChartsPage(ctx)
    };

    activateTab('record');
    refreshAllViews();
    syncEngine.startAutoSync();

    sinceTimerId = window.setInterval(function () {
      if (!document.hidden) renderDashboardStats();
    }, 30000);

    if ('serviceWorker' in navigator && window.location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
