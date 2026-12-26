---
"paseo-for-vscode": minor
---

新增 `paseo.fileOpenMode` 设置项（支持 `vscode`、`auto`、`preview`，默认 `vscode`），用于控制聊天中文件链接在 VS Code 或 Paseo 内置预览中的打开方式，修改设置时就地生效且不重载视图；代码引用附件继续优先跳回 VS Code。
