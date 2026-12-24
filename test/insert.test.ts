import { afterEach, expect, it, vi } from 'vitest'
import { insertReferences } from '../src/insert'

const items = [{ fsPath: '/repo/src/a.ts', relativePath: 'src/a.ts', startLine: 2, endLine: 4 }]
const folder = () => '/repo'
const choose = vi.fn()

function view(root: string | null) {
  return {
    visible: () => true,
    composer: { root, targetId: 'original' },
    projects: { channel: 'c', serverId: 'local', add: vi.fn(async () => true) },
    insert: vi.fn(async () => true),
  }
}

afterEach(() => {
  choose.mockReset()
  vi.useRealTimers()
})

it('keeps a matching conversation or new draft, including files outside VS Code folders', async () => {
  const current = view('/repo/')
  await insertReferences(current, items, () => undefined, choose)
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(items, 'original')
  expect(current.projects.add).not.toHaveBeenCalled()
  expect(choose).not.toHaveBeenCalled()
})

it('asks before crossing project boundaries, including sibling names with a shared prefix', async () => {
  const current = view('/rep')
  choose.mockResolvedValueOnce(undefined)
  await insertReferences(current, items, folder, choose)
  expect(choose).toHaveBeenCalledWith('/rep', ['/repo'])
  expect(current.insert).not.toHaveBeenCalled()
  expect(current.projects.add).not.toHaveBeenCalled()
  choose.mockResolvedValueOnce('/rep')
  await insertReferences(current, items, folder, choose)
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(items, 'original')
})

it('waits for the selected project and ignores intermediate destinations', async () => {
  vi.useFakeTimers()
  const current = view('/other')
  choose.mockResolvedValueOnce('/repo')
  const result = insertReferences(current, items, folder, choose)
  await vi.advanceTimersByTimeAsync(100)
  expect(current.projects.add).toHaveBeenCalledExactlyOnceWith('/repo', false, true, true)
  current.composer = { root: '/', targetId: 'wrong' }
  await vi.advanceTimersByTimeAsync(100)
  expect(current.insert).not.toHaveBeenCalled()
  current.composer = { root: '/repo', targetId: 'new' }
  await vi.advanceTimersByTimeAsync(100)
  await result
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(items, 'new')
})

it('opens the file project from an unassigned draft and never falls back after timeout', async () => {
  vi.useFakeTimers()
  const current = view(null)
  const result = insertReferences(current, items, folder, choose)
  await vi.advanceTimersByTimeAsync(11000)
  expect(await result).toBe('unavailable')
  expect(choose).not.toHaveBeenCalled()
  expect(current.projects.add).toHaveBeenCalledExactlyOnceWith('/repo', false, true, true)
  expect(current.insert).not.toHaveBeenCalled()
})

it('aborts when the destination changes while choosing', async () => {
  const current = view('/other')
  choose.mockImplementationOnce(async () => {
    current.composer = { root: '/other', targetId: 'replaced' }
    return '/other'
  })
  await insertReferences(current, items, folder, choose)
  expect(current.insert).not.toHaveBeenCalled()
})

it('asks once for the destination of a multi-root selection', async () => {
  const current = view('/current')
  const files = [...items, { fsPath: '/two/b.ts', relativePath: 'b.ts' }]
  choose.mockResolvedValueOnce('/current')
  await insertReferences(current, files, path => path.startsWith('/two/') ? '/two' : '/repo', choose)
  expect(choose).toHaveBeenCalledExactlyOnceWith('/current', ['/repo', '/two'])
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(files, 'original')
})

it('opens a standalone file’s parent when Paseo has no active chat page', async () => {
  const current = view(null)
  const page = { ...current, composer: undefined }
  current.projects.add.mockImplementationOnce(async () => {
    Object.assign(page, { composer: { root: '/repo/src', targetId: 'fresh' } })
    return true
  })
  await insertReferences(page, items, () => undefined, choose)
  expect(current.projects.add).toHaveBeenCalledExactlyOnceWith('/repo/src', false, true, true)
  expect(current.insert).toHaveBeenCalledExactlyOnceWith(items, 'fresh')
})
