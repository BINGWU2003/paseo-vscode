import type { ExtensionContext, Webview } from 'vscode'
import type { ReferenceItem } from './reference'
import type { ViewEntry } from './view'
import { commands, env, Uri, window, workspace } from 'vscode'
import { setLanguage, t } from '../shared/i18n'
import { createConnectionManager } from './connectionManager'
import { diagnosticReport, showDiagnostics } from './diagnostics'
import { createEditorAccess } from './editor'
import { createEvents } from './events'
import { createWorkspaceSync } from './projects'
import { referenceCommand } from './referenceCommand'
import { autoOpen, fileOpenMode, workspacePaths } from './settings'
import { createStatusBar } from './statusBar'
import { createViewManager } from './viewManager'
import { workspaceController } from './workspaceController'

export function activate(context: ExtensionContext) {
  const views = new Map<Webview, ViewEntry>()
  const pendingReferences = new Set<ReferenceItem[]>()
  let folderRevision = 0
  setLanguage(env.language)
  const events = createEvents()
  let ui: ReturnType<typeof createViewManager>
  const status = createStatusBar(views, () => ui?.active())
  const changed = () => {
    events.emit()
    status.update()
  }
  const report = () => diagnosticReport(context, views, ui.sidebar())
  const diagnostics = async () => showDiagnostics(await report())
  const refresh = () => Promise.all(Array.from(views.values(), view => view.render()))
  const manager = createConnectionManager(
    context.secrets,
    (state, address) => {
      for (const view of views.values()) view.display(state, address)
    },
    () => refresh(),
  )

  function recheckProjects() {
    for (const view of views.values()) view.checkProjects()
  }
  const editorAccess = createEditorAccess(
    async file =>
      (await window.showWarningMessage(
        t('Open this file outside the VS Code workspace?', '打开 VS Code 工作区之外的文件？'),
        {
          modal: true,
          detail: `${file}\n\n${t('Paseo will remember this file until the window reloads.', 'Paseo 将记住此文件，直到重新加载窗口。')}`,
        },
        t('Open', '打开'),
      )) === t('Open', '打开'),
  )
  const folderOf = (path: string) => workspace.getWorkspaceFolder(Uri.file(path))?.uri.fsPath
  const syncProjects = createWorkspaceSync(
    async folder =>
      (await window.showInformationMessage(
        `${t('Add this workspace folder to Paseo?', '将此工作区文件夹添加到 Paseo？')} ${folder}`,
        t('Add', '添加'),
        t('Skip', '跳过'),
      )) === t('Add', '添加'),
  )

  const open = () => commands.executeCommand('paseo.chat.focus')
  const { pickWorkspace, addProject } = workspaceController(views, () => ui.sidebar(), open, events)
  ui = createViewManager(context, views, manager, events, changed, {
    async action(name) {
      switch (name) {
        case 'copyAccounts':
          return env.clipboard.writeText('paseo access ls')
        case 'copyInvite':
          return env.clipboard.writeText('paseo access invite --add-device ACCOUNT_ID --expires 10m')
        case 'diagnostics':
          return diagnostics()
        case 'settings':
          return commands.executeCommand('workbench.action.openSettings', 'paseo.endpoint')
        case 'copyStart':
          await env.clipboard.writeText('paseo daemon start')
          void window.showInformationMessage(
            env.language.startsWith('zh') ? '已复制启动命令。' : 'Start command copied.',
          )
      }
    },
    editorAccess,
    pickWorkspace,
    workspacePaths,
    folderRevision: () => folderRevision,
    autoOpen,
    fileOpenMode,
    syncProjects,
    referencedFolders: () => new Set([...pendingReferences].flat().map(item => folderOf(item.fsPath))),
  })
  async function pairing(forget: boolean) {
    if (manager.busy)
      return
    if (!views.size || !manager.target)
      await open()
    if (!manager.target)
      await events.wait(() => manager.target ?? ([...views.values()].some(v => v.failed) ? null : undefined))
    if (!manager.target || manager.busy)
      return
    if (forget || [...views.values()].some(view => view.connection.state === 'online')) {
      const target = manager.target
      const confirm = forget ? t('Forget pairing', '忘记配对') : t('Replace pairing', '更换配对')
      const text = forget
        ? t(
            'Remove the local device key? This does not revoke the device on the daemon.',
            '删除本地设备密钥？主机端的设备授权将保留。',
          )
        : t('Pair again? Both views will disconnect.', '重新配对？两个视图都会断开连接。')
      if ((await window.showWarningMessage(text, { modal: true }, confirm)) !== confirm || manager.target !== target)
        return
    }
    if (forget)
      return manager.forget()
    manager.reject('unpaired')
  }

  context.subscriptions.push(
    status,
    manager,
    { dispose: () => views.forEach(view => view.dispose()) },
    window.registerWebviewViewProvider(
      'paseo.chat',
      { resolveWebviewView: ui.attach },
      {
        webviewOptions: { retainContextWhenHidden: true },
      },
    ),
    commands.registerCommand('paseo.open', open),
    commands.registerCommand('paseo.addProject', addProject),
    commands.registerCommand('paseo.editor', ui.openEditor),
    commands.registerCommand(
      'paseo.insert',
      referenceCommand(views, ui.active, open, ui.sidebar, events, editorAccess, pendingReferences, folderOf),
    ),
    commands.registerCommand('paseo.refresh', () => {
      if (!manager.busy) {
        manager.retry()
        return views.size ? refresh() : open()
      }
    }),
    commands.registerCommand('paseo.diagnostics', diagnostics),
    commands.registerCommand('paseo.status', async () => status.show(await report())),
    commands.registerCommand('paseo.copyDiagnostics', async () => env.clipboard.writeText(await report())),
    commands.registerCommand('paseo.pair', () => pairing(false)),
    commands.registerCommand('paseo.forgetPairing', () => pairing(true)),
    workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('paseo.endpoint')) {
        manager.reset()
        void refresh()
        return
      }
      if (event.affectsConfiguration('paseo.autoOpenWorkspace'))
        recheckProjects()
      if (event.affectsConfiguration('paseo.fileOpenMode')) {
        for (const view of views.values()) view.syncSettings()
      }
    }),
    workspace.onDidChangeWorkspaceFolders(() => {
      folderRevision++
      recheckProjects()
    }),
  )
}
