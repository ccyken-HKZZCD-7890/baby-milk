/* ==========================================================================
   BB成長記錄表 v1.0 — modules/mod-timeline.js（分頁 2：24H 統一時間線）
   單一全闊統一欄（每小時 44px 真實比例）：無重疊佔 100%，重疊自動左右並排；
   跨午夜自動拆段且食奶 ml 只計完成日；內置 100% 離線 Canvas PNG 匯出
   ========================================================================== */

let ctx = null;
let rootEl = null;
let selectedDateKey = '';
let pngPreviewUrl = '';

const HOUR_PX = 44;

function el(tag, attrs, children) {
  return ctx.utils.el(tag, attrs, children);
}

function clear(node) {
  ctx.utils.clearEl(node);
}

function generateTimelinePng(tlData, dateKey) {
  const hourH = 42;
  const headerH = 92;
  const leftMargin = 62;
  const rightMargin = 20;
  const width = 760;
  const laneW = width - leftMargin - rightMargin;
  const height = headerH + 24 * hourH + 34;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');

  // Warm paper background
  c.fillStyle = '#fff9f4';
  c.fillRect(0, 0, width, height);

  // Header
  c.fillStyle = '#2a1f1a';
  c.font = 'bold 22px -apple-system, BlinkMacSystemFont, "PingFang HK", sans-serif';
  c.fillText('🍼 BB成長記錄表 — 24H 時間線 (' + ctx.utils.formatDateChineseWithWeekday(dateKey) + ')', 20, 36);

  const s = tlData.summary;
  const sleepH = Math.round((s.totalSleepSec / 3600) * 10) / 10;
  c.fillStyle = '#69554a';
  c.font = 'bold 14px -apple-system, BlinkMacSystemFont, "PingFang HK", sans-serif';
  c.fillText(
    '全日總計：奶 ' + s.totalMilkMl + 'ml (' + s.feedCount + '次) ｜ 瞓 ' + sleepH + ' 小時 ｜ 換片 ' + s.wetCount + '尿 ' + s.dirtyCount + '屎',
    20,
    64
  );

  // Hour grid lines
  for (let h = 0; h <= 24; h += 1) {
    const y = headerH + h * hourH;
    c.strokeStyle = h % 3 === 0 ? '#d8c3b2' : '#efe3d8';
    c.lineWidth = h % 3 === 0 ? 1.5 : 1;
    c.beginPath();
    c.moveTo(leftMargin, y);
    c.lineTo(width - rightMargin, y);
    c.stroke();

    if (h < 24) {
      c.fillStyle = '#69554a';
      c.font = 'bold 12px ui-monospace, Menlo, monospace';
      c.textAlign = 'right';
      c.fillText(ctx.utils.pad2(h) + ':00', leftMargin - 8, y + 4);
      c.textAlign = 'left';
    }
  }

  // Left lane border
  c.strokeStyle = '#c8ad98';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(leftMargin, headerH);
  c.lineTo(leftMargin, headerH + 24 * hourH);
  c.stroke();

  const colors = {
    sleep_night: { bg: '#4a5d9e', border: '#24305c', text: '#ffffff' },
    sleep_nap: { bg: '#6780c7', border: '#32427a', text: '#ffffff' },
    feed: { bg: '#fde8d8', border: '#c9622e', text: '#2a1f1a' },
    diaper: { bg: '#e1f3f0', border: '#248277', text: '#2a1f1a' },
    health: { bg: '#fceaf0', border: '#b34b6b', text: '#2a1f1a' },
    more: { bg: '#f2eaf9', border: '#7d569e', text: '#2a1f1a' }
  };

  const laidOut = ctx.utils.layoutTimelineEvents(tlData.events, hourH);
  for (let i = 0; i < laidOut.length; i += 1) {
    const item = laidOut[i];
    const ev = item.ev;
    const colW = laneW / item.colCount;
    const x = leftMargin + 4 + item.colIndex * colW;
    const w = Math.max(40, colW - 8);
    const y = headerH + item.topPx;
    const h = item.heightPx;

    const pal = ev.isSleep
      ? (ev.sleepKind === 'night' ? colors.sleep_night : colors.sleep_nap)
      : (colors[ev.record.category] || colors.more);

    c.fillStyle = pal.bg;
    c.fillRect(x, y, w, h);
    c.fillStyle = pal.border;
    c.fillRect(x, y, 5, h);

    c.save();
    c.beginPath();
    c.rect(x + 8, y + 2, w - 12, h - 4);
    c.clip();
    c.fillStyle = pal.text;
    c.font = 'bold 12px -apple-system, BlinkMacSystemFont, "PingFang HK", sans-serif';
    c.fillText(ev.timeLabel + '  ' + ev.shortText, x + 10, y + 16);
    c.restore();
  }

  return canvas.toDataURL('image/png');
}

