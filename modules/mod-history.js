/* ==========================================================================
   BB成長記錄表 v1.0 — modules/mod-history.js（分頁 3：過往清單＋Drive 歷史月份）
   最新日期置頂、當日由早到晚排序；內置「當日換片相簿」及「☁️ Drive 月度冷封存翻查」
   ========================================================================== */

let ctx = null;
let rootEl = null;

const local = {
  source: 'local', // 'local' | 'drive'
  category: 'all',
  range: 'today',
  selectedDateKey: '',
  driveLoading: false,
  driveError: '',
  driveMonths: [],
  driveSelectedMonth: '',
  driveMonthRecords: [],
  driveMonthLoading: false
};

function el(tag, attrs, children) {
  return ctx.utils.el(tag, attrs, children);
}

function clear(node) {
  ctx.utils.clearEl(node);
}

function renderRecordCard(r, isReadOnly) {
  const timeStr = (r.startTime && r.endTime)
    ? ctx.utils.formatTimeHM(r.startTime) + '–' + ctx.utils.formatTimeHM(r.endTime)
    : ctx.utils.formatTimeHM(r.timestamp);

  const actions = [];
  if (r.category === 'diaper' && r.photoId) {
    actions.push(el('button', {
      type: 'button',
      class: 'btn-row-action btn-row-photo',
      'aria-label': '查看換片相片',
      text: '📷',
      onClick: () => ctx.openPhotoViewer({
        photoId: r.photoId,
        metaText: ctx.utils.toLocalDateKey(r.timestamp) + ' ' + timeStr + ' · ' + ctx.utils.formatRecordShortSummary(r),
        fileName: 'diaper_' + ctx.utils.toLocalDateKey(r.timestamp) + '_' + ctx.utils.formatTimeHM(r.timestamp).replace(':', '') + '.jpg'
      })
    }));
  }

  if (!isReadOnly) {
    actions.push(el('button', {
      type: 'button',
      class: 'btn-row-action',
      'aria-label': '編輯記錄',
      text: '編輯',
      onClick: () => ctx.openEditModal({ record: r })
    }));
    actions.push(el('button', {
      type: 'button',
      class: 'btn-row-action btn-row-delete',
      'aria-label': '刪除記錄',
      text: '刪除',
      onClick: async () => {
        const yes = await ctx.openConfirmModal({
          title: '確定刪除此筆記錄？',
          desc: timeStr + ' · ' + ctx.utils.formatRecordShortSummary(r) + '（刪除後 8 秒內可按復原）',
          okText: '刪除',
          cancelText: '保留'
        });
        if (yes) await ctx.deleteRecordWithUndo(r.id);
      }
    }));
  }

  const card = el('article', { class: 'record-card' + (r.category !== 'feed' ? ' cat-' + r.category : '') }, [
    el('div', { class: 'record-main' }, [
      el('div', { class: 'record-top' }, [
        el('span', { class: 'record-time', text: timeStr }),
        el('span', { class: 'record-primary', text: ctx.utils.formatRecordShortSummary(r) }),
        isReadOnly ? el('span', { class: 'record-badge', text: '封存唯讀' }) : null
      ]),
      r.note ? el('p', { class: 'record-note', text: r.note }) : null
    ]),
    actions.length > 0 ? el('div', { class: 'record-actions' }, actions) : null
  ]);

  return card;
}

async function loadDriveArchiveList() {
  local.driveLoading = true;
  local.driveError = '';
  render();
  const res = await ctx.sync.listDriveArchives();
  local.driveLoading = false;
  if (!res.ok) {
    local.driveError = res.error || '未能讀取 Google Drive 封存清單';
    local.driveMonths = [];
    render();
    return;
  }
  local.driveMonths = res.archives || [];
  if (local.driveMonths.length > 0 && !local.driveSelectedMonth) {
    await selectDriveMonth(local.driveMonths[0].month);
  } else {
    render();
  }
}

