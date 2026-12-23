# 发布 Paseo for VS Code

[发布工作流](../.github/workflows/release.yml)在推送与 `package.json` 版本对应的 `v*` 标签时运行。合并 PR 或删除标签不会发布。GitHub Releases 和两个扩展市场共用同一份 VSIX，扩展标识为 `BINGWU2003.paseo-for-vscode`。

## 首次配置

### GitHub Releases

工作流使用 GitHub Actions 自动提供的 `GITHUB_TOKEN`，仅为创建 Release 的任务授予 `contents: write` 权限。无需额外配置密钥或手动创建 Release。

以 `v0.1.0` 为例，工作流会根据已有标签创建 Release，使用 GitHub 自动生成更新日志，并在 **Assets** 中提供 `paseo-for-vscode-0.1.0.vsix`。下载后可以在 VS Code 命令面板运行 `Extensions: Install from VSIX...` 安装。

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

确认两个市场都已配置好。将版本号修改和本次要发布的改动合并到 `main`，等待 CI 通过。首次发布沿用 `package.json` 中的 `0.1.0`，后续每次发布先递增版本号。

以下 PowerShell 命令以首次发布为例。先确认远程 `main` 最新提交就是已通过 CI 的版本，再推送标签。最后一条命令会开始公开发布。

```powershell
git fetch origin main
git log -1 --oneline origin/main
git tag v0.1.0 origin/main
git push origin refs/tags/v0.1.0
```

在 [Actions](https://github.com/BINGWU2003/paseo-vscode/actions/workflows/release.yml) 查看结果。工作流检查标签、运行 lint、类型检查和单元测试，随后打包一次。三个发布任务各自下载 `vsix` 产物并独立上传。请限制发布标签的创建权限，并审核发布工作流的改动。

若某个渠道失败，其他渠道仍可能已经公开。排除故障后，在原运行中选择 **Re-run failed jobs**。两个市场会跳过已发布的同版本。GitHub 任务会保留已有 Release 的说明和同名安装包，仅补传缺失的 VSIX。如果同一标签已有草稿，任务会停止，请先检查草稿再重试。若要更改已公开的包内容，请递增版本并推送新标签。

发布完成后，在 [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases) 核对安装包和更新日志，在 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) 和 [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) 核对版本和图标。市场审核和索引可能需要一些时间。
