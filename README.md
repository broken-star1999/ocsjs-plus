# OCS Plus 官网

[正式站](https://ocs.brokenstar.cn.eu.org/) · [安装指南](https://ocs.brokenstar.cn.eu.org/install.html) · [GitHub Pages 备用站](https://broken-star1999.github.io/ocsjs-plus/)

官网和两种安装方式共用本仓库。`gh-pages` 分支只保存网站、发布基线和边缘服务源码。整合版与搭档版沿用各自的正式发布流程。

| 安装方式 | 安装文件 | 更新元信息 |
| --- | --- | --- |
| 整合版，单独使用 | [ocs.user.js](https://ocs.brokenstar.cn.eu.org/download/ocs.user.js) | [ocs.meta.js](https://ocs.brokenstar.cn.eu.org/download/ocs.meta.js) |
| 搭档版，配合官方 OCS | [ocs-plus-companion.user.js](https://ocs.brokenstar.cn.eu.org/download/ocs-plus-companion.user.js) | [ocs-plus-companion.meta.js](https://ocs.brokenstar.cn.eu.org/download/ocs-plus-companion.meta.js) |

仍用搭档版 0.2.3 或更早的配置时，请在官方 OCS 中[重新导入搭档题库配置](https://ocs.brokenstar.cn.eu.org/install.html?edition=companion#upgrade)。

## 网站维护

- `source/build.mjs` 生成首页、安装指南和 404 页。中文与英文共用页面结构，英文入口为 `?lang=en`。
- `landscape.js` 从像素、线段和多边形绘制自习室，按视口重新布局。静态画面只在尺寸或主题变化时重绘。动态细节可以暂停，页面不可见时停止刷新。
- `assets/study.png` 是代码场景的分享预览。首页用 Canvas 实时绘制，已有产品截图保留用于文档和历史链接。
- `app.js` 处理演示、安装地址、版本提示和导航。演示使用本地固定题目和模拟候选，不调用模型或课程接口。
- 构建时为脚本、样式和站点图标加上内容摘要。正式站按 `edge/_headers` 缓存这些资源，文件变化时会使用新地址。

在此分支根目录使用 Node.js 22.19 或更新版本。

```sh
node source/build.mjs
node source/build.mjs --check
node --check app.js
node --check theme.js
node --check landscape.js
node --test edge/worker.test.mjs
node edge/stage.mjs
```

GitHub Pages 从 `gh-pages` 根目录发布。提交源文件和生成的 HTML。正式站使用独立的 Cloudflare Worker 和 Static Assets，更新网页时还需部署 `edge/wrangler.json` 对应的服务。`edge/stage.mjs` 只向 `.public` 复制允许公开的文件，并为正式域名调整 404 页的基础路径。自定义主机名、DNS 和入口路由由现有 Cloudflare 区域单独维护。

## 下载如何更新

`GET /api/releases.json` 返回两个稳定版本和发布日期。边缘节点根据整合版的 Latest 元信息和搭档版的 `companion-dist` 元信息分别检查版本。正常情况下五分钟后可触发后台刷新。升级前会匹配正式标签和两份附件的大小与 SHA-256。拒绝预览版、缺少附件、摘要不一致的文件，以及未知的下载路径。

安装文件按摘要缓存。上游短时不可用时继续使用已核验的缓存或 `channels.json` 中的已知版本。没有可用的合格文件时返回 503，用户可以使用 GitHub 备用链接。加速下载保留脚本的原始字节，包括 `@updateURL` 和 `@downloadURL`。从整合版 0.1.14 和搭档版 0.2.5 起，管理器默认使用官网加速，面板可选择 GitHub 直连。旧版 GitHub 固定地址继续提供更新。服务只接受同一版本、同一发行渠道的一对更新和下载地址，始终从 GitHub 取包。

更新 `channels.json` 可以同步备用站的内置版本号和冷启动时的保底校验信息。修改时应逐一核对 GitHub 正式发布附件，重新生成页面，再分别检查正式站与备用站。无需把发布包提交到网站分支。