async function selectDriveMonth(month, forceRefresh = false) {
  local.driveSelectedMonth = month;
  local.driveMonthLoading = true;
  local.driveError = '';
  render();
  const res = await ctx.sync.fetchDriveArchiveMonth(month, forceRefresh);
  local.driveMonthLoading = false;
  if (!res.ok) {
    local.driveError = res.error || '無法讀取該月份封存檔';
    local.driveMonthRecords = [];
  } else {
    local.driveMonthRecords = res.records || [];
  }
  render();
}

function renderLocalHistory(panel) {
  const { records } = ctx.getState();
  const todayKey = ctx.utils.toLocalDateKey(Date.now());
  if (!ctx.utils.parseLocalDateKey(local.selectedDateKey)) local.selectedDateKey = todayKey;

  const targetPhotoDate = local.range === 'yesterday'
    ? ctx.utils.shiftDateKey(todayKey, -1)
    : (local.range === 'date' ? local.selectedDateKey : todayKey);
  const dayPhotosCount = ctx.utils.getDiaperPhotosForDate(records, targetPhotoDate).length;

  const filtered = ctx.utils.filterRecords(records, {
    category: local.category,
    range: local.range,
    selectedDateKey: local.selectedDateKey
  });
  const groups = ctx.utils.groupHistoryByDay(filtered);

  const controls = el('div', { class: 'history-controls' }, [
    el('div', { class: 'filter-pills', role: 'group', 'aria-label': '按類別篩選' }, [
      ['all', '全部'],
      ['feed', '食奶'],
      ['sleep', '瞓覺'],
      ['diaper', '換片'],
      ['health', '體溫生長'],
      ['more', '更多']
    ].map(([c, lbl]) => el('button', {
      type: 'button',
      class: 'hist-cat-pill',
      'aria-pressed': String(local.category === c),
      text: lbl,
      onClick: () => { local.category = c; render(); }
    }))),

    el('div', { class: 'filter-pills', role: 'group', 'aria-label': '按日期範圍篩選' }, [
      ['today', '今日'],
      ['yesterday', '昨日'],
      ['7d', '7日'],
      ['all', '全部熱資料'],
      ['date', '📅 指定日子']
    ].map(([rKey, lbl]) => el('button', {
      type: 'button',
      class: 'hist-range-pill',
      'aria-pressed': String(local.range === rKey),
      text: lbl,
      onClick: () => { local.range = rKey; render(); }
    }))),

    el('div', { class: 'date-nav-row' }, [
      el('button', {
        type: 'button',
        class: 'btn-mini',
        'aria-label': '前一日',
        text: '◀',
        onClick: () => {
          local.selectedDateKey = ctx.utils.shiftDateKey(local.selectedDateKey, -1);
          local.range = 'date';
          ctx.setSelectedDateKey(local.selectedDateKey);
          render();
        }
      }),
      el('div', { class: 'date-picker-wrap' }, [
        el('label', { for: 'input-hist-date', class: 'sr-only', text: '選擇清單特定日子' }),
        ctx.utils.createUnifiedDateInput({
          id: 'input-hist-date',
          value: local.selectedDateKey,
          ariaLabel: '選擇清單特定日子',
          onChange: (nextVal) => {
            if (ctx.utils.parseLocalDateKey(nextVal)) {
              local.selectedDateKey = nextVal;
              local.range = 'date';
              ctx.setSelectedDateKey(local.selectedDateKey);
              render();
            }
          }
        })
      ]),
      el('button', {
        type: 'button',
        class: 'btn-mini',
        'aria-label': '後一日',
        text: '▶',
        onClick: () => {
          local.selectedDateKey = ctx.utils.shiftDateKey(local.selectedDateKey, 1);
          local.range = 'date';
          ctx.setSelectedDateKey(local.selectedDateKey);
          render();
        }
      }),
      el('button', {
        type: 'button',
        class: 'btn-mini',
        text: '今日',
        onClick: () => {
          local.selectedDateKey = todayKey;
          local.range = 'today';
          ctx.setSelectedDateKey(todayKey);
          render();
        }
      }),
      el('button', {
        type: 'button',
        class: 'btn-mini btn-accent',
        text: '+ 補錄',
        onClick: () => ctx.openEditModal({ defaultDateKey: local.range === 'date' ? local.selectedDateKey : todayKey })
      })
    ]),

    el('div', { class: 'history-summary-row' }, [
      el('div', {
        class: 'history-summary',
        text: '篩選結果：共 ' + filtered.length + ' 筆記錄（每日由早到晚排列）'
      }),
      el('button', {
        type: 'button',
        class: 'btn-mini btn-diaper-gallery' + (dayPhotosCount > 0 ? ' has-photos' : ''),
        text: '📷 睇當日換片相 (' + dayPhotosCount + ')',
        onClick: () => ctx.openDiaperGalleryModal(targetPhotoDate)
      })
    ])
  ]);
  panel.appendChild(controls);

  const listWrap = el('div', { class: 'history-list' });
  if (groups.length === 0) {
    listWrap.appendChild(el('div', { class: 'empty-state', text: '此範圍暫無符合條件嘅記錄。' }));
  } else {
    groups.forEach((grp) => {
      const grpPhotos = ctx.utils.getDiaperPhotosForDate(records, grp.dateKey).length;
      const dayEl = el('div', { class: 'day-group' }, [
        el('div', { class: 'day-header' }, [
          el('span', { text: '📅 ' + ctx.utils.formatDateChineseWithWeekday(grp.dateKey) + (grp.dateKey === todayKey ? '（今日）' : '') }),
          el('span', { class: 'day-header-right' }, [
            grpPhotos > 0 ? el('button', {
              type: 'button',
              class: 'btn-day-gallery-pill',
              text: '📷 睇全日相 (' + grpPhotos + ')',
              onClick: () => ctx.openDiaperGalleryModal(grp.dateKey)
            }) : null,
            el('span', { text: grp.records.length + ' 筆' })
          ])
        ])
      ]);
      grp.records.forEach((rec) => dayEl.appendChild(renderRecordCard(rec, false)));
      listWrap.appendChild(dayEl);
    });
  }
  panel.appendChild(listWrap);
}

