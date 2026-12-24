import type { ExtensionContext, Webview, WebviewPanel, WebviewView } from 'vscode'
import type { InsertView } from './insert'
import type { AutoOpenWorkspace, ProjectTarget } from './projects'
import type { ReferenceItem } from './reference'
import { randomUUID } from 'node:crypto'
import process from 'node:process'
import { commands, Range, Selection, Uri, ViewColumn, window, workspace } from 'vscode'
import { createBridge, discoverEndpoint } from './daemon'
import { createEditorAccess } from './editor'
import { openExternal } from './external'
import { renderHtml } from './html'
import { insertReferences } from './insert'
import { createWorkspaceSync, hostFolder } from './projects'
import { buildEditorReferences, buildFileUriReferences } from './reference'
import { resolveInsertTarget, resolveViewTarget } from './target'

const endpoint = () => discoverEndpoint(workspace.getConfiguration('paseo').get('endpoint', ''))
const key = (address: string) => `paseo.password:${address}`
const autoOpen = () => workspace.getConfiguration('paseo').get<AutoOpenWorkspace>('autoOpenWorkspace', 'prompt')
const remoteAuthority = () => workspace.workspaceFolders?.find(folder => folder.uri.scheme === 'vscode-remote')?.uri.authority
function workspacePaths() {
  const authority = remoteAuthority()
  return (workspace.workspaceFolders ?? []).map(folder => hostFolder(folder.uri, authority)).filter((path): path is string => !!path)
}

interface ViewEntry extends InsertView {
  render: () => Promise<void>
  dispose: () => void
  failed: boolean
}

