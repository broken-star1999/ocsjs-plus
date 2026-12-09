# 参与 OCS Plus 开发

## 先选择对应分支

| 改动 | 开发与 PR 目标 |
| --- | --- |
| 整合版功能、平台适配、同步上游 | 从 `beta` 开分支，向 `beta` 提 PR。验收后合入 `main`。 |
| 搭档面板、原版题库接入、搭档安装包 | 从 `companion-beta` 开分支，向 `companion-beta` 提 PR。验收后合入 `companion`。 |
| 仓库首页、维护说明 | 从 `main` 开分支。涉及两条开发线的说明同步到对应分支。 |

修复共用的 AI 请求、投票或答案解析时，请写清影响哪种装法，并在受影响的分支验证。反馈问题时请附脚本版本、课程平台、浏览器和脚本管理器版本，以及能重现问题的步骤。搭档版还需要官方 OCS 的版本。截图和日志中请遮住密钥及本机题库配对信息。

## 本地构建

CI 使用 Node.js 22 和根 `package.json` 的 `packageManager` 所指定的 pnpm 版本。切换到目标分支后，在仓库根目录运行 `pnpm install --frozen-lockfile`。

| 任务 | 命令 | 可安装文件 |
| --- | --- | --- |
| 构建整合版 | `npm run build` | `dist/ocs.user.js` |
| 运行整合版回归 | 构建后运行 `npm test` | — |
| 在 `companion-beta` 或 `companion` 上构建搭档 | `npm run build:companion` | `dist/ocs-plus-companion.user.js` |
| 在上述搭档分支上构建两个脚本 | `npm run build:all` | 两个安装包和各自的 `.meta.js` |
| 运行搭档浏览器回归 | 准备官方 OCS 测试文件后运行 `npm run test:companion` | [夹具准备方法](docs/companion.md#本地构建与验证) |

整合版的模型与决策在 `packages/core`，页面适配与面板在 `packages/scripts`。整合版样式从 `packages/scripts/assets/less` 编译。搭档分支的 `packages/companion` 存放界面与题库桥接。公共构建工具与测试分别放在 `scripts` 和 `tests`。

## 提交前

- 一个 PR 说明一个问题，写明复现条件、修改范围和已运行的测试。区分模拟页面、真实课程页面和真实模型 API 的验证结果。
- 大范围重构请先对齐改动范围和验收方式。测试集中覆盖容易回归的行为。
- 使用已有的 ESLint、Prettier 和 TypeScript 检查。整合版可运行 `npm run check`；搭档的构建命令会先做类型检查。
- 提交说明沿用 Conventional Commits，例如 `fix(companion): preserve answer order`。安装包、个人配置和测试密钥留在本机。
- 课程平台交互沿用页面正常操作。涉及新平台时先在 Issue 中讨论适用范围与维护成本。

[项目首页](README.md) · [分支与发布流程](docs/maintaining-fork.md)
