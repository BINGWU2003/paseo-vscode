import type { HostMessage } from '../../shared/protocol'
import { closestRoots } from '../../shared/paths'
import { createRequests } from '../../shared/rpc'
import { folders, onHostMessage, send, windows } from './bootstrap'

interface Project {
  projectId: string
  projectRootPath: string
  projectDisplayName: string
}

interface Workspace {
  id: string
  workspaceDirectory: string
  projectRootPath?: string | null
  name?: string
  branch?: string | null
}

interface Session {
  workspaces: Map<string, Workspace>
  projects: Map<string, Project>
}

interface ProjectActions {
  serverId: string
  canNavigate?: boolean
  session: () => Session | undefined
  open: (folder: string) => Promise<{ ok: true, project: Project } | { ok: false, error: string | null }>
  showProject: (project: Project, forReference: boolean) => void
  showWorkspace: (id: string) => void
}

type Destination = { root: string, workspace: Workspace } | { root: string, project: Project }

function destinations(session: Session | undefined) {
  const entries: Destination[] = []
  for (const workspace of session?.workspaces.values() ?? [])
    entries.push({ root: workspace.workspaceDirectory, workspace })
  for (const project of session?.projects.values() ?? [])
    entries.push({ root: project.projectRootPath, project })
  return (paths: string[]) => {
    const best = closestRoots(paths, entries, entry => entry.root, windows)
    const checkouts = best.filter(entry => 'workspace' in entry)
    return checkouts.length ? checkouts : best
  }
}

function isKnown(folder: string, session: Session | undefined, match = destinations(session)) {
  // A worktree's project root identifies a known project, not its checkout.
  return match([folder]).length > 0
    || closestRoots([folder], [...session?.workspaces.values() ?? []], w => w.projectRootPath ?? '', windows).length > 0
}

const picks = createRequests<Extract<HostMessage, { type: 'workspacePicked' }>>(() => crypto.randomUUID(), 300000)
onHostMessage((message) => {
  if (message.type === 'workspacePicked')
    picks.complete(message)
})
window.addEventListener('pagehide', picks.cancel)

// undefined means no match. null means the user declined a choice.
async function choose(matches: Destination[], requestId?: string): Promise<Destination | null | undefined> {
  if (matches.length < 2)
    return matches[0]
  const choices = matches.map(entry => 'workspace' in entry
    ? { label: entry.workspace.name || entry.workspace.id, description: entry.workspace.id, detail: entry.root }
    : { label: entry.project.projectDisplayName || entry.project.projectId, description: entry.project.projectId, detail: entry.root })
  const result = await picks.request(id => send({ type: 'pickWorkspace', id, choices, requestId }))
  return result?.index == null ? null : matches[result.index] ?? null
}

export function startupDestination(session: Session | undefined) {
  return choose(destinations(session)(folders))
}

// Installed once the daemon's workspace and project snapshot is available.
export function listenForProjects(actions: ProjectActions) {
  const { serverId } = actions
  let disposed = false
  let checks = 0
  let queue = Promise.resolve()
  async function add(request: Extract<HostMessage, { type: 'addProject' }>, check: number) {
    if (disposed)
      return
    const { id, folder, automatic, navigate, forReference = false } = request
    const reply = { type: 'addProjectResult', serverId, folder, id } as const
    let root: string | undefined
    let show: () => void
    try {
      const session = actions.session()
      if (automatic && (!folders.includes(folder) || isKnown(folder, session))) {
        send({ ...reply, ok: folders.includes(folder) })
        return
      }
      let destination = await choose(destinations(session)([folder]), id)
      if (disposed)
        return
      if (destination === null) {
        send({ ...reply, ok: false })
        return
      }
      if (!destination) {
        const result = await actions.open(folder)
        if (!result.ok)
          throw new Error(result.error || 'Unable to register the folder with Paseo.')
        destination = { root: result.project.projectRootPath, project: result.project }
      }
      root = destination.root
      const selected = destination
      show = 'workspace' in selected
        ? () => actions.showWorkspace(selected.workspace.id)
        : () => actions.showProject(selected.project, forReference)
    }
    catch (error) {
      if (!disposed)
        send({ ...reply, ok: false, message: error instanceof Error ? error.message : String(error) })
      return
    }
    if (disposed)
      return
    // Registration succeeded. Navigation can synchronously unmount this listener.
    send({ ...reply, ok: true, ...(forReference && { root }) })
    if (!navigate || (automatic && check !== checks))
      return
    try {
      show()
    }
    catch (error) {
      if (!disposed)
        send({ type: 'projectNavigationError', serverId, folder, message: error instanceof Error ? error.message : String(error) })
    }
  }
  function receive(data: HostMessage) {
    if (!('serverId' in data) || data.serverId !== serverId)
      return
    if (data.type === 'checkProjects') {
      checks++
      // The editor and startup route also use this array from bootstrap.
      folders.splice(0, folders.length, ...data.folders)
      ready()
    }
    if (data.type === 'addProject') {
      const check = checks
      queue = queue.then(() => add(data, check))
    }
  }
  function ready() {
    const snapshot = actions.session()
    const match = destinations(snapshot)
    send({
      type: 'projectsReady',
      canNavigate: actions.canNavigate === true,
      serverId,
      folders: [...folders],
      unmatched: folders.filter(folder => !isKnown(folder, snapshot, match)),
      hasWorkspace: match(folders).length > 0,
    })
  }
  const unsubscribe = onHostMessage(receive)
  ready()
  return () => {
    disposed = true
    unsubscribe()
    send({ type: 'projectsOffline', serverId })
  }
}
