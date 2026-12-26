import type { Uri } from 'vscode'
import { expect, it, vi } from 'vitest'
import { createWorkspaceSync, hostFolder } from '../src/projects'

function target(serverId = 'local') {
  return { serverId, channel: 'test', add: vi.fn(async () => true) }
}

it('accepts workspace host paths and ignores virtual and foreign folders', () => {
  const uri = (scheme: string, authority = '') => ({ scheme, authority, fsPath: '/repo' }) as Uri
  expect(hostFolder(uri('file'))).toBe('/repo')
  for (const host of ['wsl+Ubuntu', 'ssh-remote+dev']) {
    expect(hostFolder(uri('vscode-remote', host), host)).toBe('/repo')
    expect(hostFolder(uri('vscode-remote', host), 'other')).toBeUndefined()
  }
  expect(hostFolder(uri('git'))).toBeUndefined()
})

it('shares prompts across views, skips declined folders and preserves a matched workspace', async () => {
  const prompt = vi.fn(async (path: string) => path !== '/skip')
  const sync = createWorkspaceSync(prompt)
  const sidebar = target()
  const panel = target()
  const run = (view: typeof sidebar) => sync(view, ['/skip', '/add'], true, 'prompt', () => true)
  await Promise.all([run(sidebar), run(panel)])
  await run(panel)
  expect(prompt).toHaveBeenCalledTimes(2)
  expect(sidebar.add).toHaveBeenCalledExactlyOnceWith('/add', true, false)
  expect(panel.add).not.toHaveBeenCalled()
})

it('honors never and always without prompting, navigating only to the first new project', async () => {
  const prompt = vi.fn()
  const sync = createWorkspaceSync(prompt)
  const view = target()
  const paths = ['/a', '/b']
  await sync(view, paths, false, 'never', () => true)
  expect(view.add).not.toHaveBeenCalled()
  await sync(view, paths, false, 'always', () => true)
  expect(view.add.mock.calls).toEqual([['/a', true, true], ['/b', true, false]])
  expect(prompt).not.toHaveBeenCalled()
})

it('discards stale views and keeps decisions separate between daemons', async () => {
  let current = true
  const prompt = vi.fn(async () => {
    current = false
    return true
  })
  const sync = createWorkspaceSync(prompt)
  const old = target()
  await sync(old, ['/repo'], false, 'prompt', () => current)
  expect(old.add).not.toHaveBeenCalled()
  const other = target('other')
  await sync(other, ['/repo'], false, 'prompt', () => true)
  expect(prompt).toHaveBeenCalledTimes(2)
  expect(other.add).toHaveBeenCalledOnce()
})

it('shares a pending registration across views and allows a retry after failure', async () => {
  const sync = createWorkspaceSync(async () => true)
  const sidebar = target()
  const panel = target()
  let finish!: (ok: boolean) => void
  sidebar.add.mockImplementationOnce(() => new Promise<boolean>((resolve) => {
    finish = resolve
  }))
  const run = (view: typeof sidebar) => sync(view, ['/repo'], false, 'always', () => true)
  const first = run(sidebar)
  await run(panel)
  expect(panel.add).not.toHaveBeenCalled()
  finish(false)
  await first
  await run(panel)
  expect(panel.add).toHaveBeenCalledExactlyOnceWith('/repo', true, true)
  await run(sidebar)
  expect(sidebar.add).toHaveBeenCalledOnce()
})

it('does not navigate twice when concurrent views add multiple folders', async () => {
  const sync = createWorkspaceSync(async () => true)
  const views = [target(), target()]
  await Promise.all(views.map(view => sync(view, ['/a', '/b'], false, 'always', () => true)))
  const calls = views.flatMap(view => view.add.mock.calls)
  expect(calls).toHaveLength(2)
  expect(calls).toContainEqual(['/a', true, true])
  expect(calls).toContainEqual(['/b', true, false])
})
