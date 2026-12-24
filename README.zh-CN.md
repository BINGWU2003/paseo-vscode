# Paseo for VS Code

> 本扩展由社区独立开发，与 Paseo 官方项目无关联，也未获其背书或由其维护。

[English](README.md) · **简体中文**

[![Paseo v0.22.4 Stable](https://img.shields.io/badge/Paseo-v0.22.4_Stable-27864a)](https://github.com/getpaseo/paseo/releases/tag/v0.22.4)

在 VS Code 侧边栏或编辑器标签页中使用官方 [Paseo](https://github.com/getpaseo/paseo) Web 客户端。按 **Ctrl+L** 将当前文件或选区快速附加到活跃的 Paseo 对话输入框，点击工作区文件附件即可跳回 VS Code 中的原文件与对应行范围。

[VS Code 扩展市场](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) · [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) · [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases/latest)

## 快速开始

扩展运行在工作区宿主环境中，支持本机、WSL 与 Remote SSH（跨平台快捷键统一为 `Ctrl+L`）。需要 VS Code 1.97 或更高版本、受信任的工作区，以及在工作区宿主上独立运行的 Paseo Daemon（需至少配置一个编程助手 CLI）。

1. **安装**：通过 [VS Code 扩展市场](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) 或 [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) 搜索 `BINGWU2003.paseo-for-vscode` 安装；也可从 [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases/latest) 下载 VSIX，在命令面板运行 `Extensions: Install from VSIX...`。使用 WSL 或 Remote SSH 时，请将扩展安装在远程工作区环境中。
2. **启动 Daemon**：如果工作区宿主上尚未运行 Paseo Daemon，可在终端中安装并启动：

```sh
npm install -g @getpaseo/cli
paseo daemon start
```

3. **打开并连接**：点击活动栏中的 **Paseo**（`Paseo: Open Sidebar`），或在命令面板运行 `Paseo: Open in Editor`。如果 Daemon 启用了密码保护，运行 `Paseo: Set Daemon Password` 将密码按地址保存到 VS Code SecretStorage。

## 常用操作

- **项目与工作区** — 启动时，Paseo 会按 VS Code 工作区目录顺序优先打开首个与已有 Paseo 工作区或 Git worktree 路径完全一致的目录；没有匹配项时沿用 Paseo 正常启动流程。运行 `Paseo: Add Project`（或点击侧边栏标题栏的文件夹加号图标）可在不切换 VS Code 工作区的情况下添加工作区宿主上的任意目录：已有工作区会直接打开，新项目则会进入新建工作区页面并默认选中该项目。未匹配的 VS Code 工作区目录由 `paseo.autoOpenWorkspace` 控制。添加项目不会启动 Agent。
- **侧边栏与编辑器视图** — 支持在侧边栏、编辑器标签页中单独或同时打开 Paseo，每个视图分别维护独立的 Daemon 连接。
- **代码引用** — 在本地文件编辑器中按 `Ctrl+L`，或从右键菜单或命令面板选择 **Reference File or Selection**（未打开 Paseo 视图时会自动打开侧边栏），即可将选中的代码行附加到当前 Paseo 对话；没有选中代码时会附加整个文件，在新建对话草稿中引用后会自动聚焦输入框。点击输入框或已发送消息中的工作区文件附件，可跳回 VS Code 中对应的文件与行范围。
- **对话选择** — `Ctrl+L` 和右键引用会直接添加到当前对话或草稿，项目内文件使用相对路径，项目外文件使用绝对路径。没有当前项目时，Paseo 会自动选择第一个文件所属的 VS Code 工作区文件夹，独立文件使用所在目录。新工作区在发送首条消息时才创建。
- **文件树引用** — 在资源管理器中选中一个或多个本地文件，右键选择 **Reference File or Selection** 附加到当前对话输入框。
- **文件与网页链接** — 点击附件或聊天中的文件链接即可跳转到 VS Code。当前窗口任一工作区目录内的文件，以及你通过 VS Code 主动引用的文件，都能直接打开。其他本地文件首次打开时会逐个请求确认。HTTP 和 HTTPS 链接由默认浏览器打开。

## 命令与快捷键

| 命令 | 快捷键 / 入口 | 说明 |
| --- | --- | --- |
| `Paseo: Open Sidebar` | 活动栏图标 | 打开并聚焦 Paseo 侧边栏视图 |
| `Paseo: Open in Editor` | 侧边栏标题栏 | 在编辑器标签页中打开 Paseo |
| `Paseo: Add Project` | 侧边栏标题栏 | 选择工作区宿主上的目录并添加到 Paseo |
| `Paseo: Reconnect` | 侧边栏标题栏 | 重载已打开的 Paseo 视图并重新连接 Daemon |
| `Paseo: Reference File or Selection` | `Ctrl+L` / 编辑器与资源管理器右键（**Reference File or Selection**） | 将当前文件、选区或资源管理器选中文件附加到活跃的 Paseo 对话输入框 |
| `Paseo: Set Daemon Password` | 命令面板 | 为当前地址保存 Daemon 密码到 VS Code SecretStorage 并重连 |
| `Paseo: Forget Daemon Password` | 命令面板 | 从 VS Code SecretStorage 删除当前地址已保存的密码并重连 |

## 设置项

| 设置 | 作用域 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `paseo.endpoint` | 用户 / 机器 | `""` | 工作区宿主上 Paseo Daemon 的本机回环 TCP 地址（如 `127.0.0.1:6767`）。留空时自动从环境变量或 Daemon 配置读取。 |
| `paseo.autoOpenWorkspace` | 用户 / 机器 | `prompt` | 控制将未匹配的 VS Code 工作区目录添加到工作区宿主上的 Paseo：`prompt` 先询问，`always` 自动添加，`never` 仅手动添加。 |

扩展按以下优先级解析 Daemon 地址，使用首个有效项：

1. `paseo.endpoint` VS Code 设置项
2. `PASEO_VSCODE_ENDPOINT` 环境变量
3. Paseo 主目录中 `config.json` 的 `daemon.listen`（`$PASEO_HOME/config.json` 或 `~/.paseo/config.json`）
4. 默认地址 `127.0.0.1:6767`

## 连接、安全与注意事项

- **仅限本机回环 TCP** — 仅支持工作区宿主上的本机回环地址（`127.0.0.1`、`localhost`、`[::1]`）；监听所有网卡的配置（`0.0.0.0`、`[::]`）会映射到回环地址。当前不支持远程主机、Relay、Unix Socket 或 Windows 命名管道。
- **断线重连** — 若 Daemon 重启或连接中断，请先在工作区宿主确认 Daemon 进程与监听端口正常，再运行 `Paseo: Reconnect`。
- **宿主侧密码管理** — Daemon 密码按地址保存在 VS Code SecretStorage 中，仅由扩展宿主在 WebSocket `hello` 握手时注入鉴权，不会暴露给 Webview 页面。
- **工作区文件校验** — Paseo 会解析符号链接，按真实路径校验文件。主动引用和确认打开的文件仅在当前窗口会话内记住。取消后不会打开文件。文件不存在或无法打开时会显示提示，聊天链接还会回退到 Paseo 预览。

## 更多信息

当前锁定的上游 Paseo 正式版基线记录在 [`.paseo-release.json`](.paseo-release.json)，每个 [GitHub Release](https://github.com/BINGWU2003/paseo-vscode/releases) 附注也会标注安装包内包含的 Paseo Web 标签与提交。

[更新日志](CHANGELOG.md) · [开发与发布指南](docs/maintenance.md) · [Web 差异说明](docs/web-diff-summary.md) · [扩展许可证](LICENSE.md) · [Paseo 许可证](https://github.com/getpaseo/paseo/blob/main/LICENSE)
