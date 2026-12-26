# Paseo Web 与 VS Code 适配

[返回中文首页](../README.zh-CN.md) · [开发与发布指南](maintenance.md) · [版本记录](../.paseo-release.json)

当前上游正式版基线以 [.paseo-release.json](../.paseo-release.json) 为准（记录发布标签与完整提交哈希）。本仓库仅跟踪 `upstream/paseo` 子模块指针、独立适配模块 `webview/`、扩展宿主 `src/` 与构建脚本，不将生成的上游 Web 副本和构建产物纳入版本控制。

## 构建与适配流水线

1. **锁定校验与源码导出**（[scripts/upstream.mjs](../scripts/upstream.mjs)、[scripts/build-web.mjs](../scripts/build-web.mjs)）— 核对 `.paseo-release.json` 格式、`upstream/paseo` 当前 `HEAD` 提交与上游 `package.json` 版本号；使用 `git archive`（`core.autocrlf=false`）将锁定提交导出并解压到 `.cache/<commit>`，全程不向子模块写入任何文件或安装依赖。
2. **集成点检查与源码打补丁**（[scripts/adapt.mjs](../scripts/adapt.mjs)）— 先校验 6 个上游集成点标记存在，将 `webview/` 递归复制到 `.cache/<commit>/packages/app/src/`，随后对 11 个上游文件按精确锚点调用 `replaceOnce` 应用补丁并在文件顶部添加 `// Modified for Paseo for VS Code.`。任意标记缺失或替换锚点缺失/不唯一时构建立即失败。
3. **上游依赖与 Expo Web 导出**（[scripts/build-web.mjs](../scripts/build-web.mjs)）— 在 `.cache/<commit>` 内通过 `.vscode-deps` 缓存戳跳过重复安装；首次安装仅拉取 Web 所需的 8 个上游工作区（`app`、`client`、`protocol`、`relay`、`plugin`、`highlight`、`expo-two-way-audio`、`react-native-enriched-markdown`），使用 `npm ci --ignore-scripts` 跳过 Electron 二进制与 ONNX Runtime 下载，显式运行 `npm run postinstall` 与 `npm run build:app-deps`，最后在 `PASEO_WEB_PLATFORM=vscode` 环境下执行 `expo export --platform web --max-workers 4`。
4. **产物归档、缓存戳与构建元数据**（[scripts/build-web.mjs](../scripts/build-web.mjs)）— 将 `packages/app/dist` 复制到 `dist/web`，附带复制 `dist/LICENSE.paseo`（上游 Apache-2.0）与 `dist/LICENSE.ws`（`ws` MIT），并将锁定提交、`scripts/adapt.mjs`、`scripts/build-web.mjs` 与 `webview/**` 的 SHA-256 写入 `dist/paseo-build` 供后续构建复用。每次运行都会重写 `dist/web/upstream.json`（记录 `tag`、`commit`、`repository`、`channel`、`extensionVersion`），供发版流程校验。

## 上游补丁清单

以下均为 [scripts/adapt.mjs](../scripts/adapt.mjs) 在 `.cache/<commit>/packages/app/` 中打补丁的文件：

