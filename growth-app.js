/* ==========================================================================
   BB成長記錄表 — growth-app.js（獨立成長檔案介面控制器・純安全 DOM 建構）
   ========================================================================== */
(function () {
  'use strict';

  async function boot() {
    if (!window.BabyGrowthDB || !document.getElementById('gpanel-vaccine')) return;

    const DB = window.BabyGrowthDB;
    const store = DB.createGrowthStorage();

    let items = [];
    let activeTab = 'vaccine';
    let solidFilter = 'all';
    let syncing = false;
    let toastTimer = null;

    const dom = {
      metaTheme: document.getElementById('meta-theme-color'),
      btnSync: document.getElementById('btn-growth-sync'),
      syncDot: document.getElementById('growth-sync-dot'),
      syncLabel: document.getElementById('growth-sync-label'),
      btnExport: document.getElementById('btn-growth-export'),
      vax48hAlert: document.getElementById('vax-48h-alert'),

      tabs: {
        vaccine: document.getElementById('gtab-vaccine'),
        milestone: document.getElementById('gtab-milestone'),
        solid: document.getElementById('gtab-solid')
      },
      panels: {
        vaccine: document.getElementById('gpanel-vaccine'),
        milestone: document.getElementById('gpanel-milestone'),
        solid: document.getElementById('gpanel-solid')
      },

      vaxProgress: document.getElementById('vax-progress-text'),
      vaxList: document.getElementById('vaccine-list'),
      btnAddVax: document.getElementById('btn-add-custom-vax'),

      msProgress: document.getElementById('ms-progress-text'),
      msList: document.getElementById('milestone-list'),
      btnAddMs: document.getElementById('btn-add-custom-ms'),

      solidForm: document.getElementById('solid-form'),
      solidPresets: document.getElementById('solid-preset-chips'),
      solidName: document.getElementById('input-solid-name'),
      solidDate: document.getElementById('input-solid-date'),
      solidCat: document.getElementById('select-solid-cat'),
      solidDay: document.getElementById('select-solid-day'),
      solidReaction: document.getElementById('select-solid-reaction'),
      solidNote: document.getElementById('input-solid-note'),
      solidError: document.getElementById('solid-error'),
      solidFilterBtns: Array.from(document.querySelectorAll('.solid-filter-pill')),
      solidList: document.getElementById('solid-list'),

      modalEdit: document.getElementById('modal-growth-edit'),
      editTitleHeading: document.getElementById('modal-gedit-title'),
      btnCloseEdit: document.getElementById('btn-close-gedit'),
      btnCancelEdit: document.getElementById('btn-gedit-cancel'),
      editForm: document.getElementById('gedit-form'),
      editId: document.getElementById('gedit-id'),
      editKind: document.getElementById('gedit-kind'),
      editTitle: document.getElementById('gedit-title'),
      editStage: document.getElementById('gedit-stage'),
      editDate: document.getElementById('gedit-date'),
      editVaxExtra: document.getElementById('gedit-vax-extra'),
      editClinic: document.getElementById('gedit-clinic'),
      editReaction: document.getElementById('gedit-reaction'),
      editNote: document.getElementById('gedit-note'),
      editError: document.getElementById('gedit-error'),

      toast: document.getElementById('toast'),
      toastMsg: document.getElementById('toast-msg')
    };

    function clearEl(el) {
      while (el.firstChild) el.removeChild(el.firstChild);
    }

    function showToast(msg) {
      if (toastTimer) window.clearTimeout(toastTimer);
      dom.toastMsg.textContent = msg;
      dom.toast.hidden = false;
      toastTimer = window.setTimeout(function () { dom.toast.hidden = true; }, 3200);
    }

    function applySharedTheme() {
      const saved = store.readSharedTheme();
      const mqDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      const isDark = saved ? saved === 'dark' : mqDark;
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
      if (dom.metaTheme) dom.metaTheme.setAttribute('content', isDark ? '#161210' : '#fff7f0');
    }

    function setSyncBadge(state, label) {
      dom.syncDot.setAttribute('data-state', state);
      dom.syncLabel.textContent = label;
    }

    async function syncGrowthCloud(silent) {
      const cfg = store.readSharedSyncConfig();
      if (!cfg) {
        setSyncBadge('offline', '本機 IDB');
        if (!silent) showToast('目前為純離線 IndexedDB 模式（喺主頁設定 Google 同步即可自動共用雲端）');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setSyncBadge('pending', '離線暫存');
        return;
      }
      if (syncing) return;
      syncing = true;
      setSyncBadge('syncing', '同步中…');
      try {
        const resp = await fetch(cfg.url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            secret: cfg.secret,
            action: 'syncGrowth',
            deviceName: cfg.deviceName || '未命名裝置',
            items: items
          }),
          redirect: 'follow'
        });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const data = await resp.json();
        if (!data || !data.ok) throw new Error((data && data.error) || '請確認 Google Apps Script 已更新至 v0.9 Code.gs');
        items = DB.mergeGrowthItems(items, data.items || []);
        await store.putMany(items);
        setSyncBadge('synced', '已同步');
        renderAll();
        if (!silent) showToast('成長檔案已與 Google Sheets (Growth 分頁) 完成同步');
      } catch (err) {
        setSyncBadge('error', '待更新後端');
        if (!silent) showToast('同步提示：' + (err && err.message ? err.message : '網路錯誤'));
      } finally {
        syncing = false;
      }
    }

    async function upsertItem(raw) {
      const saved = await store.putItem(raw);
      if (!saved) return;
      const idx = items.findIndex(function (x) { return x.id === saved.id; });
      if (idx === -1) items.unshift(saved);
      else items[idx] = saved;
      renderAll();
      syncGrowthCloud(true);
    }

    function getItemMap(kind) {
      const map = new Map();
      items.forEach(function (it) {
        if (it && !it.deletedAt && it.kind === kind) map.set(it.id, it);
      });
      return map;
    }

    /* --- 1. Render Vaccines --- */
    function renderVaccines() {
      const savedMap = getItemMap('vaccine');
      const mergedList = [];
      const seen = new Set();

      DB.HK_VACCINE_SCHEDULE.forEach(function (tpl) {
        seen.add(tpl.id);
        const saved = savedMap.get(tpl.id);
        mergedList.push(saved ? Object.assign({}, tpl, saved) : Object.assign({}, tpl, { kind: 'vaccine', status: 'pending', date: '' }));
      });
      savedMap.forEach(function (it) {
        if (!seen.has(it.id)) mergedList.push(it);
      });

      const doneCount = mergedList.filter(function (v) { return v.status === 'done'; }).length;
      dom.vaxProgress.textContent = '已接種 ' + doneCount + ' / ' + mergedList.length + ' 劑（點方格即時打剔，點「詳情」可寫診所與 48 小時反應）';

      // 48h post-vaccine fever reminder banner
      const recent48 = DB.getRecentVaccinesWithin48h(mergedList, Date.now());
      if (recent48.length > 0) {
        const names = recent48.map(function (v) { return v.title; }).join('、');
        dom.vax48hAlert.textContent = '💉 48 小時針後觀察提示：BB 剛接種「' + names + '」，請留意體溫變化（可返回快記「體溫生長」記錄）及針口情況。';
        dom.vax48hAlert.hidden = false;
      } else {
        dom.vax48hAlert.hidden = true;
      }

      // Group by stage
      const stageOrder = [];
      const stageMap = new Map();
      mergedList.forEach(function (v) {
        const st = v.stage || '其他／自訂';
        if (!stageMap.has(st)) {
          stageMap.set(st, []);
          stageOrder.push(st);
        }
        stageMap.get(st).push(v);
      });

      clearEl(dom.vaxList);
      stageOrder.forEach(function (st) {
        const list = stageMap.get(st);
        const card = document.createElement('section');
        card.className = 'growth-stage-card';

        const head = document.createElement('div');
        head.className = 'growth-stage-head';
        const h3 = document.createElement('h3');
        h3.textContent = '🗓️ ' + st;
        const stDone = list.filter(function (x) { return x.status === 'done'; }).length;
        const badge = document.createElement('span');
        badge.className = 'growth-stage-badge' + (stDone === list.length ? ' done' : '');
        badge.textContent = stDone + '/' + list.length;
        head.appendChild(h3);
        head.appendChild(badge);
        card.appendChild(head);

        list.forEach(function (v) {
          const row = document.createElement('div');
          row.className = 'growth-item-row' + (v.status === 'done' ? ' is-done' : '');

          const left = document.createElement('div');
          left.className = 'growth-item-left';

          const chk = document.createElement('button');
          chk.type = 'button';
          chk.className = 'growth-check-btn';
          chk.textContent = v.status === 'done' ? '✓' : '';
          chk.setAttribute('aria-label', (v.status === 'done' ? '取消接種標記 ' : '標記已接種 ') + v.title);
          chk.addEventListener('click', function () {
            const nextDone = v.status !== 'done';
            const now = Date.now();
            upsertItem(Object.assign({}, v, {
              kind: 'vaccine',
              status: nextDone ? 'done' : 'pending',
              date: nextDone ? (v.date || DB.toLocalDateKey(now)) : '',
              vaccinatedAt: nextDone ? now : 0,
              updatedAt: now,
              deletedAt: null
            }));
            showToast(nextDone ? '已記錄接種：' + v.title + '（已開啟 48 小時體溫留意提示）' : '已取消接種標記');
          });

          const info = document.createElement('div');
          info.className = 'growth-item-info';
          const t = document.createElement('span');
          t.className = 'growth-item-title';
          t.textContent = v.title;
          const sub = document.createElement('span');
          sub.className = 'growth-item-sub';
          const meta = [v.program || '疫苗'];
          if (v.status === 'done' && v.date) meta.push('已打：' + v.date);
          if (v.clinic) meta.push(v.clinic);
          if (v.reactionNote) meta.push('反應：' + v.reactionNote);
          if (v.note) meta.push(v.note);
          sub.textContent = meta.join(' · ');

          info.appendChild(t);
          info.appendChild(sub);
          left.appendChild(chk);
          left.appendChild(info);

          const acts = document.createElement('div');
          acts.className = 'growth-item-actions';
          const btnEd = document.createElement('button');
          btnEd.type = 'button';
          btnEd.className = 'btn-row-action';
          btnEd.textContent = '詳情';
          btnEd.addEventListener('click', function () { openEditModal('vaccine', v); });
          acts.appendChild(btnEd);

          row.appendChild(left);
          row.appendChild(acts);
          card.appendChild(row);
        });

        dom.vaxList.appendChild(card);
      });
    }

    /* --- 2. Render Milestones --- */
    function renderMilestones() {
      const savedMap = getItemMap('milestone');
      const mergedList = [];
      const seen = new Set();

      DB.HK_MILESTONES.forEach(function (tpl) {
        seen.add(tpl.id);
        const saved = savedMap.get(tpl.id);
        mergedList.push(saved ? Object.assign({}, tpl, saved) : Object.assign({}, tpl, { kind: 'milestone', status: 'pending', date: '' }));
      });
      savedMap.forEach(function (it) {
        if (!seen.has(it.id)) mergedList.push(it);
      });

      const doneCount = mergedList.filter(function (m) { return m.status === 'done'; }).length;
      dom.msProgress.textContent = '已解鎖 ' + doneCount + ' / ' + mergedList.length + ' 項發展里程碑（覆診填寫健康院問卷時一目了然）';

      const stageOrder = [];
      const stageMap = new Map();
      mergedList.forEach(function (m) {
        const st = m.stage || '自訂階段';
        if (!stageMap.has(st)) {
          stageMap.set(st, []);
          stageOrder.push(st);
        }
        stageMap.get(st).push(m);
      });

      clearEl(dom.msList);
      stageOrder.forEach(function (st) {
        const list = stageMap.get(st);
        const card = document.createElement('section');
        card.className = 'growth-stage-card';

        const head = document.createElement('div');
        head.className = 'growth-stage-head';
        const h3 = document.createElement('h3');
        h3.textContent = '🌟 ' + st;
        const stDone = list.filter(function (x) { return x.status === 'done'; }).length;
        const badge = document.createElement('span');
        badge.className = 'growth-stage-badge' + (stDone === list.length ? ' done' : '');
        badge.textContent = stDone + '/' + list.length;
        head.appendChild(h3);
        head.appendChild(badge);
        card.appendChild(head);

        list.forEach(function (m) {
          const row = document.createElement('div');
          row.className = 'growth-item-row' + (m.status === 'done' ? ' is-done' : '');

          const left = document.createElement('div');
          left.className = 'growth-item-left';

          const chk = document.createElement('button');
          chk.type = 'button';
          chk.className = 'growth-check-btn';
          chk.textContent = m.status === 'done' ? '✓' : '';
          chk.setAttribute('aria-label', (m.status === 'done' ? '取消解鎖 ' : '標記已做到 ') + m.title);
          chk.addEventListener('click', function () {
            const nextDone = m.status !== 'done';
            const now = Date.now();
            upsertItem(Object.assign({}, m, {
              kind: 'milestone',
              status: nextDone ? 'done' : 'pending',
              date: nextDone ? (m.date || DB.toLocalDateKey(now)) : '',
              updatedAt: now,
              deletedAt: null
            }));
            showToast(nextDone ? '🎉 已解鎖里程碑：' + m.title : '已取消里程碑勾選');
          });

          const info = document.createElement('div');
          info.className = 'growth-item-info';
          const t = document.createElement('span');
          t.className = 'growth-item-title';
          t.textContent = m.title;
          const sub = document.createElement('span');
          sub.className = 'growth-item-sub';
          const meta = [m.area || '發展'];
          if (m.status === 'done' && m.date) meta.push('達成：' + m.date);
          if (m.note) meta.push(m.note);
          sub.textContent = meta.join(' · ');

          info.appendChild(t);
          info.appendChild(sub);
          left.appendChild(chk);
          left.appendChild(info);

          const acts = document.createElement('div');
          acts.className = 'growth-item-actions';
          const btnEd = document.createElement('button');
          btnEd.type = 'button';
          btnEd.className = 'btn-row-action';
          btnEd.textContent = '改';
          btnEd.addEventListener('click', function () { openEditModal('milestone', m); });
          acts.appendChild(btnEd);

          row.appendChild(left);
          row.appendChild(acts);
          card.appendChild(row);
        });

        dom.msList.appendChild(card);
      });
    }

    /* --- 3. Render Solids & Allergy Log --- */
    function renderSolidPresets() {
      clearEl(dom.solidPresets);
      DB.SOLID_PRESETS.forEach(function (p) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'preset-chip';
        b.textContent = p.name;
        b.addEventListener('click', function () {
          dom.solidName.value = p.name;
          dom.solidCat.value = p.cat;
          dom.solidError.hidden = true;
        });
        dom.solidPresets.appendChild(b);
      });
    }

    function renderSolids() {
      dom.solidFilterBtns.forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.filter === solidFilter));
      });

      const list = items.filter(function (it) {
        if (!it || it.deletedAt || it.kind !== 'solid') return false;
        if (solidFilter === 'safe') return it.reaction === 'safe' || it.reaction === 'love';
        if (solidFilter === 'allergy') return it.reaction === 'allergy';
        return true;
      }).sort(function (a, b) {
        if (b.date !== a.date) return b.date > a.date ? 1 : -1;
        return b.updatedAt - a.updatedAt;
      });

      clearEl(dom.solidList);
      if (list.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = solidFilter === 'allergy'
          ? '太好啦，暫時未有標記為疑似敏感嘅食材。'
          : '尚未有加固試食記錄，可點上方食材快捷鍵輕鬆新增。';
        dom.solidList.appendChild(empty);
        return;
      }

      const card = document.createElement('section');
      card.className = 'growth-stage-card';
      list.forEach(function (s) {
        const isAllergy = s.reaction === 'allergy';
        const isSafe = s.reaction === 'safe' || s.reaction === 'love';
        const row = document.createElement('div');
        row.className = 'growth-item-row' + (isAllergy ? ' is-allergy' : (isSafe ? ' is-done' : ''));

        const info = document.createElement('div');
        info.className = 'growth-item-info';
        const t = document.createElement('span');
        t.className = 'growth-item-title';
        t.textContent = s.foodName + '（第 ' + s.trialDay + ' 日）· ' + (DB.SOLID_REACTIONS[s.reaction] || '');
        const sub = document.createElement('span');
        sub.className = 'growth-item-sub';
        sub.textContent = [s.date, DB.SOLID_CATEGORIES[s.foodCategory] || '', s.note].filter(Boolean).join(' · ');
        info.appendChild(t);
        info.appendChild(sub);

        const acts = document.createElement('div');
        acts.className = 'growth-item-actions';
        const btnDel = document.createElement('button');
        btnDel.type = 'button';
        btnDel.className = 'btn-row-action btn-row-delete';
        btnDel.textContent = '刪';
        btnDel.setAttribute('aria-label', '刪除試食記錄 ' + s.foodName);
        btnDel.addEventListener('click', function () {
          const now = Date.now();
          upsertItem(Object.assign({}, s, { deletedAt: now, updatedAt: now }));
          showToast('已刪除試食記錄：' + s.foodName);
        });
        acts.appendChild(btnDel);

        row.appendChild(info);
        row.appendChild(acts);
        card.appendChild(row);
      });
      dom.solidList.appendChild(card);
    }

    function renderAll() {
      renderVaccines();
      renderMilestones();
      renderSolids();
    }

    /* --- Modal Edit for Custom/Detail Vaccines & Milestones --- */
    function openEditModal(kind, item) {
      dom.editError.hidden = true;
      dom.editKind.value = kind;
      const isNew = !item;
      dom.editId.value = item ? item.id : DB.generateId(kind === 'vaccine' ? 'vax_c' : 'ms_c');
      dom.editTitleHeading.textContent = isNew
        ? (kind === 'vaccine' ? '新增自訂疫苗' : '新增自訂發展里程碑')
        : (kind === 'vaccine' ? '疫苗接種詳情' : '里程碑詳情');
      dom.editTitle.value = item ? item.title : '';
      dom.editStage.value = item ? (item.stage || '') : (kind === 'vaccine' ? '自費／其他' : '自訂階段');
      dom.editDate.value = item && item.date ? item.date : DB.toLocalDateKey(Date.now());
      dom.editNote.value = item ? (item.note || '') : '';

      const isVax = kind === 'vaccine';
      dom.editVaxExtra.hidden = !isVax;
      if (isVax) {
        dom.editClinic.value = item ? (item.clinic || '') : '';
        dom.editReaction.value = item ? (item.reactionNote || '') : '';
      }
      dom.modalEdit.hidden = false;
      dom.editTitle.focus();
    }

    function closeEditModal() {
      dom.modalEdit.hidden = true;
    }

    dom.btnCloseEdit.addEventListener('click', closeEditModal);
    dom.btnCancelEdit.addEventListener('click', closeEditModal);
    dom.modalEdit.addEventListener('click', function (e) { if (e.target === dom.modalEdit) closeEditModal(); });

    dom.editForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const title = DB.sanitizeText(dom.editTitle.value, 80);
      if (!title) {
        dom.editError.textContent = '請輸入名稱';
        dom.editError.hidden = false;
        return;
      }
      const kind = dom.editKind.value;
      const id = dom.editId.value;
      const dateVal = dom.editDate.value;
      const now = Date.now();
      const existing = items.find(function (x) { return x.id === id; }) || {};

      const payload = Object.assign({}, existing, {
        id: id,
        kind: kind,
        title: title,
        stage: DB.sanitizeText(dom.editStage.value, 24) || (kind === 'vaccine' ? '自費／其他' : '自訂'),
        date: dateVal,
        status: dateVal ? 'done' : (existing.status || 'pending'),
        note: DB.sanitizeText(dom.editNote.value, 200),
        updatedAt: now,
        deletedAt: null
      });
      if (kind === 'vaccine') {
        payload.clinic = DB.sanitizeText(dom.editClinic.value, 40);
        payload.reactionNote = DB.sanitizeText(dom.editReaction.value, 120);
        payload.program = existing.program || '自訂疫苗';
        payload.vaccinatedAt = dateVal ? new Date(dateVal + 'T10:00:00').getTime() : 0;
      } else {
        payload.area = existing.area || '成長';
      }

      upsertItem(payload);
      closeEditModal();
      showToast('已儲存：' + title);
    });

    /* --- Events --- */
    Object.keys(dom.tabs).forEach(function (k) {
      dom.tabs[k].addEventListener('click', function () {
        activeTab = k;
        Object.keys(dom.tabs).forEach(function (t) {
          const sel = (t === k);
          dom.tabs[t].setAttribute('aria-selected', String(sel));
          dom.panels[t].hidden = !sel;
        });
      });
    });

    dom.btnAddVax.addEventListener('click', function () { openEditModal('vaccine', null); });
    dom.btnAddMs.addEventListener('click', function () { openEditModal('milestone', null); });

    dom.solidFilterBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        solidFilter = b.dataset.filter || 'all';
        renderSolids();
      });
    });

    dom.solidForm.addEventListener('submit', function (e) {
      e.preventDefault();
      const name = DB.sanitizeText(dom.solidName.value, 40);
      if (!name) {
        dom.solidError.textContent = '請輸入或揀選試食食材名稱';
        dom.solidError.hidden = false;
        return;
      }
      dom.solidError.hidden = true;
      const now = Date.now();
      upsertItem({
        id: DB.generateId('solid'),
        kind: 'solid',
        foodName: name,
        title: name,
        foodCategory: dom.solidCat.value || 'veg',
        trialDay: Number.parseInt(dom.solidDay.value, 10) || 1,
        reaction: dom.solidReaction.value || 'safe',
        date: dom.solidDate.value || DB.toLocalDateKey(now),
        note: DB.sanitizeText(dom.solidNote.value, 200),
        updatedAt: now,
        deletedAt: null
      });
      dom.solidName.value = '';
      dom.solidNote.value = '';
      showToast('已儲存加固試食：' + name);
    });

    dom.btnSync.addEventListener('click', function () { syncGrowthCloud(false); });

    dom.btnExport.addEventListener('click', function () {
      const payload = JSON.stringify({ module: 'growth', version: 'v0.9', exportedAt: Date.now(), items: items }, null, 2);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bb-growth-profile-' + DB.toLocalDateKey(Date.now()) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      showToast('已匯出成長檔案 JSON 備份');
    });

    /* --- Boot --- */
    applySharedTheme();
    dom.solidDate.value = DB.toLocalDateKey(Date.now());
    renderSolidPresets();
    items = await store.loadAll();
    renderAll();
    syncGrowthCloud(true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