function renderDriveArchiveHistory(panel) {
  const box = el('div', { class: 'drive-archive-panel' }, [
    el('div', { class: 'amount-header' }, [
      el('strong', { class: 'field-label', text: '☁️ Google Drive 月度冷封存翻查' }),
      el('button', {
        type: 'button',
        class: 'btn-mini',
        text: '🔄 重新整理清單',
        onClick: () => loadDriveArchiveList()
      })
    ]),
    el('p', {
      class: 'helper-text',
      text: '直接從 Google Drive「BB成長記錄_雲端資料庫」按需讀取舊月份 JSON，睇完唔會永久佔用手機空間。'
    })
  ]);

  if (!ctx.sync.isConfigured()) {
    box.appendChild(el('div', { class: 'empty-state' }, [
      el('p', { text: '尚未設定 Google 雙雲端同步，暫無法讀取 Drive 月度封存。' }),
      el('button', { type: 'button', class: 'btn-primary', text: '前往設定同步', onClick: () => ctx.openCloudModal() })
    ]));
    panel.appendChild(box);
    return;
  }

  if (local.driveLoading) {
    box.appendChild(el('p', { class: 'helper-text', text: '正在連線 Google Drive 搜尋月度封存檔…' }));
  } else if (local.driveError) {
    box.appendChild(el('p', { class: 'field-error', text: local.driveError }));
  } else if (local.driveMonths.length === 0) {
    box.appendChild(el('div', { class: 'empty-state', text: 'Google Drive 暫未有月度冷封存檔（當你於「☁️ 雲端同步」執行過一次封存，舊月份就會顯示於此）。' }));
  } else {
    box.appendChild(el('div', { class: 'drive-month-pills', role: 'group', 'aria-label': '選擇歷史封存月份' },
      local.driveMonths.map((m) => el('button', {
        type: 'button',
        class: 'drive-month-btn',
        'aria-pressed': String(local.driveSelectedMonth === m.month),
        text: m.month,
        onClick: () => selectDriveMonth(m.month)
      }))
    ));
  }

  panel.appendChild(box);

  if (local.driveSelectedMonth) {
    panel.appendChild(el('div', { class: 'filter-pills', role: 'group', 'aria-label': '按類別篩選封存記錄' }, [
      ['all', '全部'],
      ['feed', '食奶'],
      ['sleep', '瞓覺'],
      ['diaper', '換片'],
      ['health', '體溫生長'],
      ['more', '更多']
    ].map(([c, lbl]) => el('button', {
      type: 'button',
      class: 'hist-cat-pill',
      'aria-pressed': String(local.category === c),
      text: lbl,
      onClick: () => { local.category = c; render(); }
    }))));

    if (local.driveMonthLoading) {
      panel.appendChild(el('div', { class: 'module-loading-state', text: '正在從 Google Drive 載入 ' + local.driveSelectedMonth + ' 封存記錄…' }));
    } else {
      const filtered = ctx.utils.getActiveRecords(local.driveMonthRecords).filter((r) =>
        local.category === 'all' || r.category === local.category
      );
      const groups = ctx.utils.groupHistoryByDay(filtered);
      const listWrap = el('div', { class: 'history-list' });
      if (groups.length === 0) {
        listWrap.appendChild(el('div', { class: 'empty-state', text: local.driveSelectedMonth + ' 沒有符合篩選條件嘅封存記錄。' }));
      } else {
        groups.forEach((grp) => {
          const dayEl = el('div', { class: 'day-group' }, [
            el('div', { class: 'day-header' }, [
              el('span', { text: '📦 ' + ctx.utils.formatDateChineseWithWeekday(grp.dateKey) }),
              el('span', { text: grp.records.length + ' 筆（雲端封存）' })
            ])
          ]);
          grp.records.forEach((rec) => dayEl.appendChild(renderRecordCard(rec, true)));
          listWrap.appendChild(dayEl);
        });
      }
      panel.appendChild(listWrap);
    }
  }
}

