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
- 首屏主题与样式随 HTML 到达，构建时从这两份源文件计算 CSP 摘要。场景、页面脚本和图标继续使用带内容摘要的地址与浏览器缓存。

### 官网部署

正式站使用 Cloudflare Workers Builds，连接本仓库的 `gh-pages` 分支。只有这个分支的推送部署到 `ocs-plus-site`，其他分支不生成线上预览。官网代码与两版脚本源码分开维护。Cloudflare 持有构建凭据，仓库里无需填写 Cloudflare 密钥。

1. 修改 `source/build.mjs`、样式、脚本或 `edge` 下的服务代码。使用 Node.js 22.19 或更新版，在分支根目录执行 `npm ci --ignore-scripts` 和 `npm run check`。检查过程会重新生成三个 HTML 文件。
2. 将改动推送到 `gh-pages`。Cloudflare 的构建命令是 `npm run check`，部署命令是 `npm run deploy`。部署命令只在这个分支的 Workers Builds 环境中运行。网页静态文件仅从 `edge/stage.mjs` 的白名单打包。
3. 上线前按 `channels.json` 校验两版安装包和元信息，模拟源站和缓存均不可用，逐一验证下载和更新。上线后会检查首页、安装指南、404 页、静态资源、CSP、站点地图、版本接口、四个下载文件和条件请求。传播期间允许短暂重试。若持续失败且线上仍是该次部署的版本，流程会尝试恢复部署前的单一生产版本。检查失败时可在 Workers Builds 查看日志。
4. 如需只读复核，先运行 `npm run build`，再用 `npm run probe` 比对本地生成物与线上响应。GitHub Pages 继续从本分支根目录提供[备用站](https://broken-star1999.github.io/ocsjs-plus/)。

发布使用 Worker 版本切换，不修改现有 DNS、自定义主机名或入口路由。不要在配置里添加额外的路由或开启公开预览。

### 下载副本与故障处理

- 部署时从固定标签下载四份文件，必要时尝试对应的正式地址。所有副本必须匹配文件大小、SHA-256、版本、脚本标识和更新头。四份验证都成功才部署。副本只保存在本次发布的静态资源中，不提交到 Git。
- 使用 `npm run build` 和 `npm run verify:downloads` 可以在本地重放源站故障测试。获取副本需要网络，已有副本会重新校验。离线验证在单独的进程中执行，不改变真实站点。
- 在没有边缘缓存的节点上，GitHub 不可用时仍可下载本次部署锁定的版本。已经发现更高版本但缺失对应文件时，服务返回 503，避免把旧版本当成新包提供。可检查 GitHub 附件，确认后再重试网站同步或最新部署。
- 优选域名无法访问时，可以打开文首备用站，在更新模块里切换到 GitHub 直连。面板选择不改变管理器使用的脚本头。恢复后请核对两个版本的实际安装包和元信息，不能只看首页或版本接口。

### 只在 GitHub 操作

- **改官网**时，推送 `gh-pages` 的模板、样式、脚本或服务代码。Cloudflare 直接构建部署。GitHub 的 `Verify OCS Plus website` 验证通过后，主分支的 [Sync OCS Plus website](https://github.com/broken-star1999/ocsjs-plus/actions/workflows/sync-website.yml) 会检查并补全生成的页面。
- **发脚本**时，仍从 `main` 或 `companion` 运行原有的正式发布流程。发布成功后会自动校验两个渠道的正式附件，更新 `channels.json` 并重建页面。手动发布正式 Release 也会触发检查。普通源码提交、预览版和失败的发布不会提升官网版本。
- 同步流程只在内容变化时提交 `channels.json`、`index.html`、`install.html` 和 `404.html` 中有改动的文件，并检查 GitHub Pages 构建状态。已有构建时等待它完成，缺失或失败时只补一次。提交使用快进推送，遇到其他人先提交会停止。排除故障后，可在 GitHub Actions 的 `Sync OCS Plus website` 中选择 `main` 重新运行。即使没有文件变化，手动运行也会检查备用站构建。若仅 Cloudflare 部署异常，可在 Workers Builds 中重试最新提交。

## 下载如何更新

`GET /api/releases.json` 返回两个稳定版本和发布日期。边缘节点根据整合版的 Latest 元信息和搭档版的 `companion-dist` 元信息分别检查版本。正常情况下五分钟后可触发后台刷新。升级前会匹配正式标签和两份附件的大小与 SHA-256。拒绝预览版、缺少附件、摘要不一致的文件，以及未知的下载路径。

安装文件按摘要缓存。上游短时不可用时继续使用已核验的缓存或 `channels.json` 中的已知版本。没有可用的合格文件时返回 503，用户可以使用 GitHub 备用链接。加速下载保留脚本的原始字节，包括 `@updateURL` 和 `@downloadURL`。从整合版 0.1.14 和搭档版 0.2.5 起，管理器默认使用官网加速，面板可选择 GitHub 直连。旧版 GitHub 固定地址继续提供更新。服务只接受同一版本、同一发行渠道的一对更新和下载地址，始终从 GitHub 取包。

在已登录 GitHub CLI 的环境运行 `node source/sync.mjs` 可只读校验正式发布。添加 `--write` 仅在两个渠道全部验证成功后更新 `channels.json`。搭档按 `companion-dist` 的固定提交读取，再与 Release 附件比对。完整安装包不会提交到官网分支。
