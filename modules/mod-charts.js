/* ==========================================================================
   BB成長記錄表 v1.0 — modules/mod-charts.js（分頁 4：純本機離線 SVG 圖表）
   零外部套件，全部以原生 SVG DOM 安全繪製（奶量、夜/日睡眠、體溫、生長、換片）
   ========================================================================== */

let ctx = null;
let rootEl = null;

const local = {
  days: 7,
  growthMetric: 'weightKg'
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs, children) {
  return ctx.utils.el(tag, attrs, children);
}

function clear(node) {
  ctx.utils.clearEl(node);
}

function svgEl(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    Object.keys(attrs).forEach((k) => node.setAttribute(k, String(attrs[k])));
  }
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function buildMilkBarSvg(points) {
  const W = 360;
  const H = 156;
  const padL = 34;
  const padR = 10;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '每日總奶量柱狀圖' });
  const maxVal = Math.max(300, ...points.map((p) => p.value));
  const yMax = Math.ceil(maxVal / 100) * 100;

  // Horizontal reference lines
  [0, 0.5, 1].forEach((ratio) => {
    const y = padT + plotH * (1 - ratio);
    svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: 'var(--border)', 'stroke-dasharray': ratio === 0 ? '' : '3 3' }));
    svg.appendChild(svgEl('text', { x: padL - 5, y: y + 3, 'text-anchor': 'end', 'font-size': 9, fill: 'var(--text-muted)' }, Math.round(yMax * ratio)));
  });

  const step = plotW / Math.max(1, points.length);
  const barW = Math.max(5, Math.min(24, step * 0.65));
  const labelStride = points.length > 14 ? 5 : (points.length > 7 ? 2 : 1);

  points.forEach((p, idx) => {
    const h = yMax > 0 ? Math.max(0, (p.value / yMax) * plotH) : 0;
    const x = padL + idx * step + (step - barW) / 2;
    const y = padT + plotH - h;

    svg.appendChild(svgEl('rect', {
      x: x.toFixed(1),
      y: y.toFixed(1),
      width: barW.toFixed(1),
      height: h.toFixed(1),
      rx: 3,
      fill: 'var(--milk)'
    }));

    if (points.length <= 7 && p.value > 0) {
      svg.appendChild(svgEl('text', {
        x: (x + barW / 2).toFixed(1),
        y: Math.max(11, y - 3).toFixed(1),
        'text-anchor': 'middle',
        'font-size': 8.5,
        'font-weight': 700,
        fill: 'var(--text)'
      }, p.value));
    }

    if (idx % labelStride === 0 || idx === points.length - 1) {
      svg.appendChild(svgEl('text', {
        x: (x + barW / 2).toFixed(1),
        y: H - 8,
        'text-anchor': 'middle',
        'font-size': 8.5,
        fill: 'var(--text-muted)'
      }, p.label));
    }
  });

  return svg;
}

function buildSleepStackedSvg(points) {
  const W = 360;
  const H = 156;
  const padL = 30;
  const padR = 10;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': '每日總睡眠堆疊柱狀圖' });
  const maxVal = Math.max(12, ...points.map((p) => p.totalH));
  const yMax = Math.ceil(maxVal / 4) * 4;

  [0, 0.5, 1].forEach((ratio) => {
    const y = padT + plotH * (1 - ratio);
    svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: 'var(--border)', 'stroke-dasharray': ratio === 0 ? '' : '3 3' }));
    svg.appendChild(svgEl('text', { x: padL - 5, y: y + 3, 'text-anchor': 'end', 'font-size': 9, fill: 'var(--text-muted)' }, Math.round(yMax * ratio) + 'h'));
  });

  const step = plotW / Math.max(1, points.length);
  const barW = Math.max(5, Math.min(24, step * 0.65));
  const labelStride = points.length > 14 ? 5 : (points.length > 7 ? 2 : 1);

  points.forEach((p, idx) => {
    const nightPx = (p.nightH / yMax) * plotH;
    const dayPx = (p.dayH / yMax) * plotH;
    const x = padL + idx * step + (step - barW) / 2;
    const nightY = padT + plotH - nightPx;
    const dayY = nightY - dayPx;

    if (nightPx > 0) {
      svg.appendChild(svgEl('rect', {
        x: x.toFixed(1),
        y: nightY.toFixed(1),
        width: barW.toFixed(1),
        height: nightPx.toFixed(1),
        rx: 2,
        fill: 'var(--sleep)'
      }));
    }
    if (dayPx > 0) {
      svg.appendChild(svgEl('rect', {
        x: x.toFixed(1),
        y: dayY.toFixed(1),
        width: barW.toFixed(1),
        height: dayPx.toFixed(1),
        rx: 2,
        fill: 'var(--sleep-day)'
      }));
    }

    if (points.length <= 7 && p.totalH > 0) {
      svg.appendChild(svgEl('text', {
        x: (x + barW / 2).toFixed(1),
        y: Math.max(11, dayY - 3).toFixed(1),
        'text-anchor': 'middle',
        'font-size': 8.5,
        'font-weight': 700,
        fill: 'var(--text)'
      }, p.totalH));
    }

    if (idx % labelStride === 0 || idx === points.length - 1) {
      svg.appendChild(svgEl('text', {
        x: (x + barW / 2).toFixed(1),
        y: H - 8,
        'text-anchor': 'middle',
        'font-size': 8.5,
        fill: 'var(--text-muted)'
      }, p.label));
    }
  });

  return svg;
}

