importScripts('shared/parser.js', 'shared/default-platforms.js', 'shared/storage.js');

chrome.runtime.onInstalled.addListener(() => {
  CreatorPulseStorage.ensureInitialized().catch(console.error);
});

function broadcastProgress(payload) {
  chrome.runtime.sendMessage({ type: 'SYNC_PROGRESS', ...payload }).catch(() => {});
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRestrictedUrl(url) {
  if (!url) return true;
  return /^(chrome|edge|about|chrome-extension|moz-extension|view-source|devtools):/i.test(url);
}

async function waitForTabComplete(tabId, timeoutMs = 20000) {
  const tab = await chrome.tabs.get(tabId);
  if (tab && tab.status === 'complete') return;

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        finish();
      }
    };
    const timer = setTimeout(finish, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function ensureExtractorInjected(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['shared/parser.js', 'content/extractor.js']
    });
  } catch (err) {
    const msg = (err && err.message) || String(err);
    if (/cannot access|permission|host/i.test(msg)) {
      throw new Error('尚未获得该站点的访问授权。请点击同步按钮并在浏览器弹窗中允许访问该域名，或手动打开页面后点击插件图标「采集当前页」。');
    }
    throw err;
  }
}

async function executeExtractionInTab(tabId, platform, options) {
  await ensureExtractorInjected(tabId);
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    args: [platform, options || {}],
    func: async (plat, opts) => {
      if (!window.__CreatorPulseExtractor) {
        return { error: '采集脚本未加载成功' };
      }
      return await window.__CreatorPulseExtractor.runExtraction(plat, opts);
    }
  });
  return (results && results[0] && results[0].result) || { error: '未收到页面返回数据' };
}

async function showPageToast(tabId, message, type) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [message, type || 'ok'],
      func: (msg, t) => {
        if (window.__CreatorPulseExtractor) {
          window.__CreatorPulseExtractor.showToast(msg, t);
        }
      }
    });
  } catch {
    // Ignore if tab was closed or restricted
  }
}

async function captureTab(tabId, platformId, options = {}) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab || isRestrictedUrl(tab.url)) {
    throw new Error('当前页面是浏览器内置页面，无法采集。请切换到具体的网站创作者页面。');
  }

  const platforms = await CreatorPulseStorage.getPlatforms();
  let platform = platformId ? platforms.find((p) => p.id === platformId) : null;
  if (!platform) {
    platform = platforms.find((p) => CreatorPulseParser.matchUrlPattern(tab.url, p.urlPattern));
  }
  if (!platform) {
    throw new Error('当前页面尚未匹配任何平台规则，请点击「可视化点选添加新平台」。');
  }

  const extracted = await executeExtractionInTab(tabId, platform, options);
  if (extracted.error) {
    throw new Error(extracted.error);
  }

  const saved = await CreatorPulseStorage.savePlatformExtraction(platform.id, extracted.articles, {
    message: extracted.articles.length > 0
      ? `从页面提取 ${extracted.articles.length} 篇文章`
      : '未匹配到文章，可能需要登录或校准采集规则'
  });

  if (extracted.articles.length > 0) {
    await showPageToast(
      tabId,
      `CreatorPulse：已同步「${platform.name}」${extracted.articles.length} 篇文章（新增 ${saved.addedCount}）`,
      'ok'
    );
  } else {
    await showPageToast(
      tabId,
      `CreatorPulse：「${platform.name}」未提取到文章，请检查是否已登录，或点击插件「可视化校准规则」`,
      'warning'
    );
  }

  return {
    ok: true,
    platformId: platform.id,
    platformName: platform.name,
    ...saved,
    matchedCardCount: extracted.matchedCardCount
  };
}

async function syncPlatform(platformId, options = {}) {
  const state = await CreatorPulseStorage.getAllState();
  const platform = state.platforms.find((p) => p.id === platformId);
  if (!platform) throw new Error('未找到对应的平台配置');
  if (!platform.creatorUrl) throw new Error(`平台「${platform.name}」未配置创作者后台网址`);

  const hasPerm = await CreatorPulseStorage.hasOriginPermissions([platform.creatorUrl]);
  if (!hasPerm) {
    const errMsg = `尚未授权访问「${platform.name}」对应域名，请重新点击同步并在提示中允许授权。`;
    await CreatorPulseStorage.savePlatformExtraction(platform.id, [], { error: true, message: errMsg });
    return { ok: false, platformId: platform.id, platformName: platform.name, error: errMsg };
  }

  const allTabs = await chrome.tabs.query({});
  const existingTab = allTabs.find(
    (t) => t.url && !isRestrictedUrl(t.url) && CreatorPulseParser.matchUrlPattern(t.url, platform.urlPattern)
  );

  let targetTab = existingTab;
  let createdBySync = false;

  if (!targetTab) {
    targetTab = await chrome.tabs.create({
      url: platform.creatorUrl,
      active: Boolean(options.focusTab)
    });
    createdBySync = true;
    await waitForTabComplete(targetTab.id, 22000);
    await sleep(platform.waitMs || state.settings.defaultWaitMs || 2800);
  } else {
    await waitForTabComplete(targetTab.id, 10000);
    await sleep(600);
  }

  let res;
  try {
    res = await captureTab(targetTab.id, platform.id, {
      autoScroll: Boolean(options.autoScroll || platform.autoScroll)
    });
  } catch (err) {
    await CreatorPulseStorage.savePlatformExtraction(platform.id, [], {
      error: true,
      message: err.message
    });
    return {
      ok: false,
      platformId: platform.id,
      platformName: platform.name,
      error: err.message
    };
  }

  if (createdBySync) {
    if (res.extractedCount > 0 && state.settings.closeTabAfterSync) {
      try {
        await chrome.tabs.remove(targetTab.id);
      } catch {}
    } else if (res.extractedCount === 0 && !options.batch) {
      // Focus the opened tab so user can log in or calibrate
      try {
        await chrome.tabs.update(targetTab.id, { active: true });
      } catch {}
    }
  }

  return res;
}

