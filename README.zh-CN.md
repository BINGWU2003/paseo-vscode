# Paseo for VS Code

[English](README.md) · **简体中文**

这是一个非官方社区扩展，可在 VS Code 侧边栏或编辑器面板中使用官方 [Paseo](https://github.com/getpaseo/paseo) Web 客户端。需要 VS Code 1.97 或更高版本、受信任的工作区和独立运行的 Paseo Daemon。

## 快速开始

在 VS Code 扩展面板中搜索 `BINGWU2003.paseo-for-vscode` 并安装。使用 WSL 或 Remote SSH 时，扩展和 Daemon 都应安装在工作区所在的环境。

如果工作区主机上还没有运行 Daemon，可以通过命令行安装并启动。

```sh
npm install -g @getpaseo/cli
paseo daemon start
```

点击活动栏的 Paseo 图标，或运行 `Paseo: Open in Editor`。如果 Daemon 配置了密码，运行 `Paseo: Set Daemon Password`。密码按地址保存在 VS Code 的凭据存储中，可通过 `Paseo: Forget Daemon Password` 清除。

## 添加项目

点击 Paseo 侧边栏顶部的文件夹加号按钮，或运行 `Paseo: Add Project`，选择工作区主机上的目录，无需切换 VS Code 当前打开的文件夹。若已有匹配的工作区，Paseo 会直接打开它。添加新项目后，Paseo 会在新建工作区页面中选中该项目。

连接后，Paseo 会逐一检查 VS Code 工作区目录是否匹配已注册的项目、工作区或 worktree。对于未匹配的目录，`paseo.autoOpenWorkspace` 默认为 `prompt`（询问后添加），也可设为 `always`（自动添加）或 `never`（仅手动添加）。添加项目不会启动 Agent。

## 连接与工作区

扩展依次读取 `paseo.endpoint`、`PASEO_VSCODE_ENDPOINT`、Paseo 主目录中 `config.json` 的 `daemon.listen`，默认使用 `127.0.0.1:6767`。支持本机 TCP 回环地址。监听所有网卡的配置会映射到回环地址。当前版本不代理其他主机、Relay、Unix Socket 或 Windows 命名管道。

工作区路径与已有 Paseo 工作区或 worktree 完全一致时优先打开它。多根工作区按 VS Code 目录顺序匹配。没有匹配项时沿用 Paseo 的启动流程。在本地文件编辑器中按 `Ctrl+Alt+M`，或在编辑器/资源管理器右键选择 **Paseo: Reference File or Selection**，即可将当前文件或选中的代码行快速附加到 Paseo 对话输入框；点击附件胶囊可跳回 VS Code 对应文件及行范围。聊天中的默认文件链接优先在 VS Code 中打开，工作区外的路径和读取失败的文件回退到 Paseo 预览。

GitHub、文档等 HTTP 和 HTTPS 外链由 VS Code 交给浏览器打开。若连接中断，请在工作区主机上检查 Daemon 和端口，再运行 `Paseo: Reconnect`。

## 构建

使用 Node.js 24、npm 11、pnpm 10.27、Git 和 tar。

```sh
git submodule update --init --depth 1
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm ext:package
```

按 F5 启动扩展开发宿主。修改宿主代码时可运行 `pnpm dev`。修改 Web 适配后重新执行 `pnpm build:web`，再运行 `Paseo: Reconnect`。首次构建需要安装上游依赖并编译 Expo Web，后续构建按锁定提交和适配层内容复用产物。

集成测试需要图形桌面、PATH 中的 `paseo` 和指向 VS Code 可执行文件的 `VSCODE_TEST_EXE`。完成构建后运行 `pnpm test:integration`。测试在临时目录创建独立的 Daemon 和 VS Code 配置，关闭 Relay，不发送 Agent 消息。

维护者可参阅[发布指南](docs/publishing.md)，将同一份 VSIX 发布到 [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases)、Visual Studio Marketplace 和 Eclipse Open VSX。

## 跟进官方版本

```sh
pnpm upstream:check
pnpm upstream:update
# 或指定正式版
pnpm upstream:update --tag v0.22.4
pnpm build
pnpm test
```

提交升级时同时包含 `upstream/paseo` 子模块指针和 `.paseo-release.json`。每日 CI 在临时环境尝试构建最新正式版，不会自动修改分支。

- `scripts/build-web.mjs` 用 Git 导出锁定提交到 `.cache/<commit>`，使用上游 npm 锁文件。上游子模块内不安装依赖、不写入源码。
- `scripts/adapt.mjs` 在构建副本中加入启动、工作区匹配、文件打开和网页链接处理入口。替换目标缺失或不唯一时构建失败。
- `webview/runtime/websocket-factory.vscode.ts` 通过 Metro 的 `PASEO_WEB_PLATFORM=vscode` 加载。官方客户端负责业务协议和会话更新，扩展宿主负责 WebSocket 和 SecretStorage。
- `src` 实现 VS Code 视图、命令、工作区文件校验和连接管理。编译产物与生成的源码不纳入版本控制。

## 许可

扩展模板及本仓库扩展代码采用 MIT 许可。随 VSIX 分发的 [Paseo](https://github.com/getpaseo/paseo) 客户端按上游 Apache-2.0 许可和适用的第三方许可提供，修改范围见上方构建说明。
