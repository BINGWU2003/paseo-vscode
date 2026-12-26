import type { WebviewPanel, WebviewView } from 'vscode'
import type { ConnectionAction, HostMessage } from '../webview/vscode/protocol'
import type { ConnectionInfo } from './connection'
import type { InsertView } from './insert'
import type { HostServices } from './router'
import { randomUUID } from 'node:crypto'
import process from 'node:process'
import { Uri, workspace } from 'vscode'
import { isViewMessage } from '../webview/vscode/protocol'
import { createRetry, probeDaemon, watchSessions } from './connection'
import { connectionPanel, connectPage } from './connectPage'
import { createBridge } from './daemon'
import { renderHtml } from './html'
import { createRouter } from './router'

export interface ViewEntry extends InsertView {
  readonly connection: ConnectionInfo
  render: () => Promise<void>
  dispose: () => void
  checkProjects: () => void
  syncSettings: () => void
  failed: boolean
}

interface ViewOptions extends HostServices {
  root: Uri
  endpoint: () => Promise<string>
  password: (address: string) => PromiseLike<string | undefined>
  onVisible: () => void
  onDispose: () => void
}

export function createView(owner: WebviewPanel | WebviewView, options: ViewOptions): ViewEntry {
  const view = owner.webview
  const { root } = options
  view.options = { enableScripts: true, localResourceRoots: [root] }
  let generation = 0
  let disposed = false
  let info: ConnectionInfo = { state: 'connecting' }
  let channel = ''
  let controller: AbortController | undefined
  const retry = createRetry()
  let router: ReturnType<typeof createRouter> | undefined
  let bridge: ReturnType<typeof createBridge> | undefined
  let sessions: ReturnType<typeof watchSessions> | undefined
  let loading: ReturnType<typeof setTimeout> | undefined

  const visibility = 'onDidChangeVisibility' in owner
    ? owner.onDidChangeVisibility(() => {
        if (owner.visible)
          options.onVisible()
      })
    : owner.onDidChangeViewState(({ webviewPanel }) => {
        if (webviewPanel.active)
          options.onVisible()
      })
  const listener = view.onDidReceiveMessage((message: unknown) => {
    if (router)
      return router.receive(message)
    if (isViewMessage(message, channel) && message.type === 'connectionAction')
      return action(message.action)
  })
  const lifetime = owner.onDidDispose(dispose)

  function cleanup() {
    generation++
    clearTimeout(loading)
    controller?.abort()
    retry.reset()
    sessions?.dispose()
    sessions = undefined
    router?.dispose()
    router = undefined
    bridge?.dispose()
    bridge = undefined
  }

  function action(name: ConnectionAction) {
    if (disposed || info.state === 'online')
      return
    if (name === 'password' && info.state !== 'incorrect' && info.state !== 'password')
      return
    if (name === 'retry')
      return render()
    return options.action(name)
  }

  function render() {
    cleanup()
    return start(true)
  }

  function loadFailed() {
    cleanup()
    info = { ...info, state: 'error' }
    channel = randomUUID()
    view.html = connectPage(info, channel)
  }

  async function start(initial: boolean) {
    if (disposed)
      return
    const current = generation
    controller = new AbortController()
    if (initial) {
      channel = randomUUID()
      info = { state: 'connecting' }
      view.html = connectPage(info, channel)
    }
    let address: string
    try {
      address = await options.endpoint()
    }
    catch {
      if (current === generation) {
        info = { state: 'invalid' }
        channel = randomUUID()
        view.html = connectPage(info, channel)
      }
      return
    }
    if (current !== generation)
      return
    try {
      await probeDaemon(address, controller.signal)
    }
    catch {
      if (current === generation) {
        const retrySeconds = retry.schedule(() => void start(false))
        const samePage = info.state === 'offline' && info.endpoint === address
        info = { state: 'offline', endpoint: address, retrySeconds }
        if (samePage)
          return
        channel = randomUUID()
        view.html = connectPage(info, channel)
      }
      return
    }
    if (current !== generation)
      return
    info = { state: 'connecting', endpoint: address }
    try {
      const [bytes, password] = await Promise.all([
        workspace.fs.readFile(Uri.joinPath(root, 'index.html')),
        options.password(address),
      ])
      if (current !== generation)
        return
      channel = randomUUID()
      const html = renderHtml(new TextDecoder().decode(bytes), view.asWebviewUri(root).toString(), view.cspSource, {
        channel,
        endpoint: address,
        folders: options.workspacePaths(),
        windows: process.platform === 'win32',
        fileOpenMode: options.fileOpenMode(),
      })
      async function post(message: HostMessage) {
        if (current !== generation)
          return false
        try {
          return await view.postMessage({ ...message, channel })
        }
        catch {
          return false
        }
      }
      let established = false
      const monitor = watchSessions((state, version) => {
        if (current !== generation || state === info.state)
          return
        clearTimeout(loading)
        if (state === 'online')
          established = true
        retry.reset()
        info = { ...info, state, version: state === 'online' ? version : info.version }
        void post({ type: 'connectionState', state })
        if (state === 'reconnecting')
          retry.schedule(recheck)
      })
      sessions = monitor
      async function recheck() {
        const next = await options.endpoint().catch(() => undefined)
        if (current !== generation || info.state !== 'reconnecting')
          return
        if (!established || (next && next !== address))
          return render()
        retry.schedule(recheck)
      }
      const connection = createBridge(address, password, (event) => {
        if (current !== generation)
          return
        monitor.receive(event)
        void post(event)
      })
      bridge = connection
      router = createRouter({
        ...options,
        action(name) {
          if (name === 'retry' && established && info.state === 'reconnecting')
            return post({ type: 'retryConnection' })
          return action(name)
        },
      }, channel, post, (command) => {
        if (command.type === 'connect' && ['password', 'incorrect', 'incompatible'].includes(info.state)) {
          void post({ type: 'close', id: command.id, code: 4003, reason: 'Check daemon credentials or version.' })
          return
        }
        connection.receive(command)
      })
      loading = setTimeout(loadFailed, 45000)
      view.html = html.replace(/<body[^>]*>/i, tag => tag + connectionPanel(info))
    }
    catch {
      if (current !== generation)
        return
      loadFailed()
    }
  }

  function dispose() {
    if (disposed)
      return
    disposed = true
    cleanup()
    visibility?.dispose()
    listener.dispose()
    lifetime.dispose()
    options.onDispose()
  }

  return {
    render,
    dispose,
    visible: () => !disposed && owner.visible,
    get connection() { return info },
    get failed() { return info.state !== 'connecting' && info.state !== 'online' },
    checkProjects: () => router?.checkProjects(),
    syncSettings: () => router?.syncSettings(),
    get projects() { return router?.projects },
    get composer() { return router?.composer },
    insert: (items, targetId) => router?.insert(items, targetId) ?? Promise.resolve(false),
  }
}