| 功能分组 | 上游文件（`packages/app/` 下） | 适配要点 |
| --- | --- | --- |
| 启动引导与资源重写 | `index.ts` | 在 `@expo/metro-runtime` 后立即引入 `./src/vscode/bootstrap`，初始化宿主连接提示、重写 Metro 分包加载路径并阻止链接被重复打开 |
| 外部网页链接 | `src/utils/open-external-url.ts` | 将 `window.open(...)` 替换为 `openExternal(url)`，经由扩展宿主安全打开浏览器 |
| 草稿选区引用标识 | `src/attachments/types.ts`、`src/attachments/workspace-file.ts` | 为 `line_range` 草稿附件扩展可选的 `referenceId`（仅保留在草稿，上游序列化发送时仅输出路径与行号）；重复附加同一行范围时更新为最新的 `referenceId` |
| 新建对话引用插入 | `src/screens/new-workspace-screen.tsx` | 首次发送前，页面激活且聊天草稿加载完成后，按所选工作目录解析引用，追加到 `chatDraft` 并聚焦输入框。终端模式和提交期间暂停接收引用 |
| 工作区引用插入与文件打开 | `src/screens/workspace/workspace-screen.tsx` | 页面和工作区均激活、布局加载完成后注册 `registerComposerInsert`。引用时优先复用对话或草稿，缺少目标时调用 `openWorkspaceDraftTab`，向草稿附加 `workspace_file` 并显示对应标签；包装 `openPreferredWorkspaceTarget`，先尝试通过 `openEditor` 在 VS Code 中打开，失败时回退 Paseo 内置文件预览 |
| 输入框附件胶囊 | `src/composer/attachments/compact-tray.tsx`、`src/composer/actions.ts` | 为带行范围的 `workspace_file` 附件显示 `L<start>-<end>`（或 `L<line>`）标签并启用点击动作；点击 `workspace_file` 附件时携带 `referenceId` 调用 `openWorkspaceFile` 跳回 VS Code |
| 已发送消息附件 | `src/components/message-attachments.tsx` | 解析已发送文件附件副标题中的行范围（`path · start-end`），展示行号标签并支持点击跳回 VS Code 对应文件与行范围 |
| 项目同步与手动添加 | `src/app/_layout.tsx` | 挂载 `<VSCodeProjects />`，在首个在线宿主服务完成工作区 hydration 且离开启动页 `/` 后调用 `listenForProjects`，按最深目录匹配响应 `Add Project`、引用切换与 `autoOpenWorkspace` |
| 启动工作区匹配 | `src/app/index.tsx` | 存在 VS Code 工作区目录时等待工作区 hydration 完成，按 `startupDestination` 优先重定向到最深层匹配的 Paseo 工作区、worktree 或已注册项目（多个同等深度候选时弹出原生选择框） |

## 连接、链接与引用行为规则

