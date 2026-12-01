/* ==========================================================================
   BB成長記錄表 — page-history.js（分頁三：過往清單・每日最早到最晚・補錄編輯）
   v0.7 升級：
   - 編輯／補錄「換片」與主頁即時記錄 100% 睇齊：大掣尿片狀況、小便顏色＋深黃 🚨 警報、
     大便顏色＋異常 🚨 警報，以及相片保留／檢視預覽／新增／更換／移除並自動存 Google Drive。
   - 編輯／補錄「食奶」支援親餵左／右／兩邊保留與切換。
   - 編輯／補錄「瞓覺」附設溢奶／哭鬧快捷標籤；「更多 → 筆記」保留 500 字上限。
   ========================================================================== */
(function (global) {
  'use strict';

  function createHistoryPage(ctx) {
    const Core = ctx.Core;
    const submitGuard = Core.createSubmitGuard(Core.SUBMIT_LOCK_MS);

    let selectedCategory = 'all';
    let selectedRange = 'today';

    // Ephemeral modal state for diaper & feed edit/backfill
    let editDiaperState = {
      diaperType: 'wet',
      urineColor: 'pale_yellow',
      poopColor: 'yellow',
      photoMode: 'none', // 'none' | 'existing' | 'new' | 'removed'
      existingPhotoId: null,
      pendingPhoto: null // { photoId, dataUrl, mimeType }
    };
    let editFeedSide = 'left';
    let galleryDateKey = Core.toLocalDateKey(Date.now());
    let galleryLoadToken = 0;

    const dom = {
      catPills: Array.from(document.querySelectorAll('.hist-cat-pill')),
      rangePills: Array.from(document.querySelectorAll('.hist-range-pill')),
      btnPrev: document.getElementById('btn-hist-prev'),
      inputDate: document.getElementById('input-hist-date'),
      btnNext: document.getElementById('btn-hist-next'),
      btnToday: document.getElementById('btn-hist-today'),
      btnOpenBackfill: document.getElementById('btn-open-backfill'),
      summary: document.getElementById('history-summary'),
      btnDayPhotos: document.getElementById('btn-hist-day-photos'),
      list: document.getElementById('history-list'),

      // Day Diaper Photo Gallery Modal
      modalGallery: document.getElementById('modal-photo-gallery'),
      btnCloseGallery: document.getElementById('btn-close-gallery'),
      btnGalleryDone: document.getElementById('btn-gallery-done'),
      btnGalPrev: document.getElementById('btn-gal-prev'),
      inputGalDate: document.getElementById('input-gal-date'),
      btnGalToday: document.getElementById('btn-gal-today'),
      btnGalNext: document.getElementById('btn-gal-next'),
      gallerySummary: document.getElementById('gallery-summary'),
      galleryList: document.getElementById('gallery-list'),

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

    function syncEditNoteLimit(category, subType) {
      const isLongNote = category === 'more' && subType === 'note_entry';
      dom.editNote.maxLength = isLongNote ? 500 : Core.MAX_NOTE_LEN;
      dom.editNote.placeholder = isLongNote ? '寫低筆記（最多 500 字）' : '選填';
      const lbl = dom.editForm.querySelector('label[for="edit-note"]');
      if (lbl) {
        lbl.textContent = isLongNote ? '筆記內容（最多 500 字）' : '備註（最多 120 字）';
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

    function getCurrentTargetGalleryDate() {
      if (selectedRange === 'today') return Core.toLocalDateKey(Date.now());
      if (selectedRange === 'yesterday') return Core.shiftDateKey(Core.toLocalDateKey(Date.now()), -1);
      return ctx.getSelectedDateKey() || Core.toLocalDateKey(Date.now());
    }

    async function renderDayGallery(dateKey) {
      galleryLoadToken += 1;
      const myToken = galleryLoadToken;
      galleryDateKey = Core.parseLocalDateKey(dateKey) ? dateKey : Core.toLocalDateKey(Date.now());
      dom.inputGalDate.value = galleryDateKey;

      const photos = Core.getDiaperPhotosForDate(ctx.getRecords(), galleryDateKey);
      clearEl(dom.galleryList);

      if (photos.length === 0) {
        dom.gallerySummary.textContent = galleryDateKey + ' 暫時未有換片相片（可按 ◀ ▶ 切換其他日子）。';
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = '呢一日未有附帶相片嘅換片記錄。';
        dom.galleryList.appendChild(empty);
        return;
      }

      dom.gallerySummary.textContent = galleryDateKey + ' 共 ' + photos.length + ' 張換片相（由早到晚・點圖片可放大）';

      // Build all cards immediately in chronological order so user/doctor sees times & details right away
      const slots = photos.map(function (rec) {
        const isAlert = rec.urineColor === 'dark_yellow' || rec.poopColor === 'abnormal';
        const card = document.createElement('article');
        card.className = 'gallery-card' + (isAlert ? ' is-alert' : '');

        const head = document.createElement('div');
        head.className = 'gallery-card-head';

        const tEl = document.createElement('span');
        tEl.className = 'gallery-card-time';
        tEl.textContent = Core.formatTimeHM(rec.timestamp);

        const mEl = document.createElement('span');
        mEl.className = 'gallery-card-meta';
        mEl.textContent = Core.formatRecordShortSummary(rec).replace(/\s*📷$/, '');

        head.appendChild(tEl);
        head.appendChild(mEl);
        card.appendChild(head);

        if (rec.note) {
          const nEl = document.createElement('p');
          nEl.className = 'gallery-card-note';
          nEl.textContent = '備註：' + rec.note;
          card.appendChild(nEl);
        }

        const statusEl = document.createElement('p');
        statusEl.className = 'gallery-status';
        statusEl.textContent = '正在載入相片…';
        card.appendChild(statusEl);

        dom.galleryList.appendChild(card);
        return { rec: rec, card: card, statusEl: statusEl };
      });

      // Load photos sequentially so local IndexedDB photos show instantly and remote Drive calls never collide
      for (let i = 0; i < slots.length; i += 1) {
        if (myToken !== galleryLoadToken) return;
        const slot = slots[i];
        try {
          const res = typeof ctx.loadPhotoDataUrl === 'function'
            ? await ctx.loadPhotoDataUrl(slot.rec.photoId)
            : { ok: false, error: '相片載入器未就緒' };
          if (myToken !== galleryLoadToken) return;

          if (res && res.ok && res.dataUrl) {
            const imgBtn = document.createElement('button');
            imgBtn.type = 'button';
            imgBtn.className = 'gallery-img-btn';
            imgBtn.setAttribute('aria-label', '放大查看 ' + Core.formatTimeHM(slot.rec.timestamp) + ' 換片相片');

            const img = document.createElement('img');
            img.src = res.dataUrl;
            img.alt = Core.formatTimeHM(slot.rec.timestamp) + ' 換片相片';
            imgBtn.appendChild(img);

            imgBtn.addEventListener('click', function () {
              if (typeof ctx.openPhotoViewer === 'function') {
                ctx.openPhotoViewer(Object.assign({}, slot.rec, { previewDataUrl: res.dataUrl }));
              }
            });

            slot.card.replaceChild(imgBtn, slot.statusEl);
          } else {
            slot.statusEl.textContent = (res && res.error) || '無法載入相片';
            slot.statusEl.classList.add('is-error');
          }
        } catch (err) {
          if (myToken !== galleryLoadToken) return;
          slot.statusEl.textContent = (err && err.message) ? err.message : '載入相片失敗';
          slot.statusEl.classList.add('is-error');
        }
      }
    }

    function openDayGallery(dateKey) {
      const target = Core.parseLocalDateKey(dateKey) ? dateKey : getCurrentTargetGalleryDate();
      ctx.openModal(dom.modalGallery, dom.btnCloseGallery);
      renderDayGallery(target);
    }

    dom.btnDayPhotos.addEventListener('click', function () {
      openDayGallery(getCurrentTargetGalleryDate());
    });
    dom.btnCloseGallery.addEventListener('click', function () {
      galleryLoadToken += 1;
      ctx.closeModal(dom.modalGallery);
    });
    dom.btnGalleryDone.addEventListener('click', function () {
      galleryLoadToken += 1;
      ctx.closeModal(dom.modalGallery);
    });
    dom.btnGalPrev.addEventListener('click', function () {
      const prev = Core.shiftDateKey(galleryDateKey, -1);
      if (prev) renderDayGallery(prev);
    });
    dom.btnGalNext.addEventListener('click', function () {
      const next = Core.shiftDateKey(galleryDateKey, 1);
      if (next) renderDayGallery(next);
    });
    dom.btnGalToday.addEventListener('click', function () {
      renderDayGallery(Core.toLocalDateKey(Date.now()));
    });
    dom.inputGalDate.addEventListener('change', function () {
      if (Core.parseLocalDateKey(dom.inputGalDate.value)) {
        renderDayGallery(dom.inputGalDate.value);
      }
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

      const galDate = getCurrentTargetGalleryDate();
      const galCount = Core.getDiaperPhotosForDate(ctx.getRecords(), galDate).length;
      dom.btnDayPhotos.textContent = galCount > 0
        ? '📷 睇當日換片相 (' + galCount + ')'
        : '📷 當日換片相 (0)';
      dom.btnDayPhotos.classList.toggle('has-photos', galCount > 0);

      clearEl(dom.list);

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = '呢個篩選條件暫未有記錄，可以按「+ 補錄」手動新增。';
        dom.list.appendChild(empty);
        return;
      }

      const groups = Core.groupHistoryByDay(filtered);
      groups.forEach(function (grp) {
        const sec = document.createElement('div');
        sec.className = 'day-group';

        const header = document.createElement('div');
        header.className = 'day-header';
        const dLbl = document.createElement('span');
        dLbl.textContent = '📅 ' + grp.dateKey + '（由早到晚）';

        const rightBox = document.createElement('div');
        rightBox.className = 'day-header-right';
        const dayPhotoCount = Core.getDiaperPhotosForDate(ctx.getRecords(), grp.dateKey).length;
        if (dayPhotoCount > 0) {
          const btnDayGal = document.createElement('button');
          btnDayGal.type = 'button';
          btnDayGal.className = 'btn-day-gallery-pill';
          btnDayGal.textContent = '📷 睇全日相 (' + dayPhotoCount + ')';
          btnDayGal.setAttribute('aria-label', '一次過查看 ' + grp.dateKey + ' 全部 ' + dayPhotoCount + ' 張換片相');
          btnDayGal.addEventListener('click', function () {
            openDayGallery(grp.dateKey);
          });
          rightBox.appendChild(btnDayGal);
        }

        const dCnt = document.createElement('span');
        dCnt.textContent = grp.records.length + ' 筆';
        rightBox.appendChild(dCnt);

        header.appendChild(dLbl);
        header.appendChild(rightBox);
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

    /* --- Diaper Edit/Backfill Section (No auto-shown thumbnail; [更換相片] [👁 睇相] [移除相片]) --- */
    function renderEditDiaperFields(r) {

      editDiaperState = {
        diaperType: r.diaperType || 'wet',
        urineColor: r.urineColor || 'pale_yellow',
        poopColor: r.poopColor || 'yellow',
        photoMode: r.photoId ? 'existing' : 'none',
        existingPhotoId: r.photoId || null,
        pendingPhoto: null
      };

      // 1. Diaper Type Buttons
      const typeWrap = document.createElement('div');
      typeWrap.className = 'sub-block-stack';
      const typeLbl = document.createElement('span');
      typeLbl.className = 'field-label';
      typeLbl.textContent = '尿片狀況';
      typeWrap.appendChild(typeLbl);

      const typeGrid = document.createElement('div');
      typeGrid.className = 'diaper-type-grid';
      typeGrid.setAttribute('role', 'group');
      typeGrid.setAttribute('aria-label', '尿片類型');

      const typeOpts = [
        { val: 'wet', label: '💧 尿 (濕片)' },
        { val: 'dirty', label: '💩 大便' },
        { val: 'both', label: '💧💩 尿＋大便' }
      ];
      const typeBtns = typeOpts.map(function (opt) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'diaper-type-btn';
        b.dataset.diaper = opt.val;
        b.textContent = opt.label;
        typeGrid.appendChild(b);
        return b;
      });
      typeWrap.appendChild(typeGrid);
      dom.editDynamic.appendChild(typeWrap);

      // 2. Urine Color Buttons + Dark Yellow 🚨 Alert
      const urineSec = document.createElement('div');
      urineSec.className = 'poop-section';
      const urineLbl = document.createElement('span');
      urineLbl.className = 'field-label';
      urineLbl.textContent = '小便顏色';
      urineSec.appendChild(urineLbl);

      const urineGrid = document.createElement('div');
      urineGrid.className = 'urine-color-grid';
      urineGrid.setAttribute('role', 'group');
      urineGrid.setAttribute('aria-label', '小便顏色');

      const urineOpts = [
        { val: 'clear', label: '透明', swatch: 'swatch-clear' },
        { val: 'pale_yellow', label: '淡黃', swatch: 'swatch-pale-yellow' },
        { val: 'dark_yellow', label: '深黃 🚨', swatch: 'swatch-dark-yellow' }
      ];
      const urineBtns = urineOpts.map(function (opt) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'urine-color-btn';
        b.dataset.urine = opt.val;
        const sw = document.createElement('span');
        sw.className = 'swatch ' + opt.swatch;
        sw.setAttribute('aria-hidden', 'true');
        const tx = document.createElement('span');
        tx.textContent = opt.label;
        b.appendChild(sw);
        b.appendChild(tx);
        urineGrid.appendChild(b);
        return b;
      });
      urineSec.appendChild(urineGrid);

      const urineAlert = document.createElement('div');
      urineAlert.className = 'alert-banner';
      urineAlert.setAttribute('role', 'alert');
      urineAlert.textContent = '🚨 小便深黃：可能水份或奶量不足，請留意全日濕片有冇達標（參考每日 ≥6 片）及 BB 精神。';
      urineSec.appendChild(urineAlert);
      dom.editDynamic.appendChild(urineSec);

      // 3. Poop Color Buttons + Abnormal 🚨 Alert
      const poopSec = document.createElement('div');
      poopSec.className = 'poop-section';
      const poopLbl = document.createElement('span');
      poopLbl.className = 'field-label';
      poopLbl.textContent = '大便顏色（參考母嬰健康院便便卡）';
      poopSec.appendChild(poopLbl);

      const poopGrid = document.createElement('div');
      poopGrid.className = 'poop-color-grid';
      poopGrid.setAttribute('role', 'group');
      poopGrid.setAttribute('aria-label', '大便顏色');

      const poopOpts = [
        { val: 'yellow', label: '黃色 (正常)', swatch: 'swatch-yellow' },
        { val: 'green', label: '綠色 (正常)', swatch: 'swatch-green' },
        { val: 'brown', label: '啡色 (正常)', swatch: 'swatch-brown' },
        { val: 'abnormal', label: '淺白/紅 🚨', swatch: 'swatch-pale' }
      ];
      const poopBtns = poopOpts.map(function (opt) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'poop-color-btn';
        b.dataset.color = opt.val;
        const sw = document.createElement('span');
        sw.className = 'swatch ' + opt.swatch;
        sw.setAttribute('aria-hidden', 'true');
        const tx = document.createElement('span');
        tx.textContent = opt.label;
        b.appendChild(sw);
        b.appendChild(tx);
        poopGrid.appendChild(b);
        return b;
      });
      poopSec.appendChild(poopGrid);

      const poopAlert = document.createElement('div');
      poopAlert.className = 'alert-banner';
      poopAlert.setAttribute('role', 'alert');
      poopAlert.textContent = '🚨 便便顏色異常（淺白／灰白／帶紅）：請對照衞生署嬰兒大便顏色卡，及早向母嬰健康院或醫生查詢。';
      poopSec.appendChild(poopAlert);
      dom.editDynamic.appendChild(poopSec);

      // 4. Photo Attachment / Preservation / Full-View / Replacement Box (Hidden by default — tap "👁 睇相" to view clearly)
      const photoBox = document.createElement('div');
      photoBox.className = 'photo-attach-box';

      const actionBar = document.createElement('div');
      actionBar.className = 'photo-action-bar';

      const photoLbl = document.createElement('label');
      photoLbl.setAttribute('for', 'ed-photo-input');
      photoLbl.className = 'btn-secondary photo-pick-label';
      photoLbl.textContent = editDiaperState.photoMode === 'existing'
        ? '📷 更換相片'
        : '📷 影相／揀相存入 Google Drive';

      const photoInp = document.createElement('input');
      photoInp.id = 'ed-photo-input';
      photoInp.type = 'file';
      photoInp.accept = 'image/*';
      photoInp.className = 'sr-only';

      const btnViewPhoto = document.createElement('button');
      btnViewPhoto.type = 'button';
      btnViewPhoto.className = 'btn-mini btn-view-photo';
      btnViewPhoto.textContent = '👁 睇相';
      btnViewPhoto.setAttribute('aria-label', '開啟大圖查看換片相片');

      const btnClearPhoto = document.createElement('button');
      btnClearPhoto.type = 'button';
      btnClearPhoto.className = 'btn-mini';
      btnClearPhoto.textContent = '移除相片';

      // Order: [更換相片] [👁 睇相] [移除相片]
      actionBar.appendChild(photoLbl);
      actionBar.appendChild(photoInp);
      actionBar.appendChild(btnViewPhoto);
      actionBar.appendChild(btnClearPhoto);

      const photoStatus = document.createElement('span');
      photoStatus.className = 'helper-text';

      photoBox.appendChild(actionBar);
      photoBox.appendChild(photoStatus);
      dom.editDynamic.appendChild(photoBox);

      btnViewPhoto.addEventListener('click', function () {
        if (typeof ctx.openPhotoViewer !== 'function') return;
        const dateStr = dom.editDate.value || Core.toLocalDateKey(r.timestamp || Date.now());
        const timeStr = dom.editTime.value || Core.formatTimeHM(r.timestamp || Date.now());
        const dtLabel = Core.DIAPER_TYPES[editDiaperState.diaperType] || '換片';
        const customMeta = dateStr + ' ' + timeStr + ' · 換片 ' + dtLabel;

        if (editDiaperState.photoMode === 'new' && editDiaperState.pendingPhoto) {
          ctx.openPhotoViewer({
            photoId: editDiaperState.pendingPhoto.photoId,
            previewDataUrl: editDiaperState.pendingPhoto.dataUrl,
            customMetaText: customMeta + '（新選相片預覽）',
            timestamp: r.timestamp || Date.now()
          });
        } else if (editDiaperState.photoMode === 'existing' && editDiaperState.existingPhotoId) {
          ctx.openPhotoViewer(Object.assign({}, r, {
            photoId: editDiaperState.existingPhotoId,
            customMetaText: customMeta
          }));
        }
      });

      function syncPhotoUi() {
        if (editDiaperState.photoMode === 'new' && editDiaperState.pendingPhoto) {
          photoLbl.textContent = '📷 更換相片';
          photoStatus.textContent = '已選新相片（按「👁 睇相」查看大圖，連網自動存 Drive）';
          btnViewPhoto.hidden = false;
          btnClearPhoto.hidden = false;
        } else if (editDiaperState.photoMode === 'existing' && editDiaperState.existingPhotoId) {
          photoLbl.textContent = '📷 更換相片';
          photoStatus.textContent = '已保留原有相片（按「👁 睇相」查看高清大圖）';
          btnViewPhoto.hidden = false;
          btnClearPhoto.hidden = false;
        } else if (editDiaperState.photoMode === 'removed') {
          photoLbl.textContent = '📷 影相／揀相存入 Google Drive';
          photoStatus.textContent = '已移除相片連結（儲存後生效，Drive 原圖仍保留）';
          btnViewPhoto.hidden = true;
          btnClearPhoto.hidden = true;
        } else {
          photoLbl.textContent = '📷 影相／揀相存入 Google Drive';
          photoStatus.textContent = '未附相片（可選）';
          btnViewPhoto.hidden = true;
          btnClearPhoto.hidden = true;
        }
      }

      function syncDiaperEditUi() {
        const dt = editDiaperState.diaperType;
        typeBtns.forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.dataset.diaper === dt));
        });
        const hasUrine = dt === 'wet' || dt === 'both';
        const hasPoop = dt === 'dirty' || dt === 'both';

        urineSec.hidden = !hasUrine;
        urineBtns.forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.dataset.urine === editDiaperState.urineColor));
        });
        urineAlert.hidden = !(hasUrine && editDiaperState.urineColor === 'dark_yellow');

        poopSec.hidden = !hasPoop;
        poopBtns.forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.dataset.color === editDiaperState.poopColor));
        });
        poopAlert.hidden = !(hasPoop && editDiaperState.poopColor === 'abnormal');
      }

      typeBtns.forEach(function (b) {
        b.addEventListener('click', function () {
          editDiaperState.diaperType = b.dataset.diaper || 'wet';
          syncDiaperEditUi();
        });
      });

      urineBtns.forEach(function (b) {
        b.addEventListener('click', function () {
          editDiaperState.urineColor = b.dataset.urine || 'pale_yellow';
          syncDiaperEditUi();
        });
      });

      poopBtns.forEach(function (b) {
        b.addEventListener('click', function () {
          editDiaperState.poopColor = b.dataset.color || 'yellow';
          syncDiaperEditUi();
        });
      });

      photoInp.addEventListener('change', async function () {
        const file = photoInp.files && photoInp.files[0];
        if (!file) return;
        if (!ctx.photoEngine) {
          setEditError('相片模組尚未就緒');
          return;
        }
        photoStatus.textContent = '正在壓縮相片…';
        try {
          const compressed = await ctx.photoEngine.compressImageFile(file, 1200);
          const photoId = 'ph_' + Core.generateId().replace(/[^a-zA-Z0-9]/g, '').slice(0, 16);
          editDiaperState.photoMode = 'new';
          editDiaperState.pendingPhoto = {
            photoId: photoId,
            dataUrl: compressed.dataUrl,
            mimeType: compressed.mimeType
          };
          setEditError('');
          syncPhotoUi();
        } catch (err) {
          photoInp.value = '';
          setEditError(err && err.message ? err.message : '處理相片失敗');
          syncPhotoUi();
        }
      });

      btnClearPhoto.addEventListener('click', function () {
        photoInp.value = '';
        editDiaperState.pendingPhoto = null;
        editDiaperState.photoMode = editDiaperState.existingPhotoId ? 'removed' : 'none';
        syncPhotoUi();
      });

      syncDiaperEditUi();
      syncPhotoUi();


    }

    function renderEditDynamicFields(category, rec) {
      clearEl(dom.editDynamic);
      const r = rec || {};
      syncEditNoteLimit(category, r.subType || '');

      if (category === 'feed') {
        const isBreastInit = r.feedMode === 'breast' || r.milkType === 'direct';
        editFeedSide = r.breastSide || 'left';

        const milkField = makeSelectField('ef-milk', '奶類／餵奶方式', [
          { value: 'formula', label: '配方奶' },
          { value: 'breast_bottle', label: '母乳瓶餵' },
          { value: 'mixed', label: '混合' },
          { value: 'direct', label: '親餵（母乳）' }
        ], isBreastInit ? 'direct' : (r.milkType || 'formula'));
        dom.editDynamic.appendChild(milkField);

        const g = document.createElement('div');
        g.className = 'modal-grid-2';
        const mlField = makeInputField('ef-ml', '奶量 (ml)', 'text', r.amountMl > 0 ? r.amountMl : '', '例：120', 'numeric');
        const durField = makeInputField('ef-dur', '食奶時長 (分鐘，可留空)', 'text', r.durationSec ? Math.max(1, Math.round(r.durationSec / 60)) : '', '例：15', 'numeric');
        g.appendChild(mlField);
        g.appendChild(durField);
        dom.editDynamic.appendChild(g);

        const sideWrap = document.createElement('div');
        sideWrap.className = 'sub-block-stack';
        const sideLbl = document.createElement('span');
        sideLbl.className = 'field-label';
        sideLbl.textContent = '親餵邊一邊';
        sideWrap.appendChild(sideLbl);
        const sideGrid = document.createElement('div');
        sideGrid.className = 'breast-side-grid';
        sideGrid.setAttribute('role', 'group');
        sideGrid.setAttribute('aria-label', '親餵邊一邊');
        const sideBtns = [
          { val: 'left', label: '左邊' },
          { val: 'right', label: '右邊' },
          { val: 'both', label: '兩邊' }
        ].map(function (opt) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'breast-side-btn';
          b.dataset.side = opt.val;
          b.textContent = opt.label;
          b.addEventListener('click', function () {
            editFeedSide = opt.val;
            syncFeedEditUi();
          });
          sideGrid.appendChild(b);
          return b;
        });
        sideWrap.appendChild(sideGrid);
        dom.editDynamic.appendChild(sideWrap);

        const milkSel = milkField.querySelector('select');
        function syncFeedEditUi() {
          const isBreast = milkSel.value === 'direct';
          mlField.hidden = isBreast;
          sideWrap.hidden = !isBreast;
          sideBtns.forEach(function (b) {
            b.setAttribute('aria-pressed', String(b.dataset.side === editFeedSide));
          });
        }
        milkSel.addEventListener('change', syncFeedEditUi);
        syncFeedEditUi();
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

        const tagRow = document.createElement('div');
        tagRow.className = 'quick-tag-row';
        (Core.SLEEP_TAGS || ['溢奶', '哭鬧']).forEach(function (tag) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'quick-tag-btn';
          b.textContent = tag;
          b.setAttribute('aria-pressed', String((dom.editNote.value || '').indexOf(tag) !== -1));
          b.addEventListener('click', function () {
            const cur = dom.editNote.value.trim();
            const parts = cur ? cur.split(/[、,，\s]+/).filter(Boolean) : [];
            const idx = parts.indexOf(tag);
            if (idx === -1) {
              parts.push(tag);
              b.setAttribute('aria-pressed', 'true');
            } else {
              parts.splice(idx, 1);
              b.setAttribute('aria-pressed', 'false');
            }
            dom.editNote.value = parts.join('、').slice(0, Core.MAX_NOTE_LEN);
          });
          tagRow.appendChild(b);
        });
        dom.editDynamic.appendChild(tagRow);

        const hint = document.createElement('p');
        hint.className = 'helper-text';
        hint.textContent = '上方日期時間代表「瞓醒結束時間」，系統會自動按瞓覺分鐘數推算開始時間（支援跨午夜）。';
        dom.editDynamic.appendChild(hint);
      } else if (category === 'diaper') {
        renderEditDiaperFields(r);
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
        const subField = makeSelectField('em-sub', '更多子項目', opts, r.subType || 'care');
        const subSel = subField.querySelector('select');
        subSel.addEventListener('change', function () {
          syncEditNoteLimit('more', subSel.value);
        });
        dom.editDynamic.appendChild(subField);
        dom.editDynamic.appendChild(makeInputField('em-detail', '內容摘要', 'text', r.detailText || '', '例：臍帶乾爽 / 120 ml / 維他命 D'));
        syncEditNoteLimit('more', subSel.value);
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

    dom.editForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      if (!submitGuard.tryAcquire(Date.now())) return;

      try {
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
          const isBreast = milkType === 'direct';
          const durChk = Core.validateDurationMinutes((document.getElementById('ef-dur') || {}).value, 240);
          if (!durChk.valid) { setEditError(durChk.error); return; }

          if (isBreast) {
            draft.feedMode = 'breast';
            draft.breastSide = editFeedSide || 'left';
            draft.amountMl = 0;
            draft.milkType = 'direct';
          } else {
            const mlChk = Core.validateAmount((document.getElementById('ef-ml') || {}).value, milkType);
            if (!mlChk.valid) { setEditError(mlChk.error); return; }
            draft.feedMode = 'bottle';
            draft.breastSide = null;
            draft.amountMl = mlChk.amountMl;
            draft.milkType = milkType;
          }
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
          const dt = editDiaperState.diaperType || 'wet';
          const hasUrine = dt === 'wet' || dt === 'both';
          const hasPoop = dt === 'dirty' || dt === 'both';
          draft.diaperType = dt;
          draft.urineColor = hasUrine ? (editDiaperState.urineColor || 'pale_yellow') : null;
          draft.poopColor = hasPoop ? (editDiaperState.poopColor || 'yellow') : null;

          if (editDiaperState.photoMode === 'new' && editDiaperState.pendingPhoto) {
            const newPh = editDiaperState.pendingPhoto;
            const fileName = dateVal + '_' + timeVal.replace(':', '') + '_' + dt + '.jpg';
            if (ctx.photoEngine) {
              await ctx.photoEngine.putEntry({
                photoId: newPh.photoId,
                dataUrl: newPh.dataUrl,
                fileName: fileName,
                pendingUpload: true,
                createdAt: now
              });
            }
            draft.photoId = newPh.photoId;
          } else if (editDiaperState.photoMode === 'existing' && editDiaperState.existingPhotoId) {
            draft.photoId = editDiaperState.existingPhotoId;
          } else {
            draft.photoId = null;
          }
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
          const subId = (document.getElementById('em-sub') || {}).value || 'care';
          const allItems = Core.BUILTIN_MORE_TYPES.concat(ctx.getCustomTypes());
          const matched = allItems.find(function (x) { return x.id === subId; });
          draft.subType = subId;
          draft.subLabel = matched ? matched.label : '更多';
          draft.subEmoji = matched ? matched.emoji : '⭐';
          if (subId === 'note_entry') {
            draft.note = Core.sanitizeText(dom.editNote.value, 500);
          }
          const rawDet = Core.sanitizeText((document.getElementById('em-detail') || {}).value || '', 80);
          draft.detailText = rawDet || (subId === 'note_entry' && draft.note ? draft.note.slice(0, 28) + (draft.note.length > 28 ? '…' : '') : '');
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
      } finally {
        submitGuard.releaseInFlight();
      }
    });

    return { render: render, openEditModal: openEditModal };
  }

  global.BabyPageHistory = { createHistoryPage: createHistoryPage };
})(typeof window !== 'undefined' ? window : globalThis);
