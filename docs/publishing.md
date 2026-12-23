# 发布 Paseo for VS Code

[发布工作流](../.github/workflows/release.yml)在推送 `v*` 标签时运行。合并 PR 不会发布。两个市场共用扩展标识 `BINGWU2003.paseo-vscode` 和同一份 VSIX。

## 首次配置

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

在 [Actions](https://github.com/BINGWU2003/paseo-vscode/actions/workflows/release.yml) 查看结果。工作流检查标签、运行 lint、类型检查和单元测试，随后打包一次。两个发布任务各自下载 `vsix` 产物并独立上传。请限制发布标签的创建权限，并审核发布工作流的改动。

若一边发布失败，另一边仍可能已经公开。修复账号权限或令牌后，在原运行中选择 **Re-run failed jobs**。两个命令都会跳过已发布的同版本。若要更改已公开的包内容，请递增版本并推送新标签。

发布完成后，在 [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-vscode) 和 [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-vscode) 核对版本和图标。市场审核和索引可能需要一些时间。
