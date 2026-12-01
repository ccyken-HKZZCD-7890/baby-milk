/* ==========================================================================
   BB成長記錄表 — page-timeline.js（分頁二：每日 24 小時時間線＋離線圖片匯出）
   v5 升級：單一全闊統一時間欄——無重疊活動（包括瞓覺、食奶、換片等）一律佔滿 100% 闊度，
           只有真係同時段重疊嘅活動先會自動縮細左右並排（類似 iPhone 原生日曆）。
   ========================================================================== */
(function (global) {
  'use strict';

  function createTimelinePage(ctx) {
    const Core = ctx.Core;

    const dom = {
      btnPrev: document.getElementById('btn-tl-prev'),
      inputDate: document.getElementById('input-tl-date'),
      btnToday: document.getElementById('btn-tl-today'),
      btnNext: document.getElementById('btn-tl-next'),
      summaryLine1: document.getElementById('tl-summary-line1'),
      summaryLine2: document.getElementById('tl-summary-line2'),
      btnExportPng: document.getElementById('btn-tl-export-png'),
      pngPreview: document.getElementById('tl-png-preview'),
      pngImg: document.getElementById('tl-png-img'),
      btnDownloadPng: document.getElementById('btn-tl-download-png'),
      btnClosePng: document.getElementById('btn-tl-close-png'),
      gridContainer: document.getElementById('tl-grid-container')
    };

    function clearEl(el) {
      while (el.firstChild) el.removeChild(el.firstChild);
    }

    dom.btnPrev.addEventListener('click', function () {
      const next = Core.shiftDateKey(ctx.getSelectedDateKey(), -1);
      if (next) {
        ctx.setSelectedDateKey(next);
        dom.pngPreview.hidden = true;
        render();
      }
    });

    dom.btnNext.addEventListener('click', function () {
      const next = Core.shiftDateKey(ctx.getSelectedDateKey(), 1);
      if (next) {
        ctx.setSelectedDateKey(next);
        dom.pngPreview.hidden = true;
        render();
      }
    });

    dom.btnToday.addEventListener('click', function () {
      ctx.setSelectedDateKey(Core.toLocalDateKey(Date.now()));
      dom.pngPreview.hidden = true;
      render();
    });

    dom.inputDate.addEventListener('change', function () {
      if (Core.parseLocalDateKey(dom.inputDate.value)) {
        ctx.setSelectedDateKey(dom.inputDate.value);
        dom.pngPreview.hidden = true;
        render();
      }
    });

    dom.btnClosePng.addEventListener('click', function () {
      dom.pngPreview.hidden = true;
    });

    dom.btnExportPng.addEventListener('click', function () {
      const dk = ctx.getSelectedDateKey();
      const dataUrl = renderTimelinePngDataUrl(dk);
      dom.pngImg.src = dataUrl;
      dom.btnDownloadPng.href = dataUrl;
      dom.btnDownloadPng.download = 'bb-24h-' + dk + '.png';
      dom.pngPreview.hidden = false;
      ctx.showToast('已離線生成 ' + dk + ' 24H 時間表圖片');
    });

    function render() {
      const dateKey = ctx.getSelectedDateKey();
      dom.inputDate.value = dateKey;

      const data = Core.getTimelineDataForDate(ctx.getRecords(), dateKey);
      const s = data.summary;
      const sleepHrs = (s.totalSleepSec / 3600).toFixed(1);

      dom.summaryLine1.textContent =
        '全日總計：奶 ' + s.totalMilkMl + 'ml (' + s.feedCount + '次) · 瞓 ' + sleepHrs + 'h';

      const line2Parts = ['換片 ' + s.wetCount + '尿 ' + s.dirtyCount + '屎'];
      if (s.latestTempC != null) line2Parts.push('體溫 ' + s.latestTempC + '°C');
      if (s.latestWeightKg != null) line2Parts.push('體重 ' + s.latestWeightKg + 'kg');
      dom.summaryLine2.textContent = line2Parts.join(' · ');

      clearEl(dom.gridContainer);

      const head = document.createElement('div');
      head.className = 'tl-col-head';
      ['時間', '全日作息（同時段活動自動並排）'].forEach(function (txt) {
        const sp = document.createElement('span');
        sp.textContent = txt;
        head.appendChild(sp);
      });
      dom.gridContainer.appendChild(head);

      const canvas = document.createElement('div');
      canvas.className = 'tl-canvas';
      const HOUR_PX = 44; // 24 * 44 = 1056px — 1h = 44px exact proportion

      // Hour grid lines & labels
      for (let hr = 0; hr <= 24; hr += 1) {
        const topPx = hr * HOUR_PX;
        const row = document.createElement('div');
        row.className = 'tl-hour-row' + (hr % 2 === 0 ? ' major' : '');
        row.style.top = topPx + 'px';
        canvas.appendChild(row);

        if (hr % 2 === 0) {
          const lbl = document.createElement('span');
          lbl.className = 'tl-hour-label';
          lbl.style.top = topPx + 'px';
          lbl.textContent = Core.pad2(hr) + ':00';
          canvas.appendChild(lbl);
        }
      }

      // Single unified full-width lane: every event (including sleep) spans 100% unless overlapping
      const unifiedLane = document.createElement('div');
      unifiedLane.className = 'tl-unified-lane';
      const laidOut = Core.layoutTimelineEvents(data.events, HOUR_PX);

      laidOut.forEach(function (item) {
        const ev = item.ev;
        const pill = document.createElement('button');
        pill.type = 'button';

        let cls = 'tl-event-pill cat-' + ev.record.category;
        if (ev.hasDuration) cls += ' has-duration';
        if (ev.isSleep) cls += ' sleep-' + (ev.sleepKind || 'nap');
        pill.className = cls;

        pill.style.top = item.topPx + 'px';
        pill.style.height = item.heightPx + 'px';

        // 100% width when solo; auto side-by-side columns ONLY when overlapping
        const colW = 100 / item.colCount;
        const leftPct = item.colIndex * colW;
        pill.style.left = 'calc(' + leftPct.toFixed(2) + '% + 4px)';
        pill.style.width = 'calc(' + colW.toFixed(2) + '% - 6px)';

        const titleEl = document.createElement('span');
        titleEl.className = 'tl-ev-title';
        titleEl.textContent = ev.timeLabel + '  ' + ev.shortText;
        pill.appendChild(titleEl);

        if (item.heightPx >= 38 && ev.record.note) {
          const subEl = document.createElement('span');
          subEl.className = 'tl-ev-sub';
          subEl.textContent = ev.record.note;
          pill.appendChild(subEl);
        }

        pill.setAttribute('aria-label', '編輯 ' + ev.timeLabel + ' ' + ev.shortText);
        pill.addEventListener('click', function () {
          ctx.openEditModal(ev.record.id);
        });
        unifiedLane.appendChild(pill);
      });
      canvas.appendChild(unifiedLane);

      // Live red "now" indicator when viewing today
      const now = new Date();
      if (Core.toLocalDateKey(now) === dateKey) {
        const nowHour = now.getHours() + now.getMinutes() / 60;
        const nowLine = document.createElement('div');
        nowLine.className = 'tl-now-line';
        nowLine.style.top = Math.round(nowHour * HOUR_PX) + 'px';
        canvas.appendChild(nowLine);
      }

      dom.gridContainer.appendChild(canvas);
    }

    /* --- Offline High-Res 24H Schedule PNG Exporter (Unified Full-Width Lane) --- */
    function renderTimelinePngDataUrl(dateKey) {
      const data = Core.getTimelineDataForDate(ctx.getRecords(), dateKey);
      const s = data.summary;
      const W = 900;
      const HEADER_H = 195;
      const HOUR_PX = 44;
      const GRID_H = 24 * HOUR_PX;
      const FOOTER_H = 65;
      const H = HEADER_H + GRID_H + FOOTER_H;

      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      const g = c.getContext('2d');

      g.fillStyle = '#fff7f0';
      g.fillRect(0, 0, W, H);

      g.fillStyle = '#c9622e';
      g.fillRect(0, 0, W, 112);

      g.fillStyle = '#ffffff';
      g.font = 'bold 34px -apple-system, "PingFang HK", sans-serif';
      g.fillText('🍼 BB 每日 24 小時作息時間表', 34, 54);

      g.font = '22px -apple-system, "PingFang HK", sans-serif';
      g.fillText('日期：' + dateKey + '  ·  離線生成於 ' + Core.formatTimeHM(Date.now()), 34, 92);

      g.fillStyle = '#2a1f1a';
      g.font = 'bold 23px -apple-system, "PingFang HK", sans-serif';
      g.fillText(
        '總計：奶 ' + s.totalMilkMl + 'ml (' + s.feedCount + '次) ｜ 瞓 ' + (s.totalSleepSec / 3600).toFixed(1) + 'h ｜ 換片 ' + s.wetCount + '尿 ' + s.dirtyCount + '屎',
        34,
        156
      );

      const gridTop = HEADER_H;
      g.fillStyle = '#ffffff';
      g.fillRect(26, gridTop - 14, W - 52, GRID_H + 28);
      g.strokeStyle = '#e7d5c6';
      g.lineWidth = 2;
      g.strokeRect(26, gridTop - 14, W - 52, GRID_H + 28);

      const axisX = 112;
      const laneX = 124;
      const laneW = W - 38 - laneX;

      for (let hr = 0; hr <= 24; hr += 1) {
        const y = gridTop + hr * HOUR_PX;
        g.strokeStyle = hr % 2 === 0 ? '#e7d5c6' : '#f5ece4';
        g.lineWidth = hr % 2 === 0 ? 2 : 1;
        g.beginPath();
        g.moveTo(axisX, y);
        g.lineTo(W - 38, y);
        g.stroke();

        if (hr % 2 === 0) {
          g.fillStyle = '#69554a';
          g.font = 'bold 18px ui-monospace, Menlo, monospace';
          g.fillText(Core.pad2(hr) + ':00', 42, y + 6);
        }
      }

      // Vertical divider
      g.strokeStyle = '#c8ad98';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(axisX, gridTop);
      g.lineTo(axisX, gridTop + GRID_H);
      g.stroke();

      const colorMap = {
        feed: { bg: '#fde8d8', stroke: '#c9622e', text: '#2a1f1a' },
        diaper: { bg: '#e1f3f0', stroke: '#248277', text: '#2a1f1a' },
        health: { bg: '#fceaf0', stroke: '#b34b6b', text: '#2a1f1a' },
        more: { bg: '#f2eaf9', stroke: '#7d569e', text: '#2a1f1a' },
        sleep_night: { bg: '#4a5d9e', stroke: '#32427a', text: '#ffffff' },
        sleep_nap: { bg: '#6780c7', stroke: '#4a5d9e', text: '#ffffff' }
      };

      const laidOut = Core.layoutTimelineEvents(data.events, HOUR_PX);
      laidOut.forEach(function (item) {
        const ev = item.ev;
        const palKey = ev.isSleep ? ('sleep_' + (ev.sleepKind || 'nap')) : ev.record.category;
        const pal = colorMap[palKey] || colorMap.feed;
        const colW = laneW / item.colCount;
        const x = laneX + item.colIndex * colW + 2;
        const w = Math.max(80, colW - 6);
        const y = gridTop + item.topPx;
        const h = item.heightPx;

        g.fillStyle = pal.bg;
        g.fillRect(x, y, w, h);
        g.strokeStyle = pal.stroke;
        g.lineWidth = ev.hasDuration ? 2 : 1;
        g.strokeRect(x, y, w, h);
        if (!ev.isSleep) {
          g.fillStyle = pal.stroke;
          g.fillRect(x, y, 6, h);
        }

        g.fillStyle = pal.text;
        g.font = 'bold 18px -apple-system, "PingFang HK", sans-serif';
        const maxChars = Math.max(12, Math.floor((w - 22) / 14));
        const line = (ev.timeLabel + '  ' + ev.shortText).slice(0, maxChars);
        g.fillText(line, x + 12, y + 21);
      });

      g.fillStyle = '#69554a';
      g.font = '18px -apple-system, "PingFang HK", sans-serif';
      g.fillText('BB成長記錄表 — 本圖片由手機 100% 離線生成', 34, H - 22);

      return c.toDataURL('image/png');
    }

    return {
      render: render,
      renderTimelinePngDataUrl: renderTimelinePngDataUrl
    };
  }

  global.BabyPageTimeline = { createTimelinePage: createTimelinePage };
})(typeof window !== 'undefined' ? window : globalThis);
