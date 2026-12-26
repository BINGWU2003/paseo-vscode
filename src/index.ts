import type { ExtensionContext, QuickPickItem, Webview, WebviewPanel, WebviewView } from 'vscode'
import type { FileOpenMode } from '../webview/vscode/protocol'
import type { AutoOpenWorkspace } from './projects'
import type { ReferenceItem } from './reference'
import type { ViewEntry } from './view'
import { commands, env, Uri, ViewColumn, window, workspace } from 'vscode'
import { isFileOpenMode } from '../webview/vscode/protocol'
import { discoverEndpoint } from './daemon'
import { showDiagnostics } from './diagnostics'
import { createEditorAccess } from './editor'
import { insertReferences } from './insert'
import { createWorkspaceSync, hostFolder } from './projects'
import { buildFileUriReferences } from './reference'
import { resolveInsertTarget, resolveViewTarget } from './target'
import { createView } from './view'

const endpoint = () => discoverEndpoint(workspace.getConfiguration('paseo').get('endpoint', ''))
const key = (address: string) => `paseo.password:${address}`
const autoOpen = () => workspace.getConfiguration('paseo').get<AutoOpenWorkspace>('autoOpenWorkspace', 'prompt')
function fileOpenMode(): FileOpenMode {
  const value = workspace.getConfiguration('paseo').get<unknown>('fileOpenMode', 'vscode')
  return isFileOpenMode(value) ? value : 'vscode'
}
const remoteAuthority = () => workspace.workspaceFolders?.find(folder => folder.uri.scheme === 'vscode-remote')?.uri.authority
function workspacePaths() {
  const authority = remoteAuthority()
  return (workspace.workspaceFolders ?? []).map(folder => hostFolder(folder.uri, authority)).filter((path): path is string => !!path)
}

export function activate(context: ExtensionContext) {
  const root = Uri.joinPath(context.extensionUri, 'dist', 'web')
  const views = new Map<Webview, ViewEntry>()
  let panel: WebviewPanel | undefined
  let sidebar: Webview | undefined
  let active: Webview | undefined
  const pendingReferences = new Set<ReferenceItem[]>()
  let folderRevision = 0
  const diagnostics = () => showDiagnostics(context, views, sidebar)
  const picks = new Map<string, Promise<number | null>>()
  function pickWorkspace(choices: QuickPickItem[]) {
    const key = JSON.stringify(choices)
    const pending = picks.get(key)
    if (pending)
      return pending
    const items = choices.map(({ label, description, detail }, index) => ({ label, description, detail, index }))
    const pick = Promise.resolve(window.showQuickPick(items, {
      title: env.language.startsWith('zh') ? '选择 Paseo 工作区' : 'Choose a Paseo workspace',
      matchOnDescription: true,
      matchOnDetail: true,
    })).then(item => item?.index ?? null, () => null).finally(() => picks.delete(key))
    picks.set(key, pick)
    return pick
  }
  function recheckProjects() {
    for (const view of views.values())
      view.checkProjects()
  }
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
    const entry = createView(owner, {
      root,
      endpoint,
      password: address => context.secrets.get(key(address)),
      async action(name) {
        switch (name) {
          case 'password': return setPassword(false)
          case 'diagnostics': return diagnostics()
          case 'settings': return commands.executeCommand('workbench.action.openSettings', 'paseo.endpoint')
          case 'copyStart':
            await env.clipboard.writeText('paseo daemon start')
            void window.showInformationMessage(env.language.startsWith('zh') ? '已复制启动命令。' : 'Start command copied.')
        }
      },
      column: owner === panel ? ViewColumn.Beside : ViewColumn.Active,
      editorAccess,
      pickWorkspace,
      workspacePaths,
      folderRevision: () => folderRevision,
      autoOpen,
      fileOpenMode,
      syncProjects,
      referencedFolders: () => new Set([...pendingReferences].flat().map(item => folderOf(item.fsPath))),
      onVisible() {
        active = view
      },
      onDispose() {
        views.delete(view)
        if (sidebar === view)
          sidebar = undefined
        if (active === view)
          active = undefined
        if (owner === panel)
          panel = undefined
      },
    })
    views.set(view, entry)
    return entry.render()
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
      if (views.get(view)?.projects !== target) {
        void window.showWarningMessage('The Paseo connection changed. Select the project again.')
        return
      }
      await target.add(folder, false, true)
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
          items = editorAccess.selections.capture(activeEditor, root)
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
    commands.registerCommand('paseo.diagnostics', diagnostics),
    commands.registerCommand('paseo.setPassword', () => setPassword(false)),
    commands.registerCommand('paseo.clearPassword', () => setPassword(true)),
    workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('paseo.endpoint')) {
        void refresh()
        return
      }
      if (event.affectsConfiguration('paseo.autoOpenWorkspace'))
        recheckProjects()
      if (event.affectsConfiguration('paseo.fileOpenMode')) {
        for (const view of views.values())
          view.syncSettings()
      }
    }),
    workspace.onDidChangeWorkspaceFolders(() => {
      folderRevision++
      recheckProjects()
    }),
  )
}
