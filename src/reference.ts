import type { Selection, TextDocument, TextEditor } from 'vscode'
import type { OpenFile, ReferenceItem } from '../shared/protocol'
import { createHash, randomUUID } from 'node:crypto'
import { isAbsolute, relative, sep } from 'node:path'
import { t } from '../shared/i18n'

export type { ReferenceItem } from '../shared/protocol'

function digest(text: string) {
  return createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex')
}

export function createSelectionHistory() {
  const snapshots = new Map<string, { item: ReferenceItem, selection: Selection, hash: string }>()
  return {
    capture(editor: TextEditor, root?: string) {
      const items = buildEditorReferences(editor, root)
      if (editor.selection.isEmpty)
        return items
      const referenceId = randomUUID()
      const selection = editor.selection
      snapshots.set(referenceId, { item: items[0], selection, hash: digest(editor.document.getText(selection)) })
      if (snapshots.size > 256)
        snapshots.delete(snapshots.keys().next().value!)
      return [{ ...items[0], referenceId }]
    },
    restore(request: OpenFile, document: TextDocument) {
      const snapshot = request.referenceId && snapshots.get(request.referenceId)
      if (!snapshot)
        return
      const { item, selection, hash } = snapshot
      if (relative(item.fsPath, document.uri.fsPath) || request.line !== item.startLine || request.endLine !== item.endLine)
        return
      // VS Code clamps out-of-bounds ranges when a document shrinks.
      const range = document.validateRange(selection)
      const unchanged = range.start.line === selection.start.line
        && range.start.character === selection.start.character
        && range.end.line === selection.end.line
        && range.end.character === selection.end.character
      return unchanged && digest(document.getText(range)) === hash ? selection : null
    },
  }
}

export interface EditorPositionLike {
  readonly line: number
  readonly character: number
}

export interface EditorSelectionLike {
  readonly start: EditorPositionLike
  readonly end: EditorPositionLike
  readonly isEmpty: boolean
}

export interface TextEditorLike<S extends EditorSelectionLike = EditorSelectionLike> {
  readonly document: {
    readonly uri: { readonly scheme: string, readonly fsPath: string }
  }
  readonly selection: S
}

function toRelativePath(fsPath: string, workspaceRoot?: string) {
  const normalized = fsPath.replaceAll('\\', '/')
  if (!workspaceRoot)
    return normalized
  const rel = relative(workspaceRoot, fsPath)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || rel.startsWith('../') || isAbsolute(rel) || /^[a-z]:[\\/]/i.test(rel))
    return normalized
  return rel.replaceAll('\\', '/')
}

export function buildFileUriReferences(
  uris: ReadonlyArray<{ readonly scheme: string, readonly fsPath: string }>,
  resolveWorkspaceRoot: (uri: { readonly scheme: string, readonly fsPath: string }) => string | undefined,
): ReferenceItem[] {
  const items: ReferenceItem[] = []
  for (const uri of uris) {
    if (uri.scheme !== 'file')
      continue
    items.push({
      fsPath: uri.fsPath,
      relativePath: toRelativePath(uri.fsPath, resolveWorkspaceRoot(uri)),
    })
  }
  if (items.length === 0)
    throw new Error(t('Select a local file first.', '请先选择本地文件。'))
  return items
}

export function buildEditorReferences<S extends EditorSelectionLike>(
  editor: TextEditorLike<S>,
  workspaceRoot?: string,
): ReferenceItem[] {
  const { document, selection } = editor
  if (document.uri.scheme !== 'file')
    throw new Error(t('Select a local file first.', '请先选择本地文件。'))
  const fsPath = document.uri.fsPath
  const relativePath = toRelativePath(fsPath, workspaceRoot)
  if (selection.isEmpty)
    return [{ fsPath, relativePath }]
  const startLine = selection.start.line + 1
  const endLine = selection.end.character === 0 && selection.end.line > selection.start.line
    ? selection.end.line
    : selection.end.line + 1
  return [{ fsPath, relativePath, startLine, endLine }]
}