- **WebSocket 代理与密码鉴权**（[webview/runtime/websocket-factory.vscode.ts](../webview/runtime/websocket-factory.vscode.ts)、[src/daemon.ts](../src/daemon.ts)、[src/html.ts](../src/html.ts)）：Webview 的 CSP 将 `connect-src` 限制为 `<cspSource> blob: data:`，禁止页面直接发起网络请求。`HostSocket` 通过 `postMessage` 经扩展宿主 `createBridge` 转发到 `ws://<endpoint>/ws`（仅允许配置端点及规范化后的 `ws://localhost:<port>/ws`，每视图最多 8 条并发连接，握手超时 6 秒）。宿主拦截每条连接的首个文本帧，校验 `{ type: "hello", protocolVersion: 1 }` 后注入 `auth: { kind: "password", password }`，密码始终留在扩展宿主与 VS Code SecretStorage 中。
- **工作区文件打开与安全校验**（[webview/vscode/editor.ts](../webview/vscode/editor.ts)、[src/editor.ts](../src/editor.ts)、[src/navigation.ts](../src/navigation.ts)）：聊天文件链接（`source: 'chat'`）与输入框/已发送附件（`source: 'attachment'`）均通过 `openFile` 协议打开，但聊天链接受 `paseo.fileOpenMode`（`vscode` / `auto` / `preview`，默认 `vscode`）控制，修改设置时经 `settingsChanged` 就地同步且不重载 Webview：`preview` 直接走 Paseo 内置预览；`auto` 仅在真实路径位于工作区目录内时用 VS Code 打开，工作区外文件不弹窗、直接回退内置预览；`vscode` 保持现有行为，且代码引用附件始终优先跳回 VS Code。宿主回复 `editorPending` 后停止 5 秒超时计时。宿主用项目目录解析相对路径，在 Windows 上会先拒绝未授权且不在工作区内的 UNC 网络路径（`\\`）以防触发网络请求，再通过 `realpath` 校验普通文件的真实路径。任一已打开工作区目录内的文件和通过 VS Code 成功插入的引用可以直接打开；其他本地文件逐个请求确认（同文件并发请求去重，确认后再次复核 `realpath` 以防符号链接在等待期间变更），授权仅在本次窗口会话有效。取消时不打开预览，打开失败时提示用户，聊天链接回退到 Paseo 预览。优先复用已显示目标文件的编辑器分组。文件不可见时，从编辑器标签页打开使用 `ViewColumn.Beside`，从侧边栏打开使用 `ViewColumn.Active`，支持选中目标行范围。
- **外部网页链接**（[webview/vscode/bootstrap.ts](../webview/vscode/bootstrap.ts)、[src/external.ts](../src/external.ts)）：上游 `src/utils/open-external-url.ts` 经补丁改为调用 `bootstrap.ts` 导出的 `openExternal`，将链接发给宿主；`bootstrap.ts` 同时在冒泡阶段监听 `document` 的 `click` 事件，对已 `defaultPrevented` 的 `a[href]` 点击调用 `stopPropagation()` 以避免冒泡到 `window` 触发 VS Code 重复打开。宿主仅放行 `http:` 与 `https:` 协议且通过 `URL.canParse` 的 URL，交由 `vscode.env.openExternal` 打开。
- **代码与文件树引用**（[src/reference.ts](../src/reference.ts)、[src/target.ts](../src/target.ts)、[src/insert.ts](../src/insert.ts)、[webview/vscode/insert.ts](../webview/vscode/insert.ts)）：仅接受 `file:` 协议本地文件。`Ctrl+L`、编辑器右键菜单和命令面板共用同一命令。选中代码时引用选中行，并在宿主内存中记录最近 256 条选区的精确范围与 SHA-256 内容摘要，仅向草稿传递不透明的 `referenceId`；无选区时引用整个文件。多行选区若末尾光标位于第 0 列（`end.character === 0`）会自动排除尾随空行。点击草稿附件跳回 VS Code 时，若范围未越界且文本摘要一致则精确恢复原选区（含列号）；若内容已变化则提示告警并将光标定位到原始行首，不再误选过期代码；历史被淘汰、重载或已发送消息的附件继续按行范围跳转。宿主优先发送到当前可见且就绪的 Paseo 视图（未打开时自动聚焦侧边栏并最多等待 10 秒，且通过 `pendingReferences` 避免与启动期项目同步冲突或被跳走）。[src/insert.ts](../src/insert.ts) 将所有选中文件直接加入当前对话或草稿，外部文件使用绝对路径。没有当前项目时，按首个文件所属的工作区文件夹或所在目录匹配最深层已有工作区、worktree 或项目，并等待匹配实际根目录的新输入框就绪。Webview 通过 `targetId` 拒绝已失效的请求。新项目使用独立草稿，首次发送前仅注册项目。

## 消息协议与页面生命周期

### 连接恢复

- [connection.ts](../src/connection.ts) 在工作区宿主检查回环地址上的 `/api/health`，超时 3 秒，不携带凭据，也不跟随重定向。首次离线时按 2、4、8、16、30 秒退避，重试时重新解析地址。地址配置错误和加载失败可从独立的[连接页](../src/connectPage.ts)进入设置或重试。
- [view.ts](../src/view.ts) 在 Web 应用中保留连接状态面板。首次收到 `session.status.server_info` 后隐藏面板。所有已连接的套接字关闭后等待 1.2 秒再提示重连，以免发现连接切换到会话连接时闪烁。同地址由上游自动重连，手动重试通过 `retryConnection` 触发上游 `ensureConnectedAll`。地址变化会重建对应视图。
- `hello.rejected` 区分密码缺失、密码错误和协议不兼容。密码由 VS Code 原生输入框接收。连接页只能发送预定义操作，沿用页面通道校验。[诊断命令](../src/diagnostics.ts) 读取安装包中的上游版本和内存中的视图状态，不读取凭据。

### 双向消息

宿主和 Webview 共用 [protocol.ts](../webview/vscode/protocol.ts) 中的消息类型和运行时校验。共享模块放在 `webview/vscode/`，构建 Web 时随适配代码复制到 Expo 工程，宿主打包时直接导入同一份源码。它们不依赖 DOM、Node.js 或 VS Code API。

