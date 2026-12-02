/* ==========================================================================
   BB成長記錄表 v1.0 — modules/mod-record.js（分頁 1：日常快記獨立模組）
   預設停於「食奶」；支援瓶餵/親餵、雙計時互斥、換片尿屎警報+影相、體溫生長、更多
   「更多」內已將打針與加固合併為單一入口直達成長檔案（自動連動時間線及過往清單）
   ========================================================================== */

let ctx = null;
let rootEl = null;

const local = {
  mode: 'feed',
  feedMode: 'bottle',
  milkType: 'formula',
  breastSide: 'left',
  diaperType: 'wet',
  urineColor: 'pale_yellow',
  poopColor: 'yellow',
  pendingPhotoFile: null,
  pendingPhotoThumbUrl: '',
  activeMoreId: '',
  feedAmountText: '',
  feedNoteText: '',
  sleepNoteText: '',
  diaperNoteText: '',
  healthInputs: { temp: '', weight: '', height: '', head: '', note: '' },
  submitGuard: null
};

function clear(node) {
  ctx.utils.clearEl(node);
}

function el(tag, attrs, children) {
  return ctx.utils.el(tag, attrs, children);
}

function updateLiveTimersUI(nowMs) {
  if (!rootEl || !ctx) return;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const { timers } = ctx.getState();

  const feedCard = rootEl.querySelector('#feed-timer-card');
  if (feedCard) {
    const ft = timers.feed;
    const sleepRunning = timers.sleep.status === 'running';
    feedCard.setAttribute('data-state', ft.status);

    const badge = rootEl.querySelector('#feed-timer-badge');
    const digits = rootEl.querySelector('#feed-timer-display');
    const meta = rootEl.querySelector('#feed-timer-meta');
    const btnStart = rootEl.querySelector('#btn-feed-start');
    const btnStop = rootEl.querySelector('#btn-feed-stop');
    const btnCancel = rootEl.querySelector('#btn-feed-cancel');
    const conflictBar = rootEl.querySelector('#feed-conflict-bar');

    if (conflictBar) conflictBar.hidden = !sleepRunning;
    if (badge) {
      badge.textContent = ft.status === 'running' ? '● 計時中' : (ft.status === 'stopped' ? '✓ 已計時' : '○ 待機');
    }
    if (digits) {
      digits.textContent = ctx.utils.formatTimerClock(ctx.utils.getTimerElapsedMs(ft, now), false);
    }
    if (meta) {
      if (ft.status === 'running') {
        meta.textContent = '開始於 ' + ctx.utils.formatTimeHM(ft.startTime) + '（跨分頁／鎖屏照常準確計時）';
      } else if (ft.status === 'stopped') {
        meta.textContent = ctx.utils.formatTimeHM(ft.startTime) + '–' + ctx.utils.formatTimeHM(ft.endTime) + '，填好奶量按下方儲存';
      } else {
        meta.textContent = '餵奶前可按「開始」，或直接揀奶量即記';
      }
    }
    if (btnStart) {
      btnStart.hidden = ft.status !== 'idle';
      btnStart.disabled = sleepRunning;
    }
    if (btnStop) btnStop.hidden = ft.status !== 'running';
    if (btnCancel) btnCancel.hidden = ft.status === 'idle';
  }

  const sleepCard = rootEl.querySelector('#sleep-timer-card');
  if (sleepCard) {
    const st = timers.sleep;
    const feedRunning = timers.feed.status === 'running';
    sleepCard.setAttribute('data-state', st.status);

    const badge = rootEl.querySelector('#sleep-timer-badge');
    const digits = rootEl.querySelector('#sleep-timer-display');
    const meta = rootEl.querySelector('#sleep-timer-meta');
    const btnStart = rootEl.querySelector('#btn-sleep-start');
    const btnStop = rootEl.querySelector('#btn-sleep-stop');
    const btnCancel = rootEl.querySelector('#btn-sleep-cancel');
    const conflictBar = rootEl.querySelector('#sleep-conflict-bar');

    if (conflictBar) conflictBar.hidden = !feedRunning;
    if (badge) badge.textContent = st.status === 'running' ? '🌙 瞓緊覺' : '○ 清醒中';
    if (digits) {
      digits.textContent = ctx.utils.formatTimerClock(ctx.utils.getTimerElapsedMs(st, now), true);
    }
    if (meta) {
      if (st.status === 'running') {
        meta.textContent = '入睡時間：' + ctx.utils.formatTimeHM(st.startTime) + '（另一位家人部機亦可撳起身交接）';
      } else {
        meta.textContent = 'BB 瞓著時按「開始瞓覺」，跨午夜會自動拆成兩日計算';
      }
    }
    if (btnStart) {
      btnStart.hidden = st.status === 'running';
      btnStart.disabled = feedRunning;
    }
    if (btnStop) btnStop.hidden = st.status !== 'running';
    if (btnCancel) btnCancel.hidden = st.status !== 'running';
  }
}

