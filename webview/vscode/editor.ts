import { folders, send } from './bootstrap'

export interface Location {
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

export function openEditor(root: string | null, location: Location, fallback: () => void) {
  const id = crypto.randomUUID()
  const timeout = setTimeout(() => finish(false), 5000)
  function finish(opened: boolean) {
    clearTimeout(timeout)
    window.removeEventListener('message', receive)
    if (!opened)
      fallback()
  }
  function receive(event: MessageEvent) {
    if (event.data?.id !== id)
      return
    // Once the host takes the request, a confirmation dialog can outlast the bridge timeout.
    if (event.data.type === 'editorPending')
      clearTimeout(timeout)
    if (event.data.type === 'editorResult')
      finish(event.data.opened === true || event.data.cancelled === true)
  }
  window.addEventListener('message', receive)
  send({
    id,
    type: 'openFile',
    root,
    path: location.path,
    line: location.lineStart,
    endLine: location.lineEnd,
  })
}

export function openWorkspaceFile(location: Location) {
  openEditor(activeRoot ?? folders[0] ?? null, location, () => {})
}