function render() {
  if (!rootEl || !ctx) return;
  clear(rootEl);

  const panel = el('section', { class: 'tab-panel' });

  // Source switch: Hot Local IndexedDB vs Cold Drive Archives
  panel.appendChild(el('div', { class: 'source-switch-bar', role: 'group', 'aria-label': '切換資料來源' }, [
    el('button', {
      type: 'button',
      class: 'source-switch-btn',
      'aria-pressed': String(local.source === 'local'),
      text: '🔥 本機熱資料',
      onClick: () => { local.source = 'local'; render(); }
    }),
    el('button', {
      type: 'button',
      class: 'source-switch-btn',
      'aria-pressed': String(local.source === 'drive'),
      text: '☁️ Drive 月度封存',
      onClick: () => {
        local.source = 'drive';
        if (local.driveMonths.length === 0 && !local.driveLoading) {
          loadDriveArchiveList();
        } else {
          render();
        }
      }
    })
  ]));

  if (local.source === 'local') renderLocalHistory(panel);
  else renderDriveArchiveHistory(panel);

  rootEl.appendChild(panel);
}

export default {
  init(sharedCtx) {
    ctx = sharedCtx;
    local.selectedDateKey = ctx.getState().selectedDateKey || ctx.utils.toLocalDateKey(Date.now());
  },
  mount(container) {
    rootEl = container;
    local.selectedDateKey = ctx.getState().selectedDateKey || local.selectedDateKey || ctx.utils.toLocalDateKey(Date.now());
    render();
  },
  unmount() {
    rootEl = null;
  },
  onDataChange() {
    if (local.source === 'local') render();
  }
};