(async function () {
  const parser = window.CreatorPulseParser;
  const storage = window.CreatorPulseStorage;

  const statusBanner = document.getElementById('status-banner');
  const pageMatchArea = document.getElementById('page-match-area');
  const platformListEl = document.getElementById('platform-list');

  let activeTab = null;
  let state = null;

  function showStatus(msg, type = 'info') {
    statusBanner.textContent = msg;
    statusBanner.className = `status-banner ${type}`;
  }

  function isRestrictedUrl(url) {
    if (!url) return true;
    return /^(chrome|edge|about|chrome-extension|moz-extension|view-source|devtools):/i.test(url);
  }

  async function refresh() {
    state = await storage.getAllState();
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tabs[0] || null;

    renderSummary();
    renderCurrentPageSection();
    renderPlatformList();
  }

  function renderSummary() {
    const articles = Object.values(state.articles || {});
    let totalViews = 0;
    let totalLikes = 0;
    articles.forEach((a) => {
      totalViews += a.views || 0;
      totalLikes += a.likes || 0;
    });
    document.getElementById('stat-articles').textContent = articles.length;
    document.getElementById('stat-views').textContent = parser.formatNumber(totalViews, true);
    document.getElementById('stat-likes').textContent = parser.formatNumber(totalLikes, true);
  }

  function renderCurrentPageSection() {
    if (!activeTab || isRestrictedUrl(activeTab.url)) {
      pageMatchArea.innerHTML = `
        <div style="color:#64748B;font-size:12px;">
          当前为浏览器内部页面。打开任意平台创作者后台后，即可直接采集或点选添加新平台。
        </div>
      `;
      return;
    }

    const matched = state.platforms.find((p) => parser.matchUrlPattern(activeTab.url, p.urlPattern));
    if (matched) {
      pageMatchArea.innerHTML = `
        <div class="match-badge">
          <span class="dot" style="background:${parser.escapeHtml(matched.color)}"></span>
          <span>已匹配平台：${parser.escapeHtml(matched.name)}</span>
        </div>
        <div class="btn-row">
          <button id="btn-capture-now" class="btn btn-primary">⚡ 采集当前页</button>
          <button id="btn-capture-scroll" class="btn btn-secondary" title="自动向下滚动加载更多文章再采集">滚动采集</button>
        </div>
        <div class="btn-row">
          <button id="btn-calibrate" class="btn btn-secondary" style="flex:1">🎯 可视化校准此平台规则</button>
        </div>
      `;

      document.getElementById('btn-capture-now').addEventListener('click', () => handleCapture(matched.id, false));
      document.getElementById('btn-capture-scroll').addEventListener('click', () => handleCapture(matched.id, true));
      document.getElementById('btn-calibrate').addEventListener('click', () => handleStartPicker(matched.id));
    } else {
      const optionsHtml = state.platforms
        .map((p) => `<option value="${parser.escapeHtml(p.id)}">${parser.escapeHtml(p.name)}</option>`)
        .join('');

      pageMatchArea.innerHTML = `
        <div style="color:#475569;font-size:12px;">
          当前网站尚未配置采集规则，可用可视化点选 10 秒添加为新平台：
        </div>
        <button id="btn-add-custom" class="btn btn-primary">🎯 将当前页添加为新平台（点选规则）</button>
        <div class="select-row">
          <select id="manual-platform-select">${optionsHtml}</select>
          <button id="btn-force-capture" class="btn btn-secondary">按此规则采集</button>
        </div>
      `;

      document.getElementById('btn-add-custom').addEventListener('click', () => handleStartPicker(null));
      document.getElementById('btn-force-capture').addEventListener('click', () => {
        const pid = document.getElementById('manual-platform-select').value;
        handleCapture(pid, false);
      });
    }
  }

  function renderPlatformList() {
    const countsByPlatform = {};
    Object.values(state.articles || {}).forEach((art) => {
      countsByPlatform[art.platformId] = (countsByPlatform[art.platformId] || 0) + 1;
    });

    platformListEl.innerHTML = state.platforms
      .map((p) => {
        const count = countsByPlatform[p.id] || 0;
        const syncText = p.lastSyncAt ? `上次 ${parser.formatDateTime(p.lastSyncAt).slice(5)}` : '尚未同步';
        return `
          <div class="platform-row">
            <div class="platform-left">
              <span class="platform-icon" style="background:${parser.escapeHtml(p.color)}">${parser.escapeHtml(p.icon || p.name.slice(0, 1))}</span>
              <div class="platform-meta">
                <div class="platform-name">${parser.escapeHtml(p.name)}</div>
                <div class="platform-sub">${count} 篇 · ${syncText}</div>
              </div>
            </div>
            <button class="mini-action" data-sync-id="${parser.escapeHtml(p.id)}">同步</button>
          </div>
        `;
      })
      .join('');

    platformListEl.querySelectorAll('[data-sync-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const pid = btn.getAttribute('data-sync-id');
        const plat = state.platforms.find((p) => p.id === pid);
        if (!plat || !plat.creatorUrl) {
          showStatus('该平台尚未配置创作者中心网址', 'error');
          return;
        }
        const perm = await storage.requestOriginPermissions([plat.creatorUrl]);
        if (!perm.granted) {
          showStatus('你取消了该站点的访问授权；你也可以手动打开创作者页后点「采集当前页」。', 'error');
          return;
        }
        btn.disabled = true;
        btn.textContent = '同步中...';
        showStatus('正在打开并采集平台数据...', 'info');
        const res = await chrome.runtime.sendMessage({ type: 'SYNC_PLATFORM', platformId: pid });
        if (res && res.ok) {
          showStatus(
            res.extractedCount > 0
              ? `「${res.platformName}」同步完成：提取 ${res.extractedCount} 篇（新增 ${res.addedCount}）`
              : `「${res.platformName}」未提取到文章，已为你打开页面以便登录或校准规则`,
            res.extractedCount > 0 ? 'ok' : 'error'
          );
        } else {
          showStatus('同步失败：' + ((res && res.error) || '未知错误'), 'error');
        }
        await refresh();
      });
    });
  }

  async function handleCapture(platformId, autoScroll) {
    showStatus(autoScroll ? '正在滚动页面并采集数据...' : '正在采集当前页面数据...', 'info');
    const res = await chrome.runtime.sendMessage({
      type: 'CAPTURE_TAB',
      tabId: activeTab.id,
      platformId,
      options: { autoScroll }
    });
    if (res && res.ok) {
      if (res.extractedCount > 0) {
        showStatus(`采集成功！共提取 ${res.extractedCount} 篇文章（新增 ${res.addedCount}）`, 'ok');
      } else {
        showStatus('未匹配到文章，请确认页面已加载完成，或点「可视化校准规则」重新点选。', 'error');
      }
      await refresh();
    } else {
      showStatus('采集失败：' + ((res && res.error) || '未知错误'), 'error');
    }
  }

  async function handleStartPicker(platformId) {
    const res = await chrome.runtime.sendMessage({
      type: 'START_PICKER',
      tabId: activeTab.id,
      platformId
    });
    if (res && res.ok) {
      window.close();
    } else {
      showStatus('启动点选器失败：' + ((res && res.error) || '未知错误'), 'error');
    }
  }

  document.getElementById('btn-open-dashboard').addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'OPEN_DASHBOARD' });
    window.close();
  });

  document.getElementById('btn-sync-all').addEventListener('click', async () => {
    const urls = (state.platforms || []).filter((p) => p.enabled && p.creatorUrl).map((p) => p.creatorUrl);
    if (urls.length === 0) {
      showStatus('没有已启用且配置了网址的平台', 'error');
      return;
    }
    const perm = await storage.requestOriginPermissions(urls);
    if (!perm.granted) {
      showStatus('未授予站点访问权限，已取消批量同步。你也可以单独同步某个平台。', 'error');
      return;
    }
    const btn = document.getElementById('btn-sync-all');
    btn.disabled = true;
    showStatus('正在依次同步全部已启用平台，请稍候...', 'info');
    const res = await chrome.runtime.sendMessage({ type: 'SYNC_ALL' });
    btn.disabled = false;
    if (res && res.ok) {
      showStatus(`同步完成：${res.successPlatforms} 个平台成功，共提取 ${res.totalExtracted} 篇文章`, 'ok');
      await refresh();
    } else {
      showStatus('批量同步失败：' + ((res && res.error) || '未知错误'), 'error');
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'SYNC_PROGRESS') {
      showStatus(msg.message, msg.status === 'done' ? 'ok' : 'info');
      if (msg.status === 'done') refresh();
    }
  });

  await refresh();
})();