function buildLineChartSvg(points, opts) {
  const W = 360;
  const H = 148;
  const padL = 38;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.ariaLabel || '趨勢折線圖' });
  if (!points || points.length === 0) {
    svg.appendChild(svgEl('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', 'font-size': 12, fill: 'var(--text-muted)' }, '此範圍尚未有記錄'));
    return svg;
  }

  const vals = points.map((p) => p.value);
  let minY = opts.fixedMin != null ? Math.min(opts.fixedMin, ...vals) : Math.min(...vals);
  let maxY = opts.fixedMax != null ? Math.max(opts.fixedMax, ...vals) : Math.max(...vals);
  if (maxY - minY < 0.5) {
    minY -= 0.5;
    maxY += 0.5;
  } else {
    const padVal = (maxY - minY) * 0.15;
    minY = Math.floor((minY - padVal) * 10) / 10;
    maxY = Math.ceil((maxY + padVal) * 10) / 10;
  }

  const toY = (v) => padT + plotH - ((v - minY) / (maxY - minY)) * plotH;
  const toX = (idx) => (points.length === 1 ? padL + plotW / 2 : padL + (idx / (points.length - 1)) * plotW);

  [minY, (minY + maxY) / 2, maxY].forEach((v) => {
    const y = toY(v);
    svg.appendChild(svgEl('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: 'var(--border)', 'stroke-dasharray': '3 3' }));
    svg.appendChild(svgEl('text', { x: padL - 5, y: y + 3, 'text-anchor': 'end', 'font-size': 8.5, fill: 'var(--text-muted)' }, v.toFixed(1)));
  });

  if (opts.refLineValue != null && opts.refLineValue >= minY && opts.refLineValue <= maxY) {
    const ry = toY(opts.refLineValue);
    svg.appendChild(svgEl('line', {
      x1: padL,
      y1: ry,
      x2: W - padR,
      y2: ry,
      stroke: 'var(--danger)',
      'stroke-width': 1.5,
      'stroke-dasharray': '4 3'
    }));
  }

  const polyPts = points.map((p, idx) => toX(idx).toFixed(1) + ',' + toY(p.value).toFixed(1)).join(' ');
  if (points.length > 1) {
    svg.appendChild(svgEl('polyline', {
      fill: 'none',
      stroke: opts.color || 'var(--diaper)',
      'stroke-width': 2.5,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      points: polyPts
    }));
  }

  const labelStride = points.length > 8 ? 2 : 1;
  points.forEach((p, idx) => {
    const cx = toX(idx);
    const cy = toY(p.value);
    const isFever = opts.refLineValue != null && p.value >= opts.refLineValue;

    svg.appendChild(svgEl('circle', {
      cx: cx.toFixed(1),
      cy: cy.toFixed(1),
      r: 4,
      fill: isFever ? 'var(--danger)' : (opts.color || 'var(--diaper)'),
      stroke: 'var(--surface)',
      'stroke-width': 1.5
    }));

    if (idx % labelStride === 0 || idx === points.length - 1) {
      svg.appendChild(svgEl('text', {
        x: cx.toFixed(1),
        y: Math.max(11, cy - 7).toFixed(1),
        'text-anchor': 'middle',
        'font-size': 8.5,
        'font-weight': 700,
        fill: isFever ? 'var(--danger)' : 'var(--text)'
      }, p.value));
      svg.appendChild(svgEl('text', {
        x: cx.toFixed(1),
        y: H - 8,
        'text-anchor': 'middle',
        'font-size': 8.5,
        fill: 'var(--text-muted)'
      }, p.label));
    }
  });

  return svg;
}

function render() {
  if (!rootEl || !ctx) return;
  clear(rootEl);

  const { records } = ctx.getState();
  const series = ctx.utils.computeChartSeries(records, local.days, Date.now());

  const panel = el('section', { class: 'tab-panel' });

  // Range Switch
  panel.appendChild(el('div', { class: 'chart-range-bar', role: 'group', 'aria-label': '圖表統計天數' }, [
    [7, '最近 7 日'],
    [14, '最近 14 日'],
    [30, '最近 30 日']
  ].map(([d, lbl]) => el('button', {
    type: 'button',
    class: 'chart-range-pill',
    'aria-pressed': String(local.days === d),
    text: lbl,
    onClick: () => { local.days = d; render(); }
  }))));

  const stack = el('div', { class: 'charts-stack' });

  // 1. Daily Milk
  stack.appendChild(el('div', { class: 'chart-card' }, [
    el('div', { class: 'chart-head' }, [
      el('h2', { text: '每日總奶量 (ml)' }),
      el('span', { class: 'chart-badge badge-milk', text: '平均：' + series.avgMilkMl + ' ml/日' })
    ]),
    el('div', { class: 'chart-canvas-box' }, buildMilkBarSvg(series.milkByDay))
  ]));

  // 2. Daily Sleep
  stack.appendChild(el('div', { class: 'chart-card' }, [
    el('div', { class: 'chart-head' }, [
      el('h2', { text: '每日總睡眠 (小時)' }),
      el('span', { class: 'chart-badge badge-sleep', text: '平均：' + series.avgSleepHrs + 'h/日' })
    ]),
    el('div', { class: 'chart-sub-legend' }, [
      el('span', null, [el('span', { class: 'legend-dot dot-sleep', 'aria-hidden': 'true' }), ' 夜睡 (19:00–07:00)']),
      el('span', null, [el('span', { class: 'legend-dot dot-sleep-day', 'aria-hidden': 'true' }), ' 日睡 (07:00–19:00)'])
    ]),
    el('div', { class: 'chart-canvas-box' }, buildSleepStackedSvg(series.sleepByDay))
  ]));

  // 3. Temperature Trend
  const latestTemp = series.tempPoints.length > 0 ? series.tempPoints[series.tempPoints.length - 1] : null;
  stack.appendChild(el('div', { class: 'chart-card' }, [
    el('div', { class: 'chart-head' }, [
      el('h2', { text: '體溫走勢 (°C)' }),
      el('span', { class: 'chart-badge badge-health', text: latestTemp ? ('最新：' + latestTemp.value + '°C') : '未有記錄' })
    ]),
    el('p', { class: 'helper-text', text: '紅虛線標示 37.5°C 參考線' }),
    el('div', { class: 'chart-canvas-box' }, buildLineChartSvg(series.tempPoints, {
      color: 'var(--health)',
      fixedMin: 36.0,
      fixedMax: 38.2,
      refLineValue: 37.5,
      ariaLabel: '體溫走勢折線圖'
    }))
  ]));

  // 4. Growth Curve
  const gPts = series.growth[local.growthMetric] || [];
  const latestG = gPts.length > 0 ? gPts[gPts.length - 1] : null;
  const gUnits = { weightKg: 'kg', heightCm: 'cm', headCm: 'cm' };
  stack.appendChild(el('div', { class: 'chart-card' }, [
    el('div', { class: 'chart-head' }, [
      el('h2', { text: '生長趨勢曲線' }),
      el('span', {
        class: 'chart-badge badge-diaper',
        text: latestG ? ('最新：' + latestG.value + ' ' + gUnits[local.growthMetric]) : '未有記錄'
      })
    ]),
    el('div', { class: 'growth-switch', role: 'group', 'aria-label': '切換生長指標' }, [
      ['weightKg', '體重 (kg)'],
      ['heightCm', '身高 (cm)'],
      ['headCm', '頭圍 (cm)']
    ].map(([mKey, lbl]) => el('button', {
      type: 'button',
      class: 'growth-metric-btn',
      'aria-pressed': String(local.growthMetric === mKey),
      text: lbl,
      onClick: () => { local.growthMetric = mKey; render(); }
    }))),
    el('div', { class: 'chart-canvas-box' }, buildLineChartSvg(gPts, {
      color: 'var(--diaper)',
      ariaLabel: '生長趨勢曲線圖'
    }))
  ]));

  // 5. Diaper Stats
  const ds = series.diaperStats;
  stack.appendChild(el('div', { class: 'chart-card' }, [
    el('div', { class: 'chart-head' }, [
      el('h2', { text: '換片次數統計（監察水份吸收）' })
    ]),
    el('p', {
      class: 'diaper-stat-text',
      text: ds.daysWithData > 0
        ? '最近 ' + ds.daysWithData + ' 個有記錄日子：平均每日 ' + ds.avgWet + ' 片濕片 (尿) · ' + ds.avgDirty + ' 次大便'
        : '此範圍尚未有換片記錄'
    })
  ]));

  panel.appendChild(stack);
  rootEl.appendChild(panel);
}

export default {
  init(sharedCtx) {
    ctx = sharedCtx;
  },
  mount(container) {
    rootEl = container;
    render();
  },
  unmount() {
    rootEl = null;
  },
  onDataChange() {
    render();
  }
};