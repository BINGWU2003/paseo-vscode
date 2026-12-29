import type { FileOpenMode, HostMessage, ViewMessage } from '../../shared/protocol'
import { isConnectionAction, isFileOpenMode, isHostMessage } from '../../shared/protocol'

declare function acquireVsCodeApi(): { postMessage: (message: object) => void }

const api = acquireVsCodeApi()
const meta = document.querySelector<HTMLMetaElement>('meta[name=paseo-host]')!
const hostConfig = JSON.parse(meta.content) as {
  channel: string
  assetBase: string
  endpoint: string
  folders: string[]
  windows: boolean
  fileOpenMode?: FileOpenMode
}
export const { endpoint, folders, windows, assetBase, channel } = hostConfig
let currentFileOpenMode: FileOpenMode = isFileOpenMode(hostConfig.fileOpenMode) ? hostConfig.fileOpenMode : 'vscode'

export function fileOpenMode(): FileOpenMode {
  return currentFileOpenMode
}

export function send(message: ViewMessage) {
  api.postMessage({ ...message, channel })
}

const listeners = new Set<(message: HostMessage) => void>()
window.addEventListener('message', ({ data }) => {
  if (isHostMessage(data, channel)) {
    for (const listener of listeners)
      listener(data)
  }
})

export function onHostMessage(listener: (message: HostMessage) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

onHostMessage((message) => {
  if (message.type === 'settingsChanged')
    currentFileOpenMode = message.fileOpenMode
})

const panel = document.getElementById('paseo-connection')
if (panel) {
  onHostMessage((message) => {
    if (message.type === 'connectionState')
      panel.dataset.state = message.state
  })
  panel.addEventListener('click', (event) => {
    const action = (event.target as Element)?.closest('button')?.dataset.action
    if (isConnectionAction(action))
      send({ type: 'connectionAction', action })
  })
}

// Paseo has already classified and normalized this URL.
export function openExternal(url: string) {
  if (url.startsWith('https://') || url.startsWith('http://'))
    send({ type: 'openExternal', url })
}

// VS Code also handles anchor clicks at window level, even after preventDefault().
// Keep links already handled by Paseo from opening a second time.
document.addEventListener('click', (event) => {
  if (event.defaultPrevented && event.target instanceof Element && event.target.closest('a[href]'))
    event.stopPropagation()
})

// Expo Router derives the initial route from the webview document URL.
history.replaceState(history.state, '', `/${location.search}${location.hash}`)
Object.assign(globalThis, { __PASEO_INITIAL_DAEMON_CONNECTION__: { listen: endpoint } })

// Expo resolves async chunks against location.origin. In a Webview that is
// the document origin, while scripts live on VS Code's resource origin.
const metro = globalThis as typeof globalThis & {
  __loadBundleAsync?: (path: string) => Promise<void>
}
const load = metro.__loadBundleAsync
if (load) {
  metro.__loadBundleAsync = path =>
    load(path.startsWith('/_expo/') ? assetBase + path : path)
}

for (const event of ['focus', 'pointerdown', 'focusin'])
  window.addEventListener(event, () => send({ type: 'activity' }), true)
