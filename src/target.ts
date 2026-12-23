export interface InsertViewState {
  visible: () => boolean
  composerReady: boolean
  failed?: boolean
}

export async function resolveInsertTarget<T>(
  views: ReadonlyMap<T, InsertViewState>,
  active: T | undefined,
  open: () => PromiseLike<unknown>,
  sidebar: () => T | undefined,
  timeoutMs = 10000,
) {
  let target = active && views.get(active)?.visible()
    ? active
    : [...views].find(([, state]) => state.visible())?.[0]
  if (!target)
    await open()

  // Focus can finish before VS Code attaches the sidebar or Paseo mounts its composer.
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    target ??= sidebar()
    const state = target && views.get(target)
    if (target && !state)
      return
    if (state?.failed)
      return
    if (state?.visible() && state.composerReady)
      return target
    await new Promise(resolve => setTimeout(resolve, 50))
  }
}
