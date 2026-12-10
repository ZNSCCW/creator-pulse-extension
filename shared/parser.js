(function (root) {
  if (root.CreatorPulseParser) return;

  /**
   * Parse metric numbers from messy Chinese/English web UI strings.
   * Examples:
   *   "1.2万" -> 12000
   *   "3.45w+" -> 34500
   *   "2.8k" -> 2800
   *   "阅读 1,234" -> 1234
   *   "10.5亿" -> 1050000000
   *   "--" / "" -> null
   */
  function parseMetricNumber(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? Math.round(raw) : null;
    }
    const text = String(raw).replace(/\s+/g, ' ').trim();
    if (!text || text === '-' || text === '--' || text === '暂无') return null;

    // Match number with optional decimal and optional unit (万/w/千/k/亿/m)
    const match = text.match(/(\d[\d,]*(?:\.\d+)?)\s*([万wW千kK亿mM])?/);
    if (!match) return null;

    const numStr = match[1].replace(/,/g, '');
    const base = parseFloat(numStr);
    if (!Number.isFinite(base)) return null;

    const unit = (match[2] || '').toLowerCase();
    let multiplier = 1;
    if (unit === '万' || unit === 'w') multiplier = 10000;
    else if (unit === '千' || unit === 'k') multiplier = 1000;
    else if (unit === '亿') multiplier = 100000000;
    else if (unit === 'm') multiplier = 1000000;

    return Math.round(base * multiplier);
  }

  /**
   * Normalize a potentially relative URL against a base URL.
   */
  function normalizeUrl(href, baseUrl) {
    if (!href) return '';
    const trimmed = String(href).trim();
    if (!trimmed || trimmed.startsWith('javascript:') || trimmed === '#') return '';
    try {
      const u = new URL(trimmed, baseUrl || (typeof location !== 'undefined' ? location.href : undefined));
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.href;
    } catch {
      return '';
    }
  }

  /**
   * Strip volatile tracking query parameters to create a stable canonical URL key.
   */
  function canonicalizeUrl(urlStr) {
    if (!urlStr) return '';
    try {
      const u = new URL(urlStr);
      // Keep meaningful id params if present, drop common tracking params
      const dropPrefixes = ['utm_', 'spm', 'from', 'source', 'vd_source', 'xsec_'];
      const kept = [];
      u.searchParams.forEach((val, key) => {
        const lower = key.toLowerCase();
        const shouldDrop = dropPrefixes.some((p) => lower.startsWith(p));
        if (!shouldDrop) kept.push([key, val]);
      });
      kept.sort((a, b) => a[0].localeCompare(b[0]));
      const query = kept.length ? '?' + kept.map(([k, v]) => `${k}=${v}`).join('&') : '';
      return `${u.origin}${u.pathname.replace(/\/+$/, '')}${query}`;
    } catch {
      return String(urlStr).trim();
    }
  }

  /**
   * Normalize article title for matching / fallback key generation.
   */
  function normalizeTitle(title) {
    return String(title || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Generate a stable deduplication key for an article within a platform.
   */
  function generateArticleKey(platformId, url, title) {
    const cleanUrl = canonicalizeUrl(url);
    if (cleanUrl) {
      return `${platformId}::url::${cleanUrl}`;
    }
    const cleanTitle = normalizeTitle(title).toLowerCase();
    return `${platformId}::title::${cleanTitle}`;
  }

  /**
   * Format a timestamp into YYYY-MM-DD (local time).
   */
  function formatDateKey(ts) {
    const d = ts ? new Date(ts) : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  /**
   * Format a timestamp into YYYY-MM-DD HH:mm.
   */
  function formatDateTime(ts) {
    if (!ts) return '从未同步';
    const d = new Date(ts);
    const date = formatDateKey(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${date} ${hh}:${mm}`;
  }

  /**
   * Format large numbers cleanly for UI display (e.g., 12345 -> "1.23万" or "12,345").
   */
  function formatNumber(n, compact) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '-';
    const val = Number(n);
    if (compact) {
      if (Math.abs(val) >= 100000000) return (val / 100000000).toFixed(2).replace(/\.?0+$/, '') + '亿';
      if (Math.abs(val) >= 10000) return (val / 10000).toFixed(2).replace(/\.?0+$/, '') + '万';
    }
    return val.toLocaleString('zh-CN');
  }

  /**
   * Check whether a page URL matches a platform's urlPattern (supports comma-separated substrings or wildcard *).
   */
  function matchUrlPattern(pageUrl, pattern) {
    if (!pageUrl || !pattern) return false;
    const patterns = String(pattern)
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const lowerUrl = pageUrl.toLowerCase();
    return patterns.some((p) => {
      const lowerP = p.toLowerCase();
      if (lowerP.includes('*')) {
        const escaped = lowerP.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
        try {
          return new RegExp(escaped, 'i').test(pageUrl);
        } catch {
          return false;
        }
      }
      return lowerUrl.includes(lowerP);
    });
  }

  /**
   * Build a Chrome MV3 match pattern for on-demand host permission requests.
   * Examples:
   *   "https://www.zhihu.com/creator/..." -> "https://*.zhihu.com/*"
   *   "https://creator.xiaohongshu.com/..." -> "https://*.xiaohongshu.com/*"
   *   "https://mp.example.com.cn/..." -> "https://*.example.com.cn/*"
   *   "http://localhost:3000/posts" -> "http://localhost/*"
   */
  function getOriginPatternForUrl(urlStr) {
    if (!urlStr) return null;
    try {
      const u = new URL(urlStr);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      const host = u.hostname.toLowerCase();
      const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':');
      if (host === 'localhost' || isIp || !host.includes('.')) {
        return `${u.protocol}//${host}/*`;
      }
      const parts = host.split('.');
      const twoLevelSuffixes = new Set([
        'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn',
        'co.uk', 'org.uk', 'co.jp', 'com.hk', 'com.tw', 'com.au'
      ]);
      const lastTwo = parts.slice(-2).join('.');
      let rootDomain;
      if (parts.length >= 3 && twoLevelSuffixes.has(lastTwo)) {
        rootDomain = parts.slice(-3).join('.');
      } else {
        rootDomain = lastTwo;
      }
      return `${u.protocol}//*.${rootDomain}/*`;
    } catch {
      return null;
    }
  }

  /**
   * Deduplicate origin match patterns for a list of URLs.
   */
  function getOriginPatternsForUrls(urls) {
    const set = new Set();
    (urls || []).forEach((u) => {
      const pat = getOriginPatternForUrl(u);
      if (pat) set.add(pat);
    });
    return Array.from(set);
  }

  /**
   * Escape HTML special characters to prevent XSS in rendered templates.
   */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  root.CreatorPulseParser = {
    parseMetricNumber,
    normalizeUrl,
    canonicalizeUrl,
    normalizeTitle,
    generateArticleKey,
    formatDateKey,
    formatDateTime,
    formatNumber,
    matchUrlPattern,
    getOriginPatternForUrl,
    getOriginPatternsForUrls,
    escapeHtml
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
