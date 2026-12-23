import type { ExtensionContext, Webview, WebviewPanel, WebviewView } from 'vscode'
import process from 'node:process'
import { commands, Selection, Uri, ViewColumn, window, workspace } from 'vscode'
import { createBridge, discoverEndpoint } from './daemon'
import { resolveEditorFile } from './editor'
import { openExternal } from './external'
import { renderHtml } from './html'

const endpoint = () => discoverEndpoint(workspace.getConfiguration('paseo').get('endpoint', ''))
const key = (address: string) => `paseo.password:${address}`

export function activate(context: ExtensionContext) {
  const root = Uri.joinPath(context.extensionUri, 'dist', 'web')
  const views = new Map<Webview, { render: () => Promise<void>, dispose: () => void }>()
  let panel: WebviewPanel | undefined

  function attach(owner: WebviewPanel | WebviewView) {
    const view = owner.webview
    view.options = { enableScripts: true, localResourceRoots: [root] }
    let generation = 0
    let bridge: ReturnType<typeof createBridge> | undefined
    const listener = view.onDidReceiveMessage(async (message) => {
      if (message?.type === 'openExternal') {
        await openExternal(message.url)
        return
      }
      if (message?.type !== 'openFile') {
        bridge?.receive(message)
        return
      }
      const current = generation
      let opened = false
      try {
        const file = await resolveEditorFile(workspace.workspaceFolders?.map(folder => folder.uri.fsPath) ?? [], message.root, message.path)
        if (file && generation === current) {
          const editor = await window.showTextDocument(Uri.file(file), {
            viewColumn: owner === panel ? ViewColumn.Beside : ViewColumn.Active,
          })
          if (Number.isSafeInteger(message.line) && message.line > 0) {
            const range = editor.document.lineAt(Math.min(editor.document.lineCount, message.line) - 1).range
            editor.selection = new Selection(range.start, range.start)
            editor.revealRange(range)
          }
          opened = true
        }
      }
      catch {
        // Let Paseo's file preview handle inaccessible paths.
      }
      if (generation === current)
        await view.postMessage({ type: 'editorResult', id: message.id, opened })
    })
    const cleanup = () => {
      generation++
      bridge?.dispose()
      bridge = undefined
    }
    async function render() {
      cleanup()
      const current = generation
      try {
        const address = await endpoint()
        const [bytes, password] = await Promise.all([
          workspace.fs.readFile(Uri.joinPath(root, 'index.html')),
          context.secrets.get(key(address)),
        ])
        if (generation !== current)
          return
        const config = {
          endpoint: address,
          folders: workspace.workspaceFolders?.map(folder => folder.uri.fsPath) ?? [],
          windows: process.platform === 'win32',
        }
        const html = renderHtml(new TextDecoder().decode(bytes), view.asWebviewUri(root).toString(), view.cspSource, config)
        bridge = createBridge(address, password, (event) => {
          if (generation === current)
            void view.postMessage(event)
        })
        // VS Code ignores identical HTML, but each reload has a new bridge.
        view.html = `${html}<!-- render ${current} -->`
      }
      catch (error) {
        if (generation !== current)
          return
        view.html = '<p>Paseo could not start. Check the endpoint and use Paseo: Reconnect.</p>'
        void window.showErrorMessage(String(error))
      }
    }
    const dispose = () => {
      cleanup()
      listener.dispose()
      views.delete(view)
      if (owner === panel)
        panel = undefined
    }
    views.set(view, { render, dispose })
    owner.onDidDispose(dispose)
    return render()
  }

  const refresh = () => Promise.all(Array.from(views.values(), view => view.render()))
  async function setPassword(clear: boolean) {
    const address = await endpoint()
    if (clear) {
      await context.secrets.delete(key(address))
    }
    else {
      const value = await window.showInputBox({ title: `Paseo password for ${address}`, password: true, ignoreFocusOut: true })
      if (!value)
        return
      await context.secrets.store(key(address), value)
    }
    await refresh()
  }

  context.subscriptions.push(
    { dispose: () => views.forEach(view => view.dispose()) },
    window.registerWebviewViewProvider('paseo.chat', { resolveWebviewView: attach }, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    commands.registerCommand('paseo.open', () => commands.executeCommand('paseo.chat.focus')),
    commands.registerCommand('paseo.editor', () => {
      if (panel)
        return panel.reveal()
      panel = window.createWebviewPanel('paseo.editor', 'Paseo', ViewColumn.Active, { retainContextWhenHidden: true })
      panel.iconPath = {
        light: Uri.joinPath(context.extensionUri, 'res', 'icon-light.svg'),
        dark: Uri.joinPath(context.extensionUri, 'res', 'icon-dark.svg'),
      }
      return attach(panel)
    }),
    commands.registerCommand('paseo.refresh', refresh),
    commands.registerCommand('paseo.setPassword', () => setPassword(false)),
    commands.registerCommand('paseo.clearPassword', () => setPassword(true)),
    workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('paseo.endpoint'))
        void refresh()
    }),
    workspace.onDidChangeWorkspaceFolders(refresh),
  )
}
