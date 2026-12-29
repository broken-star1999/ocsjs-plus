<p align="center"><img src="docs/assets/readme-hero.svg" width="100%" alt="OCS Plus · 多模型协作、图文搜题与人工核对"></p>

**OCS Plus** 支持题库优先、单模型多次作答和多模型投票。遇到分歧时，你可以查看每个候选答案，再决定采用哪一个。

## 选择安装方式

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>整合版</h3>
      <p>只装一个脚本。课程适配、题库和模型设置都在 OCS Plus 面板里。</p>
      <p><a href="https://github.com/broken-star1999/ocsjs-plus/releases/latest/download/ocs.user.js"><img src="docs/assets/button-install.svg" width="250" alt="安装 OCS Plus 整合版"></a></p>
      <p>正式版 · <a href="docs/usage.md">使用指南</a></p>
    </td>
    <td width="50%" valign="top">
      <h3>搭档版</h3>
      <p>保留官方 OCS。另装搭档，把它生成的配置粘到原版题库里，就能接入 AI。</p>
      <p><a href="https://raw.githubusercontent.com/broken-star1999/ocsjs-plus/companion-dist/ocs-plus-companion.user.js"><img src="docs/assets/button-companion.svg" width="250" alt="安装 OCS Plus 搭档版"></a></p>
      <p>正式版 · <a href="docs/companion.md#安装与接入">原版接入指南</a></p>
    </td>
  </tr>
</table>

**手动安装**　脚本管理器支持从网址安装时，点下方对应地址右上角的复制按钮，再粘贴到管理器里。

整合版安装地址

```text
https://github.com/broken-star1999/ocsjs-plus/releases/latest/download/ocs.user.js
```

搭档版安装地址

```text
https://raw.githubusercontent.com/broken-star1999/ocsjs-plus/companion-dist/ocs-plus-companion.user.js
```

## 第一次使用

先启用 Tampermonkey（油猴）或脚本猫，两种装法任选一种。

- **整合版**　安装后打开课程页，进入 **通用 → 全局设置 → 管理提供商与模型**，添加模型并开启 **使用 AI 答题**。
- **搭档版**　在课程页打开 **搭档 → 模型** 添加模型，再到 **接入 → 复制题库配置**，粘贴到官方 OCS 的 **通用 → 全局设置 → 题库配置 → 自定义题库**。安装地址用来安装脚本，题库配置由搭档在本机生成。

**升级搭档版 0.2.4 后，请[重新导入一次搭档题库配置](docs/companion.md#升级到搭档-024)。** 原版 OCS 会保留旧配置中的通信代码，只更新脚本无法启用这次修复。已有多个题库时，用「合并已有题库」保留其他条目。[智慧树共享课报 Failed to fetch 的排查方法](docs/companion.md#智慧树共享课提示-failed-to-fetch)

## 实际界面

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

## 查一道题时会发生什么

1. **获取题目。** 整合版从课程页面读取题目。搭档版由官方 OCS 通过自定义题库传入题目，再把结果交回原版匹配和填写。
2. **查询题库或模型。** 可选 DeepSeek、MiMo、OpenAI 或自定义兼容接口。图文题需要支持图片输入的模型。题目和选中的图片会发给你配置的服务。
3. **核对答案。** 可以直接采用一次回答，也可以比较多次结果、请模型总结或自行选取。面板里的一致率表示有多少候选给出了相同答案。

整合版的页面适配、单题重做和图片条件见[使用指南](docs/usage.md)。搭档版的原版题库接入、联网搜索和思考强度见[搭档指南](docs/companion.md)。

## 开发与维护

| 分支 | 用途 |
| --- | --- |
| `main` | 仓库首页、维护说明与整合版稳定源码 |
| `beta` | 整合版的上游同步与发布前验收 |
| `companion` | 搭档版通过验收的源码与发布基线 |
| [`companion-beta`](https://github.com/broken-star1999/ocsjs-plus/tree/companion-beta) | 搭档版新功能、修复与发布前测试，验收后合入 `companion` |

整合版标签形如 `v0.1.10`，搭档版标签形如 `companion-v0.1.6`。两版独立发布，搭档面板也可以单独检查更新。[搭档版发布记录](https://github.com/broken-star1999/ocsjs-plus/releases?q=companion-v)

[贡献与本地构建](CONTRIBUTING.md) · [维护与发布](docs/maintaining-fork.md) · [版本下载](https://github.com/broken-star1999/ocsjs-plus/releases) · [问题反馈](https://github.com/broken-star1999/ocsjs-plus/issues)

## 致谢与许可

由 [broken-star1999](https://github.com/broken-star1999) 维护，基于 [enncy 与 OCS 贡献者](https://github.com/ocsjs/ocsjs/graphs/contributors) 的工作扩展。项目保留原作者署名与 MIT 许可，提供商图标沿用 LobeHub Icons 的源文件许可。[上游 OCS](https://github.com/ocsjs/ocsjs) · [MIT License](LICENSE) · [LobeHub Icons](https://github.com/lobehub/lobe-icons)
