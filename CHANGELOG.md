# paseo-for-vscode

## 0.3.1

### Patch Changes

- [#11](https://github.com/BINGWU2003/paseo-vscode/pull/11) [`51c150e`](https://github.com/BINGWU2003/paseo-vscode/commit/51c150ead79c7b8c5db0c034176c324db476a3f7) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 将本地文件编辑器中引用文件或选区的默认快捷键从 `Ctrl+Alt+M` 改为 `Ctrl+L`。快捷键、编辑器右键菜单和命令面板现在都遵循同一规则，选中代码时附加选中行，未选中时附加整个文件。

## 0.3.0

### Minor Changes

- [#8](https://github.com/BINGWU2003/paseo-vscode/pull/8) [`ebc292c`](https://github.com/BINGWU2003/paseo-vscode/commit/ebc292c3c5769a70e2ddc7e27b9795e76d29ffcb) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 可通过侧边栏顶部的文件夹加号按钮或 `Paseo: Add Project` 命令添加项目。对于尚未添加到 Paseo 的工作区目录，默认先询问，也可将 `paseo.autoOpenWorkspace` 设为 `always` 自动添加或 `never` 仅手动添加。

## 0.2.0

### Minor Changes

- [#6](https://github.com/BINGWU2003/paseo-vscode/pull/6) [`99655f3`](https://github.com/BINGWU2003/paseo-vscode/commit/99655f35f87c651eb7f61cf0eb75f6a0032297cc) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 在本地文件编辑器中按 `Ctrl+Alt+M`，或使用编辑器和资源管理器的右键菜单，将文件或选中的代码行附加到已打开的 Paseo 对话。点击附件可跳回 VS Code 中对应的文件和行范围。
