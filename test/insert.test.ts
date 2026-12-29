import { afterEach, expect, it, vi } from 'vitest'
import { createEvents } from '../src/events'
import { insertReferences } from '../src/insert'

const items = [{ fsPath: '/repo/src/a.ts', relativePath: 'src/a.ts', startLine: 2, endLine: 4 }]
const folder = () => '/repo'

function view(root: string | null) {
  return {
    events: createEvents(),
    visible: () => true,
    composer: { root, targetId: 'original' },
    projects: { channel: 'c', serverId: 'local', add: vi.fn(async () => true) },
    insert: vi.fn(async () => true),
  }
}

afterEach(() => {
  vi.useRealTimers()
})

it.each(['/repo/', '/other'])('adds files directly to the current draft in %s', async (root) => {
  const current = view(root)
  const lookup = vi.fn(folder)
  expect(await insertReferences(current, items, lookup)).toBe('inserted')
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(items, 'original')
  expect(lookup).not.toHaveBeenCalled()
  expect(current.projects.add).not.toHaveBeenCalled()
})

it('keeps a multi-project selection together in the current conversation', async () => {
  const current = view('/repo')
  const files = [...items, { fsPath: '/two/b.ts', relativePath: 'b.ts' }]
  await insertReferences(current, files, folder)
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(files, 'original')
  expect(current.projects.add).not.toHaveBeenCalled()
})

it('uses the first file’s project when unassigned and ignores intermediate destinations', async () => {
  vi.useFakeTimers()
  const current = view(null)
  const files = [...items, { fsPath: '/two/b.ts', relativePath: 'b.ts' }]
  const result = insertReferences(current, files, path => path.startsWith('/two/') ? '/two' : '/repo')
  await vi.advanceTimersByTimeAsync(100)
  expect(current.projects.add).toHaveBeenCalledExactlyOnceWith('/repo', false, true, true)
  current.composer = { root: '/two', targetId: 'wrong' }
  current.events.emit()
  await vi.advanceTimersByTimeAsync(100)
  expect(current.insert).not.toHaveBeenCalled()
  current.composer = { root: '/repo', targetId: 'new' }
  current.events.emit()
  await vi.advanceTimersByTimeAsync(100)
  expect(await result).toBe('inserted')
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(files, 'new')
})

it('waits for the resolved worktree, skipping the parent repository during navigation', async () => {
  vi.useFakeTimers()
  const current = view(null)
  const page = { ...current, projects: { ...current.projects, add: async () => '/repo/topic' } }
  const result = insertReferences(page, [{ fsPath: '/repo/topic/app/a.ts', relativePath: 'a.ts' }], () => '/repo/topic/app')
  page.composer = { root: '/repo', targetId: 'parent' }
  page.events.emit()
  await vi.advanceTimersByTimeAsync(100)
  expect(page.insert).not.toHaveBeenCalled()
  page.composer = { root: '/repo/topic', targetId: 'topic' }
  page.events.emit()
  await vi.advanceTimersByTimeAsync(11000)
  expect(await result).toBe('inserted')
  expect(page.insert).toHaveBeenCalledWith(expect.any(Array), 'topic')
})

it('never falls back to an unassigned draft after timeout', async () => {
  vi.useFakeTimers()
  const current = view(null)
  const result = insertReferences(current, items, folder)
  await vi.advanceTimersByTimeAsync(11000)
  expect(await result).toBe('unavailable')
  expect(current.projects.add).toHaveBeenCalledExactlyOnceWith('/repo', false, true, true)
  expect(current.insert).not.toHaveBeenCalled()
})

it('does not switch projects if the current input rejects the reference', async () => {
  const current = view('/other')
  current.insert.mockResolvedValueOnce(false)
  expect(await insertReferences(current, items, folder)).toBe('failed')
  expect(current.projects.add).not.toHaveBeenCalled()
})

it('opens a standalone file’s parent when Paseo has no active chat page', async () => {
  const current = view(null)
  const page = { ...current, composer: undefined }
  current.projects.add.mockImplementationOnce(async () => {
    Object.assign(page, { composer: { root: '/repo/src', targetId: 'fresh' } })
    return true
  })
  await insertReferences(page, items, () => undefined)
  expect(current.projects.add).toHaveBeenCalledExactlyOnceWith('/repo/src', false, true, true)
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(items, 'fresh')
})