export function activate(context: ExtensionContext) {
  const root = Uri.joinPath(context.extensionUri, 'dist', 'web')
  const views = new Map<Webview, ViewEntry>()
  let panel: WebviewPanel | undefined
  let sidebar: Webview | undefined
  let active: Webview | undefined
  const pendingReferences = new Set<ReferenceItem[]>()
  const editorAccess = createEditorAccess(async file =>
    await window.showWarningMessage('Open this file outside the VS Code workspace?', {
      modal: true,
      detail: `${file}\n\nPaseo will remember this file until the window reloads.`,
    }, 'Open') === 'Open')
  const folderOf = (path: string) => workspace.getWorkspaceFolder(Uri.file(path))?.uri.fsPath
  const syncProjects = createWorkspaceSync(async folder =>
    await window.showInformationMessage(`Add this workspace folder to Paseo? ${folder}`, 'Add', 'Skip') === 'Add')

  function attach(owner: WebviewPanel | WebviewView) {
    const view = owner.webview
    if (owner !== panel)
      sidebar = view
    if (owner.visible)
      active = view
    view.options = { enableScripts: true, localResourceRoots: [root] }
    let generation = 0
    let channel: string | undefined
    let bridge: ReturnType<typeof createBridge> | undefined
    const pendingInserts = new Map<string, (inserted: boolean) => void>()
    const visibility = 'onDidChangeVisibility' in owner
      ? owner.onDidChangeVisibility(() => {
          if (owner.visible)
            active = view
        })
      : undefined
    const entry: ViewEntry = {
      render,
      dispose,
      visible: () => views.has(view) && owner.visible,
      failed: false,
      insert(items, targetId) {
        return new Promise<boolean>((resolve) => {
          const id = randomUUID()
          const timeout = setTimeout(() => finish(false), 5000)
          function finish(inserted: boolean) {
            clearTimeout(timeout)
            pendingInserts.delete(id)
            resolve(inserted)
          }
          pendingInserts.set(id, finish)
          void Promise.resolve(view.postMessage({ type: 'insertReference', id, items, targetId })).then(
            (posted) => {
              if (!posted)
                finish(false)
            },
            () => finish(false),
          )
        })
      },
    }
    const listener = view.onDidReceiveMessage(async (message) => {
      if (message?.type === 'projectsReady' || message?.type === 'projectsOffline' || message?.type === 'projectError') {
        if (!channel || message.channel !== channel || typeof message.serverId !== 'string')
          return
        const { serverId } = message
        if (message.type === 'projectsReady' && Array.isArray(message.unmatched)) {
          const id = channel
          const target: ProjectTarget = {
            channel: id,
            serverId,
            canNavigate: message.canNavigate === true,
            add: (folder, automatic, navigate, forReference) => view.postMessage({ type: 'addProject', channel: id, serverId, folder, automatic, navigate, forReference }),
          }
          entry.projects = target
          const mode = autoOpen()
          // A shortcut that opened the sidebar owns its destination. Startup sync must
          // neither prompt for the same folder nor navigate away from its draft.
          const referenced = new Set([...pendingReferences].flat().map(item => folderOf(item.fsPath)))
          const folders = workspacePaths().filter(folder => message.unmatched.includes(folder) && !referenced.has(folder))
          await syncProjects(target, folders, message.hasWorkspace || pendingReferences.size > 0, mode, () => entry.projects === target && autoOpen() === mode)
        }
        else if (entry.projects?.serverId === serverId) {
          if (message.type === 'projectsOffline')
            entry.projects = undefined
          else if (message.type === 'projectError')
            void window.showErrorMessage(`Could not add ${message.folder} to Paseo. ${message.message}`)
        }
        return
      }
      if (message?.type === 'composerReady') {
        if (message.ready === true && typeof message.targetId === 'string' && (message.root === null || typeof message.root === 'string'))
          entry.composer = { root: message.root, targetId: message.targetId }
        else if (message.ready === false)
          entry.composer = undefined
        return
      }
      if (message?.type === 'insertResult') {
        if (typeof message.id === 'string')
          pendingInserts.get(message.id)?.(message.inserted === true)
        return
      }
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
      let cancelled = false
      try {
        await view.postMessage({ type: 'editorPending', id: message.id })
        const file = await editorAccess.resolveEditorFile(workspacePaths(), message.root, message.path)
        cancelled = !file
        if (file && generation === current) {
          const editor = await window.showTextDocument(Uri.file(file), {
            viewColumn: owner === panel ? ViewColumn.Beside : ViewColumn.Active,
          })
          if (Number.isSafeInteger(message.line) && message.line > 0) {
            const startLine = Math.min(editor.document.lineCount, message.line) - 1
            const start = editor.document.lineAt(startLine).range.start
            if (Number.isSafeInteger(message.endLine) && message.endLine >= message.line) {
              const endLine = Math.min(editor.document.lineCount, message.endLine) - 1
              const end = editor.document.lineAt(endLine).range.end
              editor.selection = new Selection(start, end)
              editor.revealRange(new Range(start, end))
            }
            else {
              const range = editor.document.lineAt(startLine).range
              editor.selection = new Selection(range.start, range.start)
              editor.revealRange(range)
            }
          }
          opened = true
        }
      }
      catch (error) {
        if (generation === current) {
          const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
          void window.showWarningMessage(`Paseo: ${missing ? 'File not found' : 'Could not open file'}: ${message.path}`)
        }
      }
      if (generation === current)
        await view.postMessage({ type: 'editorResult', id: message.id, opened, cancelled })
    })
    const cleanup = () => {
      generation++
      channel = undefined
      entry.projects = undefined
      entry.composer = undefined
      entry.failed = false
      for (const finish of [...pendingInserts.values()])
        finish(false)
      pendingInserts.clear()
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
        channel = randomUUID()
        const config = {
          channel,
          endpoint: address,
          folders: workspacePaths(),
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
        entry.failed = true
        view.html = '<p>Paseo could not start. Check the endpoint and use Paseo: Reconnect.</p>'
        void window.showErrorMessage(String(error))
      }
    }
    function dispose() {
      cleanup()
      visibility?.dispose()
      listener.dispose()
      views.delete(view)
      if (sidebar === view)
        sidebar = undefined
      if (active === view)
        active = undefined
      if (owner === panel)
        panel = undefined
    }
    views.set(view, entry)
    owner.onDidDispose(dispose)
    return render()
  }

  const open = () => commands.executeCommand('paseo.chat.focus')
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
    commands.registerCommand('paseo.open', open),
    commands.registerCommand('paseo.addProject', async () => {
      const view = await resolveViewTarget(views, sidebar, open, () => sidebar, entry => !!entry.projects)
      const target = view && views.get(view)?.projects
      if (!view || !target) {
        void window.showInformationMessage('Wait for Paseo to connect and load projects, then try again.')
        return
      }
      const [uri] = await window.showOpenDialog({
        title: 'Add Project to Paseo',
        openLabel: 'Add Project',
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
      }) ?? []
      if (!uri)
        return
      const folder = hostFolder(uri, remoteAuthority())
      if (!folder) {
        void window.showWarningMessage('Select a folder on the Paseo workspace host.')
        return
      }
      if (views.get(view)?.projects !== target || !await target.add(folder, false, true))
        void window.showWarningMessage('The Paseo connection changed. Select the project again.')
    }),
    commands.registerCommand('paseo.editor', () => {
      if (panel)
        return panel.reveal()
      panel = window.createWebviewPanel('paseo.editor', 'Paseo', ViewColumn.Active, { retainContextWhenHidden: true })
      panel.iconPath = {
        light: Uri.joinPath(context.extensionUri, 'res', 'icon-light.svg'),
        dark: Uri.joinPath(context.extensionUri, 'res', 'icon-dark.svg'),
      }
      active = panel.webview
      panel.onDidChangeViewState((event) => {
        if (event.webviewPanel.active)
          active = event.webviewPanel.webview
      })
      return attach(panel)
    }),
    commands.registerCommand('paseo.insert', async (arg?: unknown, selectedUris?: unknown[]) => {
      let items: ReferenceItem[]
      try {
        const activeEditor = window.activeTextEditor
        const isActiveEditorContext = !Array.isArray(selectedUris)
          && arg instanceof Uri
          && activeEditor?.document.uri.toString() === arg.toString()
        const uris = Array.isArray(selectedUris) && selectedUris.length > 0
          ? selectedUris.filter((item): item is Uri => item instanceof Uri && item.scheme === 'file')
          : arg instanceof Uri && arg.scheme === 'file' && !isActiveEditorContext
            ? [arg]
            : []
        if (uris.length > 0) {
          items = buildFileUriReferences(uris, uri => workspace.getWorkspaceFolder(uri as Uri)?.uri.fsPath)
        }
        else {
          if (!activeEditor || activeEditor.document.uri.scheme !== 'file') {
            void window.showInformationMessage('Select a local file first.')
            return
          }
          const root = workspace.getWorkspaceFolder(activeEditor.document.uri)?.uri.fsPath
          items = buildEditorReferences(activeEditor, root)
        }
      }
      catch (error) {
        void window.showInformationMessage(error instanceof Error ? error.message : 'Select a local file first.')
        return
      }
      pendingReferences.add(items)
      try {
        const target = await resolveInsertTarget(views, active, open, () => sidebar)
        const entry = target && views.get(target)
        const result = entry && await insertReferences(entry, items, folderOf)
        if (result === 'inserted')
          await editorAccess.remember(items.map(item => item.fsPath))
        else if (!result || result === 'unavailable')
          void window.showInformationMessage('No matching Paseo chat is ready. Check the project and try again.')
        else if (result === 'failed')
          void window.showWarningMessage('Could not add the reference. Reopen the Paseo chat and try again.')
      }
      finally {
        pendingReferences.delete(items)
      }
    }),
    commands.registerCommand('paseo.refresh', refresh),
    commands.registerCommand('paseo.setPassword', () => setPassword(false)),
    commands.registerCommand('paseo.clearPassword', () => setPassword(true)),
    workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('paseo.endpoint')) {
        void refresh()
      }
      else if (event.affectsConfiguration('paseo.autoOpenWorkspace')) {
        for (const [view, { projects }] of views) {
          if (projects)
            void view.postMessage({ type: 'checkProjects', channel: projects.channel, serverId: projects.serverId })
        }
      }
    }),
    workspace.onDidChangeWorkspaceFolders(refresh),
  )
}
