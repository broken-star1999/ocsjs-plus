<p align="center">
  <a href="https://ocs.brokenstar.cn.eu.org/">
    <picture>
      <source media="(prefers-color-scheme: light)" srcset="docs/assets/study-light.png">
      <img src="docs/assets/study-dark.png" width="100%" alt="OCS Plus · 多模型协作的网课助手，点击前往官网">
    </picture>
  </a>
</p>

<p align="center">
  <strong><a href="https://ocs.brokenstar.cn.eu.org/">项目官网</a></strong> &nbsp;·&nbsp; <a href="https://ocs.brokenstar.cn.eu.org/install.html">安装指南</a> &nbsp;·&nbsp; <a href="https://ocs.brokenstar.cn.eu.org/#demo">体验投票</a>
</p>

**OCS Plus** 支持题库优先、单模型多次作答和多模型投票。你可以逐条核对答案。

## <img src="docs/assets/pixel-download.svg" width="32" height="24" alt="">选择安装方式

先启用 Tampermonkey（油猴）或脚本猫，再**任选一版**安装。

<p align="center">
  <a href="https://ocs.brokenstar.cn.eu.org/download/ocs.user.js"><img src="docs/assets/button-install.svg" width="328" alt="整合版加速下载 · 只装 OCS Plus"></a>
  <a href="https://ocs.brokenstar.cn.eu.org/download/ocs-plus-companion.user.js"><img src="docs/assets/button-companion.svg" width="328" alt="搭档版加速下载 · 配合官方 OCS 使用"></a>
</p>

**手动安装**　点右侧按钮复制地址。在 OCS Desktop 中选「添加网络脚本」，粘贴后点「确定添加」。油猴或脚本猫可从网址安装。请勿将网址填入题库配置。

