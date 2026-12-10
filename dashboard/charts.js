(function (root) {
  if (root.CreatorPulseCharts) return;

  function escapeSvgText(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function defaultFmt(v) {
    if (v === null || v === undefined) return '-';
    const n = Number(v);
    if (!Number.isFinite(n)) return '-';
    if (Math.abs(n) >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '万';
    return n.toLocaleString('zh-CN');
  }

  /**
   * Render an interactive multi-series SVG line/area chart with hover tooltips.
   */
  function renderLineChart(container, config) {
    if (!container) return;
    const {
      labels = [],
      series = [],
      height = 260,
      area = false,
      valueFormatter = defaultFmt
    } = config || {};

    const hasData = labels.length > 0 && series.some((s) => s.values.some((v) => v !== null && v !== undefined));
    if (!hasData) {
      container.innerHTML = `<div class="chart-empty">暂无趋势数据。同步文章后会自动记录每日快照并生成增长曲线。</div>`;
      return;
    }

    const width = Math.max(container.clientWidth || 640, 360);
    const pad = { top: 20, right: 20, bottom: 34, left: 54 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    let maxVal = 0;
    let minVal = Infinity;
    series.forEach((s) => {
      s.values.forEach((v) => {
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          if (v > maxVal) maxVal = v;
          if (v < minVal) minVal = v;
        }
      });
    });
    if (!Number.isFinite(minVal)) minVal = 0;
    if (maxVal === minVal) {
      maxVal = maxVal === 0 ? 10 : Math.ceil(maxVal * 1.2);
      minVal = 0;
    } else {
      minVal = Math.max(0, Math.floor(minVal * 0.9));
      maxVal = Math.ceil(maxVal * 1.08);
    }

    const xAt = (idx) => {
      if (labels.length === 1) return pad.left + plotW / 2;
      return pad.left + (idx / (labels.length - 1)) * plotW;
    };
    const yAt = (val) => {
      const ratio = (val - minVal) / (maxVal - minVal || 1);
      return pad.top + plotH - ratio * plotH;
    };

    // Grid lines (4 steps)
    const ticks = 4;
    let gridSvg = '';
    for (let i = 0; i <= ticks; i++) {
      const val = minVal + ((maxVal - minVal) * i) / ticks;
      const y = yAt(val);
      gridSvg += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${(width - pad.right).toFixed(1)}" y2="${y.toFixed(1)}" class="chart-grid" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${escapeSvgText(valueFormatter(Math.round(val)))}</text>
      `;
    }

    // X-axis labels (show at most 7 evenly spaced)
    const maxLabels = Math.min(labels.length, 7);
    let xLabelSvg = '';
    const shownIdx = new Set();
    for (let i = 0; i < maxLabels; i++) {
      const idx = labels.length === 1 ? 0 : Math.round((i * (labels.length - 1)) / (maxLabels - 1));
      if (shownIdx.has(idx)) continue;
      shownIdx.add(idx);
      const x = xAt(idx);
      const text = labels[idx].length >= 10 ? labels[idx].slice(5) : labels[idx];
      xLabelSvg += `<text x="${x.toFixed(1)}" y="${height - 10}" text-anchor="middle" class="chart-axis-text">${escapeSvgText(text)}</text>`;
    }

    // Defs for area gradients
    let defsSvg = '';
    let pathsSvg = '';
    let dotsSvg = '';

    series.forEach((s, sIdx) => {
      const gradId = `cp-grad-${sIdx}-${Math.random().toString(36).slice(2, 7)}`;
      const color = s.color || '#2563EB';
      if (area) {
        defsSvg += `
          <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.22" />
            <stop offset="100%" stop-color="${color}" stop-opacity="0.01" />
          </linearGradient>
        `;
      }

      const pts = [];
      s.values.forEach((v, i) => {
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          pts.push({ x: xAt(i), y: yAt(v), v, i });
        }
      });

      if (pts.length >= 2) {
        const lineD = pts.map((p, k) => `${k === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        if (area) {
          const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} L${pts[0].x.toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;
          pathsSvg += `<path d="${areaD}" fill="url(#${gradId})" />`;
        }
        pathsSvg += `<path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />`;
      }

      pts.forEach((p) => {
        dotsSvg += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${pts.length <= 16 ? 3.5 : 2.5}" fill="#FFFFFF" stroke="${color}" stroke-width="2" />`;
      });
    });

    const singlePointNote =
      labels.length === 1
        ? `<div class="chart-hint">当前仅 1 个日期快照，改日再次同步后将自动连接成增长曲线</div>`
        : '';

    container.innerHTML = `
      <div class="chart-wrap" style="position:relative;">
        <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" class="cp-svg-chart">
          <defs>${defsSvg}</defs>
          ${gridSvg}
          ${xLabelSvg}
          ${pathsSvg}
          <line class="chart-crosshair" x1="0" y1="${pad.top}" x2="0" y2="${pad.top + plotH}" style="display:none" />
          ${dotsSvg}
          <rect class="chart-hit-area" x="${pad.left}" y="${pad.top}" width="${plotW}" height="${plotH}" fill="transparent" />
        </svg>
        <div class="chart-tooltip" style="display:none;"></div>
        ${singlePointNote}
      </div>
    `;

    const svg = container.querySelector('svg');
    const hitArea = container.querySelector('.chart-hit-area');
    const crosshair = container.querySelector('.chart-crosshair');
    const tooltip = container.querySelector('.chart-tooltip');

    hitArea.addEventListener('mousemove', (e) => {
      const rect = svg.getBoundingClientRect();
      const relX = ((e.clientX - rect.left) / rect.width) * width;
      let nearestIdx = 0;
      let minDist = Infinity;
      for (let i = 0; i < labels.length; i++) {
        const d = Math.abs(xAt(i) - relX);
        if (d < minDist) {
          minDist = d;
          nearestIdx = i;
        }
      }
      const cx = xAt(nearestIdx);
      crosshair.setAttribute('x1', cx.toFixed(1));
      crosshair.setAttribute('x2', cx.toFixed(1));
      crosshair.style.display = 'block';

      const rows = series
        .map((s) => {
          const val = s.values[nearestIdx];
          const text = val !== null && val !== undefined ? valueFormatter(val) : '-';
          return `<div class="tt-row"><span class="tt-dot" style="background:${s.color || '#2563EB'}"></span><span class="tt-name">${escapeSvgText(s.name)}</span><span class="tt-val">${escapeSvgText(text)}</span></div>`;
        })
        .join('');

      tooltip.innerHTML = `<div class="tt-date">${escapeSvgText(labels[nearestIdx])}</div>${rows}`;
      tooltip.style.display = 'block';

      const pct = cx / width;
      if (pct > 0.65) {
        tooltip.style.left = 'auto';
        tooltip.style.right = `${Math.max(8, (1 - pct) * rect.width + 14)}px`;
      } else {
        tooltip.style.right = 'auto';
        tooltip.style.left = `${Math.max(8, pct * rect.width + 14)}px`;
      }
      tooltip.style.top = '12px';
    });

    hitArea.addEventListener('mouseleave', () => {
      crosshair.style.display = 'none';
      tooltip.style.display = 'none';
    });
  }

  /**
   * Render a crisp horizontal comparison bar chart for platforms.
   */
  function renderPlatformBars(container, items, valueFormatter = defaultFmt) {
    if (!container) return;
    if (!items || items.length === 0) {
      container.innerHTML = `<div class="chart-empty">暂无平台对比数据</div>`;
      return;
    }
    const maxVal = Math.max(...items.map((it) => it.value || 0), 1);
    const total = items.reduce((sum, it) => sum + (it.value || 0), 0) || 1;

    container.innerHTML = `<div class="bar-list">${items
      .map((it) => {
        const pctWidth = Math.max(2, Math.round(((it.value || 0) / maxVal) * 100));
        const share = Math.round(((it.value || 0) / total) * 100);
        return `
          <div class="bar-item">
            <div class="bar-head">
              <span class="bar-label">
                <span class="bar-dot" style="background:${escapeSvgText(it.color)}"></span>
                ${escapeSvgText(it.name)}
                <span class="bar-sub">(${it.articleCount} 篇)</span>
              </span>
              <span class="bar-val">${escapeSvgText(valueFormatter(it.value))} <span class="bar-share">${share}%</span></span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${pctWidth}%;background:${escapeSvgText(it.color)}"></div>
            </div>
          </div>
        `;
      })
      .join('')}</div>`;
  }

  root.CreatorPulseCharts = {
    renderLineChart,
    renderPlatformBars
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
