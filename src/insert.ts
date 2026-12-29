import type { Events } from './events'
import type { ProjectTarget } from './projects'
import type { ReferenceItem } from './reference'
import { dirname, isAbsolute, relative, sep } from 'node:path'

export interface InsertView {
  events: Events
  readonly epoch?: number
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
  const epoch = view.epoch
  const initial = view.composer
  if (!view.visible() || !items.length)
    return 'unavailable'
  if (initial?.root)
    return (await view.insert(items, initial.targetId)) ? 'inserted' : 'failed'

  // With no active project, the first file determines the destination for the entire selection.
  const projects = view.projects
  const first = items[0].fsPath
  const destination = folderOf(first) ?? dirname(first)
  const result = await projects?.add(destination, false, true, true)
  if (!projects || !result)
    return 'unavailable'
  const root = typeof result === 'string' ? result : destination
  const child = relative(root, destination)
  if (!isAbsolute(root) || child === '..' || child.startsWith(`..${sep}`) || isAbsolute(child))
    return 'unavailable'
  // Navigation is asynchronous. Never send to the old draft or an intermediate route.
  const target = await view.events.wait(() => {
    if (
      !view.visible()
      || view.epoch !== epoch
      || (view.projects && (view.projects.channel !== projects.channel || view.projects.serverId !== projects.serverId))
    ) {
      return null
    }
    const next = view.composer
    if (next && next !== initial && next.root && !relative(next.root, root))
      return next.targetId
  })
  if (!target || view.epoch !== epoch || view.composer?.targetId !== target)
    return 'unavailable'
  return (await view.insert(items, target)) ? 'inserted' : 'failed'
}
