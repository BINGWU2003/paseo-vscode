export function folderKey(value: string, windows: boolean) {
  const path = windows ? value.replaceAll('\\', '/').toLowerCase() : value
  return path.replace(/\/+$/, '') || '/'
}

export function matchWorkspace(folders: string[], workspaces: Iterable<{ id: string, workspaceDirectory: string }>, windows: boolean) {
  const entries = [...workspaces]
  for (const folder of folders) {
    const match = entries.find(w => w.workspaceDirectory && folderKey(w.workspaceDirectory, windows) === folderKey(folder, windows))
    if (match)
      return match.id
  }
  return null
}