- 每次渲染页面，宿主都会生成新 `channel`。两端的发送入口自动附加通道，接收时先校验通道、消息类型和字段。旧页面的消息、未知类型、无效行号以及包含无效项的引用请求会被忽略。
- 双向请求共用 [requests.ts](../webview/vscode/requests.ts)。每个页面和响应类型分别维护待处理请求，按请求 ID 匹配并清理计时器。项目添加还会核对服务 ID 与目录。页面重载或关闭时取消未完成请求，项目服务离线时取消该服务的添加请求。
- WebSocket 数据帧按通道和连接 ID 独立转发，无需逐帧等待回执。Daemon 密码仍由宿主在握手时注入。

| 请求 | 回执 | 等待规则 |
| --- | --- | --- |
| `insertReference` | `insertResult` | 最多 5 秒，输入框还会核对 `targetId` |
| `addProject` | `addProjectResult` | 最多 30 秒。手动、自动和引用触发的添加都在切换页面前回复注册结果。跳转失败通过 `projectNavigationError` 单独上报 |
| `openFile` | `editorPending`、`editorResult` | 5 秒内未收到宿主响应时回退。收到待确认通知后停止计时，用户取消或页面关闭时不触发预览 |
| `pickWorkspace` | `workspacePicked` | 最多 5 分钟，宿主按选项列表去重并发弹窗；携带 `requestId` 时暂停对应 `addProject` 超时计时 |

## 独立适配模块与测试覆盖

### Web 适配模块（`webview/`）

- [runtime/websocket-factory.vscode.ts](../webview/runtime/websocket-factory.vscode.ts)：通过 `PASEO_WEB_PLATFORM=vscode` 供 Metro 加载的自定义 WebSocket 工厂，将连接与收发代理到宿主桥接。
- [vscode/bootstrap.ts](../webview/vscode/bootstrap.ts)：读取 `meta[name=paseo-host]` 初始化配置（含初始 `fileOpenMode`）并监听 `settingsChanged` 就地更新、注入 `__PASEO_INITIAL_DAEMON_CONNECTION__`、规范化 Expo Router 初始路由、重写 Metro `__loadBundleAsync` `/_expo/` 路径、导出 `openExternal` 并在冒泡阶段阻止已拦截的 `a[href]` 点击继续冒泡。
- [vscode/editor.ts](../webview/vscode/editor.ts)：区分聊天文件链接（`openEditor`，遵循 `fileOpenMode`）与代码引用附件（`openWorkspaceFile`，始终跳回 VS Code），并提供行号范围格式化（`formatLineRange`）与已发送附件副标题解析（`parseWorkspaceFileSubtitle`）。
- [vscode/insert.ts](../webview/vscode/insert.ts)：管理工作区与新建页的插入处理器注册、`composerReady` 状态和目标目录上报、相对路径解析与附件写入。
- [vscode/match.ts](../webview/vscode/match.ts)：按 VS Code 工作区目录顺序与目录边界匹配最深层的 Paseo 工作区、Git worktree 或项目根目录（Windows 下大小写不敏感并统一斜杠）。
- [vscode/projects.ts](../webview/vscode/projects.ts)：提供启动目标匹配（`startupDestination`）与宿主 `addProject` / `checkProjects` 监听，共用最深目录匹配、同路径优先工作区与多候选选择框（`pickWorkspace`），更新目录列表并上报未匹配目录。自动添加失败、断线或超时后，下次同步可重试。

### 扩展宿主模块（`src/`）