function render() {
  if (!rootEl || !ctx) return;
  clear(rootEl);

  const { records } = ctx.getState();
  const todayKey = ctx.utils.toLocalDateKey(Date.now());
  if (!ctx.utils.parseLocalDateKey(selectedDateKey)) selectedDateKey = todayKey;

  const tl = ctx.utils.getTimelineDataForDate(records, selectedDateKey);
  const s = tl.summary;
  const totalSleepH = Math.round((s.totalSleepSec / 3600) * 10) / 10;
  const nightH = Math.round((s.nightSleepSec / 3600) * 10) / 10;
  const dayH = Math.round((s.daySleepSec / 3600) * 10) / 10;

  const panel = el('section', { class: 'tab-panel' });

  // Unified Date Picker (displays 2026年12月2日 (三) identically on phone & desktop)
  const datePicker = ctx.utils.createUnifiedDateInput({
    id: 'input-tl-date',
    value: selectedDateKey,
    ariaLabel: '選擇 24 小時時間線日期',
    onChange: (nextVal) => {
      if (ctx.utils.parseLocalDateKey(nextVal)) {
        selectedDateKey = nextVal;
        ctx.setSelectedDateKey(selectedDateKey);
        pngPreviewUrl = '';
        render();
      }
    }
  });

  // Date nav
  panel.appendChild(el('div', { class: 'date-nav-card' }, [
    el('button', {
      type: 'button',
      class: 'btn-mini',
      'aria-label': '前一日',
      text: '◀',
      onClick: () => {
        selectedDateKey = ctx.utils.shiftDateKey(selectedDateKey, -1);
        ctx.setSelectedDateKey(selectedDateKey);
        pngPreviewUrl = '';
        render();
      }
    }),
    el('div', { class: 'date-picker-wrap' }, [
      el('label', { for: 'input-tl-date', class: 'sr-only', text: '選擇 24 小時時間線日期' }),
      datePicker
    ]),
    el('button', {
      type: 'button',
      class: 'btn-mini btn-accent',
      text: '今日',
      onClick: () => {
        selectedDateKey = todayKey;
        ctx.setSelectedDateKey(selectedDateKey);
        pngPreviewUrl = '';
        render();
      }
    }),
    el('button', {
      type: 'button',
      class: 'btn-mini',
      'aria-label': '後一日',
      text: '▶',
      onClick: () => {
        selectedDateKey = ctx.utils.shiftDateKey(selectedDateKey, 1);
        ctx.setSelectedDateKey(selectedDateKey);
        pngPreviewUrl = '';
        render();
      }
    })
  ]));

  // Summary card + PNG Export
  const line2Parts = ['換片 ' + s.wetCount + '尿 ' + s.dirtyCount + '屎'];
  if (s.latestTempC != null) line2Parts.push('體溫 ' + s.latestTempC + '°C');
  if (s.latestWeightKg != null) line2Parts.push('體重 ' + s.latestWeightKg + 'kg');

  panel.appendChild(el('div', { class: 'tl-summary-card' }, [
    el('div', { class: 'tl-summary-text' }, [
      el('strong', { text: '全日總計：奶 ' + s.totalMilkMl + 'ml (' + s.feedCount + '次) · 瞓 ' + totalSleepH + 'h (夜' + nightH + '/日' + dayH + ')' }),
      el('span', { text: line2Parts.join(' · ') })
    ]),
    el('button', {
      type: 'button',
      class: 'btn-mini btn-solid-accent',
      text: '🖼️ 匯出圖片',
      onClick: () => {
        pngPreviewUrl = generateTimelinePng(tl, selectedDateKey);
        render();
        ctx.toast('🖼️ 已離線生成當日 24H 時間表圖片');
      }
    })
  ]));

  // PNG preview wrap (if generated)
  if (pngPreviewUrl) {
    panel.appendChild(el('div', { class: 'png-preview-wrap' }, [
      el('div', { class: 'png-actions' }, [
        el('strong', { text: '當日 24H 時間表圖片（離線生成）' }),
        el('button', {
          type: 'button',
          class: 'btn-mini',
          text: '✕ 關閉',
          onClick: () => { pngPreviewUrl = ''; render(); }
        })
      ]),
      el('img', { src: pngPreviewUrl, alt: selectedDateKey + ' 24小時育兒時間表圖片' }),
      el('div', { class: 'png-actions' }, [
        el('a', {
          class: 'btn-secondary',
          href: pngPreviewUrl,
          download: 'bb-timeline-' + selectedDateKey + '.png',
          text: '⬇ 下載圖片'
        }),
        el('span', { class: 'helper-text', text: 'iPhone 可直接長按圖片儲存或傳去 WhatsApp' })
      ])
    ]));
  }

  // Legend
  panel.appendChild(el('div', { class: 'tl-legend', 'aria-label': '時間線圖例' }, [
    ['dot-sleep', '瞓覺色帶'],
    ['dot-milk', '食奶'],
    ['dot-diaper', '換片'],
    ['dot-health', '體溫/生長'],
    ['dot-more', '更多']
  ].map(([dotCls, lbl]) => el('span', { class: 'legend-item' }, [
    el('span', { class: 'legend-dot ' + dotCls, 'aria-hidden': 'true' }),
    lbl
  ]))));

  // Single Unified 24H Canvas
  const gridCard = el('div', { class: 'tl-grid-card' }, [
    el('div', { class: 'tl-col-head' }, [
      el('span', { text: '時間' }),
      el('span', { text: '全日活動（點擊任何方塊可直接編輯・無重疊佔全闊）' })
    ])
  ]);

  const canvas = el('div', { class: 'tl-canvas' });

  for (let h = 0; h < 24; h += 1) {
    const top = h * HOUR_PX;
    canvas.appendChild(el('div', {
      class: 'tl-hour-row' + (h % 3 === 0 ? ' major' : ''),
      style: 'top:' + top + 'px;'
    }));
    canvas.appendChild(el('span', {
      class: 'tl-hour-label',
      style: 'top:' + top + 'px;',
      text: ctx.utils.pad2(h) + ':00'
    }));
  }

  // Now line if viewing today
  if (selectedDateKey === todayKey) {
    const now = new Date();
    const nowTop = Math.round((now.getHours() + now.getMinutes() / 60) * HOUR_PX);
    canvas.appendChild(el('div', { class: 'tl-now-line', style: 'top:' + nowTop + 'px;', 'aria-hidden': 'true' }));
  }

  const lane = el('div', { class: 'tl-unified-lane' });
  const laidOut = ctx.utils.layoutTimelineEvents(tl.events, HOUR_PX);

  for (let i = 0; i < laidOut.length; i += 1) {
    const item = laidOut[i];
    const ev = item.ev;
    const pctW = 100 / item.colCount;
    const pctLeft = item.colIndex * pctW;

    let cls = 'tl-event-pill';
    if (ev.hasDuration) cls += ' has-duration';
    if (ev.isSleep) cls += ' cat-sleep' + (ev.sleepKind === 'night' ? ' sleep-night' : '');
    else if (ev.record.category !== 'feed') cls += ' cat-' + ev.record.category;

    const pill = el('button', {
      type: 'button',
      class: cls,
      style: 'top:' + item.topPx + 'px;height:' + item.heightPx + 'px;left:calc(' + pctLeft.toFixed(2) + '% + 2px);width:calc(' + pctW.toFixed(2) + '% - 4px);',
      'aria-label': '編輯 ' + ev.timeLabel + ' ' + ev.shortText,
      onClick: () => ctx.openEditModal({ record: ev.record })
    }, [
      el('span', { class: 'tl-ev-title', text: ev.timeLabel + ' · ' + ev.shortText }),
      item.heightPx >= 38 && ev.record.note ? el('span', { class: 'tl-ev-sub', text: ev.record.note }) : null
    ]);
    lane.appendChild(pill);
  }

  canvas.appendChild(lane);
  gridCard.appendChild(canvas);
  panel.appendChild(gridCard);

  rootEl.appendChild(panel);
}

export default {
  init(sharedCtx) {
    ctx = sharedCtx;
    selectedDateKey = ctx.getState().selectedDateKey || ctx.utils.toLocalDateKey(Date.now());
  },
  mount(container) {
    rootEl = container;
    selectedDateKey = ctx.getState().selectedDateKey || selectedDateKey || ctx.utils.toLocalDateKey(Date.now());
    render();
  },
  unmount() {
    rootEl = null;
  },
  onDataChange() {
    render();
  }
};