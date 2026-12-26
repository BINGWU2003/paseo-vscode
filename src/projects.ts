import type { Uri } from 'vscode'

export type AutoOpenWorkspace = 'prompt' | 'always' | 'never'

export function hostFolder(uri: Uri, remoteAuthority?: string) {
  // A remote workspace extension normally receives file: URIs after VS Code's URI conversion.
  if (uri.scheme === 'file' || (remoteAuthority && uri.scheme === 'vscode-remote' && uri.authority === remoteAuthority))
    return uri.fsPath
}

export interface ProjectTarget {
  channel: string
  serverId: string
  canNavigate?: boolean
  // A reference may resolve to an existing checkout above the requested folder.
  add: (folder: string, automatic: boolean, navigate: boolean, forReference?: boolean) => PromiseLike<boolean | string>
}

// Sidebar and editor can receive the same initial snapshot or reconnect during a prompt.
export function createWorkspaceSync(prompt: (folder: string) => PromiseLike<boolean>) {
  const decisions = new Map<string, PromiseLike<boolean> | 'pending' | 'added'>()
  return async function sync(
    target: ProjectTarget,
    folders: string[],
    hasWorkspace: boolean,
    mode: AutoOpenWorkspace,
    current: () => boolean,
  ) {
    if (mode === 'never')
      return
    let navigate = !hasWorkspace
    for (const folder of folders) {
      if (!current())
        return
      const key = JSON.stringify([target.serverId, mode, folder])
      const decision = decisions.get(key) ?? (mode === 'always' ? Promise.resolve(true) : prompt(folder))
      decisions.set(key, decision)
      if (typeof decision !== 'string' && !await decision)
        continue
      if (!current())
        return
      // A second view may have handled this folder while both awaited the same prompt.
      if (typeof decisions.get(key) === 'string') {
        navigate = false
        continue
      }
      decisions.set(key, 'pending')
      if (await target.add(folder, true, navigate)) {
        decisions.set(key, 'added')
        navigate = false
      }
      else {
        decisions.delete(key)
      }
    }
  }
}