- **扩展入口**：[index.ts](../src/index.ts) 注册命令，管理密码、活跃视图和待插入的引用。修改 `paseo.endpoint` 时重载视图；增删工作区目录或修改 `paseo.autoOpenWorkspace` 时就地重新检查项目；修改 `paseo.fileOpenMode` 时通过 `settingsChanged` 就地推送配置。
- **视图与消息分发**：[view.ts](../src/view.ts) 管理页面生命周期、视图可见性、通道与桥接资源。[router.ts](../src/router.ts) 校验并分发消息，协调项目同步、引用插入和文件跳转。[html.ts](../src/html.ts) 重写静态资源 URI 并注入配置及 CSP。[target.ts](../src/target.ts) 负责选择就绪的目标视图。
- **连接与鉴权**：[daemon.ts](../src/daemon.ts)（地址发现优先级、仅回环 TCP 校验、WebSocket 桥接与 `hello` 密码注入）。
- **工作区、引用与外链**：[projects.ts](../src/projects.ts)（工作区宿主目录校验、`autoOpenWorkspace` 决策去重与同步）、[insert.ts](../src/insert.ts)（将引用插入当前对话草稿，或在无当前项目时按首个文件匹配并等待目标根目录对应的输入框就绪）、[editor.ts](../src/editor.ts)（UNC 路径拦截、路径穿越与符号链接校验及选区历史绑定）、[navigation.ts](../src/navigation.ts)（复用已有编辑器分组、精确选区恢复、内容变化提示与行范围定位）、[reference.ts](../src/reference.ts)（编辑器选区、资源管理器文件解析与最近 256 条选区摘要缓存）、[external.ts](../src/external.ts)（`http:`/`https:` 外链白名单校验）。

### 单元测试覆盖（`test/`）

- **宿主与协议**：[extension.test.ts](../test/extension.test.ts)、[index.test.ts](../test/index.test.ts)、[projects.test.ts](../test/projects.test.ts)、[insert.test.ts](../test/insert.test.ts)、[reference.test.ts](../test/reference.test.ts)、[external.test.ts](../test/external.test.ts)。
- **Web 适配与发布脚本**：[webview.test.ts](../test/webview.test.ts)、[changelog.test.ts](../test/changelog.test.ts)。
- **端到端冒烟测试**：[scripts/smoke.mjs](../scripts/smoke.mjs)（通过 `pnpm test:integration` 运行）。

## 升级必查不变量

- **6 个上游集成点标记**：[scripts/adapt.mjs](../scripts/adapt.mjs) 在打补丁前强校验以下标记存在——`metro.config.cjs`（`process.env.PASEO_WEB_PLATFORM`）、`src/runtime/websocket-factory.web.ts`（`createAppWebSocketFactory`）、`src/runtime/host-runtime.ts`（`__PASEO_INITIAL_DAEMON_CONNECTION__`）、`src/attachments/workspace-file.ts`（`createWorkspaceFileAttachment`）、`src/composer/focused-chat-target.ts`（`resolveFocusedChatTarget`）和 `src/stores/draft-store/index.ts`（`attachWorkspaceFile`）。升级上游时若接口重命名或重构，需同步调整补丁与 `webview/`。
- **Metro 平台后缀与分包加载**：`PASEO_WEB_PLATFORM=vscode` 依赖 Metro 按平台后缀解析 `websocket-factory.vscode.ts`；Webview 中按需分包依赖 `bootstrap.ts` 对 `__loadBundleAsync` 的 `/_expo/` 路径重写（端到端测试会监控 `AsyncRequireError` 与 CSP 报错）。
- **Daemon 协议 v1 握手注入**：`src/daemon.ts` 的 `authenticateHello` 假设首条文本消息包含 `{ type: "hello", protocolVersion: 1 }` 并支持 `auth: { kind: "password", password }`；若上游升级协议版本或鉴权字段，必须同步更新宿主桥接。
- **附件结构与副标题行号格式**：`compact-tray.tsx`、`actions.ts` 与 `message-attachments.tsx` 依赖 `workspace_file` 附件的 `selection.kind === "line_range"` 结构及已发送附件 `path · start-end` 副标题格式，变动时需同步调整 `webview/vscode/editor.ts`。
- **工作区路由与多根行为**：`index.tsx`、`_layout.tsx` 及 `scripts/smoke.mjs` 依赖 `/h/<serverId>/workspace/...` 与新建工作区查询参数 `dir`，且添加未匹配目录时不得顶替已打开的工作区。
