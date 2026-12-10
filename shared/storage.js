(function (root) {
  if (root.CreatorPulseStorage) return;

  const STORAGE_KEYS = {
    PLATFORMS: 'cp_platforms',
    ARTICLES: 'cp_articles',
    SNAPSHOTS: 'cp_snapshots',
    SYNC_LOGS: 'cp_sync_logs',
    SETTINGS: 'cp_settings',
    DEMO_MODE: 'cp_demo_mode'
  };

  function getParser() {
    return root.CreatorPulseParser;
  }

  function getDefaults() {
    return root.CreatorPulseDefaults;
  }

  async function storageGet(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(keys, (res) => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve(res);
      });
    });
  }

  async function storageSet(data) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.set(data, () => {
        if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
        else resolve();
      });
    });
  }

  async function ensureInitialized() {
    const res = await storageGet([
      STORAGE_KEYS.PLATFORMS,
      STORAGE_KEYS.ARTICLES,
      STORAGE_KEYS.SNAPSHOTS,
      STORAGE_KEYS.SYNC_LOGS,
      STORAGE_KEYS.SETTINGS
    ]);
    const updates = {};
    if (!Array.isArray(res[STORAGE_KEYS.PLATFORMS]) || res[STORAGE_KEYS.PLATFORMS].length === 0) {
      updates[STORAGE_KEYS.PLATFORMS] = getDefaults().cloneDefaults();
    }
    if (!res[STORAGE_KEYS.ARTICLES] || typeof res[STORAGE_KEYS.ARTICLES] !== 'object') {
      updates[STORAGE_KEYS.ARTICLES] = {};
    }
    if (!Array.isArray(res[STORAGE_KEYS.SNAPSHOTS])) {
      updates[STORAGE_KEYS.SNAPSHOTS] = [];
    }
    if (!Array.isArray(res[STORAGE_KEYS.SYNC_LOGS])) {
      updates[STORAGE_KEYS.SYNC_LOGS] = [];
    }
    if (!res[STORAGE_KEYS.SETTINGS] || typeof res[STORAGE_KEYS.SETTINGS] !== 'object') {
      updates[STORAGE_KEYS.SETTINGS] = { ...getDefaults().DEFAULT_SETTINGS };
    }
    if (Object.keys(updates).length > 0) {
      await storageSet(updates);
    }
  }

  async function getAllState() {
    await ensureInitialized();
    const res = await storageGet(Object.values(STORAGE_KEYS));
    return {
      platforms: res[STORAGE_KEYS.PLATFORMS] || [],
      articles: res[STORAGE_KEYS.ARTICLES] || {},
      snapshots: res[STORAGE_KEYS.SNAPSHOTS] || [],
      syncLogs: res[STORAGE_KEYS.SYNC_LOGS] || [],
      settings: { ...getDefaults().DEFAULT_SETTINGS, ...(res[STORAGE_KEYS.SETTINGS] || {}) },
      demoMode: Boolean(res[STORAGE_KEYS.DEMO_MODE])
    };
  }

  async function getPlatforms() {
    await ensureInitialized();
    const res = await storageGet([STORAGE_KEYS.PLATFORMS]);
    return res[STORAGE_KEYS.PLATFORMS] || [];
  }

  async function savePlatforms(platforms) {
    await storageSet({ [STORAGE_KEYS.PLATFORMS]: platforms });
    return platforms;
  }

  async function upsertPlatform(platformData) {
    const platforms = await getPlatforms();
    const idx = platforms.findIndex((p) => p.id === platformData.id);
    if (idx >= 0) {
      platforms[idx] = {
        ...platforms[idx],
        ...platformData,
        rules: {
          ...(platforms[idx].rules || {}),
          ...(platformData.rules || {})
        }
      };
    } else {
      const id = platformData.id || `custom_${Date.now()}`;
      const palette = getDefaults().PLATFORM_COLORS;
      platforms.push({
        id,
        name: platformData.name || '未命名平台',
        color: platformData.color || palette[platforms.length % palette.length],
        icon: platformData.icon || (platformData.name ? platformData.name.slice(0, 1) : '站'),
        creatorUrl: platformData.creatorUrl || '',
        urlPattern: platformData.urlPattern || '',
        enabled: platformData.enabled !== false,
        builtin: Boolean(platformData.builtin),
        waitMs: Number(platformData.waitMs) || 2800,
        autoScroll: Boolean(platformData.autoScroll),
        notes: platformData.notes || '',
        rules: {
          itemSelector: '',
          titleSelector: '',
          urlSelector: '',
          publishTimeSelector: '',
          viewsSelector: '',
          likesSelector: '',
          collectsSelector: '',
          commentsSelector: '',
          ...(platformData.rules || {})
        },
        lastSyncAt: null,
        lastSyncCount: 0,
        lastSyncStatus: null
      });
    }
    await savePlatforms(platforms);
    return platforms.find((p) => p.id === (platformData.id || platforms[platforms.length - 1].id));
  }

  async function deletePlatform(platformId, alsoDeleteArticles) {
    const state = await getAllState();
    const platforms = state.platforms.filter((p) => p.id !== platformId);
    const updates = { [STORAGE_KEYS.PLATFORMS]: platforms };
    if (alsoDeleteArticles) {
      const nextArticles = {};
      Object.entries(state.articles).forEach(([k, art]) => {
        if (art.platformId !== platformId) nextArticles[k] = art;
      });
      updates[STORAGE_KEYS.ARTICLES] = nextArticles;
      updates[STORAGE_KEYS.SNAPSHOTS] = state.snapshots.filter((s) => s.platformId !== platformId);
    }
    await storageSet(updates);
  }

  async function deleteArticle(articleKey) {
    const state = await getAllState();
    if (state.articles[articleKey]) {
      delete state.articles[articleKey];
      await storageSet({ [STORAGE_KEYS.ARTICLES]: state.articles });
    }
  }

  async function saveSettings(partial) {
    const state = await getAllState();
    const next = { ...state.settings, ...partial };
    await storageSet({ [STORAGE_KEYS.SETTINGS]: next });
    return next;
  }

  /**
   * Merge newly extracted articles for a platform into local storage,
   * compute deltas, record per-article history & platform snapshot.
   */
  async function savePlatformExtraction(platformId, extractedList, meta) {
    const parser = getParser();
    const state = await getAllState();
    const now = Date.now();
    const dateKey = parser.formatDateKey(now);

    const articles = { ...state.articles };
    const existingByTitle = new Map();
    Object.entries(articles).forEach(([k, art]) => {
      if (art.platformId === platformId && art.title) {
        existingByTitle.set(parser.normalizeTitle(art.title).toLowerCase(), k);
      }
    });

    let addedCount = 0;
    let updatedCount = 0;

    for (const raw of extractedList || []) {
      const title = parser.normalizeTitle(raw.title);
      if (!title) continue;

      const url = raw.url ? parser.normalizeUrl(raw.url) : '';
      let key = parser.generateArticleKey(platformId, url, title);

      // Reconcile if previously saved without URL (or URL changed format)
      if (!articles[key]) {
        const matchedKey = existingByTitle.get(title.toLowerCase());
        if (matchedKey && articles[matchedKey]) {
          if (url && !articles[matchedKey].url) {
            // Upgrade key to URL-based key while keeping history
            articles[key] = { ...articles[matchedKey], key, url };
            delete articles[matchedKey];
            existingByTitle.set(title.toLowerCase(), key);
          } else {
            key = matchedKey;
          }
        }
      }

      const views = parser.parseMetricNumber(raw.views);
      const likes = parser.parseMetricNumber(raw.likes);
      const collects = parser.parseMetricNumber(raw.collects);
      const comments = parser.parseMetricNumber(raw.comments);

      const prev = articles[key];
      if (!prev) {
        const v = views ?? 0;
        const l = likes ?? 0;
        const c = collects ?? 0;
        const cm = comments ?? 0;
        articles[key] = {
          key,
          platformId,
          title,
          url,
          publishTime: raw.publishTime || '',
          views: v,
          likes: l,
          collects: c,
          comments: cm,
          prevViews: v,
          prevLikes: l,
          prevCollects: c,
          prevComments: cm,
          firstSeenAt: now,
          updatedAt: now,
          history: [{ ts: now, date: dateKey, views: v, likes: l, collects: c, comments: cm }]
        };
        existingByTitle.set(title.toLowerCase(), key);
        addedCount++;
      } else {
        const nextViews = views !== null ? views : prev.views;
        const nextLikes = likes !== null ? likes : prev.likes;
        const nextCollects = collects !== null ? collects : prev.collects;
        const nextComments = comments !== null ? comments : prev.comments;

        const changed =
          nextViews !== prev.views ||
          nextLikes !== prev.likes ||
          nextCollects !== prev.collects ||
          nextComments !== prev.comments;

        const history = Array.isArray(prev.history) ? [...prev.history] : [];
        const lastPoint = history[history.length - 1];

        // Preserve previous baseline for delta display:
        // If metrics changed or it's a new day, shift prev* to previous values
        let prevViews = prev.prevViews ?? prev.views;
        let prevLikes = prev.prevLikes ?? prev.likes;
        let prevCollects = prev.prevCollects ?? prev.collects;
        let prevComments = prev.prevComments ?? prev.comments;

        if (changed) {
          prevViews = prev.views;
          prevLikes = prev.likes;
          prevCollects = prev.collects;
          prevComments = prev.comments;
        }

        if (lastPoint && lastPoint.date === dateKey) {
          history[history.length - 1] = {
            ts: now,
            date: dateKey,
            views: nextViews,
            likes: nextLikes,
            collects: nextCollects,
            comments: nextComments
          };
        } else {
          history.push({
            ts: now,
            date: dateKey,
            views: nextViews,
            likes: nextLikes,
            collects: nextCollects,
            comments: nextComments
          });
          if (history.length > 180) history.splice(0, history.length - 180);
        }

        articles[key] = {
          ...prev,
          title,
          url: url || prev.url,
          publishTime: raw.publishTime || prev.publishTime,
          views: nextViews,
          likes: nextLikes,
          collects: nextCollects,
          comments: nextComments,
          prevViews,
          prevLikes,
          prevCollects,
          prevComments,
          updatedAt: now,
          history
        };
        updatedCount++;
      }
    }

    // Recompute totals for this platform for the snapshot
    let articleCount = 0;
    let totalViews = 0;
    let totalLikes = 0;
    let totalCollects = 0;
    let totalComments = 0;
    Object.values(articles).forEach((art) => {
      if (art.platformId === platformId) {
        articleCount++;
        totalViews += art.views || 0;
        totalLikes += art.likes || 0;
        totalCollects += art.collects || 0;
        totalComments += art.comments || 0;
      }
    });

    const snapshots = [...state.snapshots];
    if ((extractedList || []).length > 0) {
      // Update same-day snapshot for this platform or append new day
      const sameDayIdx = snapshots.findIndex(
        (s) => s.platformId === platformId && s.date === dateKey
      );
      const snap = {
        ts: now,
        date: dateKey,
        platformId,
        articleCount,
        totalViews,
        totalLikes,
        totalCollects,
        totalComments
      };
      if (sameDayIdx >= 0) snapshots[sameDayIdx] = snap;
      else snapshots.push(snap);
      if (snapshots.length > 1000) snapshots.splice(0, snapshots.length - 1000);
    }

    // Update platform status
    const platforms = state.platforms.map((p) => {
      if (p.id !== platformId) return p;
      return {
        ...p,
        lastSyncAt: now,
        lastSyncCount: (extractedList || []).length,
        lastSyncStatus: (extractedList || []).length > 0 ? 'ok' : (meta && meta.error ? 'error' : 'empty')
      };
    });

    const platformName = (platforms.find((p) => p.id === platformId) || {}).name || platformId;
    const syncLogs = [
      {
        ts: now,
        platformId,
        platformName,
        extractedCount: (extractedList || []).length,
        addedCount,
        updatedCount,
        status: (extractedList || []).length > 0 ? 'ok' : (meta && meta.error ? 'error' : 'empty'),
        message: (meta && meta.message) || ''
      },
      ...state.syncLogs
    ].slice(0, 60);

    await storageSet({
      [STORAGE_KEYS.PLATFORMS]: platforms,
      [STORAGE_KEYS.ARTICLES]: articles,
      [STORAGE_KEYS.SNAPSHOTS]: snapshots,
      [STORAGE_KEYS.SYNC_LOGS]: syncLogs
    });

    return {
      extractedCount: (extractedList || []).length,
      addedCount,
      updatedCount,
      totalArticlesForPlatform: articleCount
    };
  }

  /**
   * Generate realistic demo data across all 4 built-in platforms over 10 days
   * so users can preview dashboard charts immediately.
   */
  async function loadDemoData() {
    const parser = getParser();
    await ensureInitialized();
    const state = await getAllState();
    const now = Date.now();
    const dayMs = 86400000;

    const demoArticlesSeed = [
      {
        platformId: 'juejin',
        title: '深入理解 Chrome Manifest V3 插件架构与通信机制',
        url: 'https://juejin.cn/post/7300000000000000001',
        publishTime: '2026-11-28',
        base: [6420, 186, 294, 42],
        daily: [280, 9, 14, 2]
      },
      {
        platformId: 'juejin',
        title: '前端性能优化实战：首屏加载时间从 4.2s 压到 0.9s 的完整复盘',
        url: 'https://juejin.cn/post/7300000000000000002',
        publishTime: '2026-11-20',
        base: [12840, 412, 688, 76],
        daily: [420, 14, 21, 3]
      },
      {
        platformId: 'juejin',
        title: '手写一个零依赖的轻量级 Canvas 图表引擎',
        url: 'https://juejin.cn/post/7300000000000000003',
        publishTime: '2026-12-03',
        base: [3150, 95, 142, 19],
        daily: [190, 7, 11, 1]
      },
      {
        platformId: 'zhihu',
        title: '程序员如何搭建自己的多平台内容数据监控系统？',
        url: 'https://zhuanlan.zhihu.com/p/700000001',
        publishTime: '2026-11-25',
        base: [9530, 328, 415, 64],
        daily: [360, 12, 18, 3]
      },
      {
        platformId: 'zhihu',
        title: '为什么我放弃了全自动爬虫，改用浏览器插件监控创作数据？',
        url: 'https://zhuanlan.zhihu.com/p/700000002',
        publishTime: '2026-12-01',
        base: [5280, 214, 260, 49],
        daily: [240, 11, 13, 2]
      },
      {
        platformId: 'nowcoder',
        title: '2026 秋招大厂前端一面二面高频手写题整理（附完整解析）',
        url: 'https://www.nowcoder.com/discuss/700000001',
        publishTime: '2026-11-18',
        base: [8760, 275, 530, 88],
        daily: [310, 10, 22, 4]
      },
      {
        platformId: 'nowcoder',
        title: '双非本如何靠开源项目与技术博客拿到大厂实习 Offer',
        url: 'https://www.nowcoder.com/discuss/700000002',
        publishTime: '2026-12-02',
        base: [4120, 146, 218, 53],
        daily: [175, 6, 9, 2]
      },
      {
        platformId: 'xiaohongshu',
        title: '程序员自制神器！一个插件看全网文章阅读点赞数据',
        url: 'https://www.xiaohongshu.com/explore/670000000000000000000001',
        publishTime: '2026-12-01',
        base: [15420, 892, 1120, 134],
        daily: [680, 42, 56, 7]
      },
      {
        platformId: 'xiaohongshu',
        title: '自媒体多平台同步分发避坑指南，看完少走半年弯路',
        url: 'https://www.xiaohongshu.com/explore/670000000000000000000002',
        publishTime: '2026-11-26',
        base: [7890, 435, 610, 62],
        daily: [290, 18, 25, 3]
      }
    ];

    const articles = {};
    const snapshotsMap = new Map();

    const days = 10;
    demoArticlesSeed.forEach((seed, idx) => {
      const key = parser.generateArticleKey(seed.platformId, seed.url, seed.title);
      const history = [];
      for (let d = days - 1; d >= 0; d--) {
        const ts = now - d * dayMs;
        const date = parser.formatDateKey(ts);
        const step = days - 1 - d;
        const jitter = ((idx + step) % 3) * 0.08 + 0.92;
        const views = Math.round(seed.base[0] + seed.daily[0] * step * jitter);
        const likes = Math.round(seed.base[1] + seed.daily[1] * step * jitter);
        const collects = Math.round(seed.base[2] + seed.daily[2] * step * jitter);
        const comments = Math.round(seed.base[3] + seed.daily[3] * step * jitter);
        history.push({ ts, date, views, likes, collects, comments });

        const snapKey = `${seed.platformId}::${date}`;
        const cur = snapshotsMap.get(snapKey) || {
          ts,
          date,
          platformId: seed.platformId,
          articleCount: 0,
          totalViews: 0,
          totalLikes: 0,
          totalCollects: 0,
          totalComments: 0
        };
        cur.articleCount += 1;
        cur.totalViews += views;
        cur.totalLikes += likes;
        cur.totalCollects += collects;
        cur.totalComments += comments;
        snapshotsMap.set(snapKey, cur);
      }

      const last = history[history.length - 1];
      const prev = history[history.length - 2] || last;
      articles[key] = {
        key,
        platformId: seed.platformId,
        title: seed.title,
        url: seed.url,
        publishTime: seed.publishTime,
        views: last.views,
        likes: last.likes,
        collects: last.collects,
        comments: last.comments,
        prevViews: prev.views,
        prevLikes: prev.likes,
        prevCollects: prev.collects,
        prevComments: prev.comments,
        firstSeenAt: history[0].ts,
        updatedAt: now,
        history
      };
    });

    const snapshots = Array.from(snapshotsMap.values()).sort((a, b) => a.ts - b.ts);
    const platforms = state.platforms.map((p) => {
      const count = demoArticlesSeed.filter((s) => s.platformId === p.id).length;
      return count > 0
        ? { ...p, lastSyncAt: now, lastSyncCount: count, lastSyncStatus: 'ok' }
        : p;
    });

    const syncLogs = [
      {
        ts: now,
        platformId: 'demo',
        platformName: '演示数据集',
        extractedCount: demoArticlesSeed.length,
        addedCount: demoArticlesSeed.length,
        updatedCount: 0,
        status: 'ok',
        message: '已加载 4 个平台的 10 天模拟演示数据'
      }
    ];

    await storageSet({
      [STORAGE_KEYS.PLATFORMS]: platforms,
      [STORAGE_KEYS.ARTICLES]: articles,
      [STORAGE_KEYS.SNAPSHOTS]: snapshots,
      [STORAGE_KEYS.SYNC_LOGS]: syncLogs,
      [STORAGE_KEYS.DEMO_MODE]: true
    });
  }

  async function clearArticlesAndSnapshots() {
    const state = await getAllState();
    const platforms = state.platforms.map((p) => ({
      ...p,
      lastSyncAt: null,
      lastSyncCount: 0,
      lastSyncStatus: null
    }));
    await storageSet({
      [STORAGE_KEYS.PLATFORMS]: platforms,
      [STORAGE_KEYS.ARTICLES]: {},
      [STORAGE_KEYS.SNAPSHOTS]: [],
      [STORAGE_KEYS.SYNC_LOGS]: [],
      [STORAGE_KEYS.DEMO_MODE]: false
    });
  }

  async function exportBackupJson() {
    const state = await getAllState();
    return JSON.stringify(
      {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        ...state
      },
      null,
      2
    );
  }

  async function importBackupJson(jsonString, mode) {
    const data = JSON.parse(jsonString);
    if (!data || typeof data !== 'object') {
      throw new Error('无效的备份 JSON 格式');
    }
    if (mode === 'replace') {
      await storageSet({
        [STORAGE_KEYS.PLATFORMS]: Array.isArray(data.platforms) && data.platforms.length
          ? data.platforms
          : getDefaults().cloneDefaults(),
        [STORAGE_KEYS.ARTICLES]: data.articles && typeof data.articles === 'object' ? data.articles : {},
        [STORAGE_KEYS.SNAPSHOTS]: Array.isArray(data.snapshots) ? data.snapshots : [],
        [STORAGE_KEYS.SYNC_LOGS]: Array.isArray(data.syncLogs) ? data.syncLogs : [],
        [STORAGE_KEYS.SETTINGS]: { ...getDefaults().DEFAULT_SETTINGS, ...(data.settings || {}) },
        [STORAGE_KEYS.DEMO_MODE]: false
      });
      return;
    }

    // Merge mode
    const cur = await getAllState();
    const platformMap = new Map(cur.platforms.map((p) => [p.id, p]));
    (data.platforms || []).forEach((p) => {
      if (p && p.id) platformMap.set(p.id, { ...(platformMap.get(p.id) || {}), ...p });
    });

    const mergedArticles = { ...cur.articles, ...(data.articles || {}) };
    const snapMap = new Map(cur.snapshots.map((s) => [`${s.platformId}::${s.date}`, s]));
    (data.snapshots || []).forEach((s) => {
      if (s && s.platformId && s.date) snapMap.set(`${s.platformId}::${s.date}`, s);
    });

    await storageSet({
      [STORAGE_KEYS.PLATFORMS]: Array.from(platformMap.values()),
      [STORAGE_KEYS.ARTICLES]: mergedArticles,
      [STORAGE_KEYS.SNAPSHOTS]: Array.from(snapMap.values()).sort((a, b) => a.ts - b.ts),
      [STORAGE_KEYS.DEMO_MODE]: false
    });
  }

  async function resetDefaultPlatforms() {
    const state = await getAllState();
    const custom = state.platforms.filter((p) => !p.builtin);
    const builtins = getDefaults().cloneDefaults();
    await savePlatforms([...builtins, ...custom]);
  }

  /**
   * Check whether optional host permissions are already granted for the given URLs.
   */
  async function hasOriginPermissions(urls) {
    const origins = getParser().getOriginPatternsForUrls(urls);
    if (origins.length === 0) return true;
    if (!chrome.permissions || !chrome.permissions.contains) return true;
    return new Promise((resolve) => {
      chrome.permissions.contains({ origins }, (granted) => {
        if (chrome.runtime.lastError) resolve(false);
        else resolve(Boolean(granted));
      });
    });
  }

  /**
   * Request optional host permissions for the given URLs.
   * Must be called directly inside a user gesture (e.g. click handler).
   */
  async function requestOriginPermissions(urls) {
    const origins = getParser().getOriginPatternsForUrls(urls);
    if (origins.length === 0) return { granted: true, origins: [] };
    const already = await hasOriginPermissions(urls);
    if (already) return { granted: true, origins };
    if (!chrome.permissions || !chrome.permissions.request) {
      return { granted: true, origins };
    }
    return new Promise((resolve) => {
      chrome.permissions.request({ origins }, (granted) => {
        if (chrome.runtime.lastError) {
          resolve({ granted: false, origins, error: chrome.runtime.lastError.message });
        } else {
          resolve({ granted: Boolean(granted), origins });
        }
      });
    });
  }

  async function removeOriginPermissions(urls) {
    const origins = getParser().getOriginPatternsForUrls(urls);
    if (origins.length === 0 || !chrome.permissions || !chrome.permissions.remove) return false;
    return new Promise((resolve) => {
      chrome.permissions.remove({ origins }, (removed) => {
        if (chrome.runtime.lastError) resolve(false);
        else resolve(Boolean(removed));
      });
    });
  }

  root.CreatorPulseStorage = {
    STORAGE_KEYS,
    ensureInitialized,
    getAllState,
    getPlatforms,
    savePlatforms,
    upsertPlatform,
    deletePlatform,
    deleteArticle,
    saveSettings,
    savePlatformExtraction,
    loadDemoData,
    clearArticlesAndSnapshots,
    exportBackupJson,
    importBackupJson,
    resetDefaultPlatforms,
    hasOriginPermissions,
    requestOriginPermissions,
    removeOriginPermissions
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
