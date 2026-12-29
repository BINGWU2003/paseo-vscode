export function folderKey(value: string, windows: boolean) {
  const path = windows ? value.replaceAll('\\', '/').toLowerCase() : value
  return path.replace(/\/+$/, '') || '/'
}

export function closestRoots<T>(folders: string[], entries: T[], rootOf: (entry: T) => string, windows: boolean) {
  for (const folder of folders) {
    if (!folder)
      continue
    const key = folderKey(folder, windows)
    const matches: T[] = []
    let depth = 0
    for (const entry of entries) {
      const path = rootOf(entry)
      if (!path)
        continue
      const root = folderKey(path, windows)
      if (root.length < depth || (key !== root && !key.startsWith(root === '/' ? '/' : `${root}/`)))
        continue
      if (root.length > depth)
        matches.length = 0
      matches.push(entry)
      depth = root.length
    }
    if (matches.length)
      return matches
  }
  return []
}
