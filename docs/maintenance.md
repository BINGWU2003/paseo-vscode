# 开发与发布指南

[English README](../README.md) · [中文首页](../README.zh-CN.md) · [Web 差异说明](web-diff-summary.md) · [更新日志](../CHANGELOG.md)

## 仓库结构与常用脚本

| 路径 | 职责 |
| --- | --- |
| `src/` | VS Code 扩展宿主源码（视图与命令注册、Daemon 发现与 WebSocket 桥接、设备密钥配对、编辑器打开与引用、外链校验、项目同步） |
| `shared/` | 双端协议、请求队列、语言与路径工具 |
| `web/` | WebSocket 工厂、桥接与上游 Hook |
| `scripts/` | 上游版本核对与升级、Web 构建与源码补丁、变更日志提取与集成测试脚本 |
| `test/` | 宿主逻辑、代码引用、项目同步、外链校验、Webview 适配与变更日志单元测试 |
| `upstream/paseo` | 锁定的上游 Paseo Git 子模块（构建时仅导出副本，不修改该目录） |
| `.paseo-release.json` | 当前锁定的上游正式版标签与完整提交哈希 |

| 命令 | 用途 |
| --- | --- |
| `pnpm build` | 依次执行 `pnpm build:host` 与 `pnpm build:web` 完整构建扩展 |
| `pnpm build:host` | 使用 `tsdown` 打包扩展宿主 `src/index.ts` → `dist/index.cjs` |
| `pnpm build:web` | 导出锁定上游源码、应用适配补丁并构建 Expo Web 产物到 `dist/web` |
| `pnpm dev` | 开启扩展宿主 `tsdown --watch --sourcemap` 监听编译 |
| `pnpm lint` | 从仓库根目录检查源码、脚本、测试、构建配置、GitHub Actions 工作流、JSON、YAML 和 Markdown 代码块 |
| `pnpm lint:fix` | 在相同范围内应用 ESLint 可自动修复的改动，提交前用 `git diff` 核对 |
| `pnpm typecheck` | 先执行 `typecheck:host`，再用 `typecheck:web` 检查真实 Expo 环境中的适配层和全部补丁目标 |
| `pnpm setup:upstream` | 准备上游副本和依赖，跳过 Expo 导出 |
| `pnpm test:daemon` | 在临时主目录验证设备邀请、重连和撤销 |
| `pnpm check:vsix [文件名]` | 校验 VSIX 元数据、依赖许可证、HTML 资源和打包范围 |
| `pnpm test` | 运行 `test/` 下的 Vitest 单元测试 |
| `pnpm test:integration` | 运行真实 VS Code 与临时 Paseo Daemon 的 Playwright 端到端冒烟测试 |
| `pnpm upstream:check` | 校验锁定记录并只读查询上游最新稳定版 |
| `pnpm upstream:update` | 将 `upstream/paseo` 与 `.paseo-release.json` 切换到最新或指定的稳定版 |
| `pnpm ext:package` | 自动执行 `vscode:prepublish`（`pnpm build`）并打包 VSIX（`--no-dependencies --githubBranch main`） |
| `pnpm ext:publish` | 使用 `vsce publish --packagePath` 发布指定 VSIX 到 VS Code Marketplace |
| `pnpm changeset` | 创建待发布的 `.changeset/*.md` 变更集 |
| `pnpm version:packages` | 消费变更集，递增 `package.json` 版本号并更新 `CHANGELOG.md` |

## 本地开发与构建

ESLint 使用 [项目配置](../eslint.config.mjs)、`.gitignore` 和 `@antfu/eslint-config` 的默认排除规则，跳过上游子模块、依赖、构建产物、缓存、临时文件、`pnpm-lock.yaml`、`.changeset/` 和 `CHANGELOG.md`。CI 和发布工作流均运行只读的 `pnpm lint`。

需要 Node.js 24、npm 11、pnpm 10.27、Git 和 `tar`。

```sh
git submodule update --init --depth 1
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm ext:package
```

在 VS Code 中按 `F5` 可启动扩展开发宿主调试。修改宿主代码时可运行 `pnpm dev` 持续编译；修改 `web/` 或 `scripts/adapt.mjs` 后需重新执行 `pnpm build:web`，然后在开发宿主中运行 `Paseo: Reconnect` 加载最新 Web 产物。

首次运行 `pnpm build:web` 会将锁定提交导出到 `.cache/<commit>`、使用上游 npm 锁文件安装工作区依赖并执行 Expo Web 导出；后续构建会比对 `dist/paseo-build`（由锁定提交、`scripts/adapt.mjs`、`scripts/build-web.mjs`、补丁清单和模块、`shared/**` 与 `web/**` 的 SHA-256 计算得出）自动复用缓存产物，但每次都会刷新 `dist/web/upstream.json`。如需强制重建或仅准备补丁副本，可分别运行：

