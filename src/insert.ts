import type { ProjectTarget } from './projects'
import type { ReferenceItem } from './reference'
import { dirname, isAbsolute, relative, sep } from 'node:path'

export interface InsertView {
  visible: () => boolean
  composer?: { root: string | null, targetId: string }
  projects?: ProjectTarget
  insert: (items: ReferenceItem[], targetId: string) => Promise<boolean>
}

function contains(root: string, path: string) {
  const rel = relative(root, path)
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

export async function insertReferences(
  view: InsertView,
  items: ReferenceItem[],
  folderOf: (path: string) => string | undefined,
  choose: (current: string | null, alternatives: string[]) => PromiseLike<string | undefined>,
) {
  const initial = view.composer
  const projects = view.projects
  const root = initial?.root ?? null
  const alternatives = new Set<string>()
  for (const { fsPath } of items) {
    if (!root || !contains(root, fsPath))
      alternatives.add(folderOf(fsPath) ?? dirname(fsPath))
  }
  let destination = root
  if (alternatives.size) {
    destination = !root && alternatives.size === 1
      ? [...alternatives][0]
      : await choose(root, [...alternatives]) ?? null
    if (!destination)
      return 'cancelled'
  }
  if (!view.visible() || view.composer !== initial || projects?.channel !== view.projects?.channel)
    return 'unavailable'

  if (destination && destination !== root) {
    if (!projects || !await projects.add(destination, false, true, true))
      return 'unavailable'
    // Navigation is asynchronous. Never send to the old draft or an intermediate route.
    const deadline = Date.now() + 10000
    while (view.visible() && Date.now() < deadline) {
      if (view.projects && (view.projects.channel !== projects.channel || view.projects.serverId !== projects.serverId))
        return 'unavailable'
      const next = view.composer
      if (next && next !== initial && next.root && !relative(next.root, destination))
        return await view.insert(items, next.targetId) ? 'inserted' : 'failed'
      await new Promise(resolve => setTimeout(resolve, 50))
    }
    return 'unavailable'
  }
  if (!initial)
    return 'unavailable'
  return await view.insert(items, initial.targetId) ? 'inserted' : 'failed'
}