function renderFeedPanel() {
  const { records, timers } = ctx.getState();
  const dash = ctx.utils.computeDashboardSummary(records, timers, Date.now());
  const errEl = el('p', { id: 'feed-error', class: 'field-error', role: 'alert', hidden: true });
  const hintEl = el('p', { id: 'feed-save-hint', class: 'save-hint', 'aria-live': 'polite' });

  const mlInput = el('input', {
    id: 'input-ml',
    name: 'amountMl',
    type: 'text',
    inputmode: 'numeric',
    pattern: '[0-9]*',
    autocomplete: 'off',
    placeholder: '0',
    value: local.feedAmountText,
    onInput: (e) => {
      local.feedAmountText = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
      e.target.value = local.feedAmountText;
      errEl.hidden = true;
      syncQuickMlPressed();
    }
  });

  const quickButtons = [];
  function syncQuickMlPressed() {
    for (let i = 0; i < quickButtons.length; i += 1) {
      const b = quickButtons[i];
      b.setAttribute('aria-pressed', String(b.getAttribute('data-ml') === local.feedAmountText));
    }
  }

  const quickGrid = el('div', { class: 'quick-ml-grid', role: 'group', 'aria-label': '常用奶量快捷鍵' },
    [30, 60, 90, 120, 180, 240].map((ml) => {
      const btn = el('button', {
        type: 'button',
        class: 'ml-chip',
        'data-ml': String(ml),
        'aria-pressed': String(local.feedAmountText === String(ml)),
        text: String(ml),
        onClick: () => {
          local.feedAmountText = String(ml);
          mlInput.value = String(ml);
          errEl.hidden = true;
          syncQuickMlPressed();
        }
      });
      quickButtons.push(btn);
      return btn;
    })
  );

  const noteCounter = el('span', { class: 'note-counter', 'aria-live': 'off', text: local.feedNoteText.length + '/120' });
  const noteInput = el('input', {
    id: 'input-feed-note',
    type: 'text',
    maxlength: '120',
    autocomplete: 'off',
    placeholder: '備註（例：掃風好、有少少嘔奶…選填）',
    value: local.feedNoteText,
    onInput: (e) => {
      local.feedNoteText = e.target.value;
      noteCounter.textContent = local.feedNoteText.length + '/120';
    }
  });

  const lastBreastText = dash.latestBreast
    ? '上次親餵：' + (ctx.utils.BREAST_SIDES[dash.latestBreast.breastSide] || '左邊') + ' (' + ctx.utils.formatTimeHM(dash.latestBreast.timestamp) + ')'
    : '上次親餵：--';

  return el('form', {
    class: 'record-form',
    novalidate: 'novalidate',
    onSubmit: async (e) => {
      e.preventDefault();
      errEl.hidden = true;
      if (!local.submitGuard.tryAcquire()) return;

      try {
        const curTimers = ctx.getState().timers;
        let feedTimer = curTimers.feed;
        const now = Date.now();
        if (feedTimer.status === 'running') {
          feedTimer = ctx.utils.stopTimer(feedTimer, now);
        }

        let amountMl = 0;
        let milkType = 'direct';
        if (local.feedMode === 'bottle') {
          const chk = ctx.utils.validateAmount(local.feedAmountText, local.milkType);
          if (!chk.valid) {
            errEl.textContent = chk.error;
            errEl.hidden = false;
            return;
          }
          amountMl = chk.amountMl;
          milkType = local.milkType;
        }

        const startTime = feedTimer.status === 'stopped' ? feedTimer.startTime : null;
        const endTime = feedTimer.status === 'stopped' ? feedTimer.endTime : null;
        const durationSec = startTime && endTime ? Math.max(1, Math.round((endTime - startTime) / 1000)) : null;

        const record = {
          id: ctx.utils.generateId('bt'),
          category: 'feed',
          feedMode: local.feedMode,
          breastSide: local.feedMode === 'breast' ? local.breastSide : null,
          amountMl,
          milkType,
          startTime,
          endTime,
          durationSec,
          timestamp: endTime || now,
          note: local.feedNoteText,
          createdAt: now,
          updatedAt: now,
          deletedAt: null
        };

        await ctx.saveRecord(record, local.feedMode === 'breast'
          ? '✅ 已記錄親餵（' + ctx.utils.BREAST_SIDES[local.breastSide] + '）'
          : '✅ 已記錄食奶 ' + amountMl + ' ml');

        if (curTimers.feed.status !== 'idle') {
          await ctx.updateTimers({ ...ctx.getState().timers, feed: ctx.utils.resetTimer(now) });
        }

        local.feedAmountText = '';
        local.feedNoteText = '';
        render();
      } finally {
        local.submitGuard.releaseInFlight();
      }
    }
  }, [
    el('div', { id: 'feed-conflict-bar', class: 'conflict-banner', role: 'status', hidden: true }, [
      el('span', { text: '🌙 BB 目前瞓緊覺，請先結束瞓覺先開始餵奶計時' }),
      el('button', {
        type: 'button',
        class: 'btn-mini',
        text: '去瞓覺頁',
        onClick: () => { local.mode = 'sleep'; render(); }
      })
    ]),

    el('div', { id: 'feed-timer-card', class: 'timer-bar', 'data-state': 'idle' }, [
      el('div', { class: 'timer-info' }, [
        el('div', { class: 'timer-top-row' }, [
          el('span', { id: 'feed-timer-badge', class: 'state-badge', text: '○ 待機' }),
          el('span', { id: 'feed-timer-display', class: 'timer-digits', 'aria-live': 'off', text: '00:00' })
        ]),
        el('p', { id: 'feed-timer-meta', class: 'timer-meta', text: '餵奶前可按「開始」，或直接揀奶量即記' })
      ]),
      el('div', { class: 'timer-controls' }, [
        el('button', {
          id: 'btn-feed-start',
          type: 'button',
          class: 'btn-timer btn-start',
          text: '▶ 開始',
          onClick: async () => {
            const cur = ctx.getState().timers;
            const check = ctx.utils.canStartTimer(cur, 'feed');
            if (!check.allowed) {
              ctx.toast(check.message);
              return;
            }
            await ctx.updateTimers({ ...cur, feed: ctx.utils.startTimer(Date.now()) });
            ctx.toast('🍼 已開始餵奶計時');
          }
        }),
        el('button', {
          id: 'btn-feed-stop',
          type: 'button',
          class: 'btn-timer btn-stop',
          hidden: true,
          text: '⏹ 完成',
          onClick: async () => {
            const cur = ctx.getState().timers;
            await ctx.updateTimers({ ...cur, feed: ctx.utils.stopTimer(cur.feed, Date.now()) });
            ctx.toast('⏱ 已停錶，請填奶量或親餵邊並按儲存');
          }
        }),
        el('button', {
          id: 'btn-feed-cancel',
          type: 'button',
          class: 'btn-timer btn-cancel',
          hidden: true,
          text: '✕ 取消',
          onClick: async () => {
            const cur = ctx.getState().timers;
            await ctx.updateTimers({ ...cur, feed: ctx.utils.resetTimer(Date.now()) });
            ctx.toast('已取消餵奶計時');
          }
        })
      ])
    ]),

    el('div', { class: 'card-block' }, [
      el('div', { class: 'feed-mode-toggle', role: 'group', 'aria-label': '餵奶方式' }, [
        el('button', {
          type: 'button',
          class: 'feed-mode-btn',
          'aria-pressed': String(local.feedMode === 'bottle'),
          text: '🍼 飲奶量 (ml)',
          onClick: () => { local.feedMode = 'bottle'; render(); }
        }),
        el('button', {
          type: 'button',
          class: 'feed-mode-btn',
          'aria-pressed': String(local.feedMode === 'breast'),
          text: '🤱 親餵',
          onClick: () => { local.feedMode = 'breast'; render(); }
        })
      ]),

      local.feedMode === 'bottle'
        ? el('div', { class: 'sub-block-stack' }, [
            el('div', { class: 'amount-header' }, [
              el('label', { for: 'input-ml', class: 'field-label', text: '食咗幾多奶 (ml)' }),
              el('span', { class: 'field-hint', text: '1–500 ml' })
            ]),
            el('div', { class: 'stepper-row' }, [
              el('button', {
                type: 'button',
                class: 'btn-step',
                'aria-label': '減少 10 毫升',
                text: '−10',
                onClick: () => {
                  const cur = Number.parseInt(local.feedAmountText || '0', 10) || 0;
                  const next = ctx.utils.clampMl(cur - 10);
                  local.feedAmountText = next > 0 ? String(next) : '';
                  mlInput.value = local.feedAmountText;
                  syncQuickMlPressed();
                }
              }),
              el('div', { class: 'ml-input-wrap' }, [
                mlInput,
                el('span', { class: 'unit-label', 'aria-hidden': 'true', text: 'ml' })
              ]),
              el('button', {
                type: 'button',
                class: 'btn-step',
                'aria-label': '增加 10 毫升',
                text: '+10',
                onClick: () => {
                  const cur = Number.parseInt(local.feedAmountText || '0', 10) || 0;
                  const next = ctx.utils.clampMl(cur + 10);
                  local.feedAmountText = String(next);
                  mlInput.value = local.feedAmountText;
                  syncQuickMlPressed();
                }
              })
            ]),
            quickGrid
          ])
        : el('div', { class: 'sub-block-stack' }, [
            el('div', { class: 'amount-header' }, [
              el('span', { class: 'field-label', text: '親餵邊一邊' }),
              el('span', { class: 'field-hint', text: lastBreastText })
            ]),
            el('div', { class: 'breast-side-grid', role: 'group', 'aria-label': '親餵邊一邊' },
              [
                ['left', '左邊'],
                ['right', '右邊'],
                ['both', '兩邊']
              ].map(([side, lbl]) => el('button', {
                type: 'button',
                class: 'breast-side-btn',
                'aria-pressed': String(local.breastSide === side),
                text: lbl,
                onClick: () => { local.breastSide = side; render(); }
              }))
            )
          ]),

      errEl
    ]),

    el('div', { class: 'card-block' }, [
      local.feedMode === 'bottle'
        ? el('div', { class: 'milk-type-row', role: 'group', 'aria-label': '奶類選擇' }, [
            ['formula', '配方奶'],
            ['breast_bottle', '母乳瓶餵'],
            ['mixed', '混合']
          ].map(([k, lbl]) => el('button', {
            type: 'button',
            class: 'milk-chip',
            'aria-pressed': String(local.milkType === k),
            text: lbl,
            onClick: () => { local.milkType = k; render(); }
          })))
        : null,
      el('div', { class: 'note-row' }, [
        el('label', { for: 'input-feed-note', class: 'sr-only', text: '食奶備註（最多 120 字）' }),
        noteInput,
        noteCounter
      ])
    ]),

    el('div', { class: 'submit-area' }, [
      el('button', { type: 'submit', class: 'btn-primary-save btn-theme-milk', text: '✅ 儲存今餐食奶記錄' }),
      hintEl
    ])
  ]);
}

