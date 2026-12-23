# 发布 Paseo for VS Code

[发布工作流](../.github/workflows/release.yml)基于 Changesets 管理版本号与 `CHANGELOG.md`，在推送到 `main` 分支（或手动触发 `workflow_dispatch`）时自动运行。GitHub Releases 和两个扩展市场共用同一份 VSIX，扩展标识为 `BINGWU2003.paseo-for-vscode`。

## 首次配置

### GitHub Actions 与 GitHub Releases

1. 在仓库 **Settings → Actions → General → Workflow permissions** 中，保持默认权限为只读（`Read repository contents and packages permissions`），并勾选 **Allow GitHub Actions to create and approve pull requests**，使 `changesets/action` 能够使用内置 `GITHUB_TOKEN` 创建与更新发版 PR。
2. 工作流仅为准备发版 PR 的任务授予 `contents: write` 与 `pull-requests: write`，仅为创建 Release 的任务授予 `contents: write`。无需配置额外 PAT。
3. 发版时，工作流会从 `CHANGELOG.md` 提取对应版本的更新说明，自动创建 `vX.Y.Z` 标签与 GitHub Release，并在 **Assets** 中上传 `paseo-for-vscode-X.Y.Z.vsix`。下载后可在 VS Code 命令面板运行 `Extensions: Install from VSIX...` 安装。

### Visual Studio Marketplace

使用有权管理 `BINGWU2003` 的账号登录 [Marketplace 发布者管理页](https://marketplace.visualstudio.com/manage)，打开该发布者的 **Trusted Publishing → Create**。

| 字段 | 值 |
| --- | --- |
| Policy name | `paseo-vscode release` |
| Repository owner | `BINGWU2003` |
| Repository | `paseo-vscode` |
| Workflow | `release.yml` |
| Environment | 留空 |

保存后，只有 Marketplace 发布任务拥有申请 GitHub OIDC 令牌的权限。无需配置 `VSCE_PAT`。详见[微软 Trusted Publishing 指南](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#_publish-with-github-actions-and-trusted-publishing)。

### Eclipse Open VSX

1. 用 GitHub 登录 [Open VSX](https://open-vsx.org/user-settings/profile)，关联对应的 Eclipse 账号，确认已签署 Publisher Agreement。确认账号有权向已有的 `BINGWU2003` 命名空间发布。已有权限时无需重复创建命名空间。详见[官方发布指南](https://github.com/eclipse/openvsx/wiki/Publishing-Extensions)。
2. 在 [Access Tokens](https://open-vsx.org/user-settings/tokens) 生成此仓库专用的令牌。
3. 在 [GitHub Actions Secrets](https://github.com/BINGWU2003/paseo-vscode/settings/secrets/actions) 选择 **New repository secret**，名称填 `OVSX_PAT`，值填上一步的令牌。不要将令牌写进仓库或日志。

## 发布一个版本

### 1. 记录变更集（按需）

对于需要发版的功能或修复，在开发分支上运行：

```powershell
pnpm changeset
```

按提示选择版本递增类型（`patch` / `minor` / `major`）并填写面向用户的简体中文变更说明，将生成的 `.changeset/*.md` 文件随 PR 一并提交。纯文档、CI 或内部调整可不添加 changeset，CI 不会拦截。

### 2. 合并自动生成的版本 PR

包含 `.changeset/*.md` 的 PR 合入 `main` 后，[发布工作流](../.github/workflows/release.yml)会自动创建或更新名为 `chore: 发布新版本` 的 PR，其中包含：

- 更新后的 `package.json` 版本号；
- 由 `@changesets/changelog-github` 生成的 `CHANGELOG.md`（自动附带 PR/提交链接与作者）；
- 已消费并清理的 `.changeset/*.md`。

> 注意：由于该 PR 由内置 `GITHUB_TOKEN` 创建，GitHub 不会自动为其触发 `CI` 工作流；请直接核对版本号与 `CHANGELOG.md` 内容后合并。合并后发布工作流会在打包前完整执行 `lint`、类型检查与单元测试。

### 3. 自动打包与发布

合并 `chore: 发布新版本` PR 后，`main` 上不再存在待消费的 changeset，且 `CHANGELOG.md` 包含新版本段落、远端尚未存在对应 `vX.Y.Z` 标签。工作流会自动执行：

1. 运行 `pnpm lint`、`pnpm typecheck` 与 `pnpm test`；
2. 打包单份包含 `CHANGELOG.md` 的 VSIX 产物；
3. 并行发布到 Visual Studio Marketplace、Eclipse Open VSX，并在 GitHub Releases 创建 `vX.Y.Z` 标签与 Release。

日常不含 changeset 且无待发布版本的提交合入 `main` 时，工作流会在准备阶段自动跳过，不会重复发包。

## 故障恢复与核对

在 [Actions](https://github.com/BINGWU2003/paseo-vscode/actions/workflows/release.yml) 查看运行结果。若某个发布渠道失败，其他渠道仍可能已经公开。排除故障后，在原运行中选择 **Re-run failed jobs**（若在打包阶段失败且尚未创建标签，也可在修复后于 `main` 分支手动触发 **Run workflow**）。两个市场会跳过已发布的同版本；GitHub 任务会保留已有 Release 的说明和同名安装包，仅补传缺失的 VSIX。如果同一标签已有草稿，任务会停止，请先检查草稿再重试。若要更改已公开的包内容，请通过新的 changeset 递增版本发布。

发布完成后，在 [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases) 核对安装包与更新日志，在 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) 和 [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) 核对版本、图标与 **Changelog** 标签页。市场审核和索引可能需要一些时间。
