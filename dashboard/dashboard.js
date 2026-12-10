(async function () {
  const parser = window.CreatorPulseParser;
  const defaults = window.CreatorPulseDefaults;
  const storage = window.CreatorPulseStorage;
  const charts = window.CreatorPulseCharts;

  const ui = {
    view: 'overview',
    selectedPlatformId: 'all',
    trendMetric: 'views',
    trendRangeDays: 30,
    compareMetric: 'views',
    searchQuery: '',
    sortBy: 'views_desc',
    syncing: false
  };

  let state = null;

  const mainContent = document.getElementById('main-content');
  const filterPillsEl = document.getElementById('platform-filter-pills');
  const syncBarEl = document.getElementById('sync-progress-bar');
  const syncTextEl = document.getElementById('sync-progress-text');
  const demoBannerEl = document.getElementById('demo-banner');
  const modalBackdrop = document.getElementById('modal-backdrop');
  const modalBox = document.getElementById('modal-box');

  const METRIC_LABELS = {
    views: '阅读量',
    likes: '点赞数',
    collects: '收藏数',
    comments: '评论数'
  };

  async function loadState() {
    state = await storage.getAllState();
    applyTheme(state.settings.theme || 'light');
    demoBannerEl.classList.toggle('hidden', !state.demoMode);
    renderFilterPills();
    renderCurrentView();
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const btn = document.getElementById('btn-theme-toggle');
    btn.textContent = theme === 'dark' ? '☀️ 切换浅色模式' : '🌙 切换深色模式';
  }

  function getPlatformMap() {
    const map = new Map();
    (state.platforms || []).forEach((p) => map.set(p.id, p));
    return map;
  }

  function getFilteredArticles() {
    const list = Object.values(state.articles || {});
    if (ui.selectedPlatformId === 'all') return list;
    return list.filter((a) => a.platformId === ui.selectedPlatformId);
  }

  function fmtNum(n) {
    return parser.formatNumber(n, Boolean(state.settings.compactNumbers));
  }

  function renderFilterPills() {
    const counts = {};
    Object.values(state.articles || {}).forEach((a) => {
      counts[a.platformId] = (counts[a.platformId] || 0) + 1;
    });
    const totalCount = Object.keys(state.articles || {}).length;

    const pills = [
      `<button class="pill ${ui.selectedPlatformId === 'all' ? 'active' : ''}" data-filter="all">全部平台 (${totalCount})</button>`
    ];
    state.platforms.forEach((p) => {
      const c = counts[p.id] || 0;
      pills.push(`
        <button class="pill ${ui.selectedPlatformId === p.id ? 'active' : ''}" data-filter="${parser.escapeHtml(p.id)}">
          <span class="pill-dot" style="background:${parser.escapeHtml(p.color)}"></span>
          ${parser.escapeHtml(p.name)} (${c})
        </button>
      `);
    });
    filterPillsEl.innerHTML = pills.join('');

    filterPillsEl.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.selectedPlatformId = btn.getAttribute('data-filter');
        renderFilterPills();
        renderCurrentView();
      });
    });
  }

  function renderCurrentView() {
    document.querySelectorAll('.nav-item').forEach((n) => {
      n.classList.toggle('active', n.getAttribute('data-view') === ui.view);
    });
    if (ui.view === 'overview') renderOverview();
    else if (ui.view === 'articles') renderArticlesView();
    else if (ui.view === 'trends') renderTrendsView();
    else if (ui.view === 'platforms') renderPlatformsView();
    else if (ui.view === 'settings') renderSettingsView();
  }

  // ==================== VIEW 1: OVERVIEW ====================
  function renderOverview() {
    const articles = getFilteredArticles();
    const totalAll = Object.keys(state.articles || {}).length;

    if (totalAll === 0) {
      mainContent.innerHTML = `
        <div class="card onboarding">
          <h2>👋 欢迎使用 CreatorPulse 多平台文章监控看板</h2>
          <p>
            已内置 <strong>掘金、知乎、牛客网、小红书</strong> 模板，并支持通过「可视化点选器」零代码添加 CSDN、公众号、博客园、B站等任意平台。所有数据仅保存在浏览器本地。
          </p>
          <div class="onboarding-actions">
            <button id="ob-sync" class="btn btn-primary">🔄 立即同步已启用平台</button>
            <button id="ob-add" class="btn btn-secondary">➕ 添加自定义平台</button>
            <button id="ob-demo" class="btn btn-secondary">✨ 加载演示数据体验看板</button>
          </div>
        </div>
      `;
      document.getElementById('ob-sync').addEventListener('click', triggerSyncAll);
      document.getElementById('ob-add').addEventListener('click', () => openPlatformModal(null));
      document.getElementById('ob-demo').addEventListener('click', async () => {
        await storage.loadDemoData();
        await loadState();
      });
      return;
    }

    let views = 0, likes = 0, collects = 0, comments = 0;
    let dViews = 0, dLikes = 0, dCollects = 0, dComments = 0;
    articles.forEach((a) => {
      views += a.views || 0;
      likes += a.likes || 0;
      collects += a.collects || 0;
      comments += a.comments || 0;
      dViews += Math.max(0, (a.views || 0) - (a.prevViews ?? a.views ?? 0));
      dLikes += Math.max(0, (a.likes || 0) - (a.prevLikes ?? a.likes ?? 0));
      dCollects += Math.max(0, (a.collects || 0) - (a.prevCollects ?? a.collects ?? 0));
      dComments += Math.max(0, (a.comments || 0) - (a.prevComments ?? a.comments ?? 0));
    });

    const deltaTag = (d) =>
      d > 0
        ? `<span class="delta-badge">+${fmtNum(d)} 较上次</span>`
        : `<span class="delta-badge zero">较上次 +0</span>`;

    const platMap = getPlatformMap();
    const topByViews = [...articles].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 8);
    const topByDelta = [...articles]
      .map((a) => ({ ...a, deltaViews: (a.views || 0) - (a.prevViews ?? a.views ?? 0) }))
      .sort((a, b) => b.deltaViews - a.deltaViews || (b.views || 0) - (a.views || 0))
      .slice(0, 8);

    const renderMiniTable = (rows, showDelta) => {
      if (rows.length === 0) return `<div class="chart-empty" style="height:120px">暂无文章数据</div>`;
      return `
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>平台</th><th>标题</th><th>阅读</th><th>${showDelta ? '阅读增量' : '点赞'}</th></tr>
            </thead>
            <tbody>
              ${rows
                .map((a) => {
                  const p = platMap.get(a.platformId) || { name: a.platformId, color: '#64748B' };
                  const titleHtml = a.url
                    ? `<a class="art-link" href="${parser.escapeHtml(a.url)}" target="_blank" rel="noopener">${parser.escapeHtml(a.title)}</a>`
                    : parser.escapeHtml(a.title);
                  return `
                    <tr>
                      <td><span class="plat-tag" style="background:${parser.escapeHtml(p.color)}">${parser.escapeHtml(p.name)}</span></td>
                      <td>${titleHtml}</td>
                      <td class="num-cell">${fmtNum(a.views)}</td>
                      <td class="num-cell">${
                        showDelta
                          ? `<span class="delta-badge ${a.deltaViews > 0 ? '' : 'zero'}">+${fmtNum(Math.max(0, a.deltaViews))}</span>`
                          : fmtNum(a.likes)
                      }</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    };

    mainContent.innerHTML = `
      <section class="kpi-grid">
        <div class="card kpi-card">
          <div class="kpi-head"><span>总阅读量</span><span>共 ${articles.length} 篇</span></div>
          <div class="kpi-val">${fmtNum(views)}</div>
          <div class="kpi-sub">${deltaTag(dViews)}</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-head"><span>总点赞数</span><span>互动</span></div>
          <div class="kpi-val">${fmtNum(likes)}</div>
          <div class="kpi-sub">${deltaTag(dLikes)}</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-head"><span>总收藏数</span><span>价值沉淀</span></div>
          <div class="kpi-val">${fmtNum(collects)}</div>
          <div class="kpi-sub">${deltaTag(dCollects)}</div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-head"><span>总评论数</span><span>讨论度</span></div>
          <div class="kpi-val">${fmtNum(comments)}</div>
          <div class="kpi-sub">${deltaTag(dComments)}</div>
        </div>
      </section>

      <section class="grid-2">
        <div class="card">
          <div class="card-head">
            <span class="card-title">数据增长趋势</span>
            <div class="card-controls">
              ${Object.entries(METRIC_LABELS)
                .map(
                  ([k, label]) =>
                    `<button class="seg-btn ${ui.trendMetric === k ? 'active' : ''}" data-trend-metric="${k}">${label}</button>`
                )
                .join('')}
              <select id="trend-range-select" class="select" style="padding:4px 8px;font-size:12px;">
                <option value="7" ${ui.trendRangeDays === 7 ? 'selected' : ''}>近 7 天</option>
                <option value="30" ${ui.trendRangeDays === 30 ? 'selected' : ''}>近 30 天</option>
                <option value="9999" ${ui.trendRangeDays === 9999 ? 'selected' : ''}>全部记录</option>
              </select>
            </div>
          </div>
          <div id="overview-trend-chart"></div>
        </div>

        <div class="card">
          <div class="card-head">
            <span class="card-title">各平台占比对比</span>
            <div class="card-controls">
              <select id="compare-metric-select" class="select" style="padding:4px 8px;font-size:12px;">
                <option value="views" ${ui.compareMetric === 'views' ? 'selected' : ''}>按阅读量</option>
                <option value="likes" ${ui.compareMetric === 'likes' ? 'selected' : ''}>按点赞数</option>
                <option value="collects" ${ui.compareMetric === 'collects' ? 'selected' : ''}>按收藏数</option>
                <option value="comments" ${ui.compareMetric === 'comments' ? 'selected' : ''}>按评论数</option>
              </select>
            </div>
          </div>
          <div id="overview-platform-bars"></div>
        </div>
      </section>

      <section class="grid-equal">
        <div class="card">
          <div class="card-head">
            <span class="card-title">🔥 热门文章 TOP 8</span>
            <button class="btn btn-sm btn-secondary" id="go-all-articles">查看全部 →</button>
          </div>
          ${renderMiniTable(topByViews, false)}
        </div>
        <div class="card">
          <div class="card-head">
            <span class="card-title">🚀 近期涨势榜（较上次阅读增量）</span>
          </div>
          ${renderMiniTable(topByDelta, true)}
        </div>
      </section>
    `;

    // Bind controls
    mainContent.querySelectorAll('[data-trend-metric]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.trendMetric = btn.getAttribute('data-trend-metric');
        renderOverview();
      });
    });
    document.getElementById('trend-range-select').addEventListener('change', (e) => {
      ui.trendRangeDays = Number(e.target.value);
      renderOverview();
    });
    document.getElementById('compare-metric-select').addEventListener('change', (e) => {
      ui.compareMetric = e.target.value;
      renderOverview();
    });
    document.getElementById('go-all-articles').addEventListener('click', () => {
      ui.view = 'articles';
      renderCurrentView();
    });

    // Draw overview trend chart
    const trendData = buildAggregateTrendSeries(ui.selectedPlatformId, ui.trendMetric, ui.trendRangeDays);
    const activePlat = ui.selectedPlatformId !== 'all' ? platMap.get(ui.selectedPlatformId) : null;
    charts.renderLineChart(document.getElementById('overview-trend-chart'), {
      labels: trendData.labels,
      series: [
        {
          name: (activePlat ? activePlat.name : '全平台汇总') + ' · ' + METRIC_LABELS[ui.trendMetric],
          color: (activePlat && activePlat.color) || '#2563EB',
          values: trendData.values
        }
      ],
      height: 255,
      area: true,
      valueFormatter: fmtNum
    });

    // Draw platform comparison bars (always across all platforms so comparison is meaningful)
    const allArticles = Object.values(state.articles || {});
    const barItems = state.platforms
      .map((p) => {
        const platArts = allArticles.filter((a) => a.platformId === p.id);
        const val = platArts.reduce((s, a) => s + (a[ui.compareMetric] || 0), 0);
        return { name: p.name, color: p.color, articleCount: platArts.length, value: val };
      })
      .filter((it) => it.articleCount > 0 || it.value > 0)
      .sort((a, b) => b.value - a.value);

    charts.renderPlatformBars(document.getElementById('overview-platform-bars'), barItems, fmtNum);
  }

  function buildAggregateTrendSeries(platformId, metric, rangeDays) {
    const fieldMap = {
      views: 'totalViews',
      likes: 'totalLikes',
      collects: 'totalCollects',
      comments: 'totalComments'
    };
    const snapField = fieldMap[metric] || 'totalViews';
    const cutoff = rangeDays >= 9999 ? 0 : Date.now() - rangeDays * 86400000;

    const relevant = (state.snapshots || []).filter(
      (s) => s.ts >= cutoff && (platformId === 'all' || s.platformId === platformId)
    );
    const dates = Array.from(new Set(relevant.map((s) => s.date))).sort();
    if (dates.length === 0) return { labels: [], values: [] };

    // Forward-fill last known snapshot per platform across dates so partial syncs don't cause artificial drops
    const platIds =
      platformId === 'all'
        ? Array.from(new Set(relevant.map((s) => s.platformId)))
        : [platformId];

    const byPlatDate = new Map();
    relevant.forEach((s) => byPlatDate.set(`${s.platformId}::${s.date}`, s[snapField] || 0));

    const lastKnown = {};
    const values = dates.map((d) => {
      let sum = 0;
      platIds.forEach((pid) => {
        const key = `${pid}::${d}`;
        if (byPlatDate.has(key)) lastKnown[pid] = byPlatDate.get(key);
        if (lastKnown[pid] !== undefined) sum += lastKnown[pid];
      });
      return sum;
    });

    return { labels: dates, values };
  }

  // ==================== VIEW 2: ARTICLES ====================
  function renderArticlesView() {
    const platMap = getPlatformMap();
    let list = getFilteredArticles();

    if (ui.searchQuery.trim()) {
      const q = ui.searchQuery.trim().toLowerCase();
      list = list.filter((a) => (a.title || '').toLowerCase().includes(q));
    }

    list = list.map((a) => ({
      ...a,
      dViews: (a.views || 0) - (a.prevViews ?? a.views ?? 0),
      dLikes: (a.likes || 0) - (a.prevLikes ?? a.likes ?? 0),
      dCollects: (a.collects || 0) - (a.prevCollects ?? a.collects ?? 0),
      dComments: (a.comments || 0) - (a.prevComments ?? a.comments ?? 0)
    }));

    const sorters = {
      views_desc: (a, b) => (b.views || 0) - (a.views || 0),
      delta_desc: (a, b) => b.dViews - a.dViews || (b.views || 0) - (a.views || 0),
      likes_desc: (a, b) => (b.likes || 0) - (a.likes || 0),
      collects_desc: (a, b) => (b.collects || 0) - (a.collects || 0),
      comments_desc: (a, b) => (b.comments || 0) - (a.comments || 0),
      updated_desc: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)
    };
    list.sort(sorters[ui.sortBy] || sorters.views_desc);

    const deltaHtml = (d) => (d > 0 ? `<span class="delta-inline">+${fmtNum(d)}</span>` : '');

    mainContent.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <input id="art-search" class="input search-input" type="text" placeholder="搜索文章标题..." value="${parser.escapeHtml(ui.searchQuery)}" />
            <select id="art-sort" class="select">
              <option value="views_desc" ${ui.sortBy === 'views_desc' ? 'selected' : ''}>按阅读量从高到低</option>
              <option value="delta_desc" ${ui.sortBy === 'delta_desc' ? 'selected' : ''}>按阅读增量从高到低</option>
              <option value="likes_desc" ${ui.sortBy === 'likes_desc' ? 'selected' : ''}>按点赞数从高到低</option>
              <option value="collects_desc" ${ui.sortBy === 'collects_desc' ? 'selected' : ''}>按收藏数从高到低</option>
              <option value="comments_desc" ${ui.sortBy === 'comments_desc' ? 'selected' : ''}>按评论数从高到低</option>
              <option value="updated_desc" ${ui.sortBy === 'updated_desc' ? 'selected' : ''}>按最近更新时间</option>
            </select>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <span style="font-size:12.5px;color:var(--muted)">共 ${list.length} 篇文章</span>
            <button id="btn-export-csv" class="btn btn-sm btn-secondary">📤 导出 CSV</button>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>平台</th>
                <th>文章标题</th>
                <th>阅读</th>
                <th>点赞</th>
                <th>收藏</th>
                <th>评论</th>
                <th>发布/更新时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              ${
                list.length === 0
                  ? `<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:32px;">暂无匹配文章</td></tr>`
                  : list
                      .map((a) => {
                        const p = platMap.get(a.platformId) || { name: a.platformId, color: '#64748B' };
                        const titleEl = a.url
                          ? `<a class="art-link" href="${parser.escapeHtml(a.url)}" target="_blank" rel="noopener">${parser.escapeHtml(a.title)}</a>`
                          : parser.escapeHtml(a.title);
                        return `
                          <tr>
                            <td><span class="plat-tag" style="background:${parser.escapeHtml(p.color)}">${parser.escapeHtml(p.name)}</span></td>
                            <td style="max-width:340px;">${titleEl}</td>
                            <td class="num-cell">${fmtNum(a.views)}${deltaHtml(a.dViews)}</td>
                            <td class="num-cell">${fmtNum(a.likes)}${deltaHtml(a.dLikes)}</td>
                            <td class="num-cell">${fmtNum(a.collects)}${deltaHtml(a.dCollects)}</td>
                            <td class="num-cell">${fmtNum(a.comments)}${deltaHtml(a.dComments)}</td>
                            <td style="font-size:12px;color:var(--muted);white-space:nowrap;">${parser.escapeHtml(a.publishTime || parser.formatDateKey(a.updatedAt))}</td>
                            <td style="white-space:nowrap;">
                              <button class="btn btn-sm btn-secondary" data-art-trend="${parser.escapeHtml(a.key)}">📈 趋势</button>
                              <button class="btn btn-sm btn-danger" data-art-del="${parser.escapeHtml(a.key)}">删</button>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    const searchInput = document.getElementById('art-search');
    searchInput.addEventListener('input', (e) => {
      ui.searchQuery = e.target.value;
      renderArticlesView();
      const el = document.getElementById('art-search');
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
    document.getElementById('art-sort').addEventListener('change', (e) => {
      ui.sortBy = e.target.value;
      renderArticlesView();
    });
    document.getElementById('btn-export-csv').addEventListener('click', () => exportArticlesCsv(list));

    mainContent.querySelectorAll('[data-art-trend]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-art-trend');
        if (state.articles[key]) openArticleTrendModal(state.articles[key]);
      });
    });
    mainContent.querySelectorAll('[data-art-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const key = btn.getAttribute('data-art-del');
        if (confirm('确定删除这篇文章的监控记录吗？')) {
          await storage.deleteArticle(key);
          await loadState();
        }
      });
    });
  }

  // ==================== VIEW 3: TRENDS ====================
  function renderTrendsView() {
    const platMap = getPlatformMap();
    const fieldMap = {
      views: 'totalViews',
      likes: 'totalLikes',
      collects: 'totalCollects',
      comments: 'totalComments'
    };
    const snapField = fieldMap[ui.trendMetric] || 'totalViews';
    const cutoff = ui.trendRangeDays >= 9999 ? 0 : Date.now() - ui.trendRangeDays * 86400000;

    const relevant = (state.snapshots || []).filter(
      (s) => s.ts >= cutoff && (ui.selectedPlatformId === 'all' || s.platformId === ui.selectedPlatformId)
    );
    const dates = Array.from(new Set(relevant.map((s) => s.date))).sort();
    const activePlatIds = Array.from(new Set(relevant.map((s) => s.platformId)));

    const series = activePlatIds.map((pid) => {
      const p = platMap.get(pid) || { name: pid, color: '#2563EB' };
      const map = new Map();
      relevant.filter((s) => s.platformId === pid).forEach((s) => map.set(s.date, s[snapField] || 0));
      let last = null;
      const values = dates.map((d) => {
        if (map.has(d)) last = map.get(d);
        return last;
      });
      return { name: p.name, color: p.color, values };
    });

    const legendHtml = series
      .map(
        (s) =>
          `<span class="legend-item"><span class="bar-dot" style="background:${parser.escapeHtml(s.color)}"></span>${parser.escapeHtml(s.name)}</span>`
      )
      .join('');

    mainContent.innerHTML = `
      <div class="card">
        <div class="card-head">
          <span class="card-title">多平台增长曲线对比</span>
          <div class="card-controls">
            ${Object.entries(METRIC_LABELS)
              .map(
                ([k, label]) =>
                  `<button class="seg-btn ${ui.trendMetric === k ? 'active' : ''}" data-tm="${k}">${label}</button>`
              )
              .join('')}
          </div>
        </div>
        ${legendHtml ? `<div class="legend-row">${legendHtml}</div>` : ''}
        <div id="multi-platform-chart"></div>
      </div>

      <div class="card">
        <div class="card-head">
          <span class="card-title">最近同步日志</span>
          <span style="font-size:12px;color:var(--muted)">最近 ${state.syncLogs.length} 条记录</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>时间</th><th>平台</th><th>提取篇数</th><th>新增</th><th>状态</th><th>备注</th></tr>
            </thead>
            <tbody>
              ${
                state.syncLogs.length === 0
                  ? `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px;">暂无同步日志</td></tr>`
                  : state.syncLogs
                      .slice(0, 30)
                      .map(
                        (log) => `
                          <tr>
                            <td style="white-space:nowrap;">${parser.formatDateTime(log.ts)}</td>
                            <td><strong>${parser.escapeHtml(log.platformName)}</strong></td>
                            <td class="num-cell">${log.extractedCount}</td>
                            <td class="num-cell">${log.addedCount}</td>
                            <td>
                              <span class="delta-badge ${log.status === 'ok' ? '' : 'zero'}">
                                ${log.status === 'ok' ? '成功' : log.status === 'error' ? '异常' : '未匹配'}
                              </span>
                            </td>
                            <td style="color:var(--text-secondary);font-size:12.5px;">${parser.escapeHtml(log.message || '-')}</td>
                          </tr>
                        `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    mainContent.querySelectorAll('[data-tm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.trendMetric = btn.getAttribute('data-tm');
        renderTrendsView();
      });
    });

    charts.renderLineChart(document.getElementById('multi-platform-chart'), {
      labels: dates,
      series,
      height: 300,
      area: false,
      valueFormatter: fmtNum
    });
  }

  // ==================== VIEW 4: PLATFORMS ====================
  async function renderPlatformsView() {
    const counts = {};
    const viewsByPlat = {};
    Object.values(state.articles || {}).forEach((a) => {
      counts[a.platformId] = (counts[a.platformId] || 0) + 1;
      viewsByPlat[a.platformId] = (viewsByPlat[a.platformId] || 0) + (a.views || 0);
    });

    const permResults = await Promise.all(
      state.platforms.map((p) => (p.creatorUrl ? storage.hasOriginPermissions([p.creatorUrl]) : Promise.resolve(false)))
    );
    const permMap = new Map(state.platforms.map((p, i) => [p.id, Boolean(permResults[i])]));

    mainContent.innerHTML = `
      <div class="card" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
        <div>
          <div class="card-title">平台规则管理（支持无限扩展）</div>
          <div style="font-size:12.5px;color:var(--text-secondary);margin-top:3px;">
            每个平台由一套 CSS 采集规则驱动，采用按域名最小化授权。如果内置平台改版抓不到数据，点「🎯 可视化校准」重新点选即可 10 秒修复。
          </div>
        </div>
        <div style="display:flex;gap:8px;">
          <button id="btn-import-rule" class="btn btn-secondary btn-sm">📥 导入平台规则</button>
          <button id="btn-new-plat" class="btn btn-primary btn-sm">➕ 添加自定义平台</button>
        </div>
      </div>

      <div class="platform-grid">
        ${state.platforms
          .map((p) => {
            const granted = Boolean(permMap.get(p.id));
            return `
          <div class="card plat-card">
            <div class="plat-card-top">
              <div class="plat-ident">
                <span class="plat-avatar" style="background:${parser.escapeHtml(p.color)}">${parser.escapeHtml(p.icon || p.name.slice(0, 1))}</span>
                <div>
                  <div style="font-weight:700;font-size:15px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span>${parser.escapeHtml(p.name)}</span>
                    ${p.builtin ? `<span style="font-size:11px;font-weight:500;color:var(--muted);">内置</span>` : `<span style="font-size:11px;font-weight:500;color:var(--primary);">自定义</span>`}
                    <span class="perm-badge ${granted ? 'granted' : 'pending'}">${granted ? '✓ 已授权域名' : '按需授权'}</span>
                  </div>
                  <div class="plat-url">${parser.escapeHtml(p.creatorUrl || '未设置创作者页网址')}</div>
                </div>
              </div>
              <label class="switch" title="一键同步时是否包含此平台">
                <input type="checkbox" data-toggle-plat="${parser.escapeHtml(p.id)}" ${p.enabled ? 'checked' : ''} />
                <span class="slider"></span>
              </label>
            </div>

            <div class="plat-stats-row">
              <span>文章：<strong>${counts[p.id] || 0}</strong></span>
              <span>阅读：<strong>${fmtNum(viewsByPlat[p.id] || 0)}</strong></span>
              <span style="margin-left:auto;color:var(--muted)">${p.lastSyncAt ? parser.formatDateTime(p.lastSyncAt).slice(5) : '未同步'}</span>
            </div>

            ${p.notes ? `<div style="font-size:12px;color:var(--text-secondary)">${parser.escapeHtml(p.notes)}</div>` : ''}

            <div class="plat-actions">
              <button class="btn btn-sm btn-primary" data-plat-sync="${parser.escapeHtml(p.id)}">🔄 同步</button>
              <button class="btn btn-sm btn-secondary" data-plat-pick="${parser.escapeHtml(p.id)}">🎯 可视化校准</button>
              <button class="btn btn-sm btn-secondary" data-plat-edit="${parser.escapeHtml(p.id)}">✏️ 编辑</button>
              <button class="btn btn-sm btn-secondary" data-plat-export="${parser.escapeHtml(p.id)}">导出</button>
              ${granted ? `<button class="btn btn-sm btn-secondary" data-plat-revoke="${parser.escapeHtml(p.id)}" title="撤销该域名的访问授权">🔒 撤销授权</button>` : ''}
              <button class="btn btn-sm btn-danger" data-plat-del="${parser.escapeHtml(p.id)}">删除</button>
            </div>
          </div>
        `;
          })
          .join('')}
      </div>
    `;

    document.getElementById('btn-new-plat').addEventListener('click', () => openPlatformModal(null));
    document.getElementById('btn-import-rule').addEventListener('click', openImportRuleModal);

    mainContent.querySelectorAll('[data-toggle-plat]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const pid = cb.getAttribute('data-toggle-plat');
        const next = state.platforms.map((p) => (p.id === pid ? { ...p, enabled: cb.checked } : p));
        await storage.savePlatforms(next);
        state.platforms = next;
      });
    });

    mainContent.querySelectorAll('[data-plat-sync]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pid = btn.getAttribute('data-plat-sync');
        const p = state.platforms.find((x) => x.id === pid);
        if (!p || !p.creatorUrl) {
          alert('请先点击「编辑」为该平台填写创作者后台网址。');
          return;
        }
        const perm = await storage.requestOriginPermissions([p.creatorUrl]);
        if (!perm.granted) {
          showSyncBar(`未获得「${p.name}」域名授权，已取消同步（你也可以手动打开该页面后点击插件图标采集）`, 5000);
          return;
        }
        btn.disabled = true;
        btn.textContent = '同步中...';
        showSyncBar(`正在同步「${p.name}」数据...`);
        const res = await chrome.runtime.sendMessage({ type: 'SYNC_PLATFORM', platformId: pid });
        if (res && res.ok) {
          showSyncBar(
            res.extractedCount > 0
              ? `「${res.platformName}」同步成功：提取 ${res.extractedCount} 篇（新增 ${res.addedCount}）`
              : `「${res.platformName}」未匹配到文章，已为你打开页面以便登录或校准规则`,
            4500
          );
        } else {
          showSyncBar('同步失败：' + ((res && res.error) || '未知错误'), 5000);
        }
        await loadState();
      });
    });

    mainContent.querySelectorAll('[data-plat-pick]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pid = btn.getAttribute('data-plat-pick');
        const p = state.platforms.find((x) => x.id === pid);
        if (!p || !p.creatorUrl) {
          alert('请先点击「编辑」为该平台填写创作者后台网址。');
          return;
        }
        const perm = await storage.requestOriginPermissions([p.creatorUrl]);
        if (!perm.granted) {
          showSyncBar('需要授权访问该网站域名，才能自动打开并启动可视化点选器。', 4500);
          return;
        }
        await chrome.runtime.sendMessage({ type: 'OPEN_AND_START_PICKER', platformId: pid });
      });
    });

    mainContent.querySelectorAll('[data-plat-revoke]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pid = btn.getAttribute('data-plat-revoke');
        const p = state.platforms.find((x) => x.id === pid);
        if (!p || !p.creatorUrl) return;
        await storage.removeOriginPermissions([p.creatorUrl]);
        showSyncBar(`已撤销「${p.name}」的域名访问授权`, 3500);
        await loadState();
      });
    });

    mainContent.querySelectorAll('[data-plat-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-plat-edit');
        const p = state.platforms.find((x) => x.id === pid);
        openPlatformModal(p);
      });
    });

    mainContent.querySelectorAll('[data-plat-export]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-plat-export');
        const p = state.platforms.find((x) => x.id === pid);
        if (!p) return;
        downloadTextFile(`${p.id}-rule.json`, JSON.stringify(p, null, 2), 'application/json');
      });
    });

    mainContent.querySelectorAll('[data-plat-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pid = btn.getAttribute('data-plat-del');
        const p = state.platforms.find((x) => x.id === pid);
        if (!p) return;
        if (!confirm(`确定删除平台「${p.name}」及其采集规则吗？`)) return;
        const alsoArticles = confirm('是否同时删除该平台已保存的历史文章数据？（点取消将保留历史文章数据）');
        await storage.deletePlatform(pid, alsoArticles);
        if (ui.selectedPlatformId === pid) ui.selectedPlatformId = 'all';
        await loadState();
      });
    });
  }

  // ==================== VIEW 5: SETTINGS & BACKUP ====================
  function renderSettingsView() {
    const s = state.settings;
    mainContent.innerHTML = `
      <div class="card">
        <div class="card-title" style="margin-bottom:8px;">同步与展示偏好</div>

        <div class="setting-row">
          <div>
            <div style="font-weight:600;">同步成功后自动关闭临时打开的标签页</div>
            <div class="form-hint">一键同步时，若采集成功且标签页是插件自动打开的，则自动关闭保持整洁（若未抓到文章会保留打开方便登录）。</div>
          </div>
          <label class="switch">
            <input type="checkbox" id="set-close-tab" ${s.closeTabAfterSync ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="setting-row">
          <div>
            <div style="font-weight:600;">数字简写模式（如 1.2万）</div>
            <div class="form-hint">开启后大数字以「万」为单位缩写展示；关闭则展示完整千分位数字。</div>
          </div>
          <label class="switch">
            <input type="checkbox" id="set-compact-num" ${s.compactNumbers ? 'checked' : ''} />
            <span class="slider"></span>
          </label>
        </div>

        <div class="setting-row">
          <div>
            <div style="font-weight:600;">默认页面渲染等待时间（毫秒）</div>
            <div class="form-hint">部分 SPA 创作者后台（如小红书、知乎）加载列表需要 2~4 秒，可按网速调整。</div>
          </div>
          <input id="set-wait-ms" class="input" type="number" min="800" max="12000" step="200" value="${s.defaultWaitMs || 2800}" style="width:110px;" />
        </div>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:12px;">数据备份与恢复（纯本地）</div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button id="btn-backup-json" class="btn btn-primary">💾 导出全量 JSON 备份</button>
          <button id="btn-export-all-csv" class="btn btn-secondary">📊 导出全部文章 CSV（Excel）</button>
          <button id="btn-import-json" class="btn btn-secondary">📂 导入 JSON 备份恢复</button>
          <input id="import-file-input" type="file" accept=".json" class="hidden" />
        </div>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:12px;">重置与演示数据</div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <button id="btn-load-demo" class="btn btn-secondary">✨ 加载演示数据</button>
          <button id="btn-reset-builtin" class="btn btn-secondary">🔧 恢复 4 个内置平台默认规则</button>
          <button id="btn-clear-data" class="btn btn-danger">🗑️ 清空所有文章与快照数据</button>
        </div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px;">
          <div class="card-title">关于 CreatorPulse 与隐私承诺</div>
          <button id="btn-settings-about" class="btn btn-secondary btn-sm">☕ 关于与支持作者</button>
        </div>
        <div style="font-size:12.5px;color:var(--text-secondary);line-height:1.75;">
          • <strong>100% 本地存储</strong>：所有文章数据、历史趋势快照与自定义平台规则均只保存在你当前浏览器的本地存储中，绝不上传至任何服务器。<br />
          • <strong>按需最小化授权</strong>：扩展不常驻全网权限，仅在你主动点击同步某平台时按域名申请权限，并可随时在「平台管理」中一键撤销。
        </div>
      </div>
    `;

    document.getElementById('set-close-tab').addEventListener('change', async (e) => {
      await storage.saveSettings({ closeTabAfterSync: e.target.checked });
      await loadState();
    });
    document.getElementById('set-compact-num').addEventListener('change', async (e) => {
      await storage.saveSettings({ compactNumbers: e.target.checked });
      await loadState();
    });
    document.getElementById('set-wait-ms').addEventListener('change', async (e) => {
      const val = Math.max(800, Math.min(12000, Number(e.target.value) || 2800));
      await storage.saveSettings({ defaultWaitMs: val });
      await loadState();
    });

    document.getElementById('btn-backup-json').addEventListener('click', async () => {
      const json = await storage.exportBackupJson();
      downloadTextFile(`creator-pulse-backup-${parser.formatDateKey(Date.now())}.json`, json, 'application/json');
    });

    document.getElementById('btn-export-all-csv').addEventListener('click', () => {
      exportArticlesCsv(Object.values(state.articles || {}));
    });

    const fileInput = document.getElementById('import-file-input');
    document.getElementById('btn-import-json').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const replace = confirm('点击「确定」将用备份完全覆盖当前数据；点击「取消」则以合并模式导入。');
        await storage.importBackupJson(text, replace ? 'replace' : 'merge');
        alert('导入成功！');
        await loadState();
      } catch (err) {
        alert('导入失败：' + err.message);
      } finally {
        fileInput.value = '';
      }
    });

    document.getElementById('btn-load-demo').addEventListener('click', async () => {
      if (Object.keys(state.articles || {}).length > 0 && !state.demoMode) {
        if (!confirm('加载演示数据会覆盖当前文章列表，确定继续吗？（建议先导出备份）')) return;
      }
      await storage.loadDemoData();
      ui.view = 'overview';
      await loadState();
    });

    document.getElementById('btn-reset-builtin').addEventListener('click', async () => {
      if (!confirm('将恢复掘金、知乎、牛客网、小红书的默认规则（不影响你自定义添加的平台和已有文章数据），继续吗？')) return;
      await storage.resetDefaultPlatforms();
      await loadState();
    });

    document.getElementById('btn-clear-data').addEventListener('click', async () => {
      if (!confirm('确定清空所有文章、历史趋势快照和同步日志吗？平台配置将保留。')) return;
      await storage.clearArticlesAndSnapshots();
      await loadState();
    });

    document.getElementById('btn-settings-about').addEventListener('click', openAboutModal);
  }

  // ==================== MODALS ====================
  function openModal(html) {
    modalBox.innerHTML = html;
    modalBackdrop.classList.remove('hidden');
  }

  function closeModal() {
    modalBackdrop.classList.add('hidden');
    modalBox.innerHTML = '';
  }

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
  });

  function openArticleTrendModal(article) {
    const platMap = getPlatformMap();
    const p = platMap.get(article.platformId) || { name: article.platformId, color: '#2563EB' };
    const history = Array.isArray(article.history) ? article.history : [];
    let activeMetric = 'views';

    const renderBody = () => {
      openModal(`
        <div class="modal-header">
          <div style="display:flex;align-items:center;gap:8px;min-width:0;">
            <span class="plat-tag" style="background:${parser.escapeHtml(p.color)}">${parser.escapeHtml(p.name)}</span>
            <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${parser.escapeHtml(article.title)}</strong>
          </div>
          <button class="btn btn-sm btn-secondary" id="m-close">✕</button>
        </div>
        <div class="modal-body">
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;text-align:center;">
            <div class="card" style="padding:10px;"><div style="font-size:11px;color:var(--muted)">阅读</div><div style="font-size:18px;font-weight:700">${fmtNum(article.views)}</div></div>
            <div class="card" style="padding:10px;"><div style="font-size:11px;color:var(--muted)">点赞</div><div style="font-size:18px;font-weight:700">${fmtNum(article.likes)}</div></div>
            <div class="card" style="padding:10px;"><div style="font-size:11px;color:var(--muted)">收藏</div><div style="font-size:18px;font-weight:700">${fmtNum(article.collects)}</div></div>
            <div class="card" style="padding:10px;"><div style="font-size:11px;color:var(--muted)">评论</div><div style="font-size:18px;font-weight:700">${fmtNum(article.comments)}</div></div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-weight:600;font-size:13px;">单篇历史趋势（共 ${history.length} 次快照）</span>
            <div class="card-controls">
              ${Object.entries(METRIC_LABELS)
                .map(([k, l]) => `<button class="seg-btn ${activeMetric === k ? 'active' : ''}" data-am="${k}">${l}</button>`)
                .join('')}
            </div>
          </div>

          <div id="article-trend-chart"></div>
        </div>
        <div class="modal-footer">
          ${article.url ? `<a class="btn btn-secondary" href="${parser.escapeHtml(article.url)}" target="_blank" rel="noopener" style="text-decoration:none;">打开原文 ↗</a>` : ''}
          <button class="btn btn-primary" id="m-ok">关闭</button>
        </div>
      `);

      document.getElementById('m-close').addEventListener('click', closeModal);
      document.getElementById('m-ok').addEventListener('click', closeModal);
      modalBox.querySelectorAll('[data-am]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeMetric = btn.getAttribute('data-am');
          renderBody();
        });
      });

      charts.renderLineChart(document.getElementById('article-trend-chart'), {
        labels: history.map((h) => h.date),
        series: [
          {
            name: METRIC_LABELS[activeMetric],
            color: p.color || '#2563EB',
            values: history.map((h) => h[activeMetric] ?? 0)
          }
        ],
        height: 220,
        area: true,
        valueFormatter: fmtNum
      });
    };

    renderBody();
  }

  function openPlatformModal(existing) {
    const isEdit = Boolean(existing);
    const p = existing
      ? JSON.parse(JSON.stringify(existing))
      : {
          id: `custom_${Date.now()}`,
          name: '',
          color: defaults.PLATFORM_COLORS[state.platforms.length % defaults.PLATFORM_COLORS.length],
          icon: '',
          creatorUrl: '',
          urlPattern: '',
          enabled: true,
          builtin: false,
          waitMs: 2800,
          autoScroll: false,
          notes: '',
          rules: {
            itemSelector: '',
            titleSelector: '',
            urlSelector: '',
            publishTimeSelector: '',
            viewsSelector: '',
            likesSelector: '',
            collectsSelector: '',
            commentsSelector: ''
          }
        };

    openModal(`
      <div class="modal-header">
        <strong>${isEdit ? `编辑平台：${parser.escapeHtml(p.name)}` : '➕ 添加新平台'}</strong>
        <button class="btn btn-sm btn-secondary" id="m-close">✕</button>
      </div>
      <div class="modal-body">
        <div class="card" style="background:var(--primary-soft);border-color:transparent;padding:12px 14px;">
          <div style="font-weight:600;color:var(--primary);margin-bottom:4px;">💡 最简单的配置方式：可视化点选</div>
          <div style="font-size:12.5px;color:var(--text-secondary);">
            只需填写下方「平台名称」和「创作者后台网址」，然后点击底部 <strong>「🎯 打开网址并可视化点选」</strong>，直接用鼠标点几下页面上的标题和阅读量即可自动生成全部规则，无需手写 CSS 选择器！
          </div>
        </div>

        <div class="form-grid">
          <div class="form-field">
            <label>平台名称 *</label>
            <input id="f-name" class="input" value="${parser.escapeHtml(p.name)}" placeholder="如：CSDN / 博客园 / 公众号" />
          </div>
          <div class="form-field">
            <label>主题色 & 简称图标</label>
            <div style="display:flex;gap:8px;">
              <input id="f-color" type="color" value="${parser.escapeHtml(p.color || '#2563EB')}" style="width:44px;height:34px;border:1px solid var(--border);border-radius:6px;cursor:pointer;" />
              <input id="f-icon" class="input" maxlength="2" value="${parser.escapeHtml(p.icon)}" placeholder="1字简称" style="flex:1;" />
            </div>
          </div>
          <div class="form-field full">
            <label>创作者中心 / 文章管理页网址 *</label>
            <input id="f-url" class="input" value="${parser.escapeHtml(p.creatorUrl)}" placeholder="https://mp.csdn.net/mp_blog/manage/article" />
          </div>
          <div class="form-field full">
            <label>URL 匹配关键词（逗号分隔，留空自动按网址推导）</label>
            <input id="f-pattern" class="input" value="${parser.escapeHtml(p.urlPattern)}" placeholder="mp.csdn.net/mp_blog/manage" />
          </div>
          <div class="form-field">
            <label>渲染等待时间 (ms)</label>
            <input id="f-wait" class="input" type="number" value="${p.waitMs || 2800}" />
          </div>
          <div class="form-field" style="justify-content:center;">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-top:16px;">
              <input id="f-scroll" type="checkbox" ${p.autoScroll ? 'checked' : ''} />
              <span>同步时自动向下滚动加载更多</span>
            </label>
          </div>
        </div>

        <details ${isEdit ? 'open' : ''}>
          <summary style="cursor:pointer;font-weight:600;font-size:13px;color:var(--text-secondary);">高级：CSS 采集规则（也可通过可视化点选自动填充）</summary>
          <div class="form-grid" style="margin-top:10px;">
            <div class="form-field full">
              <label>文章卡片选择器 (itemSelector)</label>
              <input id="r-item" class="input" value="${parser.escapeHtml(p.rules.itemSelector || '')}" placeholder=".article-item" />
            </div>
            <div class="form-field">
              <label>标题选择器 (titleSelector)</label>
              <input id="r-title" class="input" value="${parser.escapeHtml(p.rules.titleSelector || '')}" placeholder=".title a" />
            </div>
            <div class="form-field">
              <label>原文链接选择器 (urlSelector)</label>
              <input id="r-url" class="input" value="${parser.escapeHtml(p.rules.urlSelector || '')}" placeholder="留空自动从标题提取" />
            </div>
            <div class="form-field">
              <label>阅读量选择器 (viewsSelector)</label>
              <input id="r-views" class="input" value="${parser.escapeHtml(p.rules.viewsSelector || '')}" />
            </div>
            <div class="form-field">
              <label>点赞数选择器 (likesSelector)</label>
              <input id="r-likes" class="input" value="${parser.escapeHtml(p.rules.likesSelector || '')}" />
            </div>
            <div class="form-field">
              <label>收藏数选择器 (collectsSelector)</label>
              <input id="r-collects" class="input" value="${parser.escapeHtml(p.rules.collectsSelector || '')}" />
            </div>
            <div class="form-field">
              <label>评论数选择器 (commentsSelector)</label>
              <input id="r-comments" class="input" value="${parser.escapeHtml(p.rules.commentsSelector || '')}" />
            </div>
            <div class="form-field full">
              <label>发布时间选择器 (publishTimeSelector)</label>
              <input id="r-time" class="input" value="${parser.escapeHtml(p.rules.publishTimeSelector || '')}" />
            </div>
          </div>
        </details>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="m-cancel">取消</button>
        <button class="btn btn-secondary" id="m-save-pick">🎯 打开网址并可视化点选</button>
        <button class="btn btn-primary" id="m-save">保存配置</button>
      </div>
    `);

    const collectForm = () => {
      const name = document.getElementById('f-name').value.trim();
      const creatorUrl = document.getElementById('f-url').value.trim();
      let urlPattern = document.getElementById('f-pattern').value.trim();
      if (!urlPattern && creatorUrl) {
        try {
          const u = new URL(creatorUrl);
          urlPattern = u.hostname.replace(/^www\./, '') + u.pathname.split('/').slice(0, 3).join('/');
        } catch {}
      }
      return {
        ...p,
        name,
        color: document.getElementById('f-color').value,
        icon: document.getElementById('f-icon').value.trim() || (name ? name.slice(0, 1) : '站'),
        creatorUrl,
        urlPattern,
        waitMs: Number(document.getElementById('f-wait').value) || 2800,
        autoScroll: document.getElementById('f-scroll').checked,
        rules: {
          ...(p.rules || {}),
          itemSelector: document.getElementById('r-item').value.trim(),
          titleSelector: document.getElementById('r-title').value.trim(),
          urlSelector: document.getElementById('r-url').value.trim(),
          viewsSelector: document.getElementById('r-views').value.trim(),
          likesSelector: document.getElementById('r-likes').value.trim(),
          collectsSelector: document.getElementById('r-collects').value.trim(),
          commentsSelector: document.getElementById('r-comments').value.trim(),
          publishTimeSelector: document.getElementById('r-time').value.trim()
        }
      };
    };

    document.getElementById('m-close').addEventListener('click', closeModal);
    document.getElementById('m-cancel').addEventListener('click', closeModal);

    document.getElementById('m-save').addEventListener('click', async () => {
      const data = collectForm();
      if (!data.name) return alert('请填写平台名称');
      await storage.upsertPlatform(data);
      closeModal();
      await loadState();
    });

    document.getElementById('m-save-pick').addEventListener('click', async () => {
      const data = collectForm();
      if (!data.creatorUrl || !/^https?:\/\//i.test(data.creatorUrl)) {
        return alert('请先填写以 http:// 或 https:// 开头的创作者后台网址');
      }
      const perm = await storage.requestOriginPermissions([data.creatorUrl]);
      if (!perm.granted) {
        return alert('需要授权访问该网站域名，才能自动打开网页并启动可视化点选器。你也可以先点「保存配置」，自己打开网页后点击工具栏插件图标启动点选器。');
      }
      if (!data.name) {
        try {
          data.name = new URL(data.creatorUrl).hostname.replace(/^www\./, '').split('.')[0];
          data.icon = data.name.slice(0, 1);
        } catch {
          data.name = '新平台';
        }
      }
      const saved = await storage.upsertPlatform(data);
      closeModal();
      await loadState();
      await chrome.runtime.sendMessage({ type: 'OPEN_AND_START_PICKER', platformId: saved.id });
    });
  }

  function openAboutModal() {
    const cfg = window.CreatorPulseAbout || {};
    const links = cfg.links || {};
    const qrs = cfg.qrCodes || {};

    const linkBtns = [];
    if (links.github) {
      linkBtns.push(`<a class="btn btn-secondary btn-sm" href="${parser.escapeHtml(links.github)}" target="_blank" rel="noopener">⭐ GitHub 仓库</a>`);
    }
    if (links.feedback) {
      linkBtns.push(`<a class="btn btn-secondary btn-sm" href="${parser.escapeHtml(links.feedback)}" target="_blank" rel="noopener">💬 问题反馈</a>`);
    }
    if (links.afdian) {
      linkBtns.push(`<a class="btn btn-primary btn-sm" href="${parser.escapeHtml(links.afdian)}" target="_blank" rel="noopener">⚡ 爱发电支持</a>`);
    }
    if (links.buyMeACoffee) {
      linkBtns.push(`<a class="btn btn-primary btn-sm" href="${parser.escapeHtml(links.buyMeACoffee)}" target="_blank" rel="noopener">☕ Buy Me a Coffee</a>`);
    }

    const qrCards = [];
    if (qrs.wechat) {
      qrCards.push(`<div class="qr-card"><img src="${parser.escapeHtml(qrs.wechat)}" alt="微信赞赏码" /><div class="qr-label">微信赞赏</div></div>`);
    }
    if (qrs.alipay) {
      qrCards.push(`<div class="qr-card"><img src="${parser.escapeHtml(qrs.alipay)}" alt="支付宝赞赏码" /><div class="qr-label">支付宝赞赏</div></div>`);
    }

    openModal(`
      <div class="modal-header">
        <strong>☕ 关于 CreatorPulse 与支持作者</strong>
        <button class="btn btn-sm btn-secondary" id="m-close">✕</button>
      </div>
      <div class="modal-body">
        <div class="about-hero">
          <div style="display:flex;align-items:center;justify-content:space-between;">
            <strong style="font-size:16px;">CreatorPulse</strong>
            <span class="perm-badge granted">v${parser.escapeHtml(cfg.version || '1.0.0')}</span>
          </div>
          <div style="font-size:12px;color:var(--muted);">${parser.escapeHtml(cfg.tagline || '')}</div>
          <div style="font-size:13px;color:var(--text-secondary);margin-top:4px;line-height:1.6;">${parser.escapeHtml(cfg.message || '')}</div>
        </div>
        ${linkBtns.length ? `<div class="about-links">${linkBtns.join('')}</div>` : ''}
        ${qrCards.length ? `<div class="qr-grid">${qrCards.join('')}</div>` : ''}
        <div style="font-size:12px;color:var(--muted);line-height:1.6;">
          🔒 隐私说明：本扩展 100% 在本地运行，不收集个人账号、Cookie 或文章数据，也不会向任何服务器发送网络请求。
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-primary" id="m-ok">关闭</button>
      </div>
    `);
    document.getElementById('m-close').addEventListener('click', closeModal);
    document.getElementById('m-ok').addEventListener('click', closeModal);
  }

  function openImportRuleModal() {
    openModal(`
      <div class="modal-header">
        <strong>📥 导入平台规则 JSON</strong>
        <button class="btn btn-sm btn-secondary" id="m-close">✕</button>
      </div>
      <div class="modal-body">
        <div class="form-field">
          <label>粘贴平台规则 JSON（支持单个平台对象或平台数组）</label>
          <textarea id="rule-json-input" rows="10" placeholder='{"name":"CSDN","creatorUrl":"https://...","rules":{...}}'></textarea>
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-secondary" id="m-cancel">取消</button>
        <button class="btn btn-primary" id="m-import-confirm">导入</button>
      </div>
    `);
    document.getElementById('m-close').addEventListener('click', closeModal);
    document.getElementById('m-cancel').addEventListener('click', closeModal);
    document.getElementById('m-import-confirm').addEventListener('click', async () => {
      try {
        const parsed = JSON.parse(document.getElementById('rule-json-input').value);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of list) {
          if (!item || !item.name) throw new Error('规则缺少 name 字段');
          await storage.upsertPlatform(item);
        }
        closeModal();
        await loadState();
      } catch (err) {
        alert('JSON 解析或导入失败：' + err.message);
      }
    });
  }

  // ==================== HELPERS & GLOBAL ACTIONS ====================
  function showSyncBar(msg, autoHideMs) {
    syncTextEl.textContent = msg;
    syncBarEl.classList.remove('hidden');
    clearTimeout(showSyncBar._t);
    if (autoHideMs) {
      showSyncBar._t = setTimeout(() => syncBarEl.classList.add('hidden'), autoHideMs);
    }
  }

  async function triggerSyncAll() {
    if (ui.syncing) return;
    const urls = (state.platforms || []).filter((p) => p.enabled && p.creatorUrl).map((p) => p.creatorUrl);
    if (urls.length === 0) {
      showSyncBar('没有已启用且配置了网址的平台，请先在「平台管理」中启用。', 4000);
      return;
    }
    const perm = await storage.requestOriginPermissions(urls);
    if (!perm.granted) {
      showSyncBar('未授予站点访问权限，已取消批量同步。你也可以在「平台管理」中单独同步某个平台。', 5000);
      return;
    }
    ui.syncing = true;
    const btn = document.getElementById('btn-sync-all');
    btn.disabled = true;
    showSyncBar('正在依次同步已启用的平台，请稍候...');
    try {
      const res = await chrome.runtime.sendMessage({ type: 'SYNC_ALL' });
      if (res && res.ok) {
        showSyncBar(`同步完成：${res.successPlatforms} 个平台获取到数据，共提取 ${res.totalExtracted} 篇文章`, 5000);
      } else {
        showSyncBar('同步出错：' + ((res && res.error) || '未知错误'), 5000);
      }
    } finally {
      ui.syncing = false;
      btn.disabled = false;
      await loadState();
    }
  }

  function downloadTextFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportArticlesCsv(list) {
    const platMap = getPlatformMap();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const headers = ['平台', '标题', '链接', '阅读量', '点赞数', '收藏数', '评论数', '发布时间', '最近同步时间'];
    const rows = list.map((a) => {
      const p = platMap.get(a.platformId);
      return [
        esc(p ? p.name : a.platformId),
        esc(a.title),
        esc(a.url),
        a.views || 0,
        a.likes || 0,
        a.collects || 0,
        a.comments || 0,
        esc(a.publishTime || ''),
        esc(parser.formatDateTime(a.updatedAt))
      ].join(',');
    });
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    downloadTextFile(`creator-pulse-articles-${parser.formatDateKey(Date.now())}.csv`, csv, 'text/csv;charset=utf-8');
  }

  // Global bindings
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.view = btn.getAttribute('data-view');
      renderCurrentView();
    });
  });

  document.getElementById('btn-sync-all').addEventListener('click', triggerSyncAll);
  document.getElementById('btn-add-platform').addEventListener('click', () => openPlatformModal(null));
  document.getElementById('btn-clear-demo').addEventListener('click', async () => {
    await storage.clearArticlesAndSnapshots();
    await loadState();
  });
  document.getElementById('btn-theme-toggle').addEventListener('click', async () => {
    const next = state.settings.theme === 'dark' ? 'light' : 'dark';
    await storage.saveSettings({ theme: next });
    applyTheme(next);
  });
  document.getElementById('btn-open-about').addEventListener('click', openAboutModal);

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === 'SYNC_PROGRESS') {
      showSyncBar(msg.message, msg.status === 'done' ? 4500 : 0);
      if (msg.status === 'done') loadState();
    } else if (msg.type === 'DATA_UPDATED') {
      loadState();
    }
  });

  chrome.storage.onChanged.addListener(() => {
    if (!ui.syncing) loadState();
  });

  window.addEventListener('resize', () => {
    if (ui.view === 'overview' || ui.view === 'trends') renderCurrentView();
  });

  await loadState();
})();