function renderSleepPanel() {
  const noteInput = el('input', {
    id: 'input-sleep-note',
    type: 'text',
    maxlength: '120',
    autocomplete: 'off',
    placeholder: '可點上方「溢奶／哭鬧」或自行輸入…',
    value: local.sleepNoteText,
    onInput: (e) => { local.sleepNoteText = e.target.value; }
  });

  return el('div', { class: 'record-form' }, [
    el('div', { id: 'sleep-conflict-bar', class: 'conflict-banner', role: 'status', hidden: true }, [
      el('span', { text: '🍼 目前正進行餵奶計時，請先結束餵奶先開始瞓覺' }),
      el('button', {
        type: 'button',
        class: 'btn-mini',
        text: '去食奶頁',
        onClick: () => { local.mode = 'feed'; render(); }
      })
    ]),

    el('div', { id: 'sleep-timer-card', class: 'sleep-hero-card', 'data-state': 'idle' }, [
      el('div', { class: 'sleep-hero-top' }, [
        el('span', { id: 'sleep-timer-badge', class: 'state-badge', text: '○ 清醒中' }),
        el('span', { class: 'helper-pill', text: '跨午夜會自動拆兩段' })
      ]),
      el('div', { id: 'sleep-timer-display', class: 'sleep-big-clock', 'aria-live': 'off', text: '00:00:00' }),
      el('p', { id: 'sleep-timer-meta', class: 'sleep-meta-text', text: 'BB 瞓著時按「開始瞓覺」，跨手機亦可交接起身' }),
      el('div', { class: 'sleep-btn-row' }, [
        el('button', {
          id: 'btn-sleep-start',
          type: 'button',
          class: 'btn-primary-save btn-theme-sleep',
          text: '🌙 開始瞓覺',
          onClick: async () => {
            const cur = ctx.getState().timers;
            const check = ctx.utils.canStartTimer(cur, 'sleep');
            if (!check.allowed) {
              ctx.toast(check.message);
              return;
            }
            await ctx.updateTimers({ ...cur, sleep: ctx.utils.startTimer(Date.now()) });
            ctx.toast('🌙 已開始瞓覺計時');
          }
        }),
        el('button', {
          id: 'btn-sleep-stop',
          type: 'button',
          class: 'btn-primary-save btn-theme-sleep-stop',
          hidden: true,
          text: '☀️ 起身結束並儲存',
          onClick: async () => {
            if (!local.submitGuard.tryAcquire()) return;
            try {
              const cur = ctx.getState().timers;
              const now = Date.now();
              const stopped = ctx.utils.stopTimer(cur.sleep, now);
              if (stopped.status !== 'stopped') return;
              const durationSec = Math.max(1, Math.round((stopped.endTime - stopped.startTime) / 1000));
              const rec = {
                id: ctx.utils.generateId('bt'),
                category: 'sleep',
                startTime: stopped.startTime,
                endTime: stopped.endTime,
                timestamp: stopped.endTime,
                durationSec,
                sleepKind: ctx.utils.classifySleepKind(stopped.startTime),
                note: local.sleepNoteText,
                createdAt: now,
                updatedAt: now,
                deletedAt: null
              };
              await ctx.saveRecord(rec, '☀️ 已儲存瞓覺記錄（' + ctx.utils.formatDurationLabel(durationSec) + '）');
              await ctx.updateTimers({ ...ctx.getState().timers, sleep: ctx.utils.resetTimer(now) });
              local.sleepNoteText = '';
              render();
            } finally {
              local.submitGuard.releaseInFlight();
            }
          }
        }),
        el('button', {
          id: 'btn-sleep-cancel',
          type: 'button',
          class: 'btn-secondary',
          hidden: true,
          text: '✕ 取消計時',
          onClick: async () => {
            const yes = await ctx.openConfirmModal({
              title: '取消瞓覺計時？',
              desc: '取消後今次瞓覺計時將不會寫入記錄。',
              okText: '取消計時',
              cancelText: '繼續計時'
            });
            if (!yes) return;
            await ctx.updateTimers({ ...ctx.getState().timers, sleep: ctx.utils.resetTimer(Date.now()) });
            ctx.toast('已取消瞓覺計時');
          }
        })
      ])
    ]),

    el('div', { class: 'card-block' }, [
      el('div', { class: 'amount-header' }, [
        el('label', { for: 'input-sleep-note', class: 'field-label', text: '瞓覺備註（選填，撳起身時一併寫入）' }),
        el('div', { class: 'quick-tag-row', role: 'group', 'aria-label': '瞓覺快捷標籤' },
          ctx.utils.SLEEP_TAGS.map((tag) => el('button', {
            type: 'button',
            class: 'quick-tag-btn',
            'aria-pressed': String(local.sleepNoteText.includes(tag)),
            text: tag,
            onClick: () => {
              if (local.sleepNoteText.includes(tag)) {
                local.sleepNoteText = local.sleepNoteText.replace(tag, '').replace(/\s+/g, ' ').trim();
              } else {
                local.sleepNoteText = (local.sleepNoteText ? local.sleepNoteText + ' ' + tag : tag).slice(0, 120);
              }
              render();
            }
          }))
        )
      ]),
      noteInput,
      el('button', {
        type: 'button',
        class: 'btn-secondary btn-full',
        text: '+ 忘記開計時？手動補錄剛才瞓覺時間',
        onClick: () => ctx.openEditModal({ defaultCategory: 'sleep' })
      })
    ])
  ]);
}

