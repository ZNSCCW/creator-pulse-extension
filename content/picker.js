(function () {
  if (window.__CreatorPulsePicker) return;

  const FIELD_STEPS = [
    { key: 'itemSelector', label: '文章卡片', required: true, hint: '点击页面中任意一篇文章所在的整张卡片（选完可点 ↑ 扩大 / ↓ 缩小 精确调整）' },
    { key: 'titleSelector', label: '文章标题', required: true, hint: '在任意文章卡片内，点击文章标题文字' },
    { key: 'viewsSelector', label: '阅读量', required: false, hint: '点击卡片内的阅读/浏览数字（如该平台无此项可跳过）' },
    { key: 'likesSelector', label: '点赞数', required: false, hint: '点击卡片内的点赞/赞同数字（可选）' },
    { key: 'collectsSelector', label: '收藏数', required: false, hint: '点击卡片内的收藏数字（可选）' },
    { key: 'commentsSelector', label: '评论数', required: false, hint: '点击卡片内的评论数字（可选）' },
    { key: 'publishTimeSelector', label: '发布时间', required: false, hint: '点击卡片内的发布日期/时间（可选）' }
  ];

  const COLORS = ['#1E80FF', '#0066FF', '#00BC9B', '#FF2442', '#7C3AED', '#EA580C', '#0D9488', '#DB2777'];

  let state = {
    active: false,
    pickingPaused: false,
    currentStepIndex: 0,
    selectedCardEl: null,
    panelSide: 'right',
    showAdvanced: false,
    platform: null
  };

  let hostEl = null;
  let shadow = null;
  let overlayEl = null;
  let hoverBox = null;
  let cardBoxesContainer = null;

  function cssEscape(str) {
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(str);
    }
    return String(str).replace(/([!"#$%&'()*+,.\/:;<=>?@[\\\]^`{|}~])/g, '\\$1');
  }

  /**
   * Filter out volatile hashed class names (e.g. css-1ab2c3, sc-dfg34, _a1b2c3d).
   */
  function getStableClasses(el) {
    if (!el || !el.classList) return [];
    return Array.from(el.classList).filter((cls) => {
      if (!cls || cls.length > 42) return false;
      if (/^(css|sc|jsx|svelte|tw|el-id)-[a-z0-9_-]+$/i.test(cls)) return false;
      if (/^_[a-z0-9]{5,}$/i.test(cls)) return false;
      if (/[0-9a-f]{7,}/i.test(cls)) return false;
      if (/^(active|selected|hover|focus|open|checked|is-|has-)/.test(cls)) return false;
      if (/[:\[\]\/]/.test(cls)) return false;
      return true;
    });
  }

  /**
   * Build a clean single-element selector fragment (tag + up to 2 stable classes).
   */
  function buildSimpleSegment(el) {
    const tag = el.tagName.toLowerCase();
    const classes = getStableClasses(el).slice(0, 2);
    if (classes.length > 0) {
      return `${tag}.${classes.map(cssEscape).join('.')}`;
    }
    return tag;
  }

  /**
   * Find the best repeating card element starting from the clicked element.
   */
  function inferCardElement(clickedEl) {
    let cur = clickedEl;
    let best = clickedEl;
    for (let depth = 0; depth < 8 && cur && cur !== document.body && cur !== document.documentElement; depth++) {
      const parent = cur.parentElement;
      if (!parent) break;
      const seg = buildSimpleSegment(cur);
      let sameSiblings = 0;
      for (const child of parent.children) {
        if (child.tagName === cur.tagName) {
          const childSeg = buildSimpleSegment(child);
          if (childSeg === seg || (cur.className && child.className === cur.className)) {
            sameSiblings++;
          }
        }
      }
      const rect = cur.getBoundingClientRect();
      if (sameSiblings >= 2 && rect.height >= 28 && rect.width >= 150) {
        best = cur;
        // Prefer larger article-card-sized repeating rows over tiny icon spans
        if (rect.height >= 55 && rect.width >= 260) {
          return cur;
        }
      }
      cur = parent;
    }
    return best;
  }

  /**
   * Generate a general CSS selector for the article card so it matches all sibling cards on the page.
   */
  function generateCardSelector(cardEl) {
    if (!cardEl || cardEl === document.body) return '';
    const classes = getStableClasses(cardEl);
    const tag = cardEl.tagName.toLowerCase();

    // Try 1: single or double stable class on card
    for (let len = 1; len <= Math.min(2, classes.length); len++) {
      const sel = '.' + classes.slice(0, len).map(cssEscape).join('.');
      try {
        const matches = document.querySelectorAll(sel);
        if (matches.length >= 2 && Array.from(matches).includes(cardEl)) {
          return sel;
        }
      } catch {}
    }

    // Try 2: parent class/tag + direct child tag/class
    const parent = cardEl.parentElement;
    if (parent && parent !== document.body) {
      const parentClasses = getStableClasses(parent);
      const childSeg = buildSimpleSegment(cardEl);
      if (parentClasses.length > 0) {
        const sel = `.${cssEscape(parentClasses[0])} > ${childSeg}`;
        try {
          const matches = document.querySelectorAll(sel);
          if (matches.length >= 2 && Array.from(matches).includes(cardEl)) {
            return sel;
          }
        } catch {}
      }
      if (parent.id && !/[0-9]{5,}/.test(parent.id)) {
        const sel = `#${cssEscape(parent.id)} > ${childSeg}`;
        try {
          const matches = document.querySelectorAll(sel);
          if (matches.length >= 1) return sel;
        } catch {}
      }
      // Build 2-3 level structural path
      const parts = [childSeg];
      let p = parent;
      for (let i = 0; i < 3 && p && p !== document.body; i++) {
        const pClasses = getStableClasses(p);
        if (pClasses.length > 0) {
          parts.unshift(`.${cssEscape(pClasses[0])}`);
          break;
        }
        parts.unshift(p.tagName.toLowerCase());
        p = p.parentElement;
      }
      return parts.join(' > ');
    }

    return classes.length ? `${tag}.${cssEscape(classes[0])}` : tag;
  }

  /**
   * Generate a relative CSS selector from `cardEl` down to `targetEl`.
   */
  function generateRelativeSelector(cardEl, targetEl) {
    if (!cardEl || !targetEl || cardEl === targetEl) return '';
    if (!cardEl.contains(targetEl)) return '';

    const tag = targetEl.tagName.toLowerCase();
    const classes = getStableClasses(targetEl);

    // Try 1: unique class inside card
    for (const cls of classes) {
      const sel = `.${cssEscape(cls)}`;
      try {
        const matches = cardEl.querySelectorAll(sel);
        if (matches.length === 1 && matches[0] === targetEl) {
          return sel;
        }
      } catch {}
    }

    // Try 2: tag + first class
    if (classes.length > 0) {
      const sel = `${tag}.${cssEscape(classes[0])}`;
      try {
        const matches = cardEl.querySelectorAll(sel);
        if (matches.length === 1 && matches[0] === targetEl) {
          return sel;
        }
      } catch {}
    }

    // Try 3: build exact structural path up to cardEl (using :nth-of-type when siblings share tag/class)
    const segments = [];
    let cur = targetEl;
    while (cur && cur !== cardEl) {
      const parent = cur.parentElement;
      if (!parent) break;
      const curTag = cur.tagName.toLowerCase();
      const curClasses = getStableClasses(cur);

      let seg = curClasses.length ? `${curTag}.${cssEscape(curClasses[0])}` : curTag;

      // Check if parent has multiple children matching `seg`
      const sameMatching = Array.from(parent.children).filter((ch) => {
        try {
          return ch.matches(seg);
        } catch {
          return false;
        }
      });
      if (sameMatching.length > 1) {
        const sameTag = Array.from(parent.children).filter((ch) => ch.tagName === cur.tagName);
        const nthIndex = sameTag.indexOf(cur) + 1;
        seg = `${curTag}:nth-of-type(${nthIndex})`;
      }

      segments.unshift(seg);

      // Early exit if current tail selector is already unique inside cardEl
      const candidate = segments.join(' > ');
      try {
        const found = cardEl.querySelectorAll(candidate);
        if (found.length === 1 && found[0] === targetEl) {
          return candidate;
        }
      } catch {}

      cur = parent;
    }

    return segments.join(' > ');
  }

  function createOverlay() {
    if (overlayEl) return;
    overlayEl = document.createElement('div');
    overlayEl.id = 'cp-picker-overlay-host';
    overlayEl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645;';

    cardBoxesContainer = document.createElement('div');
    overlayEl.appendChild(cardBoxesContainer);

    hoverBox = document.createElement('div');
    hoverBox.style.cssText =
      'position:fixed;display:none;pointer-events:none;border:2px solid #2563EB;background:rgba(37,99,235,0.12);border-radius:4px;transition:all 0.05s ease;box-sizing:border-box;';
    overlayEl.appendChild(hoverBox);

    document.documentElement.appendChild(overlayEl);
  }

  function refreshCardHighlights() {
    if (!cardBoxesContainer) return;
    cardBoxesContainer.innerHTML = '';
    const sel = state.platform && state.platform.rules && state.platform.rules.itemSelector;
    if (!sel || !window.__CreatorPulseExtractor) return;

    const { elements } = window.__CreatorPulseExtractor.queryAllItems(sel);
    const maxDraw = Math.min(elements.length, 30);
    for (let i = 0; i < maxDraw; i++) {
      const rect = elements[i].getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      const box = document.createElement('div');
      box.style.cssText = `
        position:fixed;
        left:${rect.left}px;
        top:${rect.top}px;
        width:${rect.width}px;
        height:${rect.height}px;
        border:2px dashed #10B981;
        background:rgba(16,185,129,0.06);
        border-radius:6px;
        pointer-events:none;
        box-sizing:border-box;
      `;
      cardBoxesContainer.appendChild(box);
    }
  }

  function getMatchedCardForTarget(targetEl) {
    const itemSel = state.platform.rules.itemSelector;
    if (!itemSel || !window.__CreatorPulseExtractor) return null;
    const { elements } = window.__CreatorPulseExtractor.queryAllItems(itemSel);
    for (const card of elements) {
      if (card === targetEl || card.contains(targetEl)) {
        return card;
      }
    }
    return null;
  }

  function onMouseMove(e) {
    if (!state.active || state.pickingPaused) {
      if (hoverBox) hoverBox.style.display = 'none';
      return;
    }
    const target = e.target;
    if (!target || (hostEl && (target === hostEl || hostEl.contains(target)))) {
      if (hoverBox) hoverBox.style.display = 'none';
      return;
    }
    const rect = target.getBoundingClientRect();
    hoverBox.style.display = 'block';
    hoverBox.style.left = `${rect.left}px`;
    hoverBox.style.top = `${rect.top}px`;
    hoverBox.style.width = `${rect.width}px`;
    hoverBox.style.height = `${rect.height}px`;
    const isCardStep = state.currentStepIndex === 0;
    hoverBox.style.borderColor = isCardStep ? '#2563EB' : '#F59E0B';
    hoverBox.style.background = isCardStep ? 'rgba(37,99,235,0.12)' : 'rgba(245,158,11,0.16)';
  }

  function onClickCapture(e) {
    if (!state.active || state.pickingPaused) return;
    const target = e.target;
    if (!target || (hostEl && (target === hostEl || hostEl.contains(target)))) return;

    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const step = FIELD_STEPS[state.currentStepIndex];
    if (!step) return;

    if (step.key === 'itemSelector') {
      const cardEl = inferCardElement(target);
      state.selectedCardEl = cardEl;
      state.platform.rules.itemSelector = generateCardSelector(cardEl);
      advanceToNextUnfilledStep();
    } else {
      const cardEl = getMatchedCardForTarget(target);
      if (!cardEl) {
        showPanelNotice('请点击绿色虚线框（文章卡片）内部的元素！或先重新点选「文章卡片」。', true);
        return;
      }
      state.selectedCardEl = cardEl;
      const relSel = generateRelativeSelector(cardEl, target);
      if (!relSel) {
        showPanelNotice('未能生成子元素选择器，请尝试点击更具体的文字或数字节点。', true);
        return;
      }
      state.platform.rules[step.key] = relSel;
      // If picking title and target is or contains an <a>, also record urlSelector automatically
      if (step.key === 'titleSelector') {
        const anchor = target.tagName === 'A' ? target : target.closest('a') || target.querySelector('a');
        if (anchor && cardEl.contains(anchor)) {
          state.platform.rules.urlSelector = generateRelativeSelector(cardEl, anchor);
        }
      }
      advanceToNextUnfilledStep();
    }

    renderPanel();
    refreshCardHighlights();
  }

  function onKeyDown(e) {
    if (!state.active) return;
    if (e.key === 'Escape') {
      state.pickingPaused = !state.pickingPaused;
      if (hoverBox) hoverBox.style.display = 'none';
      renderPanel();
    }
  }

  function onScrollOrResize() {
    if (state.active) refreshCardHighlights();
  }

  function advanceToNextUnfilledStep() {
    for (let i = state.currentStepIndex + 1; i < FIELD_STEPS.length; i++) {
      if (!state.platform.rules[FIELD_STEPS[i].key]) {
        state.currentStepIndex = i;
        return;
      }
    }
    if (state.currentStepIndex + 1 < FIELD_STEPS.length) {
      state.currentStepIndex = state.currentStepIndex + 1;
    }
  }

  function showPanelNotice(msg, isError) {
    if (!shadow) return;
    const notice = shadow.getElementById('cp-notice');
    if (!notice) return;
    notice.textContent = msg;
    notice.className = isError ? 'notice error' : 'notice ok';
    notice.style.display = 'block';
    clearTimeout(notice._t);
    notice._t = setTimeout(() => {
      notice.style.display = 'none';
    }, 3500);
  }

  function expandOrShrinkCard(delta) {
    if (!state.selectedCardEl) {
      const res = window.__CreatorPulseExtractor.queryAllItems(state.platform.rules.itemSelector);
      if (res.elements.length > 0) state.selectedCardEl = res.elements[0];
    }
    if (!state.selectedCardEl) return;

    if (delta > 0) {
      const parent = state.selectedCardEl.parentElement;
      if (parent && parent !== document.body && parent !== document.documentElement) {
        state.selectedCardEl = parent;
        state.platform.rules.itemSelector = generateCardSelector(parent);
        renderPanel();
        refreshCardHighlights();
      }
    } else if (delta < 0) {
      const child = Array.from(state.selectedCardEl.children).find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 80 && r.height > 20;
      });
      if (child) {
        state.selectedCardEl = child;
        state.platform.rules.itemSelector = generateCardSelector(child);
        renderPanel();
        refreshCardHighlights();
      }
    }
  }

  function createPanelHost() {
    if (hostEl) return;
    hostEl = document.createElement('div');
    hostEl.id = 'cp-picker-host';
    hostEl.style.cssText = 'position:fixed;top:16px;right:16px;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;';
    document.documentElement.appendChild(hostEl);
    shadow = hostEl.attachShadow({ mode: 'open' });
  }

  function buildDefaultPlatformForCurrentPage(existing) {
    if (existing) {
      return JSON.parse(JSON.stringify(existing));
    }
    const host = location.hostname.replace(/^www\./, '');
    const pathPrefix = location.pathname.split('/').slice(0, 3).join('/');
    const shortName = host.split('.')[0];
    const displayName = document.title ? document.title.split(/[-_|—]/)[0].trim().slice(0, 10) || shortName : shortName;
    return {
      id: `custom_${Date.now()}`,
      name: displayName,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      icon: displayName.slice(0, 1) || '站',
      creatorUrl: location.href,
      urlPattern: `${host}${pathPrefix}`,
      enabled: true,
      builtin: false,
      waitMs: 2800,
      autoScroll: false,
      notes: '通过可视化点选器创建',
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
  }

  function renderPanel() {
    if (!shadow || !state.platform) return;
    hostEl.style.right = state.panelSide === 'right' ? '16px' : 'auto';
    hostEl.style.left = state.panelSide === 'left' ? '16px' : 'auto';

    const p = state.platform;
    const step = FIELD_STEPS[state.currentStepIndex] || FIELD_STEPS[0];
    const preview = window.__CreatorPulseExtractor.extractFromCurrentDom(p);
    const parser = window.CreatorPulseParser;

    const stepsHtml = FIELD_STEPS.map((s, idx) => {
      const val = p.rules[s.key];
      const isCurrent = idx === state.currentStepIndex && !state.pickingPaused;
      return `
        <div class="step-pill ${isCurrent ? 'active' : ''} ${val ? 'done' : ''}" data-step-idx="${idx}">
          <span class="step-dot">${val ? '✓' : idx + 1}</span>
          <span class="step-name">${s.label}${s.required ? '*' : ''}</span>
          ${val ? `<button class="clear-btn" data-clear-key="${s.key}" title="清空">×</button>` : ''}
        </div>
      `;
    }).join('');

    const previewRows = preview.articles.slice(0, 5).map((art) => `
      <tr>
        <td class="td-title" title="${parser.escapeHtml(art.title)}">${parser.escapeHtml(art.title)}</td>
        <td>${art.views ?? '-'}</td>
        <td>${art.likes ?? '-'}</td>
        <td>${art.collects ?? '-'}</td>
        <td>${art.comments ?? '-'}</td>
      </tr>
    `).join('');

    const advancedInputsHtml = FIELD_STEPS.map((s) => `
      <div class="adv-row">
        <label>${s.label}</label>
        <input type="text" data-rule-input="${s.key}" value="${parser.escapeHtml(p.rules[s.key] || '')}" placeholder="CSS 选择器" />
      </div>
    `).join('') + `
      <div class="adv-row">
        <label>文章链接</label>
        <input type="text" data-rule-input="urlSelector" value="${parser.escapeHtml(p.rules.urlSelector || '')}" placeholder="默认自动从标题链接提取" />
      </div>
    `;

    shadow.innerHTML = `
      <style>
        * { box-sizing: border-box; }
        .panel {
          width: 390px;
          max-height: calc(100vh - 32px);
          overflow-y: auto;
          background: #FFFFFF;
          color: #0F172A;
          border-radius: 14px;
          box-shadow: 0 20px 50px rgba(15, 23, 42, 0.28), 0 0 0 1px rgba(15, 23, 42, 0.08);
          font-size: 13px;
          line-height: 1.45;
        }
        .header {
          padding: 12px 14px;
          background: linear-gradient(135deg, #1E293B, #0F172A);
          color: #FFF;
          display: flex;
          align-items: center;
          justify-content: space-between;
          border-radius: 14px 14px 0 0;
        }
        .header-title { font-weight: 600; font-size: 14px; display: flex; align-items: center; gap: 6px; }
        .header-actions { display: flex; gap: 6px; }
        .icon-btn {
          background: rgba(255,255,255,0.14);
          color: #FFF;
          border: none;
          border-radius: 6px;
          padding: 4px 8px;
          cursor: pointer;
          font-size: 12px;
        }
        .icon-btn:hover { background: rgba(255,255,255,0.24); }
        .body { padding: 12px 14px; display: flex; flex-direction: column; gap: 11px; }
        .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .field-group { display: flex; flex-direction: column; gap: 3px; }
        .field-group label { font-size: 11px; color: #64748B; font-weight: 500; }
        .field-group input {
          border: 1px solid #CBD5E1;
          border-radius: 7px;
          padding: 6px 8px;
          font-size: 12px;
          outline: none;
          color: #0F172A;
          background: #F8FAFC;
        }
        .field-group input:focus { border-color: #2563EB; background: #FFF; }
        .hint-box {
          padding: 9px 11px;
          border-radius: 9px;
          background: ${state.pickingPaused ? '#FEF3C7' : '#EFF6FF'};
          border: 1px solid ${state.pickingPaused ? '#FDE68A' : '#BFDBFE'};
          color: ${state.pickingPaused ? '#92400E' : '#1E40AF'};
          font-size: 12px;
        }
        .hint-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 3px; font-weight: 600; }
        .card-adjust { display: flex; gap: 6px; margin-top: 6px; }
        .mini-btn {
          border: 1px solid #CBD5E1;
          background: #FFF;
          color: #334155;
          border-radius: 6px;
          padding: 3px 8px;
          font-size: 11px;
          cursor: pointer;
        }
        .mini-btn:hover { border-color: #2563EB; color: #2563EB; }
        .steps-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
        .step-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 5px 9px;
          border-radius: 999px;
          border: 1px solid #E2E8F0;
          background: #F8FAFC;
          cursor: pointer;
          font-size: 12px;
          color: #334155;
          user-select: none;
        }
        .step-pill:hover { border-color: #94A3B8; }
        .step-pill.done { border-color: #A7F3D0; background: #ECFDF5; color: #065F46; }
        .step-pill.active { border-color: #2563EB; background: #2563EB; color: #FFF; }
        .step-dot {
          width: 16px;
          height: 16px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 10px;
          font-weight: 700;
          background: rgba(15,23,42,0.08);
        }
        .step-pill.active .step-dot { background: rgba(255,255,255,0.25); }
        .clear-btn {
          border: none;
          background: transparent;
          color: inherit;
          font-size: 13px;
          cursor: pointer;
          padding: 0 2px;
          opacity: 0.7;
        }
        .clear-btn:hover { opacity: 1; }
        .notice {
          display: none;
          padding: 7px 10px;
          border-radius: 8px;
          font-size: 12px;
        }
        .notice.error { background: #FEF2F2; color: #B91C1C; border: 1px solid #FECACA; }
        .notice.ok { background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0; }
        .preview-box {
          border: 1px solid #E2E8F0;
          border-radius: 10px;
          overflow: hidden;
        }
        .preview-header {
          background: #F8FAFC;
          padding: 7px 10px;
          font-size: 12px;
          font-weight: 600;
          color: #334155;
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 1px solid #E2E8F0;
        }
        .badge {
          background: #DBEAFE;
          color: #1D4ED8;
          padding: 2px 7px;
          border-radius: 999px;
          font-size: 11px;
        }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th, td { padding: 6px 6px; text-align: left; border-bottom: 1px solid #F1F5F9; }
        th { color: #64748B; font-weight: 500; background: #FFF; }
        .td-title { max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .empty-preview { padding: 14px; text-align: center; color: #94A3B8; font-size: 12px; }
        .adv-toggle {
          font-size: 12px;
          color: #475569;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 4px;
          user-select: none;
        }
        .adv-box { display: flex; flex-direction: column; gap: 6px; background: #F8FAFC; padding: 9px; border-radius: 8px; border: 1px solid #E2E8F0; }
        .adv-row { display: grid; grid-template-columns: 64px 1fr; align-items: center; gap: 6px; }
        .adv-row label { font-size: 11px; color: #64748B; }
        .adv-row input { border: 1px solid #CBD5E1; border-radius: 6px; padding: 4px 6px; font-size: 11px; font-family: monospace; background: #FFF; }
        .footer {
          padding: 10px 14px;
          border-top: 1px solid #E2E8F0;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          background: #F8FAFC;
          border-radius: 0 0 14px 14px;
        }
        .btn {
          border: none;
          border-radius: 8px;
          padding: 8px 13px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .btn-secondary { background: #E2E8F0; color: #334155; }
        .btn-secondary:hover { background: #CBD5E1; }
        .btn-primary { background: #2563EB; color: #FFF; flex: 1; }
        .btn-primary:hover { background: #1D4ED8; }
        .btn-primary:disabled { background: #94A3B8; cursor: not-allowed; }
      </style>
      <div class="panel">
        <div class="header">
          <div class="header-title">🎯 可视化采集规则配置</div>
          <div class="header-actions">
            <button class="icon-btn" id="cp-switch-side" title="切换左右位置">${state.panelSide === 'right' ? '← 靠左' : '靠右 →'}</button>
            <button class="icon-btn" id="cp-pause-btn">${state.pickingPaused ? '继续点选' : '暂停点选'}</button>
            <button class="icon-btn" id="cp-close-btn">✕</button>
          </div>
        </div>
        <div class="body">
          <div class="meta-grid">
            <div class="field-group">
              <label>平台名称</label>
              <input id="cp-name" type="text" value="${parser.escapeHtml(p.name)}" placeholder="如：CSDN / 掘金" />
            </div>
            <div class="field-group">
              <label>URL 匹配关键词</label>
              <input id="cp-pattern" type="text" value="${parser.escapeHtml(p.urlPattern)}" placeholder="域名或路径" />
            </div>
          </div>

          <div class="hint-box">
            <div class="hint-top">
              <span>${state.pickingPaused ? '已暂停点选（可正常滚动/点击网页）' : `当前步骤：点选「${step.label}」`}</span>
              <span style="font-weight:400;opacity:0.8">按 ESC 暂停/继续</span>
            </div>
            <div>${state.pickingPaused ? '点击上方「继续点选」或按 ESC 恢复选取元素。' : step.hint}</div>
            ${p.rules.itemSelector ? `
              <div class="card-adjust">
                <button class="mini-btn" id="cp-expand-card">↑ 扩大卡片范围</button>
                <button class="mini-btn" id="cp-shrink-card">↓ 缩小卡片范围</button>
                <span style="font-size:11px;color:#475569;align-self:center;margin-left:auto">已框选 ${preview.matchedCardCount} 张卡片</span>
              </div>
            ` : ''}
          </div>

          <div class="steps-wrap">${stepsHtml}</div>
          <div id="cp-notice" class="notice"></div>

          <div class="preview-box">
            <div class="preview-header">
              <span>实时抓取预览（前 5 篇）</span>
              <span class="badge">提取成功 ${preview.articles.length} 篇</span>
            </div>
            ${preview.articles.length > 0 ? `
              <table>
                <thead><tr><th>标题</th><th>阅读</th><th>赞</th><th>藏</th><th>评</th></tr></thead>
                <tbody>${previewRows}</tbody>
              </table>
            ` : `<div class="empty-preview">请先在页面上依次点选「文章卡片」和「文章标题」</div>`}
          </div>

          <div class="adv-toggle" id="cp-adv-toggle">${state.showAdvanced ? '▾ 隐藏 CSS 选择器微调' : '▸ 展开 CSS 选择器微调（高级）'}</div>
          ${state.showAdvanced ? `<div class="adv-box">${advancedInputsHtml}</div>` : ''}
        </div>
        <div class="footer">
          <button class="btn btn-secondary" id="cp-cancel-btn">取消</button>
          <button class="btn btn-primary" id="cp-save-btn" ${preview.articles.length === 0 && !p.rules.itemSelector ? 'disabled' : ''}>
            💾 保存规则并采集入库 (${preview.articles.length} 篇)
          </button>
        </div>
      </div>
    `;

    bindPanelEvents();
  }

  function bindPanelEvents() {
    shadow.getElementById('cp-close-btn').addEventListener('click', close);
    shadow.getElementById('cp-cancel-btn').addEventListener('click', close);
    shadow.getElementById('cp-switch-side').addEventListener('click', () => {
      state.panelSide = state.panelSide === 'right' ? 'left' : 'right';
      renderPanel();
    });
    shadow.getElementById('cp-pause-btn').addEventListener('click', () => {
      state.pickingPaused = !state.pickingPaused;
      if (hoverBox) hoverBox.style.display = 'none';
      renderPanel();
    });
    shadow.getElementById('cp-adv-toggle').addEventListener('click', () => {
      state.showAdvanced = !state.showAdvanced;
      renderPanel();
    });

    const expandBtn = shadow.getElementById('cp-expand-card');
    if (expandBtn) expandBtn.addEventListener('click', () => expandOrShrinkCard(1));
    const shrinkBtn = shadow.getElementById('cp-shrink-card');
    if (shrinkBtn) shrinkBtn.addEventListener('click', () => expandOrShrinkCard(-1));

    shadow.getElementById('cp-name').addEventListener('input', (e) => {
      state.platform.name = e.target.value;
      state.platform.icon = (e.target.value || '站').trim().slice(0, 1);
    });
    shadow.getElementById('cp-pattern').addEventListener('input', (e) => {
      state.platform.urlPattern = e.target.value;
    });

    shadow.querySelectorAll('.step-pill').forEach((pill) => {
      pill.addEventListener('click', (e) => {
        if (e.target.classList.contains('clear-btn')) return;
        state.currentStepIndex = Number(pill.getAttribute('data-step-idx'));
        state.pickingPaused = false;
        renderPanel();
      });
    });

    shadow.querySelectorAll('.clear-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const key = btn.getAttribute('data-clear-key');
        state.platform.rules[key] = '';
        if (key === 'itemSelector') state.selectedCardEl = null;
        renderPanel();
        refreshCardHighlights();
      });
    });

    shadow.querySelectorAll('[data-rule-input]').forEach((input) => {
      input.addEventListener('change', (e) => {
        const key = input.getAttribute('data-rule-input');
        state.platform.rules[key] = e.target.value.trim();
        renderPanel();
        refreshCardHighlights();
      });
    });

    shadow.getElementById('cp-save-btn').addEventListener('click', async () => {
      const name = (state.platform.name || '').trim();
      if (!name) {
        showPanelNotice('请先填写平台名称', true);
        return;
      }
      if (!state.platform.rules.itemSelector || !state.platform.rules.titleSelector) {
        showPanelNotice('请至少点选「文章卡片」和「文章标题」', true);
        return;
      }
      state.platform.creatorUrl = state.platform.creatorUrl || location.href;
      const extraction = window.__CreatorPulseExtractor.extractFromCurrentDom(state.platform);

      try {
        const resp = await chrome.runtime.sendMessage({
          type: 'SAVE_PICKER_RULE',
          platform: state.platform,
          articles: extraction.articles
        });
        if (resp && resp.ok) {
          close();
          window.__CreatorPulseExtractor.showToast(
            `已保存「${name}」规则，并采集入库 ${extraction.articles.length} 篇文章！`,
            'ok'
          );
        } else {
          showPanelNotice('保存失败：' + ((resp && resp.error) || '未知错误'), true);
        }
      } catch (err) {
        showPanelNotice('保存通信失败：' + err.message, true);
      }
    });
  }

  function open(existingPlatform) {
    state.platform = buildDefaultPlatformForCurrentPage(existingPlatform);
    state.active = true;
    state.pickingPaused = false;
    state.selectedCardEl = null;
    state.currentStepIndex = state.platform.rules.itemSelector ? 1 : 0;

    createOverlay();
    createPanelHost();
    renderPanel();
    refreshCardHighlights();

    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('click', onClickCapture, true);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize, true);
  }

  function close() {
    state.active = false;
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClickCapture, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onScrollOrResize, true);
    window.removeEventListener('resize', onScrollOrResize, true);

    if (hostEl && hostEl.parentNode) hostEl.parentNode.removeChild(hostEl);
    if (overlayEl && overlayEl.parentNode) overlayEl.parentNode.removeChild(overlayEl);
    hostEl = null;
    shadow = null;
    overlayEl = null;
    hoverBox = null;
    cardBoxesContainer = null;
  }

  window.__CreatorPulsePicker = { open, close };
})();
