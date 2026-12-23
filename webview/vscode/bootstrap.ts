declare function acquireVsCodeApi(): { postMessage: (message: object) => void }

const api = acquireVsCodeApi()
const meta = document.querySelector<HTMLMetaElement>('meta[name=paseo-host]')!
export const { endpoint, folders, windows, assetBase, channel } = JSON.parse(meta.content) as {
  channel: string
  assetBase: string
  endpoint: string
  folders: string[]
  windows: boolean
}

export function send(message: object) {
  api.postMessage(message)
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