async function syncAllPlatforms() {
  const state = await CreatorPulseStorage.getAllState();
  const targets = state.platforms.filter((p) => p.enabled && p.creatorUrl);
  const results = [];

  broadcastProgress({ status: 'running', current: 0, total: targets.length, message: '准备开始同步...' });

  for (let i = 0; i < targets.length; i++) {
    const plat = targets[i];
    broadcastProgress({
      status: 'running',
      current: i + 1,
      total: targets.length,
      platformId: plat.id,
      platformName: plat.name,
      message: `正在同步 ${plat.name} (${i + 1}/${targets.length})...`
    });
    const r = await syncPlatform(plat.id, { batch: true, focusTab: false });
    results.push(r);
  }

  const totalExtracted = results.reduce((sum, r) => sum + (r.extractedCount || 0), 0);
  const successPlatforms = results.filter((r) => r.ok && r.extractedCount > 0).length;

  broadcastProgress({
    status: 'done',
    current: targets.length,
    total: targets.length,
    message: `同步完成：${successPlatforms}/${targets.length} 个平台有数据，共提取 ${totalExtracted} 篇`,
    results
  });

  return { ok: true, results, totalExtracted, successPlatforms };
}

async function startPickerOnTab(tabId, existingPlatform) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab || isRestrictedUrl(tab.url)) {
    throw new Error('无法在浏览器内置页面启动点选器，请先打开目标网站的创作者页面。');
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['shared/parser.js', 'content/extractor.js', 'content/picker.js']
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [existingPlatform || null],
      func: (plat) => {
        if (window.__CreatorPulsePicker) {
          window.__CreatorPulsePicker.open(plat);
        }
      }
    });
  } catch (err) {
    const msg = (err && err.message) || String(err);
    if (/cannot access|permission|host/i.test(msg)) {
      throw new Error('尚未获得该站点的访问授权。请允许访问该网站域名，或在已打开该网页时直接点击工具栏插件图标启动点选器。');
    }
    throw err;
  }
  return { ok: true };
}

async function openUrlAndStartPicker(url, existingPlatform) {
  const targetUrl = url || (existingPlatform && existingPlatform.creatorUrl);
  if (!targetUrl) throw new Error('请先提供要打开的目标网址');

  const tab = await chrome.tabs.create({ url: targetUrl, active: true });
  await waitForTabComplete(tab.id, 22000);
  await sleep(1500);
  await startPickerOnTab(tab.id, existingPlatform);
  return { ok: true, tabId: tab.id };
}

async function openDashboard() {
  const dashUrl = chrome.runtime.getURL('dashboard/dashboard.html');
  const tabs = await chrome.tabs.query({ url: dashUrl + '*' });
  if (tabs.length > 0) {
    await chrome.tabs.update(tabs[0].id, { active: true });
    if (tabs[0].windowId) {
      await chrome.windows.update(tabs[0].windowId, { focused: true });
    }
    return { ok: true, tabId: tabs[0].id };
  }
  const created = await chrome.tabs.create({ url: dashUrl, active: true });
  return { ok: true, tabId: created.id };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg && msg.type) {
      case 'OPEN_DASHBOARD':
        return await openDashboard();

      case 'CAPTURE_TAB':
        return await captureTab(msg.tabId, msg.platformId, msg.options);

      case 'SYNC_PLATFORM':
        return await syncPlatform(msg.platformId, msg.options);

      case 'SYNC_ALL':
        return await syncAllPlatforms();

      case 'START_PICKER': {
        let existing = null;
        if (msg.platformId) {
          const platforms = await CreatorPulseStorage.getPlatforms();
          existing = platforms.find((p) => p.id === msg.platformId) || null;
        }
        return await startPickerOnTab(msg.tabId, existing);
      }

      case 'OPEN_AND_START_PICKER': {
        let existing = msg.platform || null;
        if (!existing && msg.platformId) {
          const platforms = await CreatorPulseStorage.getPlatforms();
          existing = platforms.find((p) => p.id === msg.platformId) || null;
        }
        return await openUrlAndStartPicker(msg.url, existing);
      }

      case 'SAVE_PICKER_RULE': {
        const savedPlat = await CreatorPulseStorage.upsertPlatform(msg.platform);
        let extractionResult = null;
        if (Array.isArray(msg.articles) && msg.articles.length > 0) {
          extractionResult = await CreatorPulseStorage.savePlatformExtraction(
            savedPlat.id,
            msg.articles,
            { message: '通过可视化点选器保存并采集' }
          );
        }
        chrome.runtime.sendMessage({ type: 'DATA_UPDATED' }).catch(() => {});
        return { ok: true, platform: savedPlat, extractionResult };
      }

      default:
        return { ok: false, error: '未知的消息类型' };
    }
  })()
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ ok: false, error: err.message || String(err) }));

  return true;
});