function renderDiaperPanel() {
  const errEl = el('p', { class: 'field-error', role: 'alert', hidden: true });
  const hasUrine = local.diaperType === 'wet' || local.diaperType === 'both';
  const hasPoop = local.diaperType === 'dirty' || local.diaperType === 'both';

  const photoInput = el('input', {
    id: 'input-diaper-photo',
    type: 'file',
    accept: 'image/*',
    class: 'sr-only',
    onChange: async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        const comp = await ctx.photo.compressImageFile(f, 1200);
        local.pendingPhotoFile = f;
        local.pendingPhotoThumbUrl = comp.dataUrl;
        render();
        ctx.toast('📷 已壓縮相片，儲存後會自動同步至 Google Drive');
      } catch (err) {
        ctx.toast(err.message || '處理相片失敗');
      }
    }
  });

  return el('form', {
    class: 'record-form',
    novalidate: 'novalidate',
    onSubmit: async (e) => {
      e.preventDefault();
      errEl.hidden = true;
      if (!local.submitGuard.tryAcquire()) return;

      try {
        const now = Date.now();
        let photoId = null;
        if (local.pendingPhotoFile) {
          const saved = await ctx.photo.saveLocalDiaperPhoto(local.pendingPhotoFile, now);
          photoId = saved.photoId;
        }
        const rec = {
          id: ctx.utils.generateId('bt'),
          category: 'diaper',
          diaperType: local.diaperType,
          urineColor: hasUrine ? local.urineColor : null,
          poopColor: hasPoop ? local.poopColor : null,
          photoId,
          timestamp: now,
          note: local.diaperNoteText,
          createdAt: now,
          updatedAt: now,
          deletedAt: null
        };
        await ctx.saveRecord(rec, '✅ 已即時記錄換片' + (photoId ? '（附相片）' : ''));
        local.pendingPhotoFile = null;
        local.pendingPhotoThumbUrl = '';
        local.diaperNoteText = '';
        render();
      } catch (err) {
        errEl.textContent = err && err.message ? err.message : '儲存換片失敗';
        errEl.hidden = false;
      } finally {
        local.submitGuard.releaseInFlight();
      }
    }
  }, [
    el('div', { class: 'card-block' }, [
      el('span', { class: 'field-label', text: '選擇尿片狀況（即時寫入目前時間）' }),
      el('div', { class: 'diaper-type-grid', role: 'group', 'aria-label': '尿片類型' }, [
        ['wet', '💧 尿 (濕片)'],
        ['dirty', '💩 大便'],
        ['both', '💧💩 尿＋大便']
      ].map(([k, lbl]) => el('button', {
        type: 'button',
        class: 'diaper-type-btn',
        'aria-pressed': String(local.diaperType === k),
        text: lbl,
        onClick: () => { local.diaperType = k; render(); }
      }))),

      hasUrine ? el('div', { class: 'poop-section' }, [
        el('span', { class: 'field-label', text: '小便顏色' }),
        el('div', { class: 'urine-color-grid', role: 'group', 'aria-label': '小便顏色' }, [
          ['clear', '透明', 'swatch-clear'],
          ['pale_yellow', '淡黃', 'swatch-pale-yellow'],
          ['dark_yellow', '深黃 🚨', 'swatch-dark-yellow']
        ].map(([k, lbl, sw]) => el('button', {
          type: 'button',
          class: 'urine-color-btn',
          'data-urine': k,
          'aria-pressed': String(local.urineColor === k),
          onClick: () => { local.urineColor = k; render(); }
        }, [
          el('span', { class: 'swatch ' + sw, 'aria-hidden': 'true' }),
          el('span', { text: lbl })
        ]))),
        local.urineColor === 'dark_yellow'
          ? el('div', {
              class: 'alert-banner',
              role: 'alert',
              text: '🚨 小便深黃：可能水份或奶量不足，請留意全日濕片有冇達標（參考每日 ≥6 片）及 BB 精神。'
            })
          : null
      ]) : null,

      hasPoop ? el('div', { class: 'poop-section' }, [
        el('span', { class: 'field-label', text: '大便顏色（參考母嬰健康院便便卡）' }),
        el('div', { class: 'poop-color-grid', role: 'group', 'aria-label': '大便顏色' }, [
          ['yellow', '黃色 (正常)', 'swatch-yellow'],
          ['green', '綠色 (正常)', 'swatch-green'],
          ['brown', '啡色 (正常)', 'swatch-brown'],
          ['abnormal', '淺白/紅 🚨', 'swatch-pale']
        ].map(([k, lbl, sw]) => el('button', {
          type: 'button',
          class: 'poop-color-btn',
          'data-color': k,
          'aria-pressed': String(local.poopColor === k),
          onClick: () => { local.poopColor = k; render(); }
        }, [
          el('span', { class: 'swatch ' + sw, 'aria-hidden': 'true' }),
          el('span', { text: lbl })
        ]))),
        local.poopColor === 'abnormal'
          ? el('div', {
              class: 'alert-banner',
              role: 'alert',
              text: '🚨 便便顏色異常（淺白／灰白／帶紅）：請對照衞生署嬰兒大便顏色卡，及早向母嬰健康院或醫生查詢。'
            })
          : null
      ]) : null,

      el('div', { class: 'photo-attach-box' }, [
        el('label', { for: 'input-diaper-photo', class: 'btn-secondary photo-pick-label', text: '📷 影相／揀相存入 Google Drive' }),
        photoInput,
        el('span', { class: 'helper-text', text: local.pendingPhotoFile ? '已揀選相片（離線暫存，有網即上 Drive）' : '未附相片（可選）' }),
        local.pendingPhotoFile ? el('button', {
          type: 'button',
          class: 'btn-mini',
          text: '移除相片',
          onClick: () => { local.pendingPhotoFile = null; local.pendingPhotoThumbUrl = ''; render(); }
        }) : null
      ]),

      local.pendingPhotoThumbUrl ? el('div', { class: 'photo-thumb-wrap' }, [
        el('img', { src: local.pendingPhotoThumbUrl, alt: '已揀取嘅換片相片預覽' })
      ]) : null,

      el('div', { class: 'form-field' }, [
        el('label', { for: 'input-diaper-note', text: '備註（選填，最多 120 字）' }),
        el('input', {
          id: 'input-diaper-note',
          type: 'text',
          maxlength: '120',
          autocomplete: 'off',
          placeholder: '例：份量多、有少少稀、搽咗護臀膏…',
          value: local.diaperNoteText,
          onInput: (e) => { local.diaperNoteText = e.target.value; }
        })
      ]),
      errEl
    ]),

    el('div', { class: 'submit-area' }, [
      el('button', { type: 'submit', class: 'btn-primary-save btn-theme-diaper', text: '✅ 即時記錄換片' }),
      el('button', {
        type: 'button',
        class: 'btn-secondary btn-full',
        text: '+ 忘記即記？補錄之前換片時間',
        onClick: () => ctx.openEditModal({ defaultCategory: 'diaper' })
      })
    ])
  ]);
}

