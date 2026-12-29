import type { ViewColumn } from 'vscode'
import type { FileOpenMode, OpenFile } from '../shared/protocol'
import type { createEditorAccess } from './editor'
import { env, Range, Selection, Uri, window } from 'vscode'
import { t } from '../shared/i18n'

export type EditorAccess = ReturnType<typeof createEditorAccess>

export async function openFile(
  request: OpenFile,
  access: EditorAccess,
  folders: string[],
  column: ViewColumn,
  current: () => boolean,
  fileOpenMode: FileOpenMode = 'vscode',
) {
  const fromChat = request.source === 'chat'
  if (fromChat && fileOpenMode === 'preview')
    return { opened: false, cancelled: false }
  const workspaceOnly = fromChat && fileOpenMode === 'auto'
  const { root, path, line, endLine } = request
  try {
    const file = await access.resolveEditorFile(folders, root, path, { workspaceOnly })
    if (!current())
      return { opened: false, cancelled: true }
    if (!file)
      return { opened: false, cancelled: !workspaceOnly }

    const uri = Uri.file(file)
    const existing = window.visibleTextEditors.find(editor => editor.document.uri.toString() === uri.toString())
    const editor = await window.showTextDocument(uri, { viewColumn: existing?.viewColumn ?? column })
    if (line !== undefined && current()) {
      const exact = access.selections.restore(request, editor.document)
      if (exact) {
        editor.selection = exact
        editor.revealRange(exact)
        return { opened: true, cancelled: false }
      }
      if (exact === null) {
        void window.showWarningMessage(env.language.startsWith('zh')
          ? 'Paseo 引用的代码已变化，仅定位到原始行号。'
          : 'Paseo: The referenced code has changed. Jumped to the original line.')
      }
      const range = editor.document.lineAt(Math.min(editor.document.lineCount, line) - 1).range
      const end = endLine === undefined || exact === null
        ? range.start
        : editor.document.lineAt(Math.min(editor.document.lineCount, endLine) - 1).range.end
      editor.selection = new Selection(range.start, end)
      editor.revealRange(endLine === undefined ? range : new Range(range.start, end))
    }
    return { opened: true, cancelled: false }
  }
  catch (error) {
    if (current()) {
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
      void window.showWarningMessage(`Paseo: ${missing ? t('File not found', '文件不存在') : t('Could not open file', '无法打开文件')}: ${path}`)
    }
    return { opened: false, cancelled: false }
  }
}
