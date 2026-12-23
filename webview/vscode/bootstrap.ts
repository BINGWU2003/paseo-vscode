declare function acquireVsCodeApi(): { postMessage: (message: object) => void }

const api = acquireVsCodeApi()
const meta = document.querySelector<HTMLMetaElement>('meta[name=paseo-host]')!
export const { endpoint, folders, windows, assetBase } = JSON.parse(meta.content) as {
  assetBase: string
  endpoint: string
  folders: string[]
  windows: boolean
}

export function send(message: object) {
  api.postMessage(message)
}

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
