import type { InsertView } from './insert'

interface ViewState {
  visible: () => boolean
  failed?: boolean
}

export async function resolveViewTarget<T, V extends ViewState>(
  views: ReadonlyMap<T, V>,
  active: T | undefined,
  open: () => PromiseLike<unknown>,
  sidebar: () => T | undefined,
  ready: (view: V) => boolean,
  timeoutMs = 10000,
) {
  let target = active && views.get(active)?.visible()
    ? active
    : [...views].find(([, state]) => state.visible())?.[0]
  if (!target)
    await open()

  // Focus can finish before VS Code attaches the sidebar or Paseo is ready.
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    target ??= sidebar()
    const state = target && views.get(target)
    if (target && !state)
      return
    if (state?.failed)
      return
    if (state?.visible() && ready(state))
      return target
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}

export function resolveInsertTarget<T>(
  views: ReadonlyMap<T, ViewState & Pick<InsertView, 'composer' | 'projects'>>,
  active: T | undefined,
  open: () => PromiseLike<unknown>,
  sidebar: () => T | undefined,
  timeoutMs = 10000,
) {
  return resolveViewTarget(views, active, open, sidebar, (view) => {
    if (view.composer)
      return !!view.composer.root || !!view.projects
    return !!view.projects?.canNavigate
  }, timeoutMs)
}
