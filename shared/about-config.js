(function (root) {
  if (root.CreatorPulseAbout) return;

  /**
   * 关于与自愿赞赏配置（上架前可按需填写；留空的项会自动隐藏，界面依然完整美观）
   *
   * 如何使用本地微信/支付宝赞赏码：
   * 1. 将你的赞赏码图片放入本插件的 assets/ 目录（例如 assets/donate-wechat.png）
   * 2. 将下方 qrCodes.wechat 改为 '../assets/donate-wechat.png'
   * 3. 重新运行 package-release.ps1 打包上传即可
   */
  root.CreatorPulseAbout = {
    version: '1.0.0',
    tagline: '永久免费 · 纯本地运行 · 无广告无追踪',
    message:
      'CreatorPulse 是一款面向内容创作者的纯本地多平台数据汇总工具。如果它帮到了你，欢迎给个好评、分享给朋友，或自愿请作者喝杯咖啡 ☕（完全自愿，所有功能永久免费）。',
    links: {
      github: '',       // 例如: 'https://github.com/yourname/creator-pulse-extension'
      feedback: '',     // 例如: 'https://github.com/yourname/creator-pulse-extension/issues'
      afdian: '',       // 例如: 'https://afdian.com/a/yourname'
      buyMeACoffee: ''  // 例如: 'https://buymeacoffee.com/yourname'
    },
    qrCodes: {
      wechat: '',       // 例如: '../assets/donate-wechat.png'
      alipay: ''        // 例如: '../assets/donate-alipay.png'
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