function renderHealthPanel() {
  const { records, timers } = ctx.getState();
  const dash = ctx.utils.computeDashboardSummary(records, timers, Date.now());
  const errEl = el('p', { class: 'field-error', role: 'alert', hidden: true });
  const tempHint = el('span', { class: 'health-sub', text: '正常參考 < 37.5°C' });

  function updateTempHint(valStr) {
    const n = Number.parseFloat(valStr);
    if (!Number.isFinite(n)) {
      tempHint.className = 'health-sub';
      tempHint.textContent = '正常參考 < 37.5°C';
    } else if (n >= 38.0) {
      tempHint.className = 'health-sub fever';
      tempHint.textContent = '🚨 發燒警示（≥38.0°C）請留意精神';
    } else if (n >= 37.5) {
      tempHint.className = 'health-sub fever';
      tempHint.textContent = '⚠️ 偏高微燒，建議再覆探';
    } else {
      tempHint.className = 'health-sub normal';
      tempHint.textContent = '✓ 正常體溫範圍';
    }
  }
  updateTempHint(local.healthInputs.temp);

  return el('form', {
    class: 'record-form',
    novalidate: 'novalidate',
    onSubmit: async (e) => {
      e.preventDefault();
      errEl.hidden = true;
      if (!local.submitGuard.tryAcquire()) return;

      try {
        const tChk = ctx.utils.validateDecimalRange(local.healthInputs.temp, 34, 42.5, '體溫');
        const wChk = ctx.utils.validateDecimalRange(local.healthInputs.weight, 0.5, 30, '體重');
        const hChk = ctx.utils.validateDecimalRange(local.healthInputs.height, 25, 130, '身高');
        const hdChk = ctx.utils.validateDecimalRange(local.healthInputs.head, 20, 65, '頭圍');

        const firstErr = [tChk, wChk, hChk, hdChk].find((c) => !c.valid);
        if (firstErr) {
          errEl.textContent = firstErr.error;
          errEl.hidden = false;
          return;
        }
        if (tChk.value == null && wChk.value == null && hChk.value == null && hdChk.value == null) {
          errEl.textContent = '請至少輸入體溫、體重、身高或頭圍其中一項';
          errEl.hidden = false;
          return;
        }

        const now = Date.now();
        await ctx.saveRecord({
          id: ctx.utils.generateId('bt'),
          category: 'health',
          tempC: tChk.value,
          weightKg: wChk.value,
          heightCm: hChk.value,
          headCm: hdChk.value,
          timestamp: now,
          note: local.healthInputs.note,
          createdAt: now,
          updatedAt: now,
          deletedAt: null
        }, '✅ 已儲存體溫／生長記錄');

        local.healthInputs = { temp: '', weight: '', height: '', head: '', note: '' };
        render();
      } finally {
        local.submitGuard.releaseInFlight();
      }
    }
  }, [
    el('div', { class: 'card-block' }, [
      el('div', { class: 'amount-header' }, [
        el('span', { class: 'field-label', text: '體溫與生長量度' }),
        el('span', { class: 'field-hint', text: '可單獨填其中 1 項儲存' })
      ]),
      el('div', { class: 'health-grid' }, [
        el('div', { class: 'health-box' }, [
          el('label', { for: 'input-temp', text: '體溫 (°C)' }),
          el('input', {
            id: 'input-temp',
            type: 'text',
            inputmode: 'decimal',
            autocomplete: 'off',
            placeholder: '例：36.8',
            value: local.healthInputs.temp,
            onInput: (e) => { local.healthInputs.temp = e.target.value; updateTempHint(e.target.value); }
          }),
          tempHint
        ]),
        el('div', { class: 'health-box' }, [
          el('label', { for: 'input-weight', text: '體重 (kg)' }),
          el('input', {
            id: 'input-weight',
            type: 'text',
            inputmode: 'decimal',
            autocomplete: 'off',
            placeholder: '例：4.35',
            value: local.healthInputs.weight,
            onInput: (e) => { local.healthInputs.weight = e.target.value; }
          }),
          el('span', {
            class: 'health-sub',
            text: dash.latestWeight ? ('上次：' + dash.latestWeight.weightKg + ' kg') : '尚未有體重記錄'
          })
        ]),
        el('div', { class: 'health-box' }, [
          el('label', { for: 'input-height', text: '身高 (cm)' }),
          el('input', {
            id: 'input-height',
            type: 'text',
            inputmode: 'decimal',
            autocomplete: 'off',
            placeholder: '例：54.5',
            value: local.healthInputs.height,
            onInput: (e) => { local.healthInputs.height = e.target.value; }
          }),
          el('span', {
            class: 'health-sub',
            text: dash.latestHeight ? ('上次：' + dash.latestHeight.heightCm + ' cm') : '尚未有身高記錄'
          })
        ]),
        el('div', { class: 'health-box' }, [
          el('label', { for: 'input-head', text: '頭圍 (cm)' }),
          el('input', {
            id: 'input-head',
            type: 'text',
            inputmode: 'decimal',
            autocomplete: 'off',
            placeholder: '例：37.2',
            value: local.healthInputs.head,
            onInput: (e) => { local.healthInputs.head = e.target.value; }
          }),
          el('span', { class: 'health-sub', text: '母嬰健康院覆診用' })
        ])
      ]),
      el('div', { class: 'form-field' }, [
        el('label', { for: 'input-health-note', text: '備註（選填）' }),
        el('input', {
          id: 'input-health-note',
          type: 'text',
          maxlength: '120',
          autocomplete: 'off',
          placeholder: '例：健康院 1 個月檢查、耳探、精神好…',
          value: local.healthInputs.note,
          onInput: (e) => { local.healthInputs.note = e.target.value; }
        })
      ]),
      errEl
    ]),
    el('div', { class: 'submit-area' }, [
      el('button', { type: 'submit', class: 'btn-primary-save btn-theme-health', text: '✅ 儲存體溫／生長記錄' })
    ])
  ]);
}

