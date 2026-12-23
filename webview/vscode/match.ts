export function matchWorkspace(folders: string[], workspaces: Iterable<{ id: string, workspaceDirectory: string }>, windows: boolean) {
  const normalize = (value: string) => {
    const path = windows ? value.replaceAll('\\', '/').toLowerCase() : value
    return path.replace(/\/+$/, '') || '/'
  }
  const entries = [...workspaces]
  for (const folder of folders) {
    const match = entries.find(w => w.workspaceDirectory && normalize(w.workspaceDirectory) === normalize(folder))
    if (match)
      return match.id
  }
  return null
}
