/* ==========================================================================
   BB成長記錄表 — page-timeline.js（分頁二：每日 24 小時時間線＋離線圖片匯出）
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
      ['時間', '睡眠時段', '食奶・換片・健康・更多'].forEach(function (txt) {
        const sp = document.createElement('span');
        sp.textContent = txt;
        head.appendChild(sp);
      });
      dom.gridContainer.appendChild(head);

      const canvas = document.createElement('div');
      canvas.className = 'tl-canvas';
      const HOUR_PX = 32; // 24 * 32 = 768px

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

      // Left sleep lane
      const sleepLane = document.createElement('div');
      sleepLane.className = 'tl-sleep-lane';
      data.sleepSegments.forEach(function (seg) {
        const topPx = Math.round(seg.startHour * HOUR_PX) + 1;
        const heightPx = Math.max(18, Math.round((seg.endHour - seg.startHour) * HOUR_PX) - 2);
        const block = document.createElement('div');
        block.className = 'tl-sleep-block ' + seg.sleepKind;
        block.style.top = topPx + 'px';
        block.style.height = heightPx + 'px';
        block.title = seg.startLabel + '–' + seg.endLabel + '（' + Core.formatDurationLabel(seg.durationSec) + '）';

        const tag = seg.isCrossFromPrev ? '跨夜續瞓' : (seg.isCrossToNext ? '入夜拆段' : (seg.sleepKind === 'night' ? '夜睡' : '小睡'));
        const l1 = document.createElement('span');
        l1.textContent = tag;
        block.appendChild(l1);

        if (heightPx >= 34) {
          const l2 = document.createElement('span');
          l2.textContent = seg.startLabel + '–' + seg.endLabel;
          block.appendChild(l2);
        }
        sleepLane.appendChild(block);
      });
      canvas.appendChild(sleepLane);

      // Right event lane with gentle collision-avoidance vertical stacking
      const eventLane = document.createElement('div');
      eventLane.className = 'tl-event-lane';
      let lastBottomPx = -10;

      data.events.forEach(function (ev) {
        const idealTop = Math.round(ev.hourFloat * HOUR_PX) - 12;
        const clampedTop = Math.max(2, Math.min(24 * HOUR_PX - 26, Math.max(idealTop, lastBottomPx + 3)));
        lastBottomPx = clampedTop + 24;

        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'tl-event-pill cat-' + ev.record.category;
        pill.style.top = clampedTop + 'px';
        pill.textContent = ev.timeLabel + '  ' + ev.shortText;
        pill.setAttribute('aria-label', '編輯 ' + ev.timeLabel + ' ' + ev.shortText);
        pill.addEventListener('click', function () {
          ctx.openEditModal(ev.record.id);
        });
        eventLane.appendChild(pill);
      });
      canvas.appendChild(eventLane);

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

    /* --- Offline High-Res 24H Schedule PNG Exporter --- */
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
      const sleepX = 126;
      const sleepW = 164;
      const evX = 308;
      const evW = W - 52 - evX + 12;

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

      // Draw sleep blocks
      data.sleepSegments.forEach(function (seg) {
        const sy = gridTop + Math.round(seg.startHour * HOUR_PX) + 2;
        const sh = Math.max(24, Math.round((seg.endHour - seg.startHour) * HOUR_PX) - 4);
        g.fillStyle = seg.sleepKind === 'night' ? '#4a5d9e' : '#7a94d6';
        g.fillRect(sleepX, sy, sleepW, sh);
        g.fillStyle = '#ffffff';
        g.font = 'bold 16px -apple-system, "PingFang HK", sans-serif';
        const lbl = seg.isCrossFromPrev ? '跨夜續瞓' : (seg.isCrossToNext ? '入夜拆段' : (seg.sleepKind === 'night' ? '夜睡' : '小睡'));
        g.fillText(lbl + ' ' + seg.startLabel + '-' + seg.endLabel, sleepX + 8, sy + Math.min(sh / 2 + 6, 22));
      });

      // Draw event cards
      const colorMap = {
        feed: { bg: '#fde8d8', stroke: '#c9622e' },
        diaper: { bg: '#e1f3f0', stroke: '#248277' },
        health: { bg: '#fceaf0', stroke: '#b34b6b' },
        more: { bg: '#f2eaf9', stroke: '#7d569e' }
      };
      let lastBottom = gridTop - 10;
      data.events.forEach(function (ev) {
        const idealY = gridTop + Math.round(ev.hourFloat * HOUR_PX) - 16;
        const y = Math.max(gridTop + 2, Math.min(gridTop + GRID_H - 34, Math.max(idealY, lastBottom + 4)));
        lastBottom = y + 32;
        const pal = colorMap[ev.record.category] || colorMap.feed;
        g.fillStyle = pal.bg;
        g.fillRect(evX, y, evW, 32);
        g.fillStyle = pal.stroke;
        g.fillRect(evX, y, 6, 32);
        g.fillStyle = '#2a1f1a';
        g.font = 'bold 18px -apple-system, "PingFang HK", sans-serif';
        const line = (ev.timeLabel + '  ' + ev.shortText + (ev.record.note ? ' · ' + ev.record.note : '')).slice(0, 38);
        g.fillText(line, evX + 14, y + 22);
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
