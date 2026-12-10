# Privacy Policy / 隐私政策 — CreatorPulse

**Last Updated / 最后更新日期：** 2026-12-09

---

## 中文版

**CreatorPulse**（以下简称“本扩展”）非常重视您的隐私与数据安全。本隐私政策说明本扩展如何处理与保护您的信息：

1. **零数据收集、零服务器上传**
   - 本扩展完全在您的本地浏览器中运行，**不连接任何开发者服务器或第三方统计/广告服务**。
   - 本扩展**不收集、不读取、不上传**您的个人身份信息、登录凭据（Cookie/Token）、浏览历史或任何文章数据。

2. **纯本地存储**
   - 您主动汇总的文章标题、公开统计指标（阅读量、点赞数、收藏数、评论数）、历史快照以及您自定义的平台采集规则，仅保存在您当前浏览器的本地存储（`chrome.storage.local`）中。
   - 您可以随时在扩展的「备份与设置」页面导出为 JSON/CSV 文件，或一键清空所有本地数据；卸载扩展时，浏览器也会自动删除所有本地存储的数据。

3. **按需最小化权限**
   - 本扩展不常驻全网访问权限，仅在您**主动点击**「采集当前页」「可视化点选」或「同步某平台」时，通过 `activeTab` 或按域名动态申请的 `optional_host_permissions` 访问您指定的创作者后台页面，用于提取您自己的文章统计数据。
   - 您可随时在扩展的「平台管理」页面一键撤销任意已授权域名的访问权限。

4. **无远程代码**
   - 本扩展严格遵循 Manifest V3 规范，所有脚本与图表绘制逻辑均打包在本地扩展内，不加载任何外部远程脚本。

5. **联系我们**
   - 如对本隐私政策有任何疑问，请通过扩展商店页面的开发者联系方式或项目仓库 Issue 联系我们。

---

## English Version

**CreatorPulse** ("the Extension") respects your privacy and is designed with a local-first architecture.

1. **No Data Collection or Transmission**
   - The Extension operates 100% locally inside your browser. It does **not** send any data to developer servers, analytics providers, or third parties.
   - The Extension does **not** collect, store externally, or transmit your personal identity, authentication cookies/tokens, browsing history, or article metrics.

2. **Local-Only Storage**
   - Article titles, view/like/bookmark/comment counts, historical snapshots, and custom platform extraction rules that you explicitly capture are stored solely in your browser's local storage (`chrome.storage.local`).
   - You have full control to export (JSON/CSV) or permanently delete all data inside the Extension's Settings view at any time.

3. **Minimal, On-Demand Permissions**
   - The Extension does not request permanent access to all websites. It only reads the DOM of creator dashboard pages you explicitly initiate capture or sync on, using `activeTab` or per-domain `optional_host_permissions` granted by you on demand. You can revoke any domain's permission at any time from the Platform Manager.

4. **No Remote Code**
   - All JavaScript, CSS, and charting logic are bundled locally within the Extension package in full compliance with Manifest V3.

5. **Contact**
   - If you have questions about this Privacy Policy, please reach out via the developer contact listed on the extension store page.
