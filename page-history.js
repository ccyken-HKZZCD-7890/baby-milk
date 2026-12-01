/* ==========================================================================
   BB成長記錄表 — page-history.js（分頁三：過往清單・每日最早到最晚・補錄編輯）
   ========================================================================== */
(function (global) {
  'use strict';

  function createHistoryPage(ctx) {
    const Core = ctx.Core;

    let selectedCategory = 'all';
    let selectedRange = 'today';

    const dom = {
      catPills: Array.from(document.querySelectorAll('.hist-cat-pill')),
      rangePills: Array.from(document.querySelectorAll('.hist-range-pill')),
      btnPrev: document.getElementById('btn-hist-prev'),
      inputDate: document.getElementById('input-hist-date'),
      btnNext: document.getElementById('btn-hist-next'),
      btnToday: document.getElementById('btn-hist-today'),
      btnOpenBackfill: document.getElementById('btn-open-backfill'),
      summary: document.getElementById('history-summary'),
      list: document.getElementById('history-list'),

      // Edit / Backfill Modal
      modalEdit: document.getElementById('modal-edit'),
      modalEditTitle: document.getElementById('modal-edit-title'),
      btnCloseEdit: document.getElementById('btn-close-edit'),
      btnCancelEdit: document.getElementById('btn-cancel-edit'),
      editForm: document.getElementById('edit-form'),
      editId: document.getElementById('edit-id'),
      editCategory: document.getElementById('edit-category'),
      editDate: document.getElementById('edit-date'),
      editTime: document.getElementById('edit-time'),
      editDynamic: document.getElementById('edit-dynamic-fields'),
      editNote: document.getElementById('edit-note'),
      editError: document.getElementById('edit-error')
    };

    function clearEl(el) {
      while (el.firstChild) el.removeChild(el.firstChild);
    }

    function setEditError(msg) {
      if (msg) {
        dom.editError.textContent = msg;
        dom.editError.hidden = false;
      } else {
        dom.editError.textContent = '';
        dom.editError.hidden = true;
      }
    }

    function syncFilterUi() {
      dom.catPills.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.cat === selectedCategory));
      });
      dom.rangePills.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.range === selectedRange));
      });
      dom.inputDate.value = ctx.getSelectedDateKey();
    }

    dom.catPills.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedCategory = btn.dataset.cat || 'all';
        syncFilterUi();
        render();
      });
    });

    dom.rangePills.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedRange = btn.dataset.range || 'today';
        if (selectedRange === 'today') {
          ctx.setSelectedDateKey(Core.toLocalDateKey(Date.now()));
        } else if (selectedRange === 'yesterday') {
          ctx.setSelectedDateKey(Core.shiftDateKey(Core.toLocalDateKey(Date.now()), -1));
        }
        syncFilterUi();
        render();
      });
    });

    dom.inputDate.addEventListener('change', function () {
      if (Core.parseLocalDateKey(dom.inputDate.value)) {
        ctx.setSelectedDateKey(dom.inputDate.value);
        selectedRange = 'date';
        syncFilterUi();
        render();
      }
    });

    dom.btnPrev.addEventListener('click', function () {
      const prev = Core.shiftDateKey(ctx.getSelectedDateKey(), -1);
      if (prev) {
        ctx.setSelectedDateKey(prev);
        selectedRange = 'date';
        syncFilterUi();
        render();
      }
    });

    dom.btnNext.addEventListener('click', function () {
      const next = Core.shiftDateKey(ctx.getSelectedDateKey(), 1);
      if (next) {
        ctx.setSelectedDateKey(next);
        selectedRange = 'date';
        syncFilterUi();
        render();
      }
    });

    dom.btnToday.addEventListener('click', function () {
      ctx.setSelectedDateKey(Core.toLocalDateKey(Date.now()));
      selectedRange = 'today';
      syncFilterUi();
      render();
    });

    dom.btnOpenBackfill.addEventListener('click', function () {
      openEditModal(null, selectedCategory === 'all' ? 'feed' : selectedCategory);
    });

    /* --- Record Card Builder (Safe DOM creation, zero raw HTML) --- */
    function buildRecordCard(rec) {
      const card = document.createElement('article');
      card.className = 'record-card cat-' + rec.category;
      card.dataset.recordId = rec.id;

      const main = document.createElement('div');
      main.className = 'record-main';

      const top = document.createElement('div');
      top.className = 'record-top';

      const timeEl = document.createElement('span');
      timeEl.className = 'record-time';
      if (rec.startTime && rec.endTime) {
        const startDay = Core.toLocalDateKey(rec.startTime);
        const endDay = Core.toLocalDateKey(rec.endTime);
        timeEl.textContent = (startDay !== endDay ? startDay.slice(5) + ' ' : '') +
          Core.formatTimeHM(rec.startTime) + '–' + Core.formatTimeHM(rec.endTime);
      } else {
        timeEl.textContent = Core.formatTimeHM(rec.timestamp);
      }

      const primary = document.createElement('span');
      primary.className = 'record-primary';
      primary.textContent = Core.formatRecordShortSummary(rec);

      const badge = document.createElement('span');
      badge.className = 'record-badge';
      badge.textContent = Core.CATEGORIES[rec.category] || rec.category;

      top.appendChild(timeEl);
      top.appendChild(primary);
      top.appendChild(badge);
      main.appendChild(top);

      if (rec.category === 'sleep' && rec.startTime && rec.endTime) {
        const meta = document.createElement('div');
        meta.className = 'record-meta';
        meta.textContent = (rec.sleepKind === 'night' ? '夜晚長睡' : '日頭小睡') +
          (Core.toLocalDateKey(rec.startTime) !== Core.toLocalDateKey(rec.endTime) ? ' · 跨午夜已自動拆段顯示於時間線' : '');
        main.appendChild(meta);
      } else if (rec.category === 'health' && rec.tempC != null && rec.tempC >= 37.5) {
        const meta = document.createElement('div');
        meta.className = 'record-meta';
        meta.textContent = '⚠ 體溫偏高 (≥ 37.5°C)';
        main.appendChild(meta);
      }

      if (rec.note) {
        const noteEl = document.createElement('p');
        noteEl.className = 'record-note';
        noteEl.textContent = '備註：' + rec.note;
        main.appendChild(noteEl);
      }

      const actions = document.createElement('div');
      actions.className = 'record-actions';

      if (rec.photoId && typeof ctx.openPhotoViewer === 'function') {
        const btnPhoto = document.createElement('button');
        btnPhoto.type = 'button';
        btnPhoto.className = 'btn-row-action btn-row-photo';
        btnPhoto.textContent = '📷';
        btnPhoto.setAttribute('aria-label', '查看 ' + Core.formatTimeHM(rec.timestamp) + ' 換片相片');
        btnPhoto.addEventListener('click', function () {
          ctx.openPhotoViewer(rec);
        });
        actions.appendChild(btnPhoto);
      }

      const btnEdit = document.createElement('button');
      btnEdit.type = 'button';
      btnEdit.className = 'btn-row-action';
      btnEdit.textContent = '改';
      btnEdit.setAttribute('aria-label', '編輯 ' + Core.formatTimeHM(rec.timestamp) + ' 記錄');
      btnEdit.addEventListener('click', function () { openEditModal(rec.id); });

      const btnDel = document.createElement('button');
      btnDel.type = 'button';
      btnDel.className = 'btn-row-action btn-row-delete';
      btnDel.textContent = '刪';
      btnDel.setAttribute('aria-label', '刪除 ' + Core.formatTimeHM(rec.timestamp) + ' 記錄');
      btnDel.addEventListener('click', function () { ctx.deleteRecordWithUndo(rec.id); });

      actions.appendChild(btnEdit);
      actions.appendChild(btnDel);

      card.appendChild(main);
      card.appendChild(actions);
      return card;
    }

    function render() {
      syncFilterUi();
      const dateKey = ctx.getSelectedDateKey();
      const filtered = Core.filterRecords(ctx.getRecords(), {
        category: selectedCategory,
        range: selectedRange,
        selectedDateKey: dateKey,
        nowMs: Date.now()
      });

      const rangeNames = {
        today: '今日',
        yesterday: '昨日',
        '7d': '最近 7 日',
        all: '全部記錄',
        date: dateKey
      };
      const catLabel = selectedCategory === 'all' ? '全部類別' : (Core.CATEGORIES[selectedCategory] || '');

      let milkSum = 0;
      let sleepSec = 0;
      let diaperCnt = 0;
      filtered.forEach(function (r) {
        if (r.category === 'feed') milkSum += r.amountMl || 0;
        if (r.category === 'sleep') sleepSec += r.durationSec || 0;
        if (r.category === 'diaper') diaperCnt += 1;
      });

      const parts = [(rangeNames[selectedRange] || dateKey) + '（' + catLabel + '）：共 ' + filtered.length + ' 筆'];
      if (milkSum > 0) parts.push('奶 ' + milkSum + ' ml');
      if (sleepSec > 0) parts.push('瞓 ' + (sleepSec / 3600).toFixed(1) + 'h');
      if (diaperCnt > 0) parts.push('換片 ' + diaperCnt + ' 次');
      dom.summary.textContent = parts.join(' · ');

      clearEl(dom.list);

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = '呢個篩選條件暫未有記錄，可以按「+ 補錄」手動新增。';
        dom.list.appendChild(empty);
        return;
      }

      // Grouped newest date first, AND earliest (00:00) -> latest (23:59) within each day
      const groups = Core.groupHistoryByDay(filtered);
      groups.forEach(function (grp) {
        const sec = document.createElement('div');
        sec.className = 'day-group';

        const header = document.createElement('div');
        header.className = 'day-header';
        const dLbl = document.createElement('span');
        dLbl.textContent = '📅 ' + grp.dateKey + '（由早到晚）';
        const dCnt = document.createElement('span');
        dCnt.textContent = grp.records.length + ' 筆';
        header.appendChild(dLbl);
        header.appendChild(dCnt);
        sec.appendChild(header);

        grp.records.forEach(function (rec) {
          sec.appendChild(buildRecordCard(rec));
        });
        dom.list.appendChild(sec);
      });
    }

    /* --- Unified Edit & Backfill Modal (Supports All 5 Categories) --- */
    function makeInputField(id, labelTxt, type, val, placeholder, inputmode) {
      const wrap = document.createElement('div');
      wrap.className = 'form-field';
      const lbl = document.createElement('label');
      lbl.setAttribute('for', id);
      lbl.textContent = labelTxt;
      const inp = document.createElement('input');
      inp.id = id;
      inp.type = type || 'text';
      inp.autocomplete = 'off';
      if (val != null && val !== '') inp.value = String(val);
      if (placeholder) inp.placeholder = placeholder;
      if (inputmode) inp.setAttribute('inputmode', inputmode);
      wrap.appendChild(lbl);
      wrap.appendChild(inp);
      return wrap;
    }

    function makeSelectField(id, labelTxt, options, selectedVal) {
      const wrap = document.createElement('div');
      wrap.className = 'form-field';
      const lbl = document.createElement('label');
      lbl.setAttribute('for', id);
      lbl.textContent = labelTxt;
      const sel = document.createElement('select');
      sel.id = id;
      options.forEach(function (opt) {
        const o = document.createElement('option');
        o.value = opt.value;
        o.textContent = opt.label;
        if (opt.value === selectedVal) o.selected = true;
        sel.appendChild(o);
      });
      wrap.appendChild(lbl);
      wrap.appendChild(sel);
      return wrap;
    }

    function renderEditDynamicFields(category, rec) {
      clearEl(dom.editDynamic);
      const r = rec || {};

      if (category === 'feed') {
        const g = document.createElement('div');
        g.className = 'modal-grid-2';
        g.appendChild(makeInputField('ef-ml', '奶量 (ml)', 'text', r.amountMl > 0 ? r.amountMl : '', '例：120', 'numeric'));
        g.appendChild(makeInputField('ef-dur', '食奶時長 (分鐘，可留空)', 'text', r.durationSec ? Math.max(1, Math.round(r.durationSec / 60)) : '', '例：15', 'numeric'));
        dom.editDynamic.appendChild(g);
        dom.editDynamic.appendChild(makeSelectField('ef-milk', '奶類', [
          { value: 'formula', label: '配方奶' },
          { value: 'breast_bottle', label: '母乳瓶餵' },
          { value: 'mixed', label: '混合' },
          { value: 'direct', label: '親餵' }
        ], r.milkType || 'formula'));
      } else if (category === 'sleep') {
        const g = document.createElement('div');
        g.className = 'modal-grid-2';
        const defaultDur = r.durationSec ? Math.max(1, Math.round(r.durationSec / 60)) : 60;
        g.appendChild(makeInputField('es-dur', '瞓咗幾耐 (分鐘)', 'text', defaultDur, '例：90', 'numeric'));
        g.appendChild(makeSelectField('es-kind', '睡眠類型', [
          { value: 'auto', label: '自動判斷' },
          { value: 'night', label: '夜晚長睡' },
          { value: 'nap', label: '日頭小睡' }
        ], r.sleepKind || 'auto'));
        dom.editDynamic.appendChild(g);
        const hint = document.createElement('p');
        hint.className = 'helper-text';
        hint.textContent = '上方日期時間代表「瞓醒結束時間」，系統會自動按瞓覺分鐘數推算開始時間（支援跨午夜）。';
        dom.editDynamic.appendChild(hint);
      } else if (category === 'diaper') {
        const g = document.createElement('div');
        g.className = 'modal-grid-2';
        g.appendChild(makeSelectField('ed-type', '尿片狀況', [
          { value: 'wet', label: '尿 (濕片)' },
          { value: 'dirty', label: '大便' },
          { value: 'both', label: '尿＋大便' }
        ], r.diaperType || 'wet'));
        g.appendChild(makeSelectField('ed-color', '大便顏色（有大便時適用）', [
          { value: 'yellow', label: '黃色(正常)' },
          { value: 'green', label: '綠色(正常)' },
          { value: 'brown', label: '啡色(正常)' },
          { value: 'abnormal', label: '淺白/紅(留意)' }
        ], r.poopColor || 'yellow'));
        dom.editDynamic.appendChild(g);
      } else if (category === 'health') {
        const g1 = document.createElement('div');
        g1.className = 'modal-grid-2';
        g1.appendChild(makeInputField('eh-temp', '體溫 (°C)', 'text', r.tempC != null ? r.tempC : '', '36.8', 'decimal'));
        g1.appendChild(makeInputField('eh-weight', '體重 (kg)', 'text', r.weightKg != null ? r.weightKg : '', '4.35', 'decimal'));
        const g2 = document.createElement('div');
        g2.className = 'modal-grid-2';
        g2.appendChild(makeInputField('eh-height', '身高 (cm)', 'text', r.heightCm != null ? r.heightCm : '', '54.5', 'decimal'));
        g2.appendChild(makeInputField('eh-head', '頭圍 (cm)', 'text', r.headCm != null ? r.headCm : '', '37.2', 'decimal'));
        dom.editDynamic.appendChild(g1);
        dom.editDynamic.appendChild(g2);
      } else {
        const opts = Core.BUILTIN_MORE_TYPES.map(function (b) {
          return { value: b.id, label: b.emoji + ' ' + b.label };
        }).concat(ctx.getCustomTypes().map(function (c) {
          return { value: c.id, label: c.emoji + ' ' + c.label };
        }));
        dom.editDynamic.appendChild(makeSelectField('em-sub', '更多子項目', opts, r.subType || 'bath'));
        dom.editDynamic.appendChild(makeInputField('em-detail', '內容摘要', 'text', r.detailText || '', '例：120 ml / 維他命 D / 米糊'));
      }
    }

    function openEditModal(recordId, defaultCat) {
      setEditError('');
      if (recordId) {
        const rec = ctx.getRecords().find(function (r) { return r.id === recordId && !r.deletedAt; });
        if (!rec) return;
        dom.modalEditTitle.textContent = '編輯記錄';
        dom.editId.value = rec.id;
        dom.editCategory.value = rec.category;
        dom.editCategory.disabled = true;
        dom.editDate.value = Core.toLocalDateKey(rec.timestamp);
        dom.editTime.value = Core.formatTimeHM(rec.timestamp);
        dom.editNote.value = rec.note || '';
        renderEditDynamicFields(rec.category, rec);
      } else {
        const now = Date.now();
        const cat = defaultCat && Core.CATEGORIES[defaultCat] ? defaultCat : 'feed';
        dom.modalEditTitle.textContent = '補錄記錄';
        dom.editId.value = '';
        dom.editCategory.value = cat;
        dom.editCategory.disabled = false;
        dom.editDate.value = selectedRange === 'date' ? ctx.getSelectedDateKey() : Core.toLocalDateKey(now);
        dom.editTime.value = Core.formatTimeHM(now);
        dom.editNote.value = '';
        renderEditDynamicFields(cat, null);
      }
      ctx.openModal(dom.modalEdit, dom.editTime);
    }

    dom.editCategory.addEventListener('change', function () {
      renderEditDynamicFields(dom.editCategory.value, null);
    });

    dom.btnCloseEdit.addEventListener('click', function () { ctx.closeModal(dom.modalEdit); });
    dom.btnCancelEdit.addEventListener('click', function () { ctx.closeModal(dom.modalEdit); });

    dom.editForm.addEventListener('submit', function (e) {
      e.preventDefault();
      setEditError('');

      const dateVal = dom.editDate.value;
      const timeVal = dom.editTime.value;
      if (!Core.parseLocalDateKey(dateVal) || !/^\d{2}:\d{2}$/.test(timeVal)) {
        setEditError('請輸入有效日期及時間');
        return;
      }

      const dP = dateVal.split('-').map(Number);
      const tP = timeVal.split(':').map(Number);
      const ts = new Date(dP[0], dP[1] - 1, dP[2], tP[0], tP[1], 0, 0).getTime();
      const cat = dom.editCategory.value;
      const now = Date.now();
      const editingId = dom.editId.value.trim();
      const existing = editingId ? ctx.getRecords().find(function (r) { return r.id === editingId; }) : null;

      const draft = {
        id: existing ? existing.id : Core.generateId(),
        category: cat,
        timestamp: ts,
        note: Core.sanitizeNote(dom.editNote.value),
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
        deletedAt: null
      };

      if (cat === 'feed') {
        const milkType = (document.getElementById('ef-milk') || {}).value || 'formula';
        const mlChk = Core.validateAmount((document.getElementById('ef-ml') || {}).value, milkType);
        if (!mlChk.valid) { setEditError(mlChk.error); return; }
        const durChk = Core.validateDurationMinutes((document.getElementById('ef-dur') || {}).value, 240);
        if (!durChk.valid) { setEditError(durChk.error); return; }
        draft.amountMl = mlChk.amountMl;
        draft.milkType = milkType;
        draft.durationSec = durChk.durationSec;
        draft.endTime = durChk.durationSec ? ts : null;
        draft.startTime = durChk.durationSec ? ts - durChk.durationSec * 1000 : null;
      } else if (cat === 'sleep') {
        const durChk = Core.validateDurationMinutes((document.getElementById('es-dur') || {}).value, 1440);
        if (!durChk.valid || !durChk.durationSec) { setEditError('請輸入有效瞓覺分鐘數（1–1440 分鐘）'); return; }
        draft.endTime = ts;
        draft.startTime = ts - durChk.durationSec * 1000;
        draft.durationSec = durChk.durationSec;
        const kindVal = (document.getElementById('es-kind') || {}).value || 'auto';
        draft.sleepKind = kindVal === 'auto' ? Core.classifySleepKind(draft.startTime) : kindVal;
      } else if (cat === 'diaper') {
        const dt = (document.getElementById('ed-type') || {}).value || 'wet';
        const dc = (document.getElementById('ed-color') || {}).value || 'yellow';
        draft.diaperType = dt;
        draft.poopColor = (dt === 'dirty' || dt === 'both') ? dc : null;
      } else if (cat === 'health') {
        const cT = Core.validateDecimalRange((document.getElementById('eh-temp') || {}).value, 34, 42.5, '體溫');
        const cW = Core.validateDecimalRange((document.getElementById('eh-weight') || {}).value, 0.5, 30, '體重');
        const cH = Core.validateDecimalRange((document.getElementById('eh-height') || {}).value, 25, 130, '身高');
        const cHd = Core.validateDecimalRange((document.getElementById('eh-head') || {}).value, 20, 65, '頭圍');
        const err = !cT.valid ? cT.error : !cW.valid ? cW.error : !cH.valid ? cH.error : !cHd.valid ? cHd.error : '';
        if (err) { setEditError(err); return; }
        if (cT.value === null && cW.value === null && cH.value === null && cHd.value === null) {
          setEditError('請至少填寫體溫、體重、身高或頭圍其中一項');
          return;
        }
        draft.tempC = cT.value;
        draft.weightKg = cW.value;
        draft.heightCm = cH.value;
        draft.headCm = cHd.value;
      } else {
        const subId = (document.getElementById('em-sub') || {}).value || 'bath';
        const allItems = Core.BUILTIN_MORE_TYPES.concat(ctx.getCustomTypes());
        const matched = allItems.find(function (x) { return x.id === subId; });
        draft.subType = subId;
        draft.subLabel = matched ? matched.label : '更多';
        draft.subEmoji = matched ? matched.emoji : '⭐';
        draft.detailText = Core.sanitizeText((document.getElementById('em-detail') || {}).value || '', 80);
      }

      const normalized = Core.normalizeRecord(draft);
      if (!normalized) {
        setEditError('資料格式無效，請檢查後再試');
        return;
      }

      if (existing) {
        ctx.updateRecord(normalized);
        ctx.showToast('已更新記錄');
      } else {
        ctx.addRecord(normalized);
        ctx.showToast('已補錄記錄');
      }
      ctx.closeModal(dom.modalEdit);
    });

    return { render: render, openEditModal: openEditModal };
  }

  global.BabyPageHistory = { createHistoryPage: createHistoryPage };
})(typeof window !== 'undefined' ? window : globalThis);
