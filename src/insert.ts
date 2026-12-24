import type { ProjectTarget } from './projects'
import type { ReferenceItem } from './reference'
import { dirname, relative } from 'node:path'

export interface InsertView {
  visible: () => boolean
  composer?: { root: string | null, targetId: string }
  projects?: ProjectTarget
  insert: (items: ReferenceItem[], targetId: string) => Promise<boolean>
}

export async function insertReferences(
  view: InsertView,
  items: ReferenceItem[],
  folderOf: (path: string) => string | undefined,
) {
  const initial = view.composer
  if (!view.visible() || !items.length)
    return 'unavailable'
  if (initial?.root)
    return await view.insert(items, initial.targetId) ? 'inserted' : 'failed'

  // With no active project, the first file determines the destination for the entire selection.
  const projects = view.projects
  const first = items[0].fsPath
  const destination = folderOf(first) ?? dirname(first)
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