**[整合版安装地址](https://ocs.brokenstar.cn.eu.org/download/ocs.user.js)**（用于导入 OCS Desktop）　[指南](docs/usage.md) · [备用下载](https://github.com/broken-star1999/ocsjs-plus/releases/latest/download/ocs.user.js)　停用官方 OCS 和搭档版。

```text
https://ocs.brokenstar.cn.eu.org/download/ocs.user.js
```

**[搭档版安装地址](https://ocs.brokenstar.cn.eu.org/download/ocs-plus-companion.user.js)**（用于导入 OCS Desktop）　[接入](docs/companion.md#安装与接入) · [备用下载](https://raw.githubusercontent.com/broken-star1999/ocsjs-plus/companion-dist/ocs-plus-companion.user.js)　保留原版，停用整合版。

```text
https://ocs.brokenstar.cn.eu.org/download/ocs-plus-companion.user.js
```

<details>
<summary>复制 GitHub 备用安装地址</summary>

整合版

```text
https://github.com/broken-star1999/ocsjs-plus/releases/latest/download/ocs.user.js
```

搭档版

```text
https://raw.githubusercontent.com/broken-star1999/ocsjs-plus/companion-dist/ocs-plus-companion.user.js
```

</details>

## <img src="docs/assets/pixel-book.svg" width="32" height="24" alt="">第一次使用

- **整合版**　打开课程页，进入 **通用 → 全局设置 → 管理提供商与模型**，添加模型并开启 **使用 AI 答题**。
- **搭档版**　在课程页打开 **搭档 → 模型** 添加模型。进入 **接入 → 复制题库配置**，把配置粘贴到官方 OCS 的 **通用 → 全局设置 → 题库配置 → 自定义题库**，保存并刷新空闲课程页。

**更新线路**　整合版打开「其他 → 更新模块」，搭档版点击标题栏版本号进入「接入 → 版本更新」。默认使用「官网加速」，也可切换到「GitHub 直连」。选择会保存在当前脚本中，控制面板的检查请求和安装链接。管理器按自己的设置检查更新，新版脚本头默认指向官网加速地址。

整合版 0.1.17 基于官方 [OCS 5.13.1](https://github.com/ocsjs/ocsjs/releases/tag/5.13.1)，同步学习通逐页题号、最后一题和智慧树 AI 教学中心填空适配。更新时脚本管理器可能会要求确认中国大学 MOOC 图片域名 `127.net` 的访问权限。智慧树遇到已有草稿时会停止自动填写，请先在原页面核对。遇到未填写的题目，打开「通用 → 搜索结果 → 查看并复制诊断」，预览后再复制。无需提供课程截图、题目内容或账号配置。

两版面板自动检查按线路分别计时，检查成功后间隔 24 小时，失败后 1 小时重试。手动检查不受该间隔限制。

> [!IMPORTANT]
> **仍在使用搭档版 0.2.3 或更早版本生成的配置？升级后请[重新导入题库配置](https://ocs.brokenstar.cn.eu.org/install.html?edition=companion#upgrade)。**
> 原版 OCS 会保留旧配置中的通信代码，已经导入过 0.2.4 或更新版本配置的用户无需重复导入。有多个题库时，请使用「合并已有题库」保留其他条目。[逐步说明](docs/companion.md#升级到搭档-024) · [智慧树共享课报 Failed to fetch 的排查方法](docs/companion.md#智慧树共享课提示-failed-to-fetch)

## <img src="docs/assets/pixel-screen.svg" width="32" height="24" alt="">实际界面

<p align="center">
  <a href="docs/assets/advanced-mode.jpg"><img src="docs/assets/advanced-mode.jpg" height="250" alt="整合版的高级模式，设置每题请求次数、一致率和总结模型"></a>
  &nbsp;
  <a href="docs/assets/companion-strategy.png"><img src="docs/assets/companion-strategy.png" height="250" alt="搭档版的策略面板，给两个模型分别分配三次和一次回答"></a>
</p>

**整合版高级模式**截自学习通页面。**搭档版策略面板**截自浏览器测试页，演示两个模型合计回答四次。搭档面板缩窄时会把导航移到底部，点 **−** 会收成可拖动图标。点开图片可查看原图。

<details>
<summary>更多整合版截图 · 提供商、答案决策、图文选区</summary>

![选择或配置模型提供商](docs/assets/providers.jpg)

![客观题与主观题的答案采用规则](docs/assets/decision-settings.jpg)

![在学习通页面预览选中的文字和图片](docs/assets/image-search.jpg)

</details>

## <img src="docs/assets/pixel-votes.svg" width="32" height="24" alt="">查一道题时会发生什么

1. **获取题目。** 整合版从课程页面读取题目。搭档版由官方 OCS 通过自定义题库传入题目，再把结果交回原版匹配和填写。
2. **查询题库或模型。** 可选 DeepSeek、MiMo、OpenAI 或自定义兼容接口。图文题需要支持图片输入的模型。题目和选中的图片会发给你配置的服务。
3. **核对答案。** 可以直接采用一次回答，也可以比较多次结果、请模型总结或自行选取。例如，四次回答中有三次选 A，一致率就是 75%。即使所有回答都相同，也可能选错。

整合版的页面适配、单题重做和图片条件见[使用指南](docs/usage.md)。搭档版的原版题库接入、联网搜索和思考强度见[搭档指南](docs/companion.md)。

## <img src="docs/assets/pixel-terminal.svg" width="32" height="24" alt="">开发与维护

| 分支 | 用途 |
| --- | --- |
| `main` | 仓库首页、维护说明与整合版稳定源码 |
| `beta` | 整合版的上游同步与发布前验收 |
| `companion` | 搭档版通过验收的源码与发布基线 |
| [`companion-beta`](https://github.com/broken-star1999/ocsjs-plus/tree/companion-beta) | 搭档版新功能、修复与发布前测试，验收后合入 `companion` |
| [`gh-pages`](https://github.com/broken-star1999/ocsjs-plus/tree/gh-pages) | 官网源码、像素场景与下载服务 |

整合版标签形如 `v0.1.17`，搭档版标签形如 `companion-v0.2.6`。两版独立发布。[搭档版发布记录](https://github.com/broken-star1999/ocsjs-plus/releases?q=companion-v)

[贡献与本地构建](CONTRIBUTING.md) · [维护与发布](docs/maintaining-fork.md) · [版本下载](https://github.com/broken-star1999/ocsjs-plus/releases) · [问题反馈](https://github.com/broken-star1999/ocsjs-plus/issues)

## <img src="docs/assets/pixel-heart.svg" width="32" height="24" alt="">致谢与许可

由 [broken-star1999](https://github.com/broken-star1999) 维护，基于 [enncy 与 OCS 贡献者](https://github.com/ocsjs/ocsjs/graphs/contributors) 的工作扩展。项目保留原作者署名与 MIT 许可，提供商图标沿用 LobeHub Icons 的源文件许可。[上游 OCS](https://github.com/ocsjs/ocsjs) · [MIT License](LICENSE) · [LobeHub Icons](https://github.com/lobehub/lobe-icons)
