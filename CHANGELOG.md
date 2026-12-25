# paseo-for-vscode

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
