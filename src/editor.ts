import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { createSelectionHistory } from './reference'

function contains(folder: string, file: string) {
  const rel = relative(folder, file)
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

export function createEditorAccess(confirm: (file: string) => Promise<boolean>) {
  // Only the host can grant access, scoped to one extension activation and one real path.
  const allowed = new Set<string>()
  const pending = new Map<string, Promise<boolean>>()

  async function remember(paths: string[]) {
    await Promise.all(paths.map(async (path) => {
      const file = await realpath(path).catch(() => undefined)
      if (file)
        allowed.add(file)
    }))
  }

  async function resolveEditorFile(roots: string[], root: unknown, path: unknown, options?: { workspaceOnly?: boolean }) {
    if (typeof path !== 'string' || !path || path.includes('\0'))
      throw new Error('Invalid file path.')
    const project = typeof root === 'string' && isAbsolute(root) ? root : undefined
    if (!project && !isAbsolute(path))
      throw new Error('Missing project directory.')
    const target = project ? resolve(project, path) : resolve(path)
    // Do not initiate a network connection for a path supplied by the Webview.
    if (sep === '\\' && target.startsWith('\\\\') && !allowed.has(target) && !roots.some(folder => contains(folder, target)))
      throw new Error('Unknown network path.')
    if (options?.workspaceOnly && !roots.some(folder => contains(folder, target)))
      return
    const file = await realpath(target)
    if (!(await stat(file)).isFile())
      throw new Error('Expected a regular file.')
    if (!options?.workspaceOnly && allowed.has(file))
      return file
    for (const folder of roots) {
      if (!contains(folder, target))
        continue
      const base = await realpath(folder).catch(() => undefined)
      if (base && contains(base, file))
        return target
    }
    if (options?.workspaceOnly)
      return

    let decision = pending.get(file)
    if (!decision) {
      decision = confirm(file).finally(() => pending.delete(file))
      pending.set(file, decision)
    }
    if (!await decision)
      return
    // A link may have changed while the user was reading the prompt.
    if (await realpath(target) !== file)
      throw new Error('File target changed.')
    allowed.add(file)
    return file
  }

  return { remember, resolveEditorFile, selections: createSelectionHistory() }
}
