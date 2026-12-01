/* ==========================================================================
   BB成長記錄表 — page-charts.js（分頁四：純離線本機 SVG 統計圖表）
   ========================================================================== */
(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function createChartsPage(ctx) {
    const Core = ctx.Core;

    let selectedDays = 7;
    let selectedGrowthMetric = 'weightKg';

    const dom = {
      rangeBtns: Array.from(document.querySelectorAll('.chart-range-pill')),
      milkAvg: document.getElementById('chart-milk-avg'),
      milkBox: document.getElementById('chart-milk-svg'),
      sleepAvg: document.getElementById('chart-sleep-avg'),
      sleepBox: document.getElementById('chart-sleep-svg'),
      tempLatest: document.getElementById('chart-temp-latest'),
      tempBox: document.getElementById('chart-temp-svg'),
      growthBtns: Array.from(document.querySelectorAll('.growth-metric-btn')),
      growthLatest: document.getElementById('chart-growth-latest'),
      growthBox: document.getElementById('chart-growth-svg'),
      diaperSummary: document.getElementById('chart-diaper-summary')
    };

    function clearEl(el) {
      while (el.firstChild) el.removeChild(el.firstChild);
    }

    function svgEl(tag, attrs, textContent) {
      const el = document.createElementNS(SVG_NS, tag);
      if (attrs) {
        Object.keys(attrs).forEach(function (k) {
          el.setAttribute(k, String(attrs[k]));
        });
      }
      if (textContent != null) el.textContent = String(textContent);
      return el;
    }

    function renderEmptyNote(container, msg) {
      clearEl(container);
      const p = document.createElement('p');
      p.className = 'helper-text';
      p.textContent = msg;
      container.appendChild(p);
    }

    function renderMilkChart(series) {
      dom.milkAvg.textContent = selectedDays + '日平均：' + series.avgMilkMl + ' ml / 日';
      const data = series.milkByDay;
      const maxVal = Math.max(400, Math.ceil(Math.max.apply(null, data.map(function (d) { return d.value; }).concat([100])) / 200) * 200);

      const W = 440, H = 185, padL = 40, padR = 10, padT = 18, padB = 26;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '每日總奶量柱狀圖' });

      // Grid lines
      [0, 0.5, 1].forEach(function (f) {
        const y = padT + plotH * (1 - f);
        svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: 'var(--border)', 'stroke-width': 1 }));
        svg.appendChild(svgEl('text', { x: padL - 5, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--text-muted)' }, Math.round(maxVal * f)));
      });

      // Average dashed line
      if (series.avgMilkMl > 0) {
        const avgY = padT + plotH * (1 - series.avgMilkMl / maxVal);
        svg.appendChild(svgEl('line', {
          x1: padL, y1: avgY, x2: W - padR, y2: avgY,
          stroke: 'var(--milk)', 'stroke-width': 1.5, 'stroke-dasharray': '4 3', opacity: 0.85
        }));
      }

      const slotW = plotW / data.length;
      const barW = Math.max(5, Math.min(26, slotW * 0.62));
      const labelStep = data.length <= 7 ? 1 : (data.length <= 14 ? 2 : 5);

      data.forEach(function (d, idx) {
        const cx = padL + slotW * idx + slotW / 2;
        const bh = (d.value / maxVal) * plotH;
        const y = padT + plotH - bh;
        if (bh > 0) {
          svg.appendChild(svgEl('rect', {
            x: cx - barW / 2, y: y, width: barW, height: bh, rx: 4,
            fill: idx === data.length - 1 ? 'var(--milk)' : '#e5986e'
          }));
          if (data.length <= 7) {
            svg.appendChild(svgEl('text', { x: cx, y: Math.max(11, y - 4), 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 'bold', fill: 'var(--text)' }, d.value));
          }
        }
        if (idx % labelStep === 0 || idx === data.length - 1) {
          svg.appendChild(svgEl('text', { x: cx, y: H - 6, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--text-muted)' }, d.label));
        }
      });

      clearEl(dom.milkBox);
      dom.milkBox.appendChild(svg);
    }

    function renderSleepChart(series) {
      dom.sleepAvg.textContent = selectedDays + '日平均：' + series.avgSleepHrs + ' 小時 / 日';
      const data = series.sleepByDay;
      const maxH = Math.max(12, Math.ceil(Math.max.apply(null, data.map(function (d) { return d.totalH; }).concat([10])) / 6) * 6);

      const W = 440, H = 185, padL = 36, padR = 10, padT = 18, padB = 26;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '每日總睡眠時數柱狀圖' });

      [0, 0.5, 1].forEach(function (f) {
        const y = padT + plotH * (1 - f);
        svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: 'var(--border)', 'stroke-width': 1 }));
        svg.appendChild(svgEl('text', { x: padL - 5, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--text-muted)' }, Math.round(maxH * f) + 'h'));
      });

      const slotW = plotW / data.length;
      const barW = Math.max(5, Math.min(26, slotW * 0.62));
      const labelStep = data.length <= 7 ? 1 : (data.length <= 14 ? 2 : 5);

      data.forEach(function (d, idx) {
        const cx = padL + slotW * idx + slotW / 2;
        const nightPx = (d.nightH / maxH) * plotH;
        const dayPx = (d.dayH / maxH) * plotH;
        const totalPx = nightPx + dayPx;
        if (totalPx > 0) {
          if (dayPx > 0) {
            svg.appendChild(svgEl('rect', {
              x: cx - barW / 2, y: padT + plotH - totalPx, width: barW, height: totalPx, rx: 4,
              fill: 'var(--sleep-day)'
            }));
          }
          if (nightPx > 0) {
            svg.appendChild(svgEl('rect', {
              x: cx - barW / 2, y: padT + plotH - nightPx, width: barW, height: nightPx, rx: 3,
              fill: 'var(--sleep)'
            }));
          }
          if (data.length <= 7) {
            svg.appendChild(svgEl('text', { x: cx, y: Math.max(11, padT + plotH - totalPx - 4), 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 'bold', fill: 'var(--sleep)' }, d.totalH.toFixed(1)));
          }
        }
        if (idx % labelStep === 0 || idx === data.length - 1) {
          svg.appendChild(svgEl('text', { x: cx, y: H - 6, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--text-muted)' }, d.label));
        }
      });

      clearEl(dom.sleepBox);
      dom.sleepBox.appendChild(svg);
    }

    function renderLineChart(container, points, opts) {
      if (!points || points.length === 0) {
        renderEmptyNote(container, opts.emptyMsg);
        return;
      }
      const W = 440, H = 165, padL = 42, padR = 16, padT = 18, padB = 26;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const vals = points.map(function (p) { return p.value; });
      const minV = opts.fixedMin != null ? opts.fixedMin : Math.floor((Math.min.apply(null, vals) - opts.padVal) * 10) / 10;
      const maxV = opts.fixedMax != null ? opts.fixedMax : Math.ceil((Math.max.apply(null, vals) + opts.padVal) * 10) / 10;
      const span = Math.max(0.5, maxV - minV);

      const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.ariaLabel });

      [0, 0.5, 1].forEach(function (f) {
        const y = padT + plotH * (1 - f);
        const v = minV + span * f;
        svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: 'var(--border)', 'stroke-width': 1 }));
        svg.appendChild(svgEl('text', { x: padL - 5, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: 'var(--text-muted)' }, v.toFixed(1)));
      });

      if (opts.threshold != null && opts.threshold >= minV && opts.threshold <= maxV) {
        const ty = padT + plotH * (1 - (opts.threshold - minV) / span);
        svg.appendChild(svgEl('line', {
          x1: padL, y1: ty, x2: W - padR, y2: ty,
          stroke: 'var(--danger)', 'stroke-width': 1.5, 'stroke-dasharray': '5 3'
        }));
      }

      const coords = points.map(function (p, i) {
        const x = points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
        const y = padT + plotH * (1 - (p.value - minV) / span);
        return { x: x, y: y, label: p.label, value: p.value };
      });

      if (coords.length > 1) {
        const pathD = coords.map(function (c, i) { return (i === 0 ? 'M' : 'L') + c.x.toFixed(1) + ',' + c.y.toFixed(1); }).join(' ');
        svg.appendChild(svgEl('path', { d: pathD, fill: 'none', stroke: opts.color, 'stroke-width': 2.5 }));
      }

      coords.forEach(function (c, idx) {
        svg.appendChild(svgEl('circle', { cx: c.x, cy: c.y, r: 4.5, fill: 'var(--surface)', stroke: opts.color, 'stroke-width': 2.5 }));
        if (coords.length <= 8 || idx === 0 || idx === coords.length - 1) {
          svg.appendChild(svgEl('text', { x: c.x, y: Math.max(11, c.y - 8), 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 'bold', fill: 'var(--text)' }, c.value));
          svg.appendChild(svgEl('text', { x: c.x, y: H - 6, 'text-anchor': 'middle', 'font-size': 10, fill: 'var(--text-muted)' }, c.label));
        }
      });

      clearEl(container);
      container.appendChild(svg);
    }

    function render() {
      dom.rangeBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.days) === selectedDays));
      });
      dom.growthBtns.forEach(function (btn) {
        btn.setAttribute('aria-pressed', String(btn.dataset.metric === selectedGrowthMetric));
      });

      const series = Core.computeChartSeries(ctx.getRecords(), selectedDays, Date.now());
      renderMilkChart(series);
      renderSleepChart(series);

      // Temp
      if (series.tempPoints.length > 0) {
        const latestT = series.tempPoints[series.tempPoints.length - 1];
        dom.tempLatest.textContent = '最新：' + latestT.value + '°C' + (latestT.value >= 37.5 ? ' (偏高)' : ' (正常)');
      } else {
        dom.tempLatest.textContent = '期內未有記錄';
      }
      renderLineChart(dom.tempBox, series.tempPoints, {
        fixedMin: 35.5, fixedMax: 39.0, threshold: 37.5, color: 'var(--health)',
        ariaLabel: '體溫走勢折線圖', emptyMsg: '最近 ' + selectedDays + ' 日未有體溫記錄。'
      });

      // Growth
      const metricUnits = { weightKg: 'kg', heightCm: 'cm', headCm: 'cm' };
      const gPts = series.growth[selectedGrowthMetric] || [];
      if (gPts.length > 0) {
        const lastG = gPts[gPts.length - 1];
        const diff = gPts.length >= 2 ? (lastG.value - gPts[0].value) : 0;
        const diffStr = gPts.length >= 2 ? ' (' + (diff >= 0 ? '+' : '') + diff.toFixed(2) + ')' : '';
        dom.growthLatest.textContent = '最新：' + lastG.value + ' ' + metricUnits[selectedGrowthMetric] + diffStr;
      } else {
        dom.growthLatest.textContent = '未有記錄';
      }
      renderLineChart(dom.growthBox, gPts, {
        padVal: 0.5, color: 'var(--diaper)',
        ariaLabel: '生長趨勢折線圖', emptyMsg: '尚未有此項生長量度記錄，可於「體溫生長」分頁加入。'
      });

      // Diaper summary
      const ds = series.diaperStats;
      if (ds.daysWithData === 0) {
        dom.diaperSummary.textContent = '最近 ' + selectedDays + ' 日未有換片記錄。';
      } else {
        const wetTag = ds.avgWet >= 6 ? '（達標 ≥6 片）' : '（參考目標每日 ≥6 片）';
        dom.diaperSummary.textContent =
          '有記錄日均濕片：' + ds.avgWet + ' 片 ' + wetTag + ' · 日均大便：' + ds.avgDirty + ' 次';
      }
    }

    dom.rangeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedDays = Number(btn.dataset.days) || 7;
        render();
      });
    });

    dom.growthBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        selectedGrowthMetric = btn.dataset.metric || 'weightKg';
        render();
      });
    });

    return { render: render };
  }

  global.BabyPageCharts = { createChartsPage: createChartsPage };
})(typeof window !== 'undefined' ? window : globalThis);
