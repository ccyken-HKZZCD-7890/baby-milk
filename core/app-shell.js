/* ==========================================================================
   BB成長記錄表 v1.0 — core/app-shell.js（單一輕量外殼總控）
   職責：
   1. 啟動統一 IndexedDB (baby-tracker-unified.v1) 並執行 v0.9 無損自動遷移
   2. 動態 import() 懶加載全部分頁模組（含快記、時間線、過往清單、圖表、成長檔案、預留更多）
   3. 成長檔案 ↔ 時間線／過往清單雙向自動連動（打針、里程碑、加固試食全數同步落日常記錄）
   4. 常駐跨分頁餵奶／瞓覺互斥計時引擎＋頂部即時摘要＋交更便條＋多層彈窗堆疊
   ========================================================================== */

import * as Utils from './utils.js';
import { createUnifiedDB } from './db.js';
import { createPhotoManager } from './photo.js';
import { createSyncEngine } from './sync.js';

const MODULE_MAP = {
  record: '../modules/mod-record.js',
  timeline: '../modules/mod-timeline.js',
  history: '../modules/mod-history.js',
  charts: '../modules/mod-charts.js',
  growth: '../modules/mod-growth.js',
  more: '../modules/mod-more.js'
};

const { el, clearEl } = Utils;

function initAppShell() {
  const db = createUnifiedDB();
  let sync = null;
  let photo = null;

  const state = {
    records: [],
    growth: [],
    timers: Utils.createDefaultTimers(),
    customTypes: [],
    handover: Utils.createEmptyHandover(0),
    theme: 'light',
    activeTab: 'record',
    selectedDateKey: Utils.toLocalDateKey(Date.now()),
    shareRange: 'today',
    archiveDays: 60
  };

  const loadedModules = new Map();
  let currentModule = null;
  let tabSwitchSeq = 0;

  // Stacked Modal Manager (Layer 1 -> Layer 2 Photo -> Layer 3 Confirm)
  const modalStack = [];
  let confirmResolver = null;
  let currentPhotoShareData = { dataUrl: '', fileName: '' };
  let galleryDateKey = Utils.toLocalDateKey(Date.now());
  let galleryLoadSeq = 0;

  const editState = {
    id: '',
    existingPhotoId: null,
    pendingNewPhotoFile: null,
    pendingNewPhotoDataUrl: '',
    photoRemoved: false,
    feedMode: 'bottle',
    breastSide: 'left',
    milkType: 'formula',
    diaperType: 'wet',
    urineColor: 'pale_yellow',
    poopColor: 'yellow',
    moreSubType: 'care'
  };

  let toastTimer = null;
  let toastUndoAction = null;

  const $ = (id) => document.getElementById(id);

  /* ========================================================================
     1. Utilities: Toast, Announcer, Theme & Modal Stack
     ======================================================================== */

  function announce(msg) {
    const sr = $('sr-announcer');
    if (sr) sr.textContent = String(msg || '');
  }

  function toast(msg, undoFn) {
    const box = $('toast');
    const txt = $('toast-msg');
    const undoBtn = $('toast-undo');
    if (!box || !txt) return;

    txt.textContent = String(msg || '');
    toastUndoAction = typeof undoFn === 'function' ? undoFn : null;
    undoBtn.hidden = !toastUndoAction;
    box.hidden = false;
    announce(msg);

    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      box.hidden = true;
      toastUndoAction = null;
    }, toastUndoAction ? 8000 : 3000);
  }

  function applyTheme(theme) {
    const safe = theme === 'dark' ? 'dark' : 'light';
    state.theme = safe;
    document.documentElement.setAttribute('data-theme', safe);
    const meta = $('meta-theme-color');
    if (meta) meta.setAttribute('content', safe === 'dark' ? '#161210' : '#fff7f0');
    const btn = $('btn-theme-toggle');
    const icon = $('theme-icon');
    const text = $('theme-text');
    if (btn) {
      btn.setAttribute('aria-pressed', String(safe === 'dark'));
      btn.setAttribute('aria-label', safe === 'dark' ? '切換至日間模式' : '切換至夜間模式');
    }
    if (icon) icon.textContent = safe === 'dark' ? '☀️' : '🌙';
    if (text) text.textContent = safe === 'dark' ? '日間' : '夜間';
  }

  function pushModal(modalEl, focusEl) {
    if (!modalEl) return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!modalStack.some((m) => m.el === modalEl)) {
      modalStack.push({ el: modalEl, prevFocus });
    }
    modalEl.hidden = false;
    window.setTimeout(() => {
      if (focusEl && typeof focusEl.focus === 'function') focusEl.focus();
    }, 30);
  }

  function closeModal(modalEl) {
    if (!modalEl) return;
    modalEl.hidden = true;
    const idx = modalStack.findIndex((m) => m.el === modalEl);
    let prevFocus = null;
    if (idx !== -1) {
      prevFocus = modalStack[idx].prevFocus;
      modalStack.splice(idx, 1);
    }
    if (modalEl.id === 'modal-confirm' && confirmResolver) {
      const r = confirmResolver;
      confirmResolver = null;
      r(false);
    }
    if (modalStack.length === 0 && prevFocus && typeof prevFocus.focus === 'function') {
      try { prevFocus.focus(); } catch (_) {}
    }
  }

  function openConfirmModal({ title = '確認操作', desc = '', okText = '確認', cancelText = '取消', danger = true }) {
    $('modal-confirm-title').textContent = title;
    $('modal-confirm-desc').textContent = desc;
    const okBtn = $('btn-confirm-ok');
    const cancelBtn = $('btn-confirm-cancel');
    okBtn.textContent = okText;
    okBtn.className = danger ? 'btn-danger' : 'btn-primary';
    cancelBtn.textContent = cancelText;
    pushModal($('modal-confirm'), cancelBtn);
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  function openDynamicModal({ title = '詳情', content = null, focusEl = null } = {}) {
    $('modal-dynamic-title').textContent = title;
    const body = $('modal-dynamic-body');
    clearEl(body);
    if (content) body.appendChild(content);
    pushModal($('modal-dynamic'), focusEl || $('btn-close-dynamic'));
  }

  function closeDynamicModal() {
    closeModal($('modal-dynamic'));
  }

  function syncStaticDateDisplay(inputId, displayId, dateVal) {
    const inp = $(inputId);
    const disp = $(displayId);
    if (inp && dateVal) inp.value = dateVal;
    if (disp) disp.textContent = Utils.formatDateChineseWithWeekday(dateVal || (inp ? inp.value : ''));
  }

  /* ========================================================================
     2. Shared Shell UI: Stats, Handover Note & Persistent Live Timer Strip
     ======================================================================== */

  function renderHeaderSummary() {
    const now = Date.now();
    const dash = Utils.computeDashboardSummary(state.records, state.timers, now);

    const elSince = $('stat-since');
    const elSleep = $('stat-sleep-state');
    const elMl = $('stat-today-ml');
    const elDiaper = $('stat-today-diaper');

    if (elSince) elSince.textContent = dash.sinceFeedLabel;
    if (elSleep) elSleep.textContent = dash.sleepStateLabel;
    if (elMl) elMl.textContent = dash.todayMl + ' ml';
    if (elDiaper) elDiaper.textContent = dash.todayWet + '尿 ' + dash.todayDirty + '屎';
  }

  function renderHandoverBar() {
    const bar = $('handover-bar');
    const txt = $('handover-text');
    const meta = $('handover-meta');
    const chk = $('btn-handover-done');
    if (!bar || !txt) return;

    const h = state.handover || Utils.createEmptyHandover(0);
    const hasText = Boolean(h.text && h.text.trim());

    bar.classList.toggle('is-empty', !hasText);
    bar.classList.toggle('is-done', hasText && Boolean(h.done));
    chk.hidden = !hasText;
    chk.setAttribute('aria-pressed', String(Boolean(h.done)));
    chk.textContent = h.done ? '✓' : '○';

    if (!hasText) {
      txt.textContent = '📌 交更便條：按此寫低今日交帶（例：已食維他命D、下餐加10ml）';
      meta.hidden = true;
    } else {
      txt.textContent = '📌 ' + h.text;
      const by = h.author ? h.author + ' · ' : '';
      const when = h.updatedAt ? Utils.formatTimeHM(h.updatedAt) : '';
      meta.textContent = by + when + (h.done ? '（已完成）' : '');
      meta.hidden = !(by || when);
    }
  }

  function renderGlobalTimerStrip() {
    const strip = $('global-timer-strip');
    const liveDot = $('tab-live-dot');
    if (!strip) return;

    const now = Date.now();
    const feedRunning = state.timers.feed.status === 'running';
    const sleepRunning = state.timers.sleep.status === 'running';
    const anyRunning = feedRunning || sleepRunning;

    if (liveDot) liveDot.hidden = !anyRunning;

    if (!anyRunning || state.activeTab === 'record') {
      strip.hidden = true;
      return;
    }

    const kind = feedRunning ? 'feed' : 'sleep';
    const tObj = feedRunning ? state.timers.feed : state.timers.sleep;
    const elapsed = Utils.getTimerElapsedMs(tObj, now);

    strip.hidden = false;
    strip.setAttribute('data-kind', kind);
    $('global-timer-badge').textContent = kind === 'feed' ? '🍼 餵奶計時中' : '🌙 瞓覺計時中';
    $('global-timer-clock').textContent = Utils.formatTimerClock(elapsed, kind === 'sleep');
    $('global-timer-sub').textContent = Utils.formatTimeHM(tObj.startTime) + ' 開始 · 跨分頁常駐';
  }

  function notifyActiveModule(source) {
    renderHeaderSummary();
    renderHandoverBar();
    renderGlobalTimerStrip();
    if (currentModule && typeof currentModule.onDataChange === 'function') {
      try {
        currentModule.onDataChange(source || 'state');
      } catch (err) {
        console.error('Module onDataChange error:', err);
      }
    }
  }

  /* ========================================================================
     3. State Mutation APIs + Growth <-> Daily Records Auto-Link Bridge
     ======================================================================== */

  async function upsertRecordInState(rawRecord) {
    const clean = await db.putRecord(rawRecord);
    if (!clean) return null;
    const idx = state.records.findIndex((r) => r.id === clean.id);
    if (idx >= 0) state.records[idx] = clean;
    else state.records.unshift(clean);
    state.records = Utils.sortRecordsDesc(state.records);
    return clean;
  }

  async function saveRecord(rawRecord, toastMsg) {
    const clean = await upsertRecordInState(rawRecord);
    if (!clean) {
      toast('記錄資料格式無效，未能儲存');
      return null;
    }

    // If editing a record that was auto-linked from Growth, sync date/time/note back to Growth
    if (clean.growthId) {
      const gIdx = state.growth.findIndex((g) => g.id === clean.growthId);
      if (gIdx >= 0) {
        const updatedG = await db.putGrowthItem({
          ...state.growth[gIdx],
          date: Utils.toLocalDateKey(clean.timestamp),
          time: Utils.formatTimeHM(clean.timestamp),
          note: clean.note || '',
          updatedAt: clean.updatedAt
        });
        if (updatedG) {
          state.growth[gIdx] = updatedG;
          sync.markDirtyAndSchedule({ growth: true });
        }
      }
    }

    notifyActiveModule('record_saved');
    if (toastMsg) toast(toastMsg);
    sync.markDirtyAndSchedule();
    return clean;
  }

  async function deleteRecordWithUndo(recordId) {
    const res = Utils.softDeleteRecord(state.records, recordId, Date.now());
    if (!res.deleted) return false;
    state.records = res.records;
    await db.putRecord(res.deleted);
    notifyActiveModule('record_deleted');
    sync.markDirtyAndSchedule();

    toast('已刪除該筆記錄', async () => {
      const restoredList = Utils.restoreSoftDeletedRecord(state.records, recordId, Date.now());
      const restoredItem = restoredList.find((r) => r.id === recordId);
      if (restoredItem) {
        state.records = restoredList;
        await db.putRecord(restoredItem);
        notifyActiveModule('record_restored');
        sync.markDirtyAndSchedule();
        toast('已復原記錄');
      }
    });
    return true;
  }

  /**
   * Save Growth item AND automatically sync a linked record into daily `records`
   * so vaccines, milestones, and solid foods ALL appear on 24H Timeline & History List.
   */
  async function saveGrowthItem(rawItem, toastMsg) {
    const clean = await db.putGrowthItem(rawItem);
    if (!clean) return null;
    const idx = state.growth.findIndex((g) => g.id === clean.id);
    if (idx >= 0) state.growth[idx] = clean;
    else state.growth.push(clean);

    // Bridge -> Daily Records (Timeline & History List)
    const linkedId = 'gr_rec_' + clean.id;
    const existingLinked = state.records.find((r) => r.id === linkedId) || null;
    const linkedRec = Utils.buildLinkedRecordFromGrowth(clean, existingLinked, Date.now());
    let recordChanged = false;
    if (linkedRec) {
      await upsertRecordInState(linkedRec);
      recordChanged = true;
    }

    notifyActiveModule('growth_saved');
    if (toastMsg) toast(toastMsg);
    await sync.markDirtyAndSchedule({ growth: true });
    if (recordChanged) {
      await sync.markDirtyAndSchedule();
    }
    return clean;
  }

  /**
   * One-time idempotent check on startup: ensure any active v0.9/migrated Growth items
   * that don't yet have a linked daily record (not even a soft-deleted one) appear on Timeline/History.
   */
  async function ensureGrowthLinkedRecords() {
    let added = 0;
    for (let i = 0; i < state.growth.length; i += 1) {
      const g = state.growth[i];
      if (!g || g.deletedAt) continue;
      if ((g.kind === 'vaccine' || g.kind === 'milestone') && !g.done) continue;
      const linkedId = 'gr_rec_' + g.id;
      const exists = state.records.some((r) => r.id === linkedId);
      if (!exists) {
        const linkedRec = Utils.buildLinkedRecordFromGrowth(g, null, g.updatedAt || Date.now());
        if (linkedRec) {
          await upsertRecordInState(linkedRec);
          added += 1;
        }
      }
    }
    return added;
  }

  async function updateTimers(nextTimers) {
    const resolved = Utils.resolveDualRunningTimers(nextTimers, Date.now());
    state.timers = await db.saveTimers({ feed: resolved.feed, sleep: resolved.sleep });
    if (resolved.conflictResolved && resolved.conflictMessage) {
      toast(resolved.conflictMessage);
    }
    notifyActiveModule('timers_updated');
    sync.markDirtyAndSchedule();
    return state.timers;
  }

  async function updateCustomTypes(nextList) {
    state.customTypes = await db.saveCustomTypes(nextList);
    notifyActiveModule('custom_types_updated');
    sync.markDirtyAndSchedule();
    return state.customTypes;
  }

  async function updateHandover(nextHandover, msg) {
    state.handover = await db.saveHandover(nextHandover);
    renderHandoverBar();
    if (msg) toast(msg);
    sync.markDirtyAndSchedule();
    return state.handover;
  }

  /* ========================================================================
     4. Dynamic ES Module Lazy Loader (Zero-Flicker Navigation)
     ======================================================================== */

  const moduleCtx = {
    utils: Utils,
    db,
    get sync() { return sync; },
    get photo() { return photo; },
    getState: () => ({
      records: state.records,
      growth: state.growth,
      timers: state.timers,
      customTypes: state.customTypes,
      handover: state.handover,
      activeTab: state.activeTab,
      selectedDateKey: state.selectedDateKey,
      theme: state.theme
    }),
    setSelectedDateKey: (dk) => {
      if (Utils.parseLocalDateKey(dk)) state.selectedDateKey = dk;
    },
    switchTab: (tabId, opts) => switchTab(tabId, opts),
    saveRecord,
    deleteRecordWithUndo,
    saveGrowthItem,
    updateTimers,
    updateCustomTypes,
    openEditModal: (opts) => openEditModal(opts),
    openCustomManagerModal: () => openCustomManagerModal(),
    openDynamicModal,
    closeDynamicModal,
    openPhotoViewer: (opts) => openPhotoViewer(opts),
    openDiaperGalleryModal: (dk) => openDiaperGalleryModal(dk),
    openConfirmModal,
    openCloudModal: () => openSyncModal(),
    toast,
    announce
  };

  async function switchTab(tabId, opts = {}) {
    if (!MODULE_MAP[tabId]) return;
    const seq = ++tabSwitchSeq;
    state.activeTab = tabId;

    // Update bottom 5 tabs ARIA & active highlight (Growth is a sub-page entered from Record -> More)
    document.querySelectorAll('.bottom-tab').forEach((btn) => {
      const isSelected = btn.getAttribute('data-tab') === tabId;
      btn.setAttribute('aria-selected', String(isSelected));
      btn.setAttribute('tabindex', isSelected ? '0' : '-1');
    });

    const recordHead = $('shell-record-head');
    if (recordHead) recordHead.hidden = tabId !== 'record';
    renderGlobalTimerStrip();

    const stage = $('module-stage');

    if (currentModule && typeof currentModule.unmount === 'function') {
      try { currentModule.unmount(); } catch (_) {}
    }

    let mod = loadedModules.get(tabId);
    if (!mod) {
      clearEl(stage);
      stage.appendChild(el('div', { class: 'module-loading-state', text: '正在載入模組…' }));
      try {
        const imported = await import(MODULE_MAP[tabId]);
        if (seq !== tabSwitchSeq) return;
        mod = imported.default || imported;
        if (typeof mod.init === 'function') {
          await mod.init(moduleCtx);
        }
        loadedModules.set(tabId, mod);
      } catch (err) {
        if (seq !== tabSwitchSeq) return;
        clearEl(stage);
        stage.appendChild(el('div', { class: 'empty-state' }, [
          el('p', { text: '載入分頁模組失敗（如離線首次使用，請確認連網刷新一次讓 PWA 完成快取）。' }),
          el('button', {
            type: 'button',
            class: 'btn-primary',
            text: '重試載入',
            onClick: () => switchTab(tabId, opts)
          })
        ]));
        return;
      }
    }

    if (seq !== tabSwitchSeq) return;
    currentModule = mod;
    clearEl(stage);
    try {
      if (typeof mod.mount === 'function') {
        await mod.mount(stage, opts);
      }
    } catch (err) {
      console.error('Module mount failed:', err);
      clearEl(stage);
      stage.appendChild(el('div', { class: 'empty-state', text: '畫面渲染異常，請重試。' }));
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ========================================================================
     5. Shared Modal A: Fullscreen Photo Viewer (Layer 2) & Day Diaper Album (Layer 1)
     ======================================================================== */

  async function openPhotoViewer({ photoId, dataUrl, metaText, fileName }) {
    const img = $('photo-viewer-img');
    const loading = $('photo-viewer-loading');
    const errEl = $('photo-viewer-error');
    const metaEl = $('photo-viewer-meta');
    const shareBtn = $('btn-photo-share');

    metaEl.textContent = metaText || '';
    img.hidden = true;
    img.removeAttribute('src');
    errEl.hidden = true;
    shareBtn.hidden = true;
    currentPhotoShareData = { dataUrl: '', fileName: fileName || 'bb-diaper.jpg' };

    pushModal($('modal-photo'), $('btn-photo-done'));

    if (dataUrl) {
      loading.hidden = true;
      img.src = dataUrl;
      img.hidden = false;
      shareBtn.hidden = false;
      currentPhotoShareData.dataUrl = dataUrl;
      return;
    }

    if (!photoId) {
      loading.hidden = true;
      errEl.textContent = '呢筆記錄未附相片';
      errEl.hidden = false;
      return;
    }

    loading.hidden = false;
    const res = await photo.loadPhotoDataUrl(photoId);
    loading.hidden = true;
    if (res.ok && res.dataUrl) {
      img.src = res.dataUrl;
      img.hidden = false;
      shareBtn.hidden = false;
      currentPhotoShareData.dataUrl = res.dataUrl;
    } else {
      errEl.textContent = res.error || '無法載入相片';
      errEl.hidden = false;
    }
  }

  async function renderDiaperGalleryDate(dateKey) {
    const seq = ++galleryLoadSeq;
    galleryDateKey = Utils.parseLocalDateKey(dateKey) ? dateKey : Utils.toLocalDateKey(Date.now());
    syncStaticDateDisplay('input-gal-date', 'gal-date-display', galleryDateKey);

    const listEl = $('gallery-list');
    const sumEl = $('gallery-summary');
    clearEl(listEl);

    const photos = Utils.getDiaperPhotosForDate(state.records, galleryDateKey);
    const dateZh = Utils.formatDateChineseWithWeekday(galleryDateKey);
    if (photos.length === 0) {
      sumEl.textContent = dateZh + ' 沒有附相片嘅換片記錄。';
      listEl.appendChild(el('div', { class: 'empty-state', text: '當日未有換片相片，可按左右掣切換其他日子。' }));
      return;
    }

    sumEl.textContent = dateZh + ' 共 ' + photos.length + ' 張換片相片（由早到晚順序載入，點相可放大）：';
    const placeholders = [];
    for (let i = 0; i < photos.length; i += 1) {
      const r = photos[i];
      const isAlert = r.urineColor === 'dark_yellow' || r.poopColor === 'abnormal';
      const statusBox = el('p', { class: 'gallery-status', text: '排隊載入相片中…' });
      const card = el('div', { class: 'gallery-card' + (isAlert ? ' is-alert' : '') }, [
        el('div', { class: 'gallery-card-head' }, [
          el('span', { class: 'gallery-card-time', text: Utils.formatTimeHM(r.timestamp) }),
          el('span', { class: 'gallery-card-meta', text: Utils.formatRecordShortSummary(r) })
        ]),
        r.note ? el('p', { class: 'gallery-card-note', text: '備註：' + r.note }) : null,
        statusBox
      ]);
      listEl.appendChild(card);
      placeholders.push({ r, card, statusBox });
    }

    for (let i = 0; i < placeholders.length; i += 1) {
      if (seq !== galleryLoadSeq || $('modal-photo-gallery').hidden) return;
      const { r, card, statusBox } = placeholders[i];
      statusBox.textContent = '載入中…';
      const res = await photo.loadPhotoDataUrl(r.photoId);
      if (seq !== galleryLoadSeq || $('modal-photo-gallery').hidden) return;

      if (res.ok && res.dataUrl) {
        const imgBtn = el('button', {
          type: 'button',
          class: 'gallery-img-btn',
          'aria-label': '放大查看 ' + Utils.formatTimeHM(r.timestamp) + ' 換片相片',
          onClick: () => openPhotoViewer({
            photoId: r.photoId,
            dataUrl: res.dataUrl,
            metaText: galleryDateKey + ' ' + Utils.formatTimeHM(r.timestamp) + ' · ' + Utils.formatRecordShortSummary(r),
            fileName: 'diaper_' + galleryDateKey + '_' + Utils.formatTimeHM(r.timestamp).replace(':', '') + '.jpg'
          })
        }, [
          el('img', { src: res.dataUrl, alt: Utils.formatTimeHM(r.timestamp) + ' 換片相片' })
        ]);
        card.replaceChild(imgBtn, statusBox);
      } else {
        statusBox.className = 'gallery-status is-error';
        statusBox.textContent = res.error || '未能讀取相片';
      }
    }
  }

  function openDiaperGalleryModal(dateKey) {
    pushModal($('modal-photo-gallery'), $('btn-close-gallery'));
    renderDiaperGalleryDate(dateKey || state.selectedDateKey || Utils.toLocalDateKey(Date.now()));
  }

  /* ========================================================================
     6. Shared Modal B: Edit / Backfill Record Modal
     ======================================================================== */

  function renderEditDynamicFields(category, record) {
    const box = $('edit-dynamic-fields');
    clearEl(box);
    const noteLabel = $('edit-note-label');
    const noteInput = $('edit-note');

    if (category === 'more' && editState.moreSubType === 'note_entry') {
      noteLabel.textContent = '筆記內容（最多 500 字）';
      noteInput.maxLength = 500;
    } else {
      noteLabel.textContent = '備註（最多 120 字）';
      noteInput.maxLength = 120;
    }

    if (category === 'feed') {
      box.appendChild(el('div', { class: 'feed-mode-toggle', role: 'group', 'aria-label': '餵奶方式' }, [
        el('button', {
          type: 'button',
          class: 'feed-mode-btn',
          'aria-pressed': String(editState.feedMode === 'bottle'),
          text: '🍼 飲奶量 (ml)',
          onClick: () => { editState.feedMode = 'bottle'; renderEditDynamicFields('feed', record); }
        }),
        el('button', {
          type: 'button',
          class: 'feed-mode-btn',
          'aria-pressed': String(editState.feedMode === 'breast'),
          text: '🤱 親餵',
          onClick: () => { editState.feedMode = 'breast'; renderEditDynamicFields('feed', record); }
        })
      ]));

      if (editState.feedMode === 'bottle') {
        box.appendChild(el('div', { class: 'modal-grid-2' }, [
          el('div', { class: 'form-field' }, [
            el('label', { for: 'edit-feed-ml', text: '食奶量 (ml)' }),
            el('input', {
              id: 'edit-feed-ml',
              type: 'text',
              inputmode: 'numeric',
              value: record && record.amountMl > 0 ? String(record.amountMl) : '120'
            })
          ]),
          el('div', { class: 'form-field' }, [
            el('label', { for: 'edit-feed-dur', text: '時長（分鐘，選填）' }),
            el('input', {
              id: 'edit-feed-dur',
              type: 'text',
              inputmode: 'numeric',
              placeholder: '例：15',
              value: record && record.durationSec ? String(Math.max(1, Math.round(record.durationSec / 60))) : ''
            })
          ])
        ]));

        box.appendChild(el('div', { class: 'milk-type-row', role: 'group', 'aria-label': '奶類' }, [
          ['formula', '配方奶'],
          ['breast_bottle', '母乳瓶餵'],
          ['mixed', '混合']
        ].map(([k, lbl]) => el('button', {
          type: 'button',
          class: 'milk-chip',
          'aria-pressed': String(editState.milkType === k),
          text: lbl,
          onClick: () => { editState.milkType = k; renderEditDynamicFields('feed', record); }
        }))));
      } else {
        box.appendChild(el('div', { class: 'breast-side-grid', role: 'group', 'aria-label': '親餵邊' }, [
          ['left', '左邊'],
          ['right', '右邊'],
          ['both', '兩邊']
        ].map(([k, lbl]) => el('button', {
          type: 'button',
          class: 'breast-side-btn',
          'aria-pressed': String(editState.breastSide === k),
          text: lbl,
          onClick: () => { editState.breastSide = k; renderEditDynamicFields('feed', record); }
        }))));
        box.appendChild(el('div', { class: 'form-field' }, [
          el('label', { for: 'edit-feed-dur', text: '親餵時長（分鐘，選填）' }),
          el('input', {
            id: 'edit-feed-dur',
            type: 'text',
            inputmode: 'numeric',
            placeholder: '例：20',
            value: record && record.durationSec ? String(Math.max(1, Math.round(record.durationSec / 60))) : ''
          })
        ]));
      }
      return;
    }

    if (category === 'sleep') {
      const defStartTs = record && record.startTime ? record.startTime : Date.now() - 60 * 60000;
      const startDatePicker = Utils.createUnifiedDateInput({
        id: 'edit-sleep-start-date',
        value: Utils.toLocalDateKey(defStartTs),
        ariaLabel: '開始瞓覺日期'
      });
      box.appendChild(el('div', { class: 'modal-grid-datetime' }, [
        el('div', { class: 'form-field' }, [
          el('label', { for: 'edit-sleep-start-time', text: '開始瞓覺時間' }),
          el('input', { id: 'edit-sleep-start-time', type: 'time', value: Utils.formatTimeHM(defStartTs) })
        ]),
        el('div', { class: 'form-field' }, [
          el('label', { for: 'edit-sleep-start-date', text: '開始日期（支援跨午夜）' }),
          startDatePicker
        ])
      ]));
      box.appendChild(el('div', { class: 'quick-tag-row', role: 'group', 'aria-label': '瞓覺快捷標籤' }, Utils.SLEEP_TAGS.map((tag) =>
        el('button', {
          type: 'button',
          class: 'quick-tag-btn',
          text: '+ ' + tag,
          onClick: () => {
            const cur = noteInput.value.trim();
            if (!cur.includes(tag)) noteInput.value = cur ? (cur + ' ' + tag) : tag;
          }
        })
      )));
      return;
    }

    if (category === 'diaper') {
      box.appendChild(el('div', { class: 'diaper-type-grid', role: 'group', 'aria-label': '尿片類型' }, [
        ['wet', '💧 尿 (濕片)'],
        ['dirty', '💩 大便'],
        ['both', '💧💩 尿＋大便']
      ].map(([k, lbl]) => el('button', {
        type: 'button',
        class: 'diaper-type-btn',
        'aria-pressed': String(editState.diaperType === k),
        text: lbl,
        onClick: () => { editState.diaperType = k; renderEditDynamicFields('diaper', record); }
      }))));

      if (editState.diaperType === 'wet' || editState.diaperType === 'both') {
        box.appendChild(el('span', { class: 'field-label', text: '小便顏色' }));
        box.appendChild(el('div', { class: 'urine-color-grid', role: 'group', 'aria-label': '小便顏色' }, [
          ['clear', '透明', 'swatch-clear'],
          ['pale_yellow', '淡黃', 'swatch-pale-yellow'],
          ['dark_yellow', '深黃 🚨', 'swatch-dark-yellow']
        ].map(([k, lbl, sw]) => el('button', {
          type: 'button',
          class: 'urine-color-btn',
          'data-urine': k,
          'aria-pressed': String(editState.urineColor === k),
          onClick: () => { editState.urineColor = k; renderEditDynamicFields('diaper', record); }
        }, [
          el('span', { class: 'swatch ' + sw, 'aria-hidden': 'true' }),
          el('span', { text: lbl })
        ]))));
        if (editState.urineColor === 'dark_yellow') {
          box.appendChild(el('div', { class: 'alert-banner', role: 'alert', text: '🚨 小便深黃：請留意水份或奶量是否足夠。' }));
        }
      }

      if (editState.diaperType === 'dirty' || editState.diaperType === 'both') {
        box.appendChild(el('span', { class: 'field-label', text: '大便顏色' }));
        box.appendChild(el('div', { class: 'poop-color-grid', role: 'group', 'aria-label': '大便顏色' }, [
          ['yellow', '黃色 (正常)', 'swatch-yellow'],
          ['green', '綠色 (正常)', 'swatch-green'],
          ['brown', '啡色 (正常)', 'swatch-brown'],
          ['abnormal', '淺白/紅 🚨', 'swatch-pale']
        ].map(([k, lbl, sw]) => el('button', {
          type: 'button',
          class: 'poop-color-btn',
          'data-color': k,
          'aria-pressed': String(editState.poopColor === k),
          onClick: () => { editState.poopColor = k; renderEditDynamicFields('diaper', record); }
        }, [
          el('span', { class: 'swatch ' + sw, 'aria-hidden': 'true' }),
          el('span', { text: lbl })
        ]))));
        if (editState.poopColor === 'abnormal') {
          box.appendChild(el('div', { class: 'alert-banner', role: 'alert', text: '🚨 便便顏色異常（淺白／帶紅）：請對照衞生署便便卡並盡早諮詢醫護。' }));
        }
      }

      const hasPhoto = Boolean(editState.pendingNewPhotoDataUrl || (editState.existingPhotoId && !editState.photoRemoved));
      const fileInput = el('input', {
        id: 'edit-diaper-photo-input',
        type: 'file',
        accept: 'image/*',
        class: 'sr-only',
        onChange: async (e) => {
          const f = e.target.files && e.target.files[0];
          if (!f) return;
          try {
            const comp = await photo.compressImageFile(f, 1200);
            editState.pendingNewPhotoFile = f;
            editState.pendingNewPhotoDataUrl = comp.dataUrl;
            editState.photoRemoved = false;
            renderEditDynamicFields('diaper', record);
            toast('已揀選新相片（按「👁 睇相」可預覽，儲存後自動上 Drive）');
          } catch (err) {
            toast(err.message || '處理相片失敗');
          }
        }
      });

      const statusText = editState.pendingNewPhotoDataUrl
        ? '已揀選新相片（預設隱藏縮圖，按「👁 睇相」預覽）'
        : (hasPhoto ? '已連結 Google Drive 相片（預設隱藏縮圖，按「👁 睇相」開啟）' : '未附相片（可選）');

      const actionBar = el('div', { class: 'photo-action-bar' }, [
        el('label', { for: 'edit-diaper-photo-input', class: 'btn-secondary photo-pick-label', text: hasPhoto ? '📷 更換相片' : '📷 影相／揀相' }),
        hasPhoto ? el('button', {
          type: 'button',
          class: 'btn-mini btn-view-photo',
          text: '👁 睇相',
          onClick: () => openPhotoViewer({
            photoId: editState.pendingNewPhotoDataUrl ? null : editState.existingPhotoId,
            dataUrl: editState.pendingNewPhotoDataUrl || '',
            metaText: '換片相片預覽（關閉後返回編輯視窗）'
          })
        }) : null,
        hasPhoto ? el('button', {
          type: 'button',
          class: 'btn-mini',
          text: '移除相片',
          onClick: () => {
            editState.pendingNewPhotoFile = null;
            editState.pendingNewPhotoDataUrl = '';
            editState.photoRemoved = true;
            renderEditDynamicFields('diaper', record);
          }
        }) : null
      ]);

      box.appendChild(el('div', { class: 'photo-attach-box' }, [
        fileInput,
        actionBar,
        el('span', { class: 'helper-text', text: statusText })
      ]));
      return;
    }

    if (category === 'health') {
      box.appendChild(el('div', { class: 'health-grid' }, [
        el('div', { class: 'health-box' }, [
          el('label', { for: 'edit-temp', text: '體溫 (°C)' }),
          el('input', { id: 'edit-temp', type: 'text', inputmode: 'decimal', value: record && record.tempC != null ? String(record.tempC) : '' })
        ]),
        el('div', { class: 'health-box' }, [
          el('label', { for: 'edit-weight', text: '體重 (kg)' }),
          el('input', { id: 'edit-weight', type: 'text', inputmode: 'decimal', value: record && record.weightKg != null ? String(record.weightKg) : '' })
        ]),
        el('div', { class: 'health-box' }, [
          el('label', { for: 'edit-height', text: '身高 (cm)' }),
          el('input', { id: 'edit-height', type: 'text', inputmode: 'decimal', value: record && record.heightCm != null ? String(record.heightCm) : '' })
        ]),
        el('div', { class: 'health-box' }, [
          el('label', { for: 'edit-head', text: '頭圍 (cm)' }),
          el('input', { id: 'edit-head', type: 'text', inputmode: 'decimal', value: record && record.headCm != null ? String(record.headCm) : '' })
        ])
      ]));
      return;
    }

    if (category === 'more') {
      const allMore = Utils.BUILTIN_MORE_TYPES.concat(
        state.customTypes.filter((c) => !c.deletedAt).map((c) => ({ id: c.id, label: c.label, emoji: c.emoji }))
      );
      const sel = el('select', {
        id: 'edit-more-sub',
        onChange: (e) => {
          editState.moreSubType = e.target.value;
          renderEditDynamicFields('more', record);
        }
      }, allMore.map((m) => el('option', { value: m.id, text: (m.emoji || '⭐') + ' ' + m.label })));
      sel.value = editState.moreSubType;

      box.appendChild(el('div', { class: 'form-field' }, [
        el('label', { for: 'edit-more-sub', text: '項目類型' }),
        sel
      ]));
      box.appendChild(el('div', { class: 'form-field' }, [
        el('label', { for: 'edit-more-detail', text: '補充內容（例：藥名／食物／奶量 ml）' }),
        el('input', { id: 'edit-more-detail', type: 'text', maxlength: '80', value: record && record.detailText ? record.detailText : '' })
      ]));
      if (record && record.growthId) {
        box.appendChild(el('button', {
          type: 'button',
          class: 'btn-secondary btn-full',
          text: '🌱 開啟成長檔案修改完整項目',
          onClick: () => {
            closeModal($('modal-edit'));
            const subTab = record.subType === 'vaccine' ? 'vaccine' : (record.subType === 'milestone' ? 'milestone' : 'solid');
            switchTab('growth', { subTab });
          }
        }));
      }
    }
  }

  function openEditModal({ record = null, defaultCategory = 'feed', defaultDateKey = '' } = {}) {
    const isEdit = Boolean(record && record.id);
    const cat = isEdit ? record.category : defaultCategory;
    const refTs = isEdit ? record.timestamp : Date.now();
    const useDate = isEdit
      ? Utils.toLocalDateKey(refTs)
      : (Utils.parseLocalDateKey(defaultDateKey) ? defaultDateKey : Utils.toLocalDateKey(refTs));

    editState.id = isEdit ? record.id : '';
    editState.existingPhotoId = isEdit && record.photoId ? record.photoId : null;
    editState.pendingNewPhotoFile = null;
    editState.pendingNewPhotoDataUrl = '';
    editState.photoRemoved = false;
    editState.feedMode = isEdit ? (record.feedMode || (record.milkType === 'direct' ? 'breast' : 'bottle')) : 'bottle';
    editState.breastSide = isEdit && record.breastSide ? record.breastSide : 'left';
    editState.milkType = isEdit && record.milkType && record.milkType !== 'direct' ? record.milkType : 'formula';
    editState.diaperType = isEdit && record.diaperType ? record.diaperType : 'wet';
    editState.urineColor = isEdit && record.urineColor ? record.urineColor : 'pale_yellow';
    editState.poopColor = isEdit && record.poopColor ? record.poopColor : 'yellow';
    editState.moreSubType = isEdit && record.subType ? record.subType : 'care';

    $('modal-edit-title').textContent = isEdit ? '✏️ 編輯記錄' : '＋ 補錄記錄';
    $('edit-id').value = editState.id;
    $('edit-category').value = cat;
    $('edit-category').disabled = isEdit;
    $('edit-time').value = Utils.formatTimeHM(refTs);
    syncStaticDateDisplay('edit-date', 'edit-date-display', useDate);
    $('edit-note').value = isEdit ? (record.note || '') : '';
    $('edit-error').hidden = true;

    renderEditDynamicFields(cat, record);
    pushModal($('modal-edit'), $('edit-time'));
  }

  async function handleEditSubmit(e) {
    e.preventDefault();
    const errEl = $('edit-error');
    errEl.hidden = true;

    const showErr = (msg) => {
      errEl.textContent = msg;
      errEl.hidden = false;
    };

    const cat = $('edit-category').value;
    const dateVal = $('edit-date').value;
    const timeVal = $('edit-time').value;
    if (!dateVal || !timeVal) return showErr('請填寫日期與時間');

    const dtParts = dateVal.split('-').map(Number);
    const tmParts = timeVal.split(':').map(Number);
    const ts = new Date(dtParts[0], dtParts[1] - 1, dtParts[2], tmParts[0], tmParts[1], 0, 0).getTime();
    if (!Number.isFinite(ts)) return showErr('日期或時間格式無效');

    const existingRec = editState.id ? state.records.find((r) => r.id === editState.id) : null;
    const now = Date.now();
    const payload = {
      id: existingRec ? existingRec.id : Utils.generateId('bt'),
      category: cat,
      timestamp: ts,
      note: $('edit-note').value,
      createdAt: existingRec ? existingRec.createdAt : now,
      updatedAt: now,
      deletedAt: null
    };
    if (existingRec && existingRec.growthId) {
      payload.growthId = existingRec.growthId;
    }

    if (cat === 'feed') {
      payload.feedMode = editState.feedMode;
      const durChk = Utils.validateDurationMinutes($('edit-feed-dur')?.value || '', 240);
      if (!durChk.valid) return showErr(durChk.error);
      if (editState.feedMode === 'bottle') {
        const mlChk = Utils.validateAmount($('edit-feed-ml')?.value || '', editState.milkType);
        if (!mlChk.valid) return showErr(mlChk.error);
        payload.amountMl = mlChk.amountMl;
        payload.milkType = editState.milkType;
        payload.breastSide = null;
      } else {
        payload.amountMl = 0;
        payload.milkType = 'direct';
        payload.breastSide = editState.breastSide;
      }
      if (durChk.durationSec) {
        payload.endTime = ts;
        payload.startTime = ts - durChk.durationSec * 1000;
        payload.durationSec = durChk.durationSec;
      } else {
        payload.startTime = null;
        payload.endTime = null;
        payload.durationSec = null;
      }
    } else if (cat === 'sleep') {
      const sDate = $('edit-sleep-start-date')?.value;
      const sTime = $('edit-sleep-start-time')?.value;
      if (!sDate || !sTime) return showErr('請填寫開始瞓覺日期及時間');
      const sd = sDate.split('-').map(Number);
      const st = sTime.split(':').map(Number);
      const startTs = new Date(sd[0], sd[1] - 1, sd[2], st[0], st[1], 0, 0).getTime();
      if (ts <= startTs) return showErr('起身時間必須遲過開始瞓覺時間');
      if ((ts - startTs) > Utils.MAX_DURATION_MIN * 60000) return showErr('單次瞓覺時長不可超過 24 小時');
      payload.startTime = startTs;
      payload.endTime = ts;
      payload.durationSec = Math.round((ts - startTs) / 1000);
      payload.sleepKind = Utils.classifySleepKind(startTs);
    } else if (cat === 'diaper') {
      payload.diaperType = editState.diaperType;
      payload.urineColor = (editState.diaperType === 'wet' || editState.diaperType === 'both') ? editState.urineColor : null;
      payload.poopColor = (editState.diaperType === 'dirty' || editState.diaperType === 'both') ? editState.poopColor : null;

      if (editState.pendingNewPhotoFile) {
        try {
          const savedPh = await photo.saveLocalDiaperPhoto(editState.pendingNewPhotoFile, ts);
          payload.photoId = savedPh.photoId;
        } catch (err) {
          return showErr(err.message || '儲存換片相片失敗');
        }
      } else if (!editState.photoRemoved && editState.existingPhotoId) {
        payload.photoId = editState.existingPhotoId;
      }
    } else if (cat === 'health') {
      const tChk = Utils.validateDecimalRange($('edit-temp')?.value, 34, 42.5, '體溫');
      const wChk = Utils.validateDecimalRange($('edit-weight')?.value, 0.5, 30, '體重');
      const hChk = Utils.validateDecimalRange($('edit-height')?.value, 25, 130, '身高');
      const hdChk = Utils.validateDecimalRange($('edit-head')?.value, 20, 65, '頭圍');
      if (!tChk.valid) return showErr(tChk.error);
      if (!wChk.valid) return showErr(wChk.error);
      if (!hChk.valid) return showErr(hChk.error);
      if (!hdChk.valid) return showErr(hdChk.error);
      if (tChk.value == null && wChk.value == null && hChk.value == null && hdChk.value == null) {
        return showErr('請至少輸入體溫、體重、身高或頭圍其中一項');
      }
      payload.tempC = tChk.value;
      payload.weightKg = wChk.value;
      payload.heightCm = hChk.value;
      payload.headCm = hdChk.value;
    } else if (cat === 'more') {
      const subId = $('edit-more-sub')?.value || 'care';
      const allMore = Utils.BUILTIN_MORE_TYPES.concat(state.customTypes.filter((c) => !c.deletedAt));
      const found = allMore.find((m) => m.id === subId);
      payload.subType = subId;
      payload.subLabel = found ? found.label : '自定義';
      payload.subEmoji = found ? found.emoji : '⭐';
      payload.detailText = $('edit-more-detail')?.value || '';
    }

    await saveRecord(payload, existingRec ? '✅ 已儲存修改' : '✅ 已補錄記錄');
    closeModal($('modal-edit'));
  }

  /* ========================================================================
     7. Shared Modal C: Sync, Drive Cold Archive & Space Care Modal
     ======================================================================== */

  async function refreshSyncModalInfo() {
    const cfg = await db.getSyncConfig();
    const report = await db.getStorageReport();
    $('input-sync-url').value = cfg.url || '';
    $('input-sync-secret').value = cfg.secret || '';
    $('input-sync-device').value = cfg.deviceName || '';

    const statusBox = $('sync-status-box');
    if (!sync.isConfigured()) {
      statusBox.textContent = '目前為純離線單機模式（全部資料安全存於本機統一 IndexedDB，無 5MB 限制）。';
    } else {
      const lastStr = cfg.lastSyncAt ? Utils.toLocalDateKey(cfg.lastSyncAt) + ' ' + Utils.formatTimeHM(cfg.lastSyncAt) : '尚未完成';
      const bakStr = cfg.lastBackupAt ? Utils.toLocalDateKey(cfg.lastBackupAt) + ' ' + Utils.formatTimeHM(cfg.lastBackupAt) : '尚未執行';
      const errStr = sync.getLastError() ? '｜異常：' + sync.getLastError() : '';
      statusBox.textContent = '🟢 已連線雙雲端｜上次同步：' + lastStr + '｜雲端快照：' + bakStr + errStr;
    }

    const repBox = $('storage-report-box');
    repBox.textContent =
      '💾 本機熱資料：' + report.activeRecords + ' 筆日常 ＋ ' + report.growthCount + ' 項成長檔案（約 ' + report.textKb + ' KB）' +
      (report.softDeletedRecords > 0 ? ' · 含 ' + report.softDeletedRecords + ' 筆待清理軟刪除' : '') +
      '\n📷 本機相片快取：' + report.photoStats.uploadedCount + ' / ' + report.photoStats.limit + ' 張（約 ' + report.photoStats.approxMb + ' MB）' +
      (report.photoStats.pendingCount > 0 ? ' · ' + report.photoStats.pendingCount + ' 張待上傳 Drive' : '');
    repBox.style.whiteSpace = 'pre-line';

    updateArchiveButtonText();
  }

  function updateArchiveButtonText() {
    document.querySelectorAll('.archive-cutoff-pill').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(Number(btn.getAttribute('data-days')) === state.archiveDays));
    });
    const btn = $('btn-archive-purge');
    if (btn) {
      btn.textContent = '📦 封存超過 ' + state.archiveDays + ' 日舊資料上 Google Drive 並清理本機';
    }
  }

  async function openSyncModal() {
    pushModal($('modal-sync'), $('btn-close-sync'));
    await refreshSyncModalInfo();
  }

  /* ========================================================================
     8. Shared Modal D: Share, Handover & Custom Types Manager
     ======================================================================== */

  function getShareRecords() {
    const filtered = Utils.filterRecords(state.records, {
      category: 'all',
      range: state.shareRange,
      selectedDateKey: state.selectedDateKey
    });
    const labels = {
      today: '今日 ' + Utils.toLocalDateKey(Date.now()),
      '3d': '最近 3 日',
      selected: '指定日子 ' + state.selectedDateKey,
      all: '本機全部熱記錄'
    };
    return { records: filtered, label: labels[state.shareRange] || '記錄' };
  }

  function updateShareModalInfo() {
    document.querySelectorAll('.share-range-pill').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-range') === state.shareRange));
    });
    const { records, label } = getShareRecords();
    $('share-range-info').textContent = '範圍：' + label + '（共 ' + records.length + ' 筆記錄）';
  }

  function copyTextSafe(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function openHandoverModal() {
    $('input-handover-text').value = state.handover.text || '';
    pushModal($('modal-handover'), $('input-handover-text'));
  }

  function renderCustomManagerList() {
    const listEl = $('custom-items-list');
    clearEl(listEl);
    const active = state.customTypes.filter((c) => !c.deletedAt);
    if (active.length === 0) {
      listEl.appendChild(el('p', { class: 'helper-text', text: '暫未新增自定義項目。' }));
      return;
    }
    active.forEach((item) => {
      listEl.appendChild(el('div', { class: 'custom-row' }, [
        el('span', { text: (item.emoji || '⭐') + ' ' + item.label }),
        el('button', {
          type: 'button',
          class: 'btn-mini btn-row-delete',
          text: '刪除',
          onClick: async () => {
            const next = state.customTypes.map((c) =>
              c.id === item.id ? { ...c, deletedAt: Date.now(), updatedAt: Date.now() } : c
            );
            await updateCustomTypes(next);
            renderCustomManagerList();
            toast('已移除自定義項目：' + item.label);
          }
        })
      ]));
    });
  }

  function openCustomManagerModal() {
    $('input-custom-name').value = '';
    $('input-custom-emoji').value = '';
    $('custom-error').hidden = true;
    renderCustomManagerList();
    pushModal($('modal-custom'), $('input-custom-name'));
  }

  /* ========================================================================
     9. Event Bindings
     ======================================================================== */

  function bindShellEvents() {
    document.querySelectorAll('.bottom-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    $('btn-open-sync').addEventListener('click', openSyncModal);
    $('btn-open-share').addEventListener('click', () => {
      updateShareModalInfo();
      pushModal($('modal-share'), $('btn-close-share'));
    });
    $('btn-theme-toggle').addEventListener('click', async () => {
      const next = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      await db.saveTheme(next);
      toast(next === 'dark' ? '已切換夜間低藍光模式' : '已切換日間模式');
    });

    $('btn-global-timer-goto').addEventListener('click', () => {
      const mode = state.timers.sleep.status === 'running' ? 'sleep' : 'feed';
      switchTab('record', { mode });
    });

    $('btn-open-handover').addEventListener('click', openHandoverModal);
    $('btn-edit-handover').addEventListener('click', openHandoverModal);
    $('btn-handover-done').addEventListener('click', async () => {
      if (!state.handover.text) return;
      await updateHandover({
        ...state.handover,
        done: !state.handover.done,
        updatedAt: Date.now()
      }, !state.handover.done ? '✅ 已標記交更交帶完成' : '已取消完成標記');
    });

    document.querySelectorAll('.handover-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-preset') || '';
        const ta = $('input-handover-text');
        const cur = ta.value.trim();
        if (!cur.includes(tag)) ta.value = (cur ? cur + '、' + tag : tag).slice(0, 120);
        ta.focus();
      });
    });

    $('handover-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const cfg = sync.getConfig();
      const text = Utils.sanitizeText($('input-handover-text').value, 120);
      await updateHandover({
        text,
        author: cfg.deviceName || '',
        done: false,
        updatedAt: Date.now()
      }, text ? '📌 已更新交更便條' : '已清空交更便條');
      closeModal($('modal-handover'));
    });

    $('btn-clear-handover').addEventListener('click', async () => {
      await updateHandover(Utils.createEmptyHandover(Date.now()), '已清空交更便條');
      closeModal($('modal-handover'));
    });

    $('edit-category').addEventListener('change', (e) => {
      renderEditDynamicFields(e.target.value, null);
    });
    $('edit-form').addEventListener('submit', handleEditSubmit);
    $('btn-close-edit').addEventListener('click', () => closeModal($('modal-edit')));
    $('btn-cancel-edit').addEventListener('click', () => closeModal($('modal-edit')));
    $('edit-date').addEventListener('change', (e) => syncStaticDateDisplay('edit-date', 'edit-date-display', e.target.value));
    $('edit-date').addEventListener('click', () => {
      if (typeof $('edit-date').showPicker === 'function') {
        try { $('edit-date').showPicker(); } catch (_) {}
      }
    });
    $('btn-close-dynamic').addEventListener('click', closeDynamicModal);
        toast('請輸入正確嘅 Google Apps Script /exec 網址及家庭密碼');
        return;
      }
      const prev = sync.getConfig();
      await sync.saveConfig({ ...prev, url, secret, deviceName, dirty: true });
      const res = await sync.syncNow({ silent: false });
      await refreshSyncModalInfo();
      toast(res.ok ? '✅ 雙雲端連線成功並已完成同步！' : ('連線失敗：' + (res.error || '請檢查網址或密碼')));
    });

    $('btn-sync-now').addEventListener('click', async () => {
      const res = await sync.syncNow({ silent: false });
      await refreshSyncModalInfo();
      toast(res.ok ? '✅ 已完成即時同步' : (res.error || '同步失敗'));
    });

    $('btn-copy-invite').addEventListener('click', async () => {
      const cfg = sync.getConfig();
      const code = Utils.encodeFamilyInvite(cfg.url, cfg.secret);
      if (!code) return toast('請先儲存 Google 同步設定');
      const ok = await copyTextSafe(code);
      toast(ok ? '📩 已複製家庭邀請碼，可貼去 WhatsApp 畀家人！' : '複製失敗，請手動複製');
    });

    $('btn-disconnect-sync').addEventListener('click', async () => {
      const yes = await openConfirmModal({
        title: '停用雲端同步？',
        desc: '停用後 App 會切回純離線單機模式，本機 IndexedDB 及雲端資料均不會被刪除。',
        okText: '停用',
        cancelText: '保留'
      });
      if (!yes) return;
      await sync.disconnect();
      await refreshSyncModalInfo();
      toast('已停用雲端同步，切回單機模式');
    });

    $('btn-apply-invite').addEventListener('click', async () => {
      const decoded = Utils.decodeFamilyInvite($('input-invite-code').value);
      if (!decoded.valid) return toast(decoded.error);
      const prev = sync.getConfig();
      await sync.saveConfig({ ...prev, url: decoded.url, secret: decoded.secret, dirty: true });
      $('input-invite-code').value = '';
      const res = await sync.syncNow({ silent: false });
      await refreshSyncModalInfo();
      toast(res.ok ? '✅ 已成功加入家庭同步！' : ('連線異常：' + (res.error || '')));
    });

    $('btn-clear-photo-cache').addEventListener('click', async () => {
      const yes = await openConfirmModal({
        title: '清空本機相片快取？',
        desc: '只會清除已經安全上傳至 Google Drive 嘅本機相片暫存以釋放手機空間；未上傳相片及 Google Drive 原圖 100% 保留。',
        okText: '立即清空',
        cancelText: '取消',
        danger: false
      });
      if (!yes) return;
      const count = await db.clearUploadedPhotoCache();
      await refreshSyncModalInfo();
      toast(count > 0 ? '🧹 已清空 ' + count + ' 張本機相片快取' : '本機目前沒有可清理嘅已上傳相片快取');
    });

    $('btn-cloud-backup-now').addEventListener('click', async () => {
      toast('☁️ 正在寫入全庫快照至 Google Drive…');
      const res = await sync.runCloudBackup();
      await refreshSyncModalInfo();
      if (res.ok) {
        toast('✅ 已備份 ' + res.recordCount + ' 筆記錄＋' + res.growthCount + ' 項成長檔案至 Drive！');
      } else {
        toast('雲端備份失敗：' + (res.error || ''));
      }
    });

    document.querySelectorAll('.archive-cutoff-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.archiveDays = Number(btn.getAttribute('data-days')) || 60;
        updateArchiveButtonText();
      });
    });

    $('btn-archive-purge').addEventListener('click', async () => {
      const yes = await openConfirmModal({
        title: '封存舊資料上 Google Drive？',
        desc: '系統會先將全部最新資料備份成 backup-latest.json，並把超過 ' + state.archiveDays + ' 日前嘅記錄按月份歸檔至 Google Drive「BB成長記錄_雲端資料庫」，再同步清理本機與試算表（含已刪除殘留）。確定繼續？',
        okText: '開始封存',
        cancelText: '取消'
      });
      if (!yes) return;
      toast('📦 正在封存至 Google Drive，請稍候…');
      const res = await sync.archiveToDriveAndPurge(state.archiveDays);
      await refreshSyncModalInfo();
      if (res.ok) {
        const mInfo = res.archivedMonths.length > 0 ? '（已歸檔月份：' + res.archivedMonths.join(', ') + '）' : '';
        toast('✅ 封存完成！已歸檔 ' + res.removedOldCount + ' 筆舊記錄、清走 ' + res.removedDeletedCount + ' 筆殘留' + mInfo);
      } else {
        toast('封存失敗：' + (res.error || ''));
      }
    });

    $('btn-close-share').addEventListener('click', () => closeModal($('modal-share')));
    document.querySelectorAll('.share-range-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.shareRange = btn.getAttribute('data-range') || 'today';
        updateShareModalInfo();
      });
    });

    $('btn-copy-text').addEventListener('click', async () => {
      const { records, label } = getShareRecords();
      const text = Utils.buildShareText(records, label);
      const ok = await copyTextSafe(text);
      toast(ok ? '💬 已複製記錄文字，可直接貼去 WhatsApp' : '複製失敗');
    });

    $('btn-native-share').addEventListener('click', async () => {
      const { records, label } = getShareRecords();
      const text = Utils.buildShareText(records, label);
      if (navigator.share) {
        try {
          await navigator.share({ title: 'BB成長記錄表（' + label + '）', text });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      const ok = await copyTextSafe(text);
      toast(ok ? '此瀏覽器不支援系統分享，已為你複製文字' : '分享失敗');
    });

    $('btn-export-csv').addEventListener('click', () => {
      const { records } = getShareRecords();
      const csv = Utils.buildCsv(records);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bb-records-' + Utils.toLocalDateKey(Date.now()) + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 3000);
      toast('📊 已匯出 CSV 表格');
    });

    $('btn-share-goto-cloud').addEventListener('click', () => {
      closeModal($('modal-share'));
      openSyncModal();
    });

    $('btn-close-handover').addEventListener('click', () => closeModal($('modal-handover')));
    $('btn-close-custom').addEventListener('click', () => closeModal($('modal-custom')));
    $('custom-add-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('custom-error');
      errEl.hidden = true;
      const name = Utils.sanitizeText($('input-custom-name').value, 16);
      const emoji = Utils.sanitizeText($('input-custom-emoji').value || '⭐', 4) || '⭐';
      if (!name) {
        errEl.textContent = '請輸入自定義項目名稱';
        errEl.hidden = false;
        return;
      }
      const item = Utils.normalizeCustomType({ label: name, emoji, updatedAt: Date.now() });
      await updateCustomTypes(state.customTypes.concat([item]));
      $('input-custom-name').value = '';
      $('input-custom-emoji').value = '';
      renderCustomManagerList();
      toast('已新增自定義項目：' + name);
    });

    $('btn-close-gallery').addEventListener('click', () => closeModal($('modal-photo-gallery')));
    $('btn-gallery-done').addEventListener('click', () => closeModal($('modal-photo-gallery')));
    $('btn-gal-prev').addEventListener('click', () => renderDiaperGalleryDate(Utils.shiftDateKey(galleryDateKey, -1)));
    $('btn-gal-next').addEventListener('click', () => renderDiaperGalleryDate(Utils.shiftDateKey(galleryDateKey, 1)));
    $('btn-gal-today').addEventListener('click', () => renderDiaperGalleryDate(Utils.toLocalDateKey(Date.now())));
    $('input-gal-date').addEventListener('change', (e) => renderDiaperGalleryDate(e.target.value));
    $('input-gal-date').addEventListener('click', () => {
      if (typeof $('input-gal-date').showPicker === 'function') {
        try { $('input-gal-date').showPicker(); } catch (_) {}
      }
    });
  }

  /* ========================================================================
     10. App Bootstrap Sequence
     ======================================================================== */

  async function bootstrap() {
    $('app-version-badge').textContent = Utils.APP_VERSION;
    $('app-version-badge').setAttribute('aria-label', '目前版本 ' + Utils.APP_VERSION);

    bindShellEvents();

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    await db.openDb();
    if (!db.isIdbAvailable()) {
      const warn = $('storage-warning');
      warn.textContent = '⚠️ 瀏覽器處於嚴格私密模式，無法開啟 IndexedDB，資料只會暫存於今次畫面。';
      warn.hidden = false;
    }

    const migRes = await db.migrateFromV09IfNeeded();

    const [records, growth, timers, customTypes, handover, savedTheme] = await Promise.all([
      db.getAllRecords(),
      db.getAllGrowth(),
      db.getTimers(),
      db.getCustomTypes(),
      db.getHandover(),
      db.getTheme()
    ]);

    state.records = records;
    state.growth = growth;
    state.timers = timers;
    state.customTypes = customTypes;
    state.handover = handover;

    // Ensure migrated/existing Growth items appear on Timeline & History List
    await ensureGrowthLinkedRecords();

    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    applyTheme(savedTheme || (prefersDark ? 'dark' : 'light'));

    photo = createPhotoManager({ db, getSync: () => sync });
    sync = createSyncEngine({
      db,
      getState: () => ({
        records: state.records,
        growth: state.growth,
        timers: state.timers,
        customTypes: state.customTypes,
        handover: state.handover
      }),
      onMerged: async (merged) => {
        state.records = merged.records;
        state.growth = merged.growth;
        state.timers = merged.timers;
        state.customTypes = merged.customTypes;
        state.handover = merged.handover;
        await ensureGrowthLinkedRecords();
        notifyActiveModule('sync_merged');
        if (merged.conflictWarning) {
          toast('⚠️ ' + merged.conflictWarning);
        } else if (!merged.silent && (merged.added > 0 || merged.updated > 0)) {
          toast('☁️ 已同步更新（新增 ' + merged.added + '・更新 ' + merged.updated + '）');
        }
      },
      onStatusChange: ({ state: st, text }) => {
        const dot = $('sync-dot');
        const lbl = $('sync-status-label');
        if (dot) dot.setAttribute('data-state', st);
        if (lbl) lbl.textContent = text;
      }
    });

    renderHeaderSummary();
    renderHandoverBar();
    await switchTab('record');

    if (migRes.migrated) {
      const m = migRes.meta;
      toast('🎉 已從 v0.9 無損過戶 ' + m.migratedRecords + ' 筆記錄至統一 IndexedDB！');
    }

    window.setInterval(() => {
      renderGlobalTimerStrip();
      renderHeaderSummary();
      if (currentModule && typeof currentModule.onTick === 'function') {
        try { currentModule.onTick(Date.now()); } catch (_) {}
      }
    }, 1000);

    await sync.startAutoSync();
  }

  bootstrap().catch((err) => {
    console.error('Bootstrap failed:', err);
    const stage = $('module-stage');
    if (stage) {
      clearEl(stage);
      stage.appendChild(el('div', { class: 'empty-state', text: '系統啟動失敗，請重新整理頁面。' }));
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAppShell);
} else {
  initAppShell();
}