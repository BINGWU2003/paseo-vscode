# paseo-for-vscode

## 0.5.2

### Patch Changes

- [#32](https://github.com/BINGWU2003/paseo-vscode/pull/32) [`c0ff316`](https://github.com/BINGWU2003/paseo-vscode/commit/c0ff316ab08c95730bb3bdc201064474fa394754) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 将内置 Paseo Web 升级到 v0.23.2。本次同步不会更新工作区主机上单独安装的 Paseo Daemon。

## 0.5.1

### Patch Changes

- [#30](https://github.com/BINGWU2003/paseo-vscode/pull/30) [`10cb9e9`](https://github.com/BINGWU2003/paseo-vscode/commit/10cb9e9522e57b0e3f6156b537ce827577203adc) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 将内置 Paseo Web 升级到 v0.23.1，修复打开缓存聊天时，待同步消息超过一页会导致“正在更新消息”提示长时间停留的问题。

## 0.5.0

### Minor Changes

- [#26](https://github.com/BINGWU2003/paseo-vscode/pull/26) [`787b4b8`](https://github.com/BINGWU2003/paseo-vscode/commit/787b4b8174f05993da0e0916a87480ddb244ef28) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 首次升级需使用工作区主机的一次性邀请配对。扩展仅通过设备密钥登录，停止使用旧密码和匿名连接。侧栏与编辑器共享配对，支持查看连接状态、复制诊断和忘记本地配对。改进了草稿引用、断线恢复及上游适配检查。

### Patch Changes

- [#26](https://github.com/BINGWU2003/paseo-vscode/pull/26) [`787b4b8`](https://github.com/BINGWU2003/paseo-vscode/commit/787b4b8174f05993da0e0916a87480ddb244ef28) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 修复打开 Paseo 侧边栏或编辑器时因 `usePathname is not defined` 导致的启动崩溃。

## 0.4.1

### Patch Changes

- [#24](https://github.com/BINGWU2003/paseo-vscode/pull/24) [`da8ebf0`](https://github.com/BINGWU2003/paseo-vscode/commit/da8ebf076a62d919135ae4f5a9b4e6b98680ae8b) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 将内置 Paseo Web 升级到 v0.23.0，适配新版工作区中的代码引用插入和聊天文件链接打开逻辑。

## 0.4.0

### Minor Changes

- [#21](https://github.com/BINGWU2003/paseo-vscode/pull/21) [`4a6d258`](https://github.com/BINGWU2003/paseo-vscode/commit/4a6d258b5237b0271c3fe471e9f119d08d6e4873) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 新增中英文连接状态页和 `Paseo: Show Diagnostics` 命令。Daemon 延迟启动时自动重试，同地址断线后就地重连。密码错误或地址配置异常时，可直接从状态页处理。

- [#21](https://github.com/BINGWU2003/paseo-vscode/pull/21) [`4a6d258`](https://github.com/BINGWU2003/paseo-vscode/commit/4a6d258b5237b0271c3fe471e9f119d08d6e4873) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 新增 `paseo.fileOpenMode` 设置项（支持 `vscode`、`auto`、`preview`，默认 `vscode`），用于控制聊天中文件链接在 VS Code 或 Paseo 内置预览中的打开方式，修改设置时就地生效且不重载视图；代码引用附件继续优先跳回 VS Code。

- [#21](https://github.com/BINGWU2003/paseo-vscode/pull/21) [`4a6d258`](https://github.com/BINGWU2003/paseo-vscode/commit/4a6d258b5237b0271c3fe471e9f119d08d6e4873) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 支持工作区子目录、嵌套 Git worktree 与已注册项目的最深路径智能匹配，启动、自动同步与首次代码引用共用同一匹配规则；存在多个同等深度的候选工作区时弹出原生选择框。
  
  输入框中的草稿代码引用附件现在会按引用 ID 在宿主侧校验原文并精确恢复选区列范围；若引用代码已修改，跳转时会给出提示并定位到原始行首。已发送消息中的附件继续按行范围跳转。

### Patch Changes

- [#21](https://github.com/BINGWU2003/paseo-vscode/pull/21) [`4a6d258`](https://github.com/BINGWU2003/paseo-vscode/commit/4a6d258b5237b0271c3fe471e9f119d08d6e4873) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 增删工作区目录时，Paseo 会就地同步项目，保留当前对话和草稿。自动添加项目失败后，下次同步可重新尝试。点击文件链接或附件时，优先跳到已显示该文件的编辑器分组。
  
  重连或切换页面后，Paseo 会忽略旧页面发来的引用、文件跳转和连接消息。手动添加项目和通过引用切换项目时，扩展会等待实际处理结果，避免页面切换导致回执丢失。

## 0.3.5

### Patch Changes

- [#19](https://github.com/BINGWU2003/paseo-vscode/pull/19) [`7747727`](https://github.com/BINGWU2003/paseo-vscode/commit/7747727d200d06ba63917b8c0d95429dc1e4992e) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 将文件与选区引用命令文案调整为 `Reference in Paseo`，避免在右键菜单中与其他扩展冲突。

## 0.3.4

### Patch Changes

- [#17](https://github.com/BINGWU2003/paseo-vscode/pull/17) [`6a4b188`](https://github.com/BINGWU2003/paseo-vscode/commit/6a4b18806aa07a4f316c1ccb8cedee3e2c631cd0) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 修复了新建对话中按 `Ctrl+L` 引用文件或选中代码后，光标没有自动移到输入框的问题。

## 0.3.3

### Patch Changes

- [#15](https://github.com/BINGWU2003/paseo-vscode/pull/15) [`281a635`](https://github.com/BINGWU2003/paseo-vscode/commit/281a6351ff16a7cf4574e0e01163207706e9263f) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 跨项目引用文件时直接加入当前对话或草稿，不再弹出项目选择框。通过 VS Code 添加的文件和任一已打开工作区内的文件可直接跳转，其他本地文件首次打开时会请求确认。文件不存在时会显示提示。

## 0.3.2

### Patch Changes

- [#13](https://github.com/BINGWU2003/paseo-vscode/pull/13) [`ea860f4`](https://github.com/BINGWU2003/paseo-vscode/commit/ea860f498c5fdf04d034986c817619b047be528c) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 修复首次发送前无法引用文件和选区的问题。Ctrl+L 和右键引用会复用对话或打开草稿，跨项目时可选择目标。没有匹配工作区时会预选文件所属项目，首次发送前不会创建工作区。

## 0.3.1

### Patch Changes

- [#11](https://github.com/BINGWU2003/paseo-vscode/pull/11) [`51c150e`](https://github.com/BINGWU2003/paseo-vscode/commit/51c150ead79c7b8c5db0c034176c324db476a3f7) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 将本地文件编辑器中引用文件或选区的默认快捷键从 `Ctrl+Alt+M` 改为 `Ctrl+L`。快捷键、编辑器右键菜单和命令面板现在都遵循同一规则，选中代码时附加选中行，未选中时附加整个文件。

## 0.3.0

### Minor Changes

- [#8](https://github.com/BINGWU2003/paseo-vscode/pull/8) [`ebc292c`](https://github.com/BINGWU2003/paseo-vscode/commit/ebc292c3c5769a70e2ddc7e27b9795e76d29ffcb) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 可通过侧边栏顶部的文件夹加号按钮或 `Paseo: Add Project` 命令添加项目。对于尚未添加到 Paseo 的工作区目录，默认先询问，也可将 `paseo.autoOpenWorkspace` 设为 `always` 自动添加或 `never` 仅手动添加。

## 0.2.0

### Minor Changes

- [#6](https://github.com/BINGWU2003/paseo-vscode/pull/6) [`99655f3`](https://github.com/BINGWU2003/paseo-vscode/commit/99655f35f87c651eb7f61cf0eb75f6a0032297cc) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 在本地文件编辑器中按 `Ctrl+Alt+M`，或使用编辑器和资源管理器的右键菜单，将文件或选中的代码行附加到已打开的 Paseo 对话。点击附件可跳回 VS Code 中对应的文件和行范围。
