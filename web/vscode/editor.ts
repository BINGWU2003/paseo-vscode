import type { HostMessage } from '../../shared/protocol'
import { createRequests } from '../../shared/rpc'
import { fileOpenMode, folders, onHostMessage, send } from './bootstrap'

export interface Location {
  referenceId?: string
  path: string
  lineStart?: number
  lineEnd?: number
}

let activeRoot: string | null = null

export function setWorkspaceRoot(root: string | null) {
  activeRoot = root
}

export function formatLineRange(startLine?: number, endLine?: number) {
  if (!Number.isSafeInteger(startLine) || !Number.isSafeInteger(endLine) || startLine! <= 0 || endLine! < startLine!)
    return ''
  return startLine === endLine ? `L${startLine}` : `L${startLine}-${endLine}`
}

export function parseWorkspaceFileSubtitle(subtitle: string): Location {
  const match = /^(.+?) · (\d+)-(\d+)$/.exec(subtitle)
  if (!match)
    return { path: subtitle }
  const lineStart = Number(match[2])
  const lineEnd = Number(match[3])
  return lineStart > 0 && lineEnd >= lineStart
    ? { path: match[1], lineStart, lineEnd }
    : { path: subtitle }
}

const files = createRequests<Extract<HostMessage, { type: 'editorResult' }>>(() => crypto.randomUUID(), 10000)
onHostMessage((message) => {
  // A native confirmation dialog can outlast the bridge timeout.
  if (message.type === 'editorPending')
    files.extend(message.id)
  if (message.type === 'editorResult')
    files.complete(message)
})
window.addEventListener('pagehide', files.cancel)

function openInHost(root: string | null, location: Location, source: 'chat' | 'attachment', fallback: () => void) {
  void files.request(id => send({
    id,
    type: 'openFile',
    source,
    root,
    path: location.path,
    referenceId: location.referenceId,
    line: location.lineStart,
    endLine: location.lineEnd,
  })).then((reply) => {
    if (reply !== null && !reply?.opened && !reply?.cancelled)
      fallback()
  })
}

export function openEditor(root: string | null, location: Location, fallback: () => void) {
  if (fileOpenMode() === 'preview') {
    fallback()
    return
  }
  openInHost(root, location, 'chat', fallback)
}

export function openWorkspaceFile(location: Location) {
  openInHost(activeRoot ?? folders[0] ?? null, location, 'attachment', () => {})
}
