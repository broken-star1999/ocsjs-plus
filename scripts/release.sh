#!/usr/bin/env bash
set -eu

cat <<'HELP'
在 GitHub Actions 的 Build and Publish OCS Plus 中选择已经审核的标签。
整合版使用 vX.Y.Z，搭档使用 companion-vX.Y.Z，测试版可加 -beta.1。
分支、构建和安装包更新规则见 docs/maintaining-fork.md。
HELP
