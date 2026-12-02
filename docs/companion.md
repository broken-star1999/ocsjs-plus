# OCS Plus 搭档

搭档给官方 OCS 提供一个浏览器内的题库。官方脚本负责读取课程题目、匹配选项和填写，搭档负责查询题库、请求模型与选择答案。接入无需部署服务器。

## 安装与接入

公开试用包已有固定安装地址，后续正式版也从这里更新。[安装 OCS Plus 搭档](https://raw.githubusercontent.com/broken-star1999/ocsjs-plus/companion-dist/ocs-plus-companion.user.js)

查看开发进展可以打开[搭档分支](https://github.com/broken-star1999/ocsjs-plus/tree/companion)。每次通过[自动检查](https://github.com/broken-star1999/ocsjs-plus/actions/workflows/verify-plus.yml?query=branch%3Acompanion)的提交也提供测试附件 `ocs-plus-companion-userscript`。正式发布使用 `companion-v` 开头的标签。

1. 在油猴或脚本猫里安装 `ocs-plus-companion.user.js`，保留已安装的官方 OCS。使用独立的搭档时，停用整合版 OCS Plus，避免两个答题脚本同时运行。
2. 刷新 HTTPS 课程页。打开左下角的 **搭档 → 模型**，选择提供商、填写接口和密钥，点击 **保存并读取模型**。从列表添加模型，或用 **手动添加模型** 输入模型 ID。可以先用模型行里的 **测试** 验证接口。
3. 在搭档的 **接入** 页面点击 **复制题库配置**。在官方 OCS 的 **通用 → 全局设置 → 题库配置 → 自定义题库** 粘贴并保存。本机生成的配置包含浏览器内通信代码，原版会要求确认。
4. 在官方 OCS 的 **通用 → 在线搜题** 试查一次。搭档显示 **已连通** 后，可以在 **记录** 查看题目、结果与模型调用。联合答题或使用题库兜底时，将原版的 **搜题最大耗时** 设置为 120 秒或更长。

在 Chrome 或 Edge 上，脚本管理器可能需要开启浏览器扩展详情页中的 **允许运行用户脚本**。如果打开本地文件时浏览器只显示代码，可以在脚本管理器中使用 **新建脚本**，用安装包的全部内容覆盖模板并保存。

复制题库配置后，如果搭档面板盖住了原版设置，点搭档右上角的 **×** 收起面板。完成粘贴后，点左下角的 **搭档** 可重新打开。

原版题库列表会用 HTTP 探测接口，本机搭档地址会显示 **连接失败**。验证搭档连接以实际搜题时的 **已连通** 和记录为准。

## 作答方式

| 功能 | 设置位置与用法 |
| --- | --- |
| 普通模式 | **策略 → 普通模式**，指定每题作答一次的模型。 |
| 联合答题 | **策略 → 联合答题**，为各模型设置同题请求次数。客观题可选择一致率、全部一致、总结模型或人工。主观题可指定模型、总结或等待人工。 |
| 题库优先 | **策略 → 管理题库**，添加返回 JSON 的 GET 或 POST 接口，设置题干参数和答案路径，再开启 **题库优先，AI 兜底**。通过上下箭头调整顺序。 |
| 图片题 | 在搭档策略和模型设置中开启图片输入。自动搜题还需开启原版的 **图片题优化**。手动搜题可以划选网页图文或添加本地图片。 |
| 人工核对 | **策略 → 等待人工选择** 可以设置等待时间。原版还在等待时，**记录 → 采用并回传** 可以回传一份候选。等待结束后可复制候选，纯文字记录可以重新查题。 |

### DeepSeek 联网与思考强度

在 **模型 → DeepSeek → 编辑** 里，为官方 `deepseek-flash` 开启 **联网搜索**。继续用原来的 DeepSeek API Key。关闭思考时是普通联网搜索，开启思考时是深度思考搜索。模型根据题目决定是否检索，记录会展示实际调用状态和返回的来源。 [DeepSeek 联网工具文档](https://api-docs.deepseek.com/zh-cn/guides/web_tools/)

**思考强度** 可以按模型选择 **接口默认、关闭、低、高、最高**。官方 `deepseek-v4-pro` 也可以单独调整思考强度。这些设置可用于默认模型、联合答题的参与模型或总结模型。深度思考和多次投票会增加请求时间与用量，实际用量可查看 DeepSeek 的计费页面。 [思考模式](https://api-docs.deepseek.com/zh-cn/guides/thinking_mode/) · [模型与价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)

### MiMo 联网搜索

在小米控制台开通 **联网服务插件**，然后在搭档的 **模型 → MiMo → 编辑 → 联网搜索** 选择 **按需搜索** 或 **强制搜索**。支持官方接口的 `mimo-v2.6-flash`、`mimo-v2.6-pro` 和 `mimo-v2.6-pro-ultraspeed`，默认关闭。保存后可用 **测试联网** 验证。 **记录** 会显示实际搜索用量和来源。强制搜索需要拿到接口返回的联网记录才会回传答案。 [MiMo 官方联网文档](https://mimo.mi.com/docs/zh-CN/quick-start/usage-guide/text-generation/tool-calling/web-search)

要求题库严格先于 AI 时，将题库添加到搭档内部，并在原版里只启用搭档题库。原版会并发搜索原版设置中启用的各题库，脚本格式的第三方配置可以继续由原版读取。

搭档在浏览器内保存模型配置、密钥和近期记录。生成的题库配置含本机配对数据，请只在自己的脚本管理器里使用。题目及开启发送的图片会交给你设置的模型服务，启用题库优先时，题干和配置的选项字段也会交给相应题库。

搭档以原版题库接口接到的数据为准。题库接口无法提供已结束答题任务的回填入口，搭档的 **重新查题** 只在记录中产生新结果。已回传表示搭档交付了答案，课程侧的填写情况由原版面板显示。

## 本地构建与验证

在 `companion` 分支按仓库锁文件安装依赖，再运行 `npm run build:companion`。可安装的文件为 `dist/ocs-plus-companion.user.js`，更新检查使用同目录的 `ocs-plus-companion.meta.js`。脚本管理器从 `companion-dist` 分支读取这两个文件。

浏览器回归测试需要 Chrome 或 Edge，以及官方 OCS 5.7.1 或 5.8.0 的 `ocs.user.js`。将 5.7.1 安装包保存到 `.temp/companion-official-5.7.1.user.js`，或将 `OCS_ORIGINAL_SCRIPT` 指向要测试的安装包。运行 `npm run test:companion`。测试会校验原版文件的 SHA-256，在临时浏览器中加载课程和模型夹具。[官方 OCS 5.7.1](https://github.com/ocsjs/ocsjs/releases/tag/5.7.1) · [官方 OCS 5.8.0](https://github.com/ocsjs/ocsjs/releases/tag/5.8.0)