```sh
node scripts/build-web.mjs --force
node scripts/build-web.mjs --prepare-only
```

## 测试与验收

### CI 检查

[CI](../.github/workflows/ci.yml) 在向 `main` 推送、提交以 `main` 为目标的拉取请求或手动触发时，使用仓库锁定的 Paseo 版本执行以下检查。

- `extension`（`ubuntu-latest`）：执行 `pnpm install --frozen-lockfile`、`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm ext:package` 并上传 `*.vsix` 产物。 在 Linux 上安装锁定版本的 CLI，解压成品包并使用 Xvfb 运行真实 Daemon 和桌面测试。
- `cross-platform`（`windows-latest`、`macos-latest`）：执行 `pnpm install --frozen-lockfile`、`pnpm typecheck:host`、`pnpm test` 与 `pnpm build:host`，验证跨平台路径、符号链接与打包逻辑。

### 上游兼容性检查

[Upstream compatibility](../.github/workflows/upstream.yml) 每天北京时间 13:17（UTC 05:17）运行，也可在 Actions 页面手动触发。运行摘要会显示 `.paseo-release.json` 锁定的版本和 GitHub 上最新的正式版。

版本相同时跳过构建。版本不同时，工作流在临时 Linux 运行器上执行 `pnpm upstream:update --tag "$TAG"` 切换到检测到的版本，再运行静态检查、单测和打包校验并上传 VSIX。工作流仅持有 `contents: read` 权限，不会提交更改或创建 PR。仓库更新锁定版本前，每次运行都会重新验证与锁定版本不同的正式版。

### VS Code 集成测试

运行 `pnpm test:daemon` 和 `pnpm test:integration`。后者从离线状态开始，启动隔离 Daemon，再用一次性邀请进行配对。测试检查双视图共享设备、守护进程重启后草稿与附件保持不变，以及设备撤销后两个视图一起返回配对页。若要测试成品包，将 VSIX 解压到空目录，设置 `PASEO_TEST_EXTENSION_PATH` 为其中的 `extension` 目录。

完成 `pnpm build` 后运行 `pnpm test:integration`（[scripts/smoke.mjs](../scripts/smoke.mjs)）。运行前需要：

- 图形桌面环境
- `PATH` 中可用的 `paseo` CLI
- 将环境变量 `VSCODE_TEST_EXE` 指向本机 VS Code 可执行文件

测试会在临时目录创建独立的 Paseo Daemon（关闭 Relay）与 VS Code 配置，以工作区子目录（`work/app`）和未匹配目录打开扩展开发窗口，验证侧边栏与编辑器标签页同时从子目录匹配并打开父级工作区、对未匹配目录仅弹出一次添加提示、添加新项目后不覆盖当前打开的工作区，以及通过 `Paseo: Add Project` 选择目录并打开新项目页面。测试还会在首次发送前按 `Ctrl+L`，验证整文件与行范围引用附加后输入框自动聚焦、点击草稿附件可精确恢复原选区列范围并在原代码改动后发出警告、跨项目文件和独立文件直接加入当前草稿而无需选择项目、点击外部附件可免确认重新打开文件，并核对工作区列表保持不变。整个过程不发送任何 Agent 消息。

### 手工验收

发版前建议通过 `pnpm ext:package` 生成 VSIX，在本地（以及必要时的 WSL / Remote SSH 环境）安装并完成以下核对：

1. 打开侧边栏与编辑器标签页，确认在工作区根目录、子目录与 Git worktree 中均能自动匹配最深层的已有 Paseo 工作区（存在多个同路径工作区时弹出选择框），并可同时保持独立连接。
2. 分别通过 `Ctrl+L`、编辑器右键菜单和命令面板验证代码引用（包括新建对话发送首条消息前）。选中代码时应附加选中行，无选区时应附加整个文件；新建对话引用后输入框应自动聚焦，跨项目或独立外部文件应直接加入当前草稿而不弹出项目选择。验证资源管理器多文件引用，并确认点击草稿中的选区附件可精确恢复原选区（内容变更时提示告警并跳到原始行首），已发送消息中的附件继续跳回 VS Code 原文件及对应行范围。
3. 验证任一工作区目录及主动引用的外部文件都能直接打开；切换 `paseo.fileOpenMode`（`vscode` / `auto` / `preview`）应即时生效且不重载视图，聊天文件链接按配置分别在 VS Code 或内置预览中打开，代码引用附件始终跳回 VS Code。`vscode` 模式下其他本地文件首次打开时应请求确认，取消后不跳转，确认后本次会话再次打开同一文件无需确认。文件不存在时应有提示。HTTP/HTTPS 外链由默认浏览器打开。
4. 新窗口中首次配对，确认重载可恢复。执行 `Paseo: Forget Pairing` 后重新获取邀请。在主机端撤销设备并验证两视图拒绝匿名回退。

