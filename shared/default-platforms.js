(function (root) {
  if (root.CreatorPulseDefaults) return;

  /**
   * Built-in platform templates.
   * Each selector field accepts comma-separated CSS selectors tried in order.
   * Because platforms periodically redesign their creator dashboards, users can
   * recalibrate any platform in ~10 seconds via the Visual Element Picker without touching code.
   */
  const DEFAULT_PLATFORMS = [
    {
      id: 'juejin',
      name: '掘金',
      color: '#1E80FF',
      icon: '掘',
      creatorUrl: 'https://juejin.cn/creator/content/article/essays?status=all',
      urlPattern: 'juejin.cn/creator/content/article, juejin.cn/user/',
      enabled: true,
      builtin: true,
      waitMs: 2800,
      autoScroll: false,
      notes: '支持掘金创作者中心「文章管理」页面。若改版未识别，点「可视化校准」重新点选即可。',
      rules: {
        itemSelector: '.essay-list .essay-item, .article-list .article-item, .entry-list .item, [class*="essay-item"], [class*="article-item"]',
        titleSelector: '.title a, .title, a.title, [class*="title"] a, [class*="title"]',
        urlSelector: '.title a, a.title, a[href*="/post/"]',
        publishTimeSelector: '.time, .date, [class*="time"], [class*="date"]',
        viewsSelector: '.infos span:nth-of-type(1), [class*="view"], [class*="read"]',
        likesSelector: '.infos span:nth-of-type(2), [class*="digg"], [class*="like"]',
        commentsSelector: '.infos span:nth-of-type(3), [class*="comment"]',
        collectsSelector: '.infos span:nth-of-type(4), [class*="collect"], [class*="star"]',
        metricKeywords: {
          views: ['展现', '阅读', '浏览'],
          likes: ['点赞', '赞'],
          comments: ['评论'],
          collects: ['收藏']
        }
      },
      lastSyncAt: null,
      lastSyncCount: 0,
      lastSyncStatus: null
    },
    {
      id: 'zhihu',
      name: '知乎',
      color: '#0066FF',
      icon: '知',
      creatorUrl: 'https://www.zhihu.com/creator/manage/creation/all',
      urlPattern: 'zhihu.com/creator/manage/creation, zhihu.com/creator',
      enabled: true,
      builtin: true,
      waitMs: 3200,
      autoScroll: false,
      notes: '支持知乎创作中心「内容管理」页面。首次使用建议打开页面后点「可视化校准」确认字段。',
      rules: {
        itemSelector: '.CreationManage-CreationList .CreationCard, [class*="CreationCard"], .ContentItem, [class*="CreationList"] > div',
        titleSelector: 'a[href*="/p/"], a[href*="/question/"], .ContentItem-title a, [class*="title"] a, [class*="Title"]',
        urlSelector: 'a[href*="/p/"], a[href*="/question/"], .ContentItem-title a',
        publishTimeSelector: '[class*="time"], [class*="Time"], [class*="Date"], time',
        viewsSelector: '[class*="read"], [class*="Read"], [class*="view"]',
        likesSelector: '[class*="vote"], [class*="Vote"], [class*="like"]',
        commentsSelector: '[class*="comment"], [class*="Comment"]',
        collectsSelector: '[class*="collect"], [class*="Collect"], [class*="fav"]',
        metricKeywords: {
          views: ['阅读', '浏览'],
          likes: ['赞同', '点赞', '喜欢'],
          comments: ['评论'],
          collects: ['收藏']
        }
      },
      lastSyncAt: null,
      lastSyncCount: 0,
      lastSyncStatus: null
    },
    {
      id: 'nowcoder',
      name: '牛客网',
      color: '#00BC9B',
      icon: '牛',
      creatorUrl: 'https://www.nowcoder.com/creation/manager/content',
      urlPattern: 'nowcoder.com/creation, nowcoder.com/users/',
      enabled: true,
      builtin: true,
      waitMs: 2800,
      autoScroll: false,
      notes: '支持牛客创作中心「内容管理」页面。若字段顺序变化，可通过「可视化校准」快速调整。',
      rules: {
        itemSelector: '.content-item, .creation-item, .feed-item, [class*="content-item"], [class*="article-item"]',
        titleSelector: '.title, .content-title, a[href*="/discuss/"], a[href*="/feed/"], [class*="title"]',
        urlSelector: 'a[href*="/discuss/"], a[href*="/feed/"], .title a, a[href*="nowcoder.com"]',
        publishTimeSelector: '.time, .date, [class*="time"], [class*="date"]',
        viewsSelector: '[class*="view"], [class*="read"], [class*="browse"]',
        likesSelector: '[class*="like"], [class*="praise"], [class*="zan"]',
        commentsSelector: '[class*="comment"], [class*="reply"]',
        collectsSelector: '[class*="collect"], [class*="star"], [class*="fav"]',
        metricKeywords: {
          views: ['浏览', '阅读'],
          likes: ['点赞', '赞'],
          comments: ['评论', '回复'],
          collects: ['收藏']
        }
      },
      lastSyncAt: null,
      lastSyncCount: 0,
      lastSyncStatus: null
    },
    {
      id: 'xiaohongshu',
      name: '小红书',
      color: '#FF2442',
      icon: '红',
      creatorUrl: 'https://creator.xiaohongshu.com/new/note-manager',
      urlPattern: 'creator.xiaohongshu.com',
      enabled: true,
      builtin: true,
      waitMs: 3500,
      autoScroll: false,
      notes: '支持小红书创作服务平台「笔记管理」页面。小红书页面样式更新较频繁，推荐打开页面后用「可视化校准」点选一次。',
      rules: {
        itemSelector: '.note-item, .note, [class*="note-item"], [class*="NoteItem"], .content-list .item',
        titleSelector: '.title, .note-title, [class*="title"], [class*="Title"]',
        urlSelector: 'a[href*="/explore/"], a[href*="xiaohongshu.com"], a',
        publishTimeSelector: '.time, .date, [class*="time"], [class*="date"]',
        viewsSelector: '.icon-list > span:nth-of-type(1), [class*="view"], [class*="read"]',
        likesSelector: '.icon-list > span:nth-of-type(2), [class*="like"]',
        commentsSelector: '.icon-list > span:nth-of-type(3), [class*="comment"]',
        collectsSelector: '.icon-list > span:nth-of-type(4), [class*="collect"], [class*="star"]',
        metricKeywords: {
          views: ['观看', '浏览', '阅读', '曝光'],
          likes: ['点赞', '赞'],
          comments: ['评论'],
          collects: ['收藏']
        }
      },
      lastSyncAt: null,
      lastSyncCount: 0,
      lastSyncStatus: null
    }
  ];

  const DEFAULT_SETTINGS = {
    closeTabAfterSync: true,
    keepTabOnEmpty: true,
    defaultWaitMs: 2800,
    compactNumbers: false,
    theme: 'light'
  };

  const PLATFORM_COLORS = [
    '#1E80FF',
    '#0066FF',
    '#00BC9B',
    '#FF2442',
    '#7C3AED',
    '#EA580C',
    '#0D9488',
    '#DB2777',
    '#2563EB',
    '#CA8A04'
  ];

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULT_PLATFORMS));
  }

  root.CreatorPulseDefaults = {
    DEFAULT_PLATFORMS,
    DEFAULT_SETTINGS,
    PLATFORM_COLORS,
    cloneDefaults
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
