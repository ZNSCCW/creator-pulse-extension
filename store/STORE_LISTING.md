# CreatorPulse 商店上架指南（Edge Add-ons & Chrome Web Store）

本文件包含上架 **Microsoft Edge 扩展商店（免费）** 与 **Chrome 应用商店（\$5 一次性注册费）** 所需的全部合规文案、权限理由与打包清单。

---

## 一、上架前 3 分钟检查清单

1. **（可选）填入你的个人主页与自愿赞赏信息**
   - 打开 `shared/about-config.js`，按需填入 `github`、`feedback`、`afdian`、`buyMeACoffee` 链接。
   - 如果想放微信 / 支付宝赞赏码：在项目根目录新建 `assets/` 文件夹，放入 `donate-wechat.png` / `donate-alipay.png`，并在 `shared/about-config.js` 的 `qrCodes` 中填写 `'../assets/donate-wechat.png'`。
   - 不填也没关系，留空的项会自动隐藏，界面依然完整。

2. **准备公开的隐私政策链接**
   - 把根目录的 `PRIVACY.md` 推到你的 GitHub 公开仓库（或 Gitee / GitHub Pages），复制页面链接填到商店后台的「隐私政策 URL」。

3. **截取 2～4 张 `1280 × 800` 商店宣传图**
   - 浏览器窗口调成 `1280 × 800`：
     - 图 1：在看板点「加载演示数据」，截取 **总览看板**（KPI + 增长曲线 + 平台分布）。
     - 图 2：截取 **文章列表 + 单篇文章历史趋势弹窗**。
     - 图 3：截取 **平台管理** 页面（展示内置 4 平台 + 自定义扩展 + 域名按需授权）。
     - 图 4：在任意技术博客/创作者后台打开 **可视化点选器** 浮窗，截取「绿框匹配 + 实时预览表」效果图。

4. **一键打包发布 ZIP**
   - 在项目根目录运行：
     ```powershell
     powershell -ExecutionPolicy Bypass -File .\package-release.ps1
     ```
   - 会在 `dist/` 目录生成可直接上传商店的 `creator-pulse-extension-v1.0.0.zip`（自动排除 `store/`、`README.md`、`PRIVACY.md` 等开发文件，且保证 `manifest.json` 位于压缩包根目录）。

---

## 二、商店展示文案（可直接复制）

### 扩展名称（Name）
`CreatorPulse - 多平台文章数据看板`

### 简短描述（Summary，132 字以内）
> 面向内容创作者的纯本地多平台文章数据汇总看板。内置掘金、知乎、牛客网、小红书模板，支持可视化点选零代码扩展任意创作平台。

### 详细描述（Description）
```text
写文章发在多个平台，每次想看看阅读、点赞、收藏涨了多少，都要挨个切后台翻一遍？

CreatorPulse 是一款 100% 本地运行的多平台个人文章数据汇总与趋势看板，让你在一个页面里清晰掌握自己在各平台的创作数据变化。

✨ 核心亮点
• 开箱内置 4 大常用创作平台：预置掘金、知乎、牛客网、小红书创作者中心入口与采集模板。
• 可视化点选，零代码扩展任意平台：想加 CSDN、博客园、B站专栏、公众号或其他博客？打开页面用鼠标点选卡片、标题、阅读与点赞，即可自动生成规则并实时预览提取结果；即使某平台前端改版，也能 10 秒自行校准修复。
• 按需同步，零后台打扰：平时不跑任何后台定时任务。想看数据时，既可在看板一键同步已启用平台，也可在日常浏览创作者页面时点一下图标「采集当前页」。
• 历史快照与增长趋势图：每次同步自动记录本地快照，计算较上次同步的增量（+XX），支持总览增长曲线、多平台趋势对比、热门榜、涨势最快榜，以及单篇文章历史增长趋势图。
• 数据完全归你所有：支持一键导出 Excel 友好的 CSV 表格，以及全量 JSON 备份与导入恢复。

🔒 隐私与安全承诺
• 100% 本地存储：所有数据仅存于你的浏览器本地（chrome.storage.local），绝不上传到任何第三方服务器。
• 按需最小化授权：不申请全网常驻权限，仅在你主动同步某平台时按域名向浏览器申请权限，并支持在「平台管理」中随时一键撤销。
• 永久免费、无广告、无数据追踪。
```

---

## 三、Chrome / Edge 审核表填写模板（Privacy Practices）

### 1. Single Purpose Description（单一用途说明）
> 中文：帮助内容创作者在本地按需汇总并可视化分析自己在多个写作平台上的个人文章统计数据（阅读、点赞、收藏、评论及历史增长趋势）。
>
> English: Helps content creators locally aggregate, track historical snapshots, and visualize their own article metrics (views, likes, bookmarks, comments) across multiple creator platforms on demand.

### 2. Permission Justifications（逐项权限说明）

| 权限 | 填写理由（中英文可直接粘贴） |
| :--- | :--- |
| **`storage`** | Used to store the user's captured article metrics, daily historical snapshots, custom platform extraction rules, and UI preferences locally in the browser (`chrome.storage.local`). No data leaves the device. |
| **`activeTab`** | Used only when the user explicitly clicks the extension icon on a creator dashboard page to capture their article metrics or launch the visual element picker to configure extraction rules for that page. |
| **`scripting`** | Used to inject the local DOM extraction script (`content/extractor.js`) or visual selector picker (`content/picker.js`) into a creator dashboard tab strictly upon explicit user action ("Capture", "Sync", or "Calibrate"). No remote code is ever loaded. |
| **`tabs`** | Used to open the user's configured creator dashboard URLs when they click "Sync", detect already-open creator tabs to avoid opening duplicates, wait for page load completion before extraction, and focus the extension's Dashboard tab. |
| **`optional_host_permissions`** (`http://*/*`, `https://*/*`) | Because users can freely add any custom blogging/creator platform of their choice (beyond the 4 built-in platforms), optional host permissions allow the extension to request per-domain access on demand only when the user explicitly clicks "Sync" or "Calibrate" for a specific platform URL, avoiding broad permanent host access. |

### 3. Remote Code（远程代码）
- 选择：**No, I am not using Remote code**（所有脚本、样式和 SVG 图表渲染均完整打包在扩展本地）。

### 4. Data Usage Disclosure（数据收集披露）
- 全部勾选 **不收集任何用户数据**（None of the data types are collected or transmitted）。
- 勾选承诺遵守 Chrome Web Store / Edge Add-ons 开发者政策。
- 声明：免费扩展，包含可选的自愿支持入口（不涉及付费墙或应用内购买）。