## 同步上游

[升级与失败回滚](upstream.md) 说明了版本检查和产物恢复步骤。

| 命令 | 用途 |
| --- | --- |
| `pnpm upstream:check` | 校验锁定记录并只读查询 `getpaseo/paseo` 最新正式版 |
| `pnpm upstream:update` | 浅拉取最新稳定版标签、切换子模块提交并更新 `.paseo-release.json` |
| `pnpm upstream:update --tag v0.22.4` | 切换到指定的稳定版标签（拒绝草稿、预发布或非 `vX.Y.Z` 标签） |

升级前请确保 `upstream/paseo` 子模块无本地改动；需要访问 GitHub 与 npm，可设置 `GITHUB_TOKEN` 提高 GitHub API 限额。升级后执行构建与测试并审查改动：

```sh
pnpm upstream:check
pnpm upstream:update
# 或指定正式版
pnpm upstream:update --tag v0.22.4
pnpm build
pnpm lint
pnpm typecheck
pnpm test
```

确认无误后，请将 `upstream/paseo` 子模块指针、`.paseo-release.json` 以及同步更新后的 README 上游徽章一并提交。

上游兼容性检查报错时，优先检查日志中首个失配的锚点或集成点。补丁与适配逻辑集中在 [scripts/adapt.mjs](../scripts/adapt.mjs)、`web/` 与 `src/`，详见 [Web 差异说明](web-diff-summary.md)。

## 自动发布

[发布工作流](../.github/workflows/release.yml) 基于 Changesets 管理版本号与 `CHANGELOG.md`，在推送到 `main` 分支（或手动触发 `workflow_dispatch`）时自动运行。GitHub Releases、Visual Studio Marketplace 和 Eclipse Open VSX 共用同一份 VSIX，扩展标识为 `BINGWU2003.paseo-for-vscode`。

### 首次配置

#### GitHub Actions 与 GitHub Releases

1. 在仓库 **Settings → Actions → General → Workflow permissions** 中，保持默认权限为只读（`Read repository contents and packages permissions`），并勾选 **Allow GitHub Actions to create and approve pull requests**，使 `changesets/action` 能够使用内置 `GITHUB_TOKEN` 创建与更新发版 PR。
2. 工作流仅为准备发版 PR 的任务授予 `contents: write` 与 `pull-requests: write`，仅为创建 Release 的任务授予 `contents: write`。无需配置额外 PAT。
3. 发版时，工作流会从 `CHANGELOG.md` 提取对应版本的更新说明，自动创建 `vX.Y.Z` 标签与 GitHub Release，并在 **Assets** 中上传 `paseo-for-vscode-X.Y.Z.vsix`。

#### Visual Studio Marketplace

