# Paseo for VS Code

> 本扩展由社区独立开发，与 Paseo 官方项目无关联，也未获其背书或由其维护。

[English](README.md) · **简体中文**

[![Paseo v0.23.0 Stable](https://img.shields.io/badge/Paseo-v0.23.0_Stable-27864a)](https://github.com/getpaseo/paseo/releases/tag/v0.23.0)

在 VS Code 侧边栏或编辑器标签页中使用官方 [Paseo](https://github.com/getpaseo/paseo) Web 客户端。按 **Ctrl+L** 将当前文件或选区快速附加到活跃的 Paseo 对话输入框，点击工作区文件附件即可跳回 VS Code 中的原文件与对应行范围。

![在 VS Code 中选中代码并按 Ctrl+L 提问 Paseo](docs/media/selection-zh-CN.png)

[VS Code 扩展市场](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) · [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) · [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases/latest)

## 快速开始

扩展运行在工作区宿主环境中，支持本机、WSL 与 Remote SSH（跨平台快捷键统一为 `Ctrl+L`）。需要 VS Code 1.97 或更高版本、受信任的工作区，以及在工作区宿主上独立运行的 Paseo Daemon（需至少配置一个编程助手 CLI）。

1. **安装**：通过 [VS Code 扩展市场](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) 或 [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) 搜索 `BINGWU2003.paseo-for-vscode` 安装；也可从 [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases/latest) 下载 VSIX，在命令面板运行 `Extensions: Install from VSIX...`。使用 WSL 或 Remote SSH 时，请将扩展安装在远程工作区环境中。
2. **启动 Daemon**：如果工作区宿主上尚未运行 Paseo Daemon，可在终端中安装并启动：

```sh
npm install -g @getpaseo/cli
paseo daemon start
```

3. **配对设备**。点击活动栏的 **Paseo**，在配对页粘贴工作区主机生成的一次性邀请令牌或包含邀请的完整链接。可在 Paseo 的「设置 → 当前主机 → 设备 → 连接其他设备」中获取邀请，也可在工作区终端运行以下命令。将 `ACCOUNT_ID` 换成 `paseo access ls` 列出的本人账户 ID。

```sh
paseo access ls
paseo access invite --add-device ACCOUNT_ID --expires 10m
```

**从旧版升级**也需要首次配对。扩展只使用设备密钥，即使主机允许免登录访问也需要邀请。旧密码不再读取，也不会自动删除。邀请仅使用一次，请勿分享。扩展只连接工作区主机的回环地址，不会根据链接切换到外部主机或启用中继。若主机无法报告设备凭据，请升级 Daemon。

## 常用操作

- **项目与工作区** — 启动时，Paseo 会按 VS Code 工作区目录顺序，自动匹配目录本身或其任意上级路径下最深层的已有 Paseo 工作区、Git worktree 或已注册项目（同路径下优先已有工作区，存在多个同等深度的候选工作区时弹出选择框）；没有匹配项时沿用 Paseo 正常启动流程。运行 `Paseo: Add Project`（或点击侧边栏标题栏的文件夹加号图标）可在不切换 VS Code 工作区的情况下添加工作区宿主上的任意目录：已有工作区会直接打开，新项目则会进入新建工作区页面并默认选中该项目。未匹配的 VS Code 工作区目录由 `paseo.autoOpenWorkspace` 控制。添加项目不会启动 Agent。
- **侧边栏与编辑器视图** — 支持在侧边栏、编辑器标签页中单独或同时打开 Paseo，每个视图分别维护独立的 Daemon 连接。
- **代码引用** — 在本地文件编辑器中按 `Ctrl+L`，或从右键菜单或命令面板选择 **Reference in Paseo**（未打开 Paseo 视图时会自动打开侧边栏），即可将选中的代码行附加到当前 Paseo 对话；没有选中代码时会附加整个文件，在新建对话草稿中引用后会自动聚焦输入框。点击输入框中的草稿附件时，若原引用代码未变动会精确恢复选区（含列范围），若内容已变化则会提示并定位到原始行号；已发送消息中的附件继续按行范围跳转。
- **对话选择** — `Ctrl+L` 和右键引用会直接添加到当前对话或草稿，项目内文件使用相对路径，项目外文件使用绝对路径。没有当前项目时，Paseo 会将第一个文件所属的 VS Code 工作区文件夹（或独立文件所在目录）匹配到最深层的已有工作区、worktree 或项目，不会重复注册子目录。新工作区在发送首条消息时才创建。
- **文件树引用** — 在资源管理器中选中一个或多个本地文件，右键选择 **Reference in Paseo** 附加到当前对话输入框。
- **文件与网页链接** — 聊天中的文件链接由 `paseo.fileOpenMode` 控制（默认为 `vscode`：工作区内及已引用的文件直接用 VS Code 打开，其他本地文件首次打开前请求确认；`auto`：仅工作区内文件用 VS Code 打开，其余使用 Paseo 内置预览；`preview`：始终使用 Paseo 内置文件预览）。代码引用附件始终优先跳回 VS Code。HTTP 和 HTTPS 链接由默认浏览器打开。

## 命令与快捷键

| 命令 | 快捷键 / 入口 | 说明 |
| --- | --- | --- |
| `Paseo: Open Sidebar` | 活动栏图标 | 打开并聚焦 Paseo 侧边栏视图 |
| `Paseo: Open in Editor` | 侧边栏标题栏 | 在编辑器标签页中打开 Paseo |
| `Paseo: Add Project` | 侧边栏标题栏 | 选择工作区宿主上的目录并添加到 Paseo |
| `Paseo: Reconnect` | 侧边栏标题栏 | 重载已打开的 Paseo 视图并重新连接 Daemon |
| `Paseo: Show Diagnostics` | 命令面板 / 侧边栏更多操作 | 查看扩展、Web 与 Daemon 版本、宿主平台和各视图连接状态，可复制报告 |
| `Reference in Paseo` | `Ctrl+L` / 编辑器与资源管理器右键（**Reference in Paseo**） | 将当前文件、选区或资源管理器选中文件附加到活跃的 Paseo 对话输入框 |
| `Paseo: Pair Device` | 命令面板 | 配对或更换当前主机的设备身份 |
| `Paseo: Forget Pairing` | 命令面板 | 清除本地密钥并断开两个视图。要撤销主机授权，请在 Paseo 中移除设备 |
| `Paseo: Connection Status` | 命令面板 | 查看版本、设备认证和连接状态 |
| `Paseo: Copy Diagnostics` | 命令面板 | 复制不含邀请和密钥的诊断信息 |

## 设置项

| 设置 | 作用域 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `paseo.endpoint` | 用户 / 机器 | `""` | 工作区宿主上 Paseo Daemon 的本机回环 TCP 地址（如 `127.0.0.1:6767`）。留空时自动从环境变量或 Daemon 配置读取。 |
| `paseo.autoOpenWorkspace` | 用户 / 机器 | `prompt` | 控制将未匹配的 VS Code 工作区目录添加到工作区宿主上的 Paseo：`prompt` 先询问，`always` 自动添加，`never` 仅手动添加。 |
| `paseo.fileOpenMode` | 用户 / 工作区 | `vscode` | 控制聊天中文件链接的打开方式：`vscode` 优先在 VS Code 中打开（工作区外文件保留确认），`auto` 仅用 VS Code 打开工作区内文件、其余走 Paseo 内置预览，`preview` 始终使用 Paseo 内置预览。代码引用附件始终跳回 VS Code。 |

扩展按以下优先级解析 Daemon 地址，使用首个有效项：

1. `paseo.endpoint` VS Code 设置项
2. `PASEO_VSCODE_ENDPOINT` 环境变量
3. Paseo 主目录中 `config.json` 的 `daemon.listen`（`$PASEO_HOME/config.json` 或 `~/.paseo/config.json`）
4. 默认地址 `127.0.0.1:6767`

## 连接、安全与注意事项

- **仅限本机回环 TCP** — 仅支持工作区宿主上的本机回环地址（`127.0.0.1`、`localhost`、`[::1]`）；监听所有网卡的配置（`0.0.0.0`、`[::]`）会映射到回环地址。当前不支持远程主机、Relay、Unix Socket 或 Windows 命名管道。
- **首次连接** — 若 Daemon 尚未启动，在工作区终端执行 `paseo daemon start`。扩展会按 2、4、8、16、30 秒的间隔重新检查地址，之后每 30 秒重试。可随时点击「立即重试」。
- **断线重连** — Daemon 在原地址恢复后，Paseo 会保留当前页面并自动重连。「立即重试」可提前触发重连。地址变更或运行 `Paseo: Reconnect` 会重新加载视图。
- **诊断信息** — `Paseo: Show Diagnostics` 显示各视图的回环地址和状态。报告不含密码、主机名或项目路径，也可从状态栏复制。
- **设备密钥** — 侧栏和编辑器按主机身份共享 VS Code SecretStorage 中的凭据。主机撤销设备后，需要重新获取邀请。扩展不会更改主机的访问控制策略。
- **工作区文件校验** — Paseo 会解析符号链接，按真实路径校验文件。主动引用和确认打开的文件仅在当前窗口会话内记住。`auto` 模式下，聊天中指向工作区外的文件链接会直接回退到 Paseo 内置预览而不弹窗确认；`vscode` 模式下取消确认后不会打开文件。文件不存在或无法打开时会显示提示，聊天链接还会回退到 Paseo 预览。

## 更多信息

当前锁定的上游 Paseo 正式版基线记录在 [`.paseo-release.json`](.paseo-release.json)，每个 [GitHub Release](https://github.com/BINGWU2003/paseo-vscode/releases) 附注也会标注安装包内包含的 Paseo Web 标签与提交。

[更新日志](CHANGELOG.md) · [开发与发布指南](docs/maintenance.md) · [Web 差异说明](docs/web-diff-summary.md) · [扩展许可证](LICENSE.md) · [Paseo 许可证](https://github.com/getpaseo/paseo/blob/main/LICENSE)
