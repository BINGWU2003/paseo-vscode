import { send } from './bootstrap'

interface Location {
  path: string
  lineStart?: number
}

export function openEditor(root: string | null, location: Location, fallback: () => void) {
  if (!root) {
    fallback()
    return
  }
  const id = crypto.randomUUID()
  const timeout = setTimeout(() => finish(false), 5000)
  function finish(opened: boolean) {
    clearTimeout(timeout)
    window.removeEventListener('message', receive)
    if (!opened)
      fallback()
  }
  function receive(event: MessageEvent) {
    if (event.data?.type === 'editorResult' && event.data.id === id)
      finish(event.data.opened === true)
  }
  window.addEventListener('message', receive)
  send({ id, type: 'openFile', root, path: location.path, line: location.lineStart })
}