使用有权管理 `BINGWU2003` 的账号登录 [Marketplace 发布者管理页](https://marketplace.visualstudio.com/manage)，打开该发布者的 **Trusted Publishing → Create**。

| 字段 | 值 |
| --- | --- |
| Policy name | `paseo-vscode release` |
| Repository owner | `BINGWU2003` |
| Repository | `paseo-vscode` |
| Workflow | `release.yml` |
| Environment | 留空 |

保存后，只有 `marketplace` 任务具备 `id-token: write` 权限，可通过 GitHub OIDC 短期凭据发布，无需配置 `VSCE_PAT`。详见[微软 Trusted Publishing 指南](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#_publish-with-github-actions-and-trusted-publishing)。

#### Eclipse Open VSX

1. 用 GitHub 登录 [Open VSX](https://open-vsx.org/user-settings/profile)，关联对应的 Eclipse 账号，确认已签署 Publisher Agreement，且账号有权向 `BINGWU2003` 命名空间发布（已有权限时无需重复创建命名空间）。详见[官方发布指南](https://github.com/eclipse/openvsx/wiki/Publishing-Extensions)。
2. 在 [Access Tokens](https://open-vsx.org/user-settings/tokens) 生成此仓库专用的令牌。
3. 在 [GitHub Actions Secrets](https://github.com/BINGWU2003/paseo-vscode/settings/secrets/actions) 选择 **New repository secret**，名称填 `OVSX_PAT`，值填上一步的令牌。不要将令牌写进仓库或日志。

### 发布流程

#### 1. 随功能或修复提交变更集

对于需要发版的功能或修复，在开发分支上运行：

```sh
pnpm changeset
```

按提示选择版本递增类型（`patch` / `minor` / `major`）并填写面向用户的简体中文变更说明，将生成的 `.changeset/*.md` 文件随 PR 一并提交。纯文档、CI 或内部调整可不添加 changeset。若之前的功能 PR 漏了变更集，可单独提交一份补上。

每次推送到 `main` 会独立检查待发布变更和版本号。若 `.changeset/` 中只有 `README.md` 与 `config.json`，Changesets 不会创建版本 PR；提交标题中的 `feat` 或 `fix` 不会自动触发版本递增。

#### 2. 合并自动生成的版本 PR

包含变更集的 PR 合入 `main` 后，`changesets/action@v2` 运行 `pnpm version:packages`，自动创建或更新名为 `chore: 发布新版本` 的 PR。合并前请核对：

- `package.json` 的新版本号
- 由 `@changesets/changelog-github` 生成的 `CHANGELOG.md`（包含 PR、提交链接与作者）
- 已消费的 `.changeset/*.md` 文件已删除

> 注意：由于该 PR 由内置 `GITHUB_TOKEN` 创建，GitHub 不会自动为其触发 `CI` 工作流；核对版本号与 `CHANGELOG.md` 后直接合并即可，合并后的发布任务会在打包前完整运行 `lint`、类型检查与单元测试。

#### 3. 自动打包与发布

合并版本 PR 后，`release` 任务比较本次推送前后的 `package.json` 版本号。版本未变或 `vX.Y.Z` 标签已存在时，工作流会在摘要中说明原因并跳过发布；版本变化但 `CHANGELOG.md` 缺少对应说明时任务报错。检查通过后依次执行：

1. 初始化 `upstream/paseo` 子模块并运行 `pnpm lint`、`pnpm typecheck` 与 `pnpm test`。
2. 打包 VSIX，读取包内 `extension/dist/web/upstream.json` 校验扩展版本号、`stable` 通道、`getpaseo/paseo` 仓库以及与 `.paseo-release.json` 一致的 Paseo 标签和提交。校验通过后将版本信息追加到更新说明末尾，记录 SHA-256 校验值，创建 GitHub Release 并上传安装包。
3. `marketplace` 与 `open-vsx` 任务并行下载该安装包，校验 SHA-256 后分别使用 `--skip-duplicate` 发布。

例如，扩展 `0.3.4` 使用 Paseo `v0.22.4` 构建时，发布说明末尾会显示以下内容：

> Extension v0.3.4 · [Paseo Web v0.22.4](https://github.com/getpaseo/paseo/releases/tag/v0.22.4) · [c0accf57](https://github.com/getpaseo/paseo/commit/c0accf5796c054f3c5a7efb20db2e85ea9af049e) · Stable

### 故障恢复与核对

在 [Actions](https://github.com/BINGWU2003/paseo-vscode/actions/workflows/release.yml) 查看运行结果：

- 打包失败且尚未创建标签时，修复后可对 `main` 手动执行 **Run workflow**，工作流会检查变更集并允许发布已有更新说明且未打标签的当前版本。
- GitHub Release 成功后若某个市场发布失败，请在原运行中选择 **Re-run failed jobs**，复用该版本的安装包与 SHA-256 校验值；两个市场均会自动跳过已发布的同版本。
- 若需修改已公开发布的包内容，请通过新的 changeset 递增版本号后重新发布。

发布完成后，在 [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases) 核对安装包与更新日志，在 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) 和 [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) 核对版本、图标与 **Changelog** 标签页。市场审核和索引可能需要一些时间。

## 手动发布

仅在需要脱离 GitHub Actions 应急发布时使用：

1. 核对 `package.json` 的 `publisher`（`BINGWU2003`）与版本号，确保该版本号尚未在目标市场发布。
2. 运行 `pnpm ext:package` 生成 VSIX，并在本地 VS Code 安装完成上方手工验收。
3. 使用已验收的同一份 VSIX 在 Marketplace 管理页手动上传，或配置发布凭据后在 PowerShell 中执行：

```powershell
$manifest = Get-Content -Raw package.json | ConvertFrom-Json
$vsix = "./$($manifest.name)-$($manifest.version).vsix"
pnpm ext:publish $vsix
# 可选：手动发布到 Open VSX（需先设置 $env:OVSX_PAT）
# pnpm exec ovsx publish $vsix -p $env:OVSX_PAT
```

## 升级与发版文档核对项

- **升级上游版本后**：同步更新 [README.md](../README.md) 与 [README.zh-CN.md](../README.zh-CN.md) 顶部的 `Paseo vX.Y.Z Stable` 基线徽章与 Release 链接。
- **修改 Web 补丁或适配模块后**：同步更新 [Web 差异说明](web-diff-summary.md) 中的补丁清单、模块索引与升级不变量。
- **增删命令、快捷键或设置项后**：同步更新 [package.json](../package.json) 的描述文案，以及 [README.md](../README.md) 与 [README.zh-CN.md](../README.zh-CN.md) 对应的表格与说明。
