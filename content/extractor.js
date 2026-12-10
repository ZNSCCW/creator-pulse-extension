(function () {
  if (window.__CreatorPulseExtractor) return;

  function getParser() {
    return window.CreatorPulseParser;
  }

  /**
   * Split comma-separated CSS selectors while respecting [...] and (...).
   */
  function splitSelectors(selectorStr) {
    if (!selectorStr) return [];
    const result = [];
    let current = '';
    let bracketDepth = 0;
    let parenDepth = 0;
    let inQuote = null;

    for (let i = 0; i < selectorStr.length; i++) {
      const ch = selectorStr[i];
      if (inQuote) {
        current += ch;
        if (ch === inQuote && selectorStr[i - 1] !== '\\') inQuote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inQuote = ch;
        current += ch;
      } else if (ch === '[') {
        bracketDepth++;
        current += ch;
      } else if (ch === ']') {
        bracketDepth = Math.max(0, bracketDepth - 1);
        current += ch;
      } else if (ch === '(') {
        parenDepth++;
        current += ch;
      } else if (ch === ')') {
        parenDepth = Math.max(0, parenDepth - 1);
        current += ch;
      } else if (ch === ',' && bracketDepth === 0 && parenDepth === 0) {
        const trimmed = current.trim();
        if (trimmed) result.push(trimmed);
        current = '';
      } else {
        current += ch;
      }
    }
    const last = current.trim();
    if (last) result.push(last);
    return result;
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 || rect.height > 0;
  }

  function queryAllItems(selectorStr) {
    const selectors = splitSelectors(selectorStr);
    for (const sel of selectors) {
      try {
        const raw = Array.from(document.querySelectorAll(sel));
        const visible = raw.filter((el) => {
          if (el.closest('#cp-picker-host') || el.closest('#cp-toast-host')) return false;
          return isElementVisible(el);
        });
        // Remove nested matches (keep outermost matched item)
        const deduped = visible.filter((el) => !visible.some((other) => other !== el && other.contains(el)));
        if (deduped.length > 0) {
          return { selectorUsed: sel, elements: deduped };
        }
      } catch {
        // Ignore invalid CSS selector and try next fallback
      }
    }
    return { selectorUsed: '', elements: [] };
  }

  function queryFirst(rootEl, selectorStr) {
    const selectors = splitSelectors(selectorStr);
    for (const sel of selectors) {
      try {
        const el = rootEl.querySelector(sel);
        if (el) return el;
      } catch {
        // Ignore invalid selector
      }
    }
    return null;
  }

  function extractText(el) {
    if (!el) return '';
    const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt) return txt;
    return (el.getAttribute('title') || el.getAttribute('aria-label') || '').trim();
  }

  /**
   * Keyword-based fallback metric extraction inside a card element.
   * Handles patterns like "阅读 1.2万", "1.2万 阅读", "点赞·35", or adjacent label/value spans.
   */
  function extractMetricByKeywords(cardEl, keywords) {
    if (!keywords || !keywords.length) return null;
    const parser = getParser();
    const cardText = (cardEl.innerText || cardEl.textContent || '').replace(/\u00a0/g, ' ');

    for (const kw of keywords) {
      const esc = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Pattern 1: keyword followed by number (e.g. "阅读 1.2万" or "点赞：42")
      const reAfter = new RegExp(`${esc}\\s*[:：·•]?\\s*(\\d[\\d,]*(?:\\.\\d+)?\\s*[万wW千kK亿mM]?)`);
      const mAfter = cardText.match(reAfter);
      if (mAfter) {
        const val = parser.parseMetricNumber(mAfter[1]);
        if (val !== null) return val;
      }
      // Pattern 2: number followed by keyword (e.g. "1.2万 阅读" or "42 赞同")
      const reBefore = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?\\s*[万wW千kK亿mM]?)\\s*[:：·•]?\\s*${esc}`);
      const mBefore = cardText.match(reBefore);
      if (mBefore) {
        const val = parser.parseMetricNumber(mBefore[1]);
        if (val !== null) return val;
      }
    }
    return null;
  }

  function extractFieldMetric(cardEl, selectorStr, keywords) {
    const parser = getParser();
    if (selectorStr) {
      const el = queryFirst(cardEl, selectorStr);
      if (el) {
        const parsed = parser.parseMetricNumber(extractText(el));
        if (parsed !== null) return parsed;
      }
    }
    if (keywords && keywords.length) {
      return extractMetricByKeywords(cardEl, keywords);
    }
    return null;
  }

  function extractUrl(cardEl, titleEl, urlSelector) {
    const parser = getParser();
    if (urlSelector) {
      const el = queryFirst(cardEl, urlSelector);
      const link = el ? (el.tagName === 'A' ? el : el.closest('a') || el.querySelector('a')) : null;
      if (link && link.getAttribute('href')) {
        const normalized = parser.normalizeUrl(link.getAttribute('href'), location.href);
        if (normalized) return normalized;
      }
    }
    if (titleEl) {
      const link = titleEl.tagName === 'A' ? titleEl : titleEl.closest('a') || titleEl.querySelector('a');
      if (link && link.getAttribute('href')) {
        const normalized = parser.normalizeUrl(link.getAttribute('href'), location.href);
        if (normalized) return normalized;
      }
    }
    const firstAnchor = cardEl.querySelector('a[href]');
    if (firstAnchor) {
      const normalized = parser.normalizeUrl(firstAnchor.getAttribute('href'), location.href);
      if (normalized) return normalized;
    }
    return '';
  }

  function extractFromCurrentDom(platform) {
    const parser = getParser();
    const rules = (platform && platform.rules) || {};
    const { selectorUsed, elements } = queryAllItems(rules.itemSelector);
    const articles = [];
    const seenTitles = new Set();

    for (const card of elements) {
      const titleEl = rules.titleSelector ? queryFirst(card, rules.titleSelector) : null;
      const title = parser.normalizeTitle(extractText(titleEl));
      if (!title) continue;

      const url = extractUrl(card, titleEl, rules.urlSelector);
      const dedupeKey = url || title.toLowerCase();
      if (seenTitles.has(dedupeKey)) continue;
      seenTitles.add(dedupeKey);

      const kw = rules.metricKeywords || {};
      const views = extractFieldMetric(card, rules.viewsSelector, kw.views);
      const likes = extractFieldMetric(card, rules.likesSelector, kw.likes);
      const collects = extractFieldMetric(card, rules.collectsSelector, kw.collects);
      const comments = extractFieldMetric(card, rules.commentsSelector, kw.comments);
      const publishTimeEl = rules.publishTimeSelector ? queryFirst(card, rules.publishTimeSelector) : null;
      const publishTime = extractText(publishTimeEl);

      articles.push({
        title,
        url,
        publishTime,
        views,
        likes,
        collects,
        comments
      });
    }

    return {
      articles,
      matchedCardCount: elements.length,
      selectorUsed,
      pageUrl: location.href,
      pageTitle: document.title
    };
  }

  async function autoScrollPage(steps) {
    const count = Math.min(Math.max(Number(steps) || 3, 1), 6);
    let lastHeight = document.documentElement.scrollHeight;
    for (let i = 0; i < count; i++) {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
      await new Promise((r) => setTimeout(r, 700));
      const newHeight = document.documentElement.scrollHeight;
      if (newHeight <= lastHeight) break;
      lastHeight = newHeight;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    await new Promise((r) => setTimeout(r, 300));
  }

  async function runExtraction(platform, options) {
    if (options && options.autoScroll) {
      await autoScrollPage(options.scrollSteps || 3);
    }
    return extractFromCurrentDom(platform);
  }

  function showToast(message, type) {
    let host = document.getElementById('cp-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'cp-toast-host';
      host.style.cssText = 'position:fixed;top:20px;right:20px;z-index:2147483647;pointer-events:none;';
      document.documentElement.appendChild(host);
      host.attachShadow({ mode: 'open' });
    }
    const shadow = host.shadowRoot;
    const bg =
      type === 'error'
        ? '#DC2626'
        : type === 'warning'
        ? '#D97706'
        : '#0F172A';
    const dot =
      type === 'error'
        ? '#FCA5A5'
        : type === 'warning'
        ? '#FDE68A'
        : '#34D399';

    shadow.innerHTML = `
      <style>
        .toast {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
          background: ${bg};
          color: #FFFFFF;
          padding: 12px 16px;
          border-radius: 10px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.25);
          font-size: 13px;
          line-height: 1.5;
          display: flex;
          align-items: center;
          gap: 10px;
          max-width: 360px;
          animation: cpFadeIn 0.2s ease-out;
        }
        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: ${dot};
          flex-shrink: 0;
        }
        @keyframes cpFadeIn {
          from { opacity: 0; transform: translateY(-8px); }
          to { opacity: 1; transform: translateY(0); }
        }
      </style>
      <div class="toast"><span class="dot"></span><span></span></div>
    `;
    shadow.querySelector('.toast span:last-child').textContent = message;

    clearTimeout(window.__cpToastTimer);
    window.__cpToastTimer = setTimeout(() => {
      if (host && host.parentNode) host.parentNode.removeChild(host);
    }, 4000);
  }

  window.__CreatorPulseExtractor = {
    splitSelectors,
    queryAllItems,
    queryFirst,
    extractFromCurrentDom,
    runExtraction,
    showToast
  };
})();
