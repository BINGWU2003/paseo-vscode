import { isAbsolute, relative, sep } from 'node:path'

export interface InsertReferenceOptions {
  omitCursorLine?: boolean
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
    readonly lineAt?: (line: number) => { readonly text: string }
  }
  readonly selection: S
}

export interface ReferenceItem {
  readonly fsPath: string
  readonly relativePath: string
  readonly startLine?: number
  readonly endLine?: number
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
    throw new Error('Select a local file first.')
  return items
}

export function buildEditorReferences<S extends EditorSelectionLike>(
  editor: TextEditorLike<S>,
  workspaceRoot?: string,
  options?: InsertReferenceOptions,
): ReferenceItem[] {
  const { document, selection } = editor
  if (document.uri.scheme !== 'file')
    throw new Error('Select a local file first.')
  const fsPath = document.uri.fsPath
  const relativePath = toRelativePath(fsPath, workspaceRoot)
  if (selection.isEmpty) {
    if (options?.omitCursorLine === true)
      return [{ fsPath, relativePath }]
    const line = selection.start.line + 1
    const text = document.lineAt?.(selection.start.line)?.text ?? ''
    if (!text.trim())
      return [{ fsPath, relativePath }]
    return [{ fsPath, relativePath, startLine: line, endLine: line }]
  }
  const startLine = selection.start.line + 1
  const endLine = selection.end.character === 0 && selection.end.line > selection.start.line
    ? selection.end.line
    : selection.end.line + 1
  return [{ fsPath, relativePath, startLine, endLine }]
}
