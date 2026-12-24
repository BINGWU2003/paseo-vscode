import { send, windows } from './bootstrap'
import { setWorkspaceRoot } from './editor'

export interface ReferenceItem {
  fsPath: string
  relativePath: string
  startLine?: number
  endLine?: number
}

export interface AttachmentInput {
  path: string
  selection:
    | { kind: 'whole_file' }
    | { kind: 'line_range', startLine: number, endLine: number }
}

type InsertHandler = (items: AttachmentInput[]) => Promise<boolean>

let activeHandler: InsertHandler | null = null
let activeTargetId: string | null = null
let activeRoot: string | null = null
let listening = false

export function resolveWorkspacePath(item: Pick<ReferenceItem, 'fsPath' | 'relativePath'>, root: string | null, isWindows = windows) {
  const norm = (value: string) => value.replaceAll('\\', '/').replace(/\/+$/, '')
  const full = norm(item.fsPath)
  if (root) {
    const base = norm(root)
    if (!base) {
      if (full.startsWith('/'))
        return full.slice(1)
    }
    else {
      const prefix = `${base}/`
      const matches = isWindows
        ? full.toLowerCase().startsWith(prefix.toLowerCase())
        : full.startsWith(prefix)
      if (matches)
        return full.slice(prefix.length)
    }
  }
  // A relative path from another project could name an unrelated file here.
  return root ? full : item.relativePath || full
}

export function toAttachments(items: ReferenceItem[], root: string | null, isWindows = windows): AttachmentInput[] {
  const attachments: AttachmentInput[] = []
  for (const item of items) {
    if (!item || typeof item.fsPath !== 'string')
      continue
    const path = resolveWorkspacePath(item, root, isWindows)
    if (!path)
      continue
    const hasRange = Number.isSafeInteger(item.startLine)
      && Number.isSafeInteger(item.endLine)
      && item.startLine! > 0
      && item.endLine! >= item.startLine!
    attachments.push({
      path,
      selection: hasRange
        ? { kind: 'line_range', startLine: item.startLine!, endLine: item.endLine! }
        : { kind: 'whole_file' },
    })
  }
  return attachments
}

function onMessage(event: MessageEvent) {
  if (event.data?.type !== 'insertReference' || !Array.isArray(event.data.items))
    return
  const id = event.data.id
  const handler = activeHandler
  if (!handler || event.data.targetId !== activeTargetId) {
    send({ type: 'insertResult', id, inserted: false })
    return
  }
  const attachments = toAttachments(event.data.items, activeRoot)
  if (!attachments.length) {
    send({ type: 'insertResult', id, inserted: false })
    return
  }
  void handler(attachments).then(
    inserted => send({ type: 'insertResult', id, inserted }),
    () => send({ type: 'insertResult', id, inserted: false }),
  )
}

export function registerComposerInsert(root: string | null, handler: InsertHandler) {
  if (!listening) {
    window.addEventListener('message', onMessage)
    listening = true
  }
  activeHandler = handler
  activeTargetId = crypto.randomUUID()
  activeRoot = root
  setWorkspaceRoot(root)
  send({ type: 'composerReady', ready: true, root, targetId: activeTargetId })
  return () => {
    if (activeHandler !== handler)
      return
    activeHandler = null
    activeTargetId = null
    activeRoot = null
    setWorkspaceRoot(null)
    send({ type: 'composerReady', ready: false })
  }
}
