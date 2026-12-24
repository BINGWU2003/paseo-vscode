import { channel, folders, send, windows } from './bootstrap'
import { folderKey, matchWorkspace } from './match'

interface Project {
  projectId: string
  projectRootPath: string
  projectDisplayName: string
}

interface Session {
  workspaces: Map<string, { id: string, workspaceDirectory: string, projectRootPath?: string | null }>
  projects: Map<string, Project>
}

interface ProjectActions {
  serverId: string
  canNavigate?: boolean
  session: () => Session
  open: (folder: string) => Promise<{ ok: true, project: Project } | { ok: false, error: string | null }>
  showProject: (project: Project, forReference: boolean) => void
  showWorkspace: (id: string) => void
}

function findProject(folder: string, session: Session) {
  const key = folderKey(folder, windows)
  for (const project of session.projects.values()) {
    if (folderKey(project.projectRootPath, windows) === key)
      return project
  }
}

function isKnown(folder: string, session: Session) {
  if (findProject(folder, session))
    return true
  const key = folderKey(folder, windows)
  for (const workspace of session.workspaces.values()) {
    if (folderKey(workspace.workspaceDirectory, windows) === key
      || (workspace.projectRootPath && folderKey(workspace.projectRootPath, windows) === key)) {
      return true
    }
  }
  return false
}

// Installed once the daemon's workspace and project snapshot is available.
export function listenForProjects(actions: ProjectActions) {
  const { serverId } = actions
  let disposed = false
  let queue = Promise.resolve()
  async function add(folder: string, automatic: boolean, navigate: boolean, forReference: boolean) {
    if (disposed)
      return
    try {
      const session = actions.session()
      if (automatic && (!folders.includes(folder) || isKnown(folder, session)))
        return
      const workspace = matchWorkspace([folder], session.workspaces.values(), windows)
      if (workspace) {
        actions.showWorkspace(workspace)
        return
      }
      const project = findProject(folder, session)
      if (project) {
        actions.showProject(project, forReference)
        return
      }
      const result = await actions.open(folder)
      if (!result.ok)
        throw new Error(result.error || 'Unable to register the folder with Paseo.')
      if (!disposed && navigate)
        actions.showProject(result.project, forReference)
    }
    catch (error) {
      if (!disposed)
        send({ type: 'projectError', channel, serverId, folder, message: String(error) })
    }
  }
  function receive({ data }: MessageEvent) {
    if (data?.channel !== channel || data.serverId !== serverId)
      return
    if (data.type === 'checkProjects')
      ready()
    if (data.type === 'addProject' && typeof data.folder === 'string')
      queue = queue.then(() => add(data.folder, data.automatic, data.navigate, data.forReference === true))
  }
  function ready() {
    const snapshot = actions.session()
    send({
      type: 'projectsReady',
      canNavigate: actions.canNavigate === true,
      channel,
      serverId,
      unmatched: folders.filter(folder => !isKnown(folder, snapshot)),
      hasWorkspace: !!matchWorkspace(folders, snapshot.workspaces.values(), windows),
    })
  }
  window.addEventListener('message', receive)
  ready()
  return () => {
    disposed = true
    window.removeEventListener('message', receive)
    send({ type: 'projectsOffline', channel, serverId })
  }
}
