import type { Webview } from 'vscode'
import type { Events } from './events'
import type { EditorAccess } from './navigation'
import type { ReferenceItem } from './reference'
import type { ViewEntry } from './view'
import { Uri, window, workspace } from 'vscode'
import { t } from '../shared/i18n'
import { insertReferences } from './insert'
import { buildFileUriReferences } from './reference'
import { resolveInsertTarget } from './target'

export function referenceCommand(
  views: Map<Webview, ViewEntry>,
  active: () => Webview | undefined,
  open: () => PromiseLike<unknown>,
  sidebar: () => Webview | undefined,
  events: Events,
  editorAccess: EditorAccess,
  pendingReferences: Set<ReferenceItem[]>,
  folderOf: (file: string) => string | undefined,
) {
  return async (arg?: unknown, selectedUris?: unknown[]) => {
    let items: ReferenceItem[]
    try {
      const activeEditor = window.activeTextEditor
      const isActiveEditorContext
        = !Array.isArray(selectedUris) && arg instanceof Uri && activeEditor?.document.uri.toString() === arg.toString()
      const uris
        = Array.isArray(selectedUris) && selectedUris.length > 0
          ? selectedUris.filter((item): item is Uri => item instanceof Uri && item.scheme === 'file')
          : arg instanceof Uri && arg.scheme === 'file' && !isActiveEditorContext
            ? [arg]
            : []
      if (uris.length > 0) {
        items = buildFileUriReferences(uris, uri => workspace.getWorkspaceFolder(uri as Uri)?.uri.fsPath)
      }
      else {
        if (!activeEditor || activeEditor.document.uri.scheme !== 'file') {
          void window.showInformationMessage(t('Select a local file first.', '请先选择本地文件。'))
          return
        }
        const root = workspace.getWorkspaceFolder(activeEditor.document.uri)?.uri.fsPath
        items = editorAccess.selections.capture(activeEditor, root)
      }
    }
    catch (error) {
      void window.showInformationMessage(
        error instanceof Error ? error.message : t('Select a local file first.', '请先选择本地文件。'),
      )
      return
    }
    pendingReferences.add(items)
    try {
      const initial = active()
      const snapshot = initial && views.get(initial)
      const pinned = snapshot?.visible() ? snapshot.composer?.targetId : undefined
      const target = await resolveInsertTarget(views, initial, open, sidebar, events)
      const entry = target && views.get(target)
      const result
        = entry
          && (active() === initial || active() === target)
          && (!pinned || entry.composer?.targetId === pinned)
          && (await insertReferences(entry, items, folderOf))
      if (result === 'inserted') {
        await editorAccess.remember(items.map(item => item.fsPath))
      }
      else if (!result || result === 'unavailable') {
        void window.showInformationMessage(
          t(
            'No matching Paseo chat is ready. Check the project and try again.',
            'Paseo 对话尚未就绪，请检查项目后重试。',
          ),
        )
      }
      else if (result === 'failed') {
        void window.showWarningMessage(
          t(
            'Could not add the reference. Reopen the Paseo chat and try again.',
            '无法添加引用，请重新打开 Paseo 对话后重试。',
          ),
        )
      }
    }
    finally {
      pendingReferences.delete(items)
    }
  }
}
