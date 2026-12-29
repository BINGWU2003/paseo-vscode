import type { QuickPickItem, ViewColumn } from 'vscode'
import type { ConnectionAction, FileOpenMode, HostMessage, ProjectsReady, ReferenceItem, SocketCommand, ViewMessage } from '../shared/protocol'
import type { InsertView } from './insert'
import type { EditorAccess } from './navigation'
import type { AutoOpenWorkspace, createWorkspaceSync, ProjectTarget } from './projects'
import { randomUUID } from 'node:crypto'
import { window } from 'vscode'
import { t } from '../shared/i18n'
import { isViewMessage } from '../shared/protocol'
import { createRequests } from '../shared/rpc'
import { openExternal } from './external'
import { openFile } from './navigation'

export interface HostServices {
  activity: () => void
  action: (name: ConnectionAction) => void
  editorAccess: EditorAccess
  pickWorkspace: (choices: QuickPickItem[]) => Promise<number | null>
  column: ViewColumn
  workspacePaths: () => string[]
  folderRevision: () => number
  autoOpen: () => AutoOpenWorkspace
  fileOpenMode: () => FileOpenMode
  syncProjects: ReturnType<typeof createWorkspaceSync>
  referencedFolders: () => Set<string | undefined>
}

export function createRouter(
  host: HostServices,
  channel: string,
  post: (message: HostMessage) => PromiseLike<boolean>,
  socket: (message: SocketCommand) => void,
) {
  const inserts = createRequests<Extract<ViewMessage, { type: 'insertResult' }>>(randomUUID, 5000)
  const additions = createRequests<Extract<ViewMessage, { type: 'addProjectResult' }>>(randomUUID, 60000)
  const initialRevision = host.folderRevision()
  let disposed = false
  let composer: InsertView['composer']
  let projects: ProjectTarget | undefined

  function checkProjects() {
    if (!disposed && projects)
      void post({ type: 'checkProjects', serverId: projects.serverId, folders: host.workspacePaths() })
  }

  function syncSettings() {
    if (!disposed)
      void post({ type: 'settingsChanged', fileOpenMode: host.fileOpenMode() })
  }

  async function ready(message: ProjectsReady) {
    const { serverId } = message
    if (projects && projects.serverId !== serverId)
      additions.cancel()
    const target: ProjectTarget = {
      channel,
      serverId,
      canNavigate: message.canNavigate === true,
      async add(folder, automatic, navigate, forReference) {
        if (disposed || projects !== target)
          return false
        const reply = await additions.request(
          id => post({ type: 'addProject', id, serverId, folder, automatic, navigate, forReference }),
          result => result.serverId === serverId && result.folder === folder,
        )
        if (!disposed && !forReference && reply !== null && !reply?.ok) {
          if (reply?.message)
            void window.showErrorMessage(t(`Could not add ${folder} to Paseo. ${reply.message}`, `无法将 ${folder} 添加到 Paseo。${reply.message}`))
          else if (!reply)
            void window.showWarningMessage(t(`Paseo did not confirm adding ${folder}. Try again.`, `未收到添加 ${folder} 的确认，请重试。`))
        }
        return reply?.ok === true && (forReference && reply.root ? reply.root : true)
      },
    }
    projects = target
    const paths = host.workspacePaths()
    // Catch folder changes that occurred before the listener was ready.
    if (message.folders.length !== paths.length || paths.some((path, i) => message.folders[i] !== path)) {
      checkProjects()
      return
    }
    const revision = host.folderRevision()
    const mode = host.autoOpen()
    // A shortcut opening the sidebar owns its draft and destination.
    const referenced = host.referencedFolders()
    const folders = paths.filter(folder => message.unmatched.includes(folder) && !referenced.has(folder))
    const preserveView = message.hasWorkspace || referenced.size > 0 || revision !== initialRevision
    const current = () => projects === target && host.autoOpen() === mode && host.folderRevision() === revision
    await host.syncProjects(target, folders, preserveView, mode, current)
  }

  async function receive(message: unknown) {
    if (disposed || !isViewMessage(message, channel))
      return
    switch (message.type) {
      case 'activity': return host.activity()
      case 'connectionAction': return host.action(message.action)
      case 'projectsReady': return ready(message)
      case 'pickWorkspace': {
        if (message.requestId)
          additions.extend(message.requestId, 360000)
        const index = await host.pickWorkspace(message.choices)
        if (!disposed)
          await post({ type: 'workspacePicked', id: message.id, index })
        return
      }
      case 'projectsOffline':
        if (projects?.serverId === message.serverId) {
          projects = undefined
          additions.cancel()
        }
        return
      case 'addProjectResult': return additions.complete(message)
      case 'projectNavigationError':
        if (projects?.serverId === message.serverId)
          void window.showErrorMessage(t(`Could not open ${message.folder} in Paseo. ${message.message}`, `无法在 Paseo 打开 ${message.folder}。${message.message}`))
        return
      case 'composerReady':
        composer = message.ready ? { root: message.root, targetId: message.targetId } : undefined
        return
      case 'insertResult': return inserts.complete(message)
      case 'openExternal': return openExternal(message.url)
      case 'openFile': {
        const { id } = message
        const expires = Date.now() + 295000
        if (!await post({ type: 'editorPending', id }) || disposed)
          return
        const result = await openFile(message, host.editorAccess, host.workspacePaths(), host.column, () => !disposed && Date.now() < expires, host.fileOpenMode())
        if (!disposed)
          await post({ type: 'editorResult', id, ...result })
        return
      }
      default: return socket(message)
    }
  }

  return {
    receive,
    checkProjects,
    syncSettings,
    get composer() { return composer },
    get projects() { return projects },
    async insert(items: ReferenceItem[], targetId: string) {
      if (disposed || composer?.targetId !== targetId)
        return false
      const reply = await inserts.request(id => post({ type: 'insertReference', id, items, targetId }))
      return reply?.inserted === true
    },
    dispose() {
      disposed = true
      projects = undefined
      composer = undefined
      additions.cancel()
      inserts.cancel()
    },
  }
}