function renderMorePanel() {
  const { customTypes } = ctx.getState();
  const hiddenSet = new Set(ctx.utils.RECORD_MORE_HIDDEN_IDS || ['vaccine', 'solid', 'milestone']);
  const visibleBuiltin = ctx.utils.BUILTIN_MORE_TYPES.filter((t) => !hiddenSet.has(t.id));
  const activeCustom = customTypes.filter((c) => !c.deletedAt);
  const allTypes = visibleBuiltin.concat(activeCustom);
  const selectedItem = allTypes.find((t) => t.id === local.activeMoreId) || null;

  // Build grid: regular daily more items + ONE merged Growth entry (打針・加固・里程碑 -> opens Growth module)
  const gridChildren = allTypes.map((item) => el('button', {
    type: 'button',
    class: 'more-item-btn',
    'aria-pressed': String(local.activeMoreId === item.id),
    onClick: () => {
      local.activeMoreId = local.activeMoreId === item.id ? '' : item.id;
      render();
    }
  }, [
    el('span', { class: 'more-item-emoji', 'aria-hidden': 'true', text: item.emoji || '⭐' }),
    el('span', { class: 'more-item-name', text: item.label })
  ]));

  // Merged 打針 + 加固 (+ 里程碑) single button -> jumps straight to Growth module (defaults to 加固)
  gridChildren.push(el('button', {
    type: 'button',
    class: 'more-item-btn is-growth-entry',
    'aria-label': '開啟成長檔案：加固試食、發展里程碑及疫苗接種',
    onClick: () => {
      local.activeMoreId = '';
      ctx.switchTab('growth', { subTab: 'solid' });
    }
  }, [
    el('span', { class: 'more-item-emoji', 'aria-hidden': 'true', text: '🌱' }),
    el('span', { class: 'more-item-name', text: '打針／加固' }),
    el('span', { class: 'more-item-subtag', text: '成長檔案 ›' })
  ]));

  const grid = el('div', { class: 'more-grid', role: 'group', 'aria-label': '更多記錄項目清單' }, gridChildren);

  let entryCard = null;
  if (selectedItem) {
    const errEl = el('p', { class: 'field-error', role: 'alert', hidden: true });
    let detailVal = '';
    let leftMlVal = '';
    let rightMlVal = '';
    let noteVal = '';
    const selectedCareTags = new Set();

    const dynamicBox = el('div', { class: 'more-dynamic-fields' });

    if (selectedItem.id === 'care') {
      const chipsWrap = el('div', { class: 'preset-chips', role: 'group', 'aria-label': '日常護理快捷標籤' });
      ctx.utils.CARE_TAGS.forEach((tag) => {
        const chip = el('button', {
          type: 'button',
          class: 'preset-chip',
          'aria-pressed': 'false',
          text: tag,
          onClick: () => {
            if (selectedCareTags.has(tag)) selectedCareTags.delete(tag);
            else selectedCareTags.add(tag);
            chip.setAttribute('aria-pressed', String(selectedCareTags.has(tag)));
            detailVal = Array.from(selectedCareTags).join('、');
          }
        });
        chipsWrap.appendChild(chip);
      });
      dynamicBox.appendChild(el('span', { class: 'field-label', text: '點選護理項目（可多選）' }));
      dynamicBox.appendChild(chipsWrap);
    } else if (selectedItem.id === 'pump') {
      dynamicBox.appendChild(el('div', { class: 'modal-grid-2' }, [
        el('div', { class: 'form-field' }, [
          el('label', { for: 'more-pump-left', text: '左邊泵奶 (ml)' }),
          el('input', {
            id: 'more-pump-left',
            type: 'text',
            inputmode: 'numeric',
            placeholder: '0',
            onInput: (e) => { leftMlVal = e.target.value; }
          })
        ]),
        el('div', { class: 'form-field' }, [
          el('label', { for: 'more-pump-right', text: '右邊泵奶 (ml)' }),
          el('input', {
            id: 'more-pump-right',
            type: 'text',
            inputmode: 'numeric',
            placeholder: '0',
            onInput: (e) => { rightMlVal = e.target.value; }
          })
        ])
      ]));
    } else if (selectedItem.id === 'note_entry') {
      const counter = el('span', { class: 'note-counter', text: '0/500' });
      dynamicBox.appendChild(el('div', { class: 'form-field' }, [
        el('div', { class: 'amount-header' }, [
          el('label', { for: 'more-long-note', text: '詳細育兒筆記（最多 500 字）' }),
          counter
        ]),
        el('textarea', {
          id: 'more-long-note',
          rows: '4',
          maxlength: '500',
          placeholder: '記低 BB 今日趣事、飲食習慣或覆診要問醫生嘅問題…',
          onInput: (e) => {
            noteVal = e.target.value;
            counter.textContent = noteVal.length + '/500';
          }
        })
      ]));
    } else {
      const placeholders = {
        med: '例：維他命 D3 1 滴、退燒藥 2.5ml…',
        bath: '例：暖水沖涼＋搽潤膚膏',
        tooth: '例：下排左門牙冒白點',
        doctor: '例：母嬰健康院覆診／兒科診所'
      };
      dynamicBox.appendChild(el('div', { class: 'form-field' }, [
        el('label', { for: 'more-detail-input', text: '項目詳情（選填）' }),
        el('input', {
          id: 'more-detail-input',
          type: 'text',
          maxlength: '80',
          autocomplete: 'off',
          placeholder: placeholders[selectedItem.id] || '輸入補充資料（選填）',
          onInput: (e) => { detailVal = e.target.value; }
        })
      ]));
    }

    const noteField = selectedItem.id === 'note_entry'
      ? null
      : el('div', { class: 'form-field' }, [
          el('label', { for: 'input-more-note', text: '備註（選填，最多 120 字）' }),
          el('input', {
            id: 'input-more-note',
            type: 'text',
            maxlength: '120',
            autocomplete: 'off',
            placeholder: '輸入補充備註（選填）',
            onInput: (e) => { noteVal = e.target.value; }
          })
        ]);

    entryCard = el('div', { class: 'card-block more-entry-card' }, [
      el('div', { class: 'amount-header' }, [
        el('strong', { class: 'field-label', text: (selectedItem.emoji || '⭐') + ' 記錄：' + selectedItem.label }),
        el('button', {
          type: 'button',
          class: 'btn-mini',
          text: '✕ 收起',
          onClick: () => { local.activeMoreId = ''; render(); }
        })
      ]),
      el('form', {
        class: 'more-form',
        novalidate: 'novalidate',
        onSubmit: async (e) => {
          e.preventDefault();
          errEl.hidden = true;
          if (!local.submitGuard.tryAcquire()) return;

          try {
            const now = Date.now();
            const rec = {
              id: ctx.utils.generateId('bt'),
              category: 'more',
              subType: selectedItem.id,
              subLabel: selectedItem.label,
              subEmoji: selectedItem.emoji || '⭐',
              detailText: detailVal,
              note: noteVal,
              timestamp: now,
              createdAt: now,
              updatedAt: now,
              deletedAt: null
            };

            if (selectedItem.id === 'pump') {
              const l = Number.parseInt(leftMlVal || '0', 10) || 0;
              const r = Number.parseInt(rightMlVal || '0', 10) || 0;
              if (l < 0 || r < 0 || l > 500 || r > 500) {
                errEl.textContent = '單邊泵奶量須介乎 0 至 500 ml';
                errEl.hidden = false;
                return;
              }
              rec.leftMl = l;
              rec.rightMl = r;
              rec.amountMl = l + r;
              rec.detailText = '共 ' + (l + r) + 'ml (左' + l + '/右' + r + ')';
            } else if (selectedItem.id === 'note_entry' && !noteVal.trim()) {
              errEl.textContent = '請輸入筆記內容';
              errEl.hidden = false;
              return;
            }

            await ctx.saveRecord(rec, '✅ 已記錄 ' + selectedItem.label);
            local.activeMoreId = '';
            render();
          } finally {
            local.submitGuard.releaseInFlight();
          }
        }
      }, [
        dynamicBox,
        noteField,
        errEl,
        el('button', { type: 'submit', class: 'btn-primary-save btn-theme-more', text: '✅ 即時儲存此項記錄' })
      ])
    ]);
  }

  return el('div', { class: 'record-form' }, [
    el('div', { class: 'card-block' }, [
      el('div', { class: 'amount-header' }, [
        el('span', { class: 'field-label', text: '更多育兒記錄項目' }),
        el('button', {
          type: 'button',
          class: 'btn-mini',
          text: '⚙ 管理自定義',
          onClick: () => ctx.openCustomManagerModal()
        })
      ]),
      grid,
      el('p', {
        class: 'helper-text',
        text: '提示：按「🌱 打針／加固」可直接管理疫苗、里程碑及加固試食，所有記錄會自動同步至 24H 時間線及過往清單。'
      })
    ]),
    entryCard
  ]);
}

