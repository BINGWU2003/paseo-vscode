import type { Events } from './events'
import type { InsertView } from './insert'

interface ViewState {
  visible: () => boolean
  failed?: boolean
  readonly epoch?: number
  composer?: InsertView['composer']
}

export async function resolveViewTarget<T, V extends ViewState>(
  views: ReadonlyMap<T, V>,
  active: T | undefined,
  open: () => PromiseLike<unknown>,
  sidebar: () => T | undefined,
  ready: (view: V) => boolean,
  events: Events,
  timeoutMs = 10000,
) {
  let target = active && views.get(active)?.visible() ? active : [...views].find(([, state]) => state.visible())?.[0]
  if (!target)
    await open()

  // Focus can finish before VS Code attaches the sidebar or Paseo is ready.
  let pinned: { epoch?: number, id?: string } | undefined
  const found = await events.wait(() => {
    target ??= sidebar()
    const state = target && views.get(target)
    if ((target && !state) || state?.failed)
      return null
    if (state) {
      if (pinned && (pinned.epoch !== state.epoch || (pinned.id && pinned.id !== state.composer?.targetId)))
        return null
      pinned ??= { epoch: state.epoch, id: state.composer?.targetId }
    }
    return state?.visible() && ready(state) ? target : undefined
  }, timeoutMs)
  return found ?? undefined
}

export function resolveInsertTarget<T>(
  views: ReadonlyMap<T, ViewState & Pick<InsertView, 'composer' | 'projects'>>,
  active: T | undefined,
  open: () => PromiseLike<unknown>,
  sidebar: () => T | undefined,
  events: Events,
  timeoutMs = 10000,
) {
  return resolveViewTarget(
    views,
    active,
    open,
    sidebar,
    (view) => {
      if (view.composer)
        return !!view.composer.root || !!view.projects
      return !!view.projects?.canNavigate
    },
    events,
    timeoutMs,
  )
}