function render() {
  if (!rootEl || !ctx) return;
  clear(rootEl);

  const { records, timers } = ctx.getState();
  const dash = ctx.utils.computeDashboardSummary(records, timers, Date.now());

  const panel = el('section', { class: 'tab-panel' });

  const modes = [
    ['feed', '食奶'],
    ['sleep', '瞓覺'],
    ['diaper', '換片'],
    ['health', '體溫生長'],
    ['more', '更多']
  ];
  panel.appendChild(el('div', { class: 'mode-bar', role: 'group', 'aria-label': '選擇快記項目類別' },
    modes.map(([mId, lbl]) => el('button', {
      type: 'button',
      class: 'mode-btn',
      'data-mode': mId,
      'aria-pressed': String(local.mode === mId),
      text: lbl,
      onClick: () => {
        local.mode = mId;
        render();
      }
    }))
  ));

  const modeBody = el('div', { class: 'mode-panel' });
  if (local.mode === 'feed') modeBody.appendChild(renderFeedPanel());
  else if (local.mode === 'sleep') modeBody.appendChild(renderSleepPanel());
  else if (local.mode === 'diaper') modeBody.appendChild(renderDiaperPanel());
  else if (local.mode === 'health') modeBody.appendChild(renderHealthPanel());
  else modeBody.appendChild(renderMorePanel());
  panel.appendChild(modeBody);

  const latest = dash.latestRecord;
  const previewText = latest
    ? '最新：' + ctx.utils.formatTimeHM(latest.timestamp) + ' · ' + ctx.utils.formatRecordShortSummary(latest)
    : '未有記錄・按此查看過往清單';

  panel.appendChild(el('button', {
    type: 'button',
    class: 'last-preview-btn',
    'aria-label': '跳去過往清單查看最新記錄',
    onClick: () => ctx.switchTab('history')
  }, [
    el('span', { id: 'last-preview-text', text: previewText }),
    el('span', { 'aria-hidden': 'true', text: '›' })
  ]));

  rootEl.appendChild(panel);
  updateLiveTimersUI(Date.now());
}

export default {
  init(sharedCtx) {
    ctx = sharedCtx;
    local.submitGuard = ctx.utils.createSubmitGuard();
  },
  mount(container, opts = {}) {
    rootEl = container;
    if (opts && opts.mode && ['feed', 'sleep', 'diaper', 'health', 'more'].includes(opts.mode)) {
      local.mode = opts.mode;
    }
    render();
  },
  unmount() {
    rootEl = null;
  },
  onDataChange() {
    render();
  },
  onTick(nowMs) {
    updateLiveTimersUI(nowMs);
  }
};