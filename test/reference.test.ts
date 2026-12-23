import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildEditorReferences, buildFileUriReferences } from '../src/reference'
import { resolveInsertTarget } from '../src/target'

describe('reference extraction', () => {
  it('builds whole-file reference for empty selection when omitCursorLine is true, and single-line reference otherwise', () => {
    const editor = {
      document: {
        uri: { scheme: 'file', fsPath: '/workspace/src/index.ts' },
        lineAt: () => ({ text: 'export function activate() {' }),
      },
      selection: {
        start: { line: 14, character: 7 },
        end: { line: 14, character: 7 },
        isEmpty: true,
      },
    }
    expect(buildEditorReferences(editor, '/workspace', { omitCursorLine: true })).toEqual([
      { fsPath: '/workspace/src/index.ts', relativePath: 'src/index.ts' },
    ])
    expect(buildEditorReferences(editor, '/workspace')).toEqual([
      { fsPath: '/workspace/src/index.ts', relativePath: 'src/index.ts', startLine: 15, endLine: 15 },
    ])
  })

  it('falls back to whole-file reference when cursor is on a blank line', () => {
    const editor = {
      document: {
        uri: { scheme: 'file', fsPath: '/workspace/src/index.ts' },
        lineAt: () => ({ text: '   ' }),
      },
      selection: {
        start: { line: 2, character: 0 },
        end: { line: 2, character: 0 },
        isEmpty: true,
      },
    }
    expect(buildEditorReferences(editor, '/workspace')).toEqual([
      { fsPath: '/workspace/src/index.ts', relativePath: 'src/index.ts' },
    ])
  })

  it('builds line-range reference for multi-line selections and adjusts exclusive trailing newline', () => {
    const editor = {
      document: {
        uri: { scheme: 'file', fsPath: '/workspace/src/app.ts' },
      },
      selection: {
        start: { line: 9, character: 0 },
        end: { line: 12, character: 0 },
        isEmpty: false,
      },
    }
    expect(buildEditorReferences(editor, '/workspace', { omitCursorLine: true })).toEqual([
      { fsPath: '/workspace/src/app.ts', relativePath: 'src/app.ts', startLine: 10, endLine: 12 },
    ])
  })

  it('builds multi-file references from explorer URIs and rejects non-file URIs', () => {
    const uris = [
      { scheme: 'file', fsPath: '/workspace/src/daemon.ts' },
      { scheme: 'untitled', fsPath: 'Untitled-1' },
      { scheme: 'file', fsPath: '/workspace/src/index.ts' },
    ]
    expect(buildFileUriReferences(uris, () => '/workspace')).toEqual([
      { fsPath: '/workspace/src/daemon.ts', relativePath: 'src/daemon.ts' },
      { fsPath: '/workspace/src/index.ts', relativePath: 'src/index.ts' },
    ])
    expect(() => buildFileUriReferences([{ scheme: 'untitled', fsPath: 'Untitled-1' }], () => undefined)).toThrow()
  })
})

describe('resolveInsertTarget', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reveals a retained hidden sidebar', async () => {
    let visible = false
    const views = new Map([['sidebar', { visible: () => visible, composerReady: true }]])
    const open = vi.fn(async () => {
      visible = true
    })
    expect(await resolveInsertTarget(views, undefined, open, () => 'sidebar')).toBe('sidebar')
    expect(open).toHaveBeenCalledOnce()
  })

  it('uses a visible editor panel without opening the sidebar', async () => {
    const views = new Map([
      ['sidebar', { visible: () => false, composerReady: true }],
      ['panel', { visible: () => true, composerReady: true }],
    ])
    const open = vi.fn(async () => {})
    expect(await resolveInsertTarget(views, 'sidebar', open, () => 'sidebar')).toBe('panel')
    expect(open).not.toHaveBeenCalled()
  })

  it('waits for sidebar attachment and composer readiness', async () => {
    vi.useFakeTimers()
    const state = { visible: () => true, composerReady: false }
    const views = new Map<string, typeof state>()
    const result = resolveInsertTarget(views, undefined, async () => {}, () => views.keys().next().value)
    await vi.advanceTimersByTimeAsync(100)
    views.set('sidebar', state)
    const done = vi.fn()
    void result.then(done)
    await vi.advanceTimersByTimeAsync(100)
    expect(done).not.toHaveBeenCalled()
    state.composerReady = true
    await vi.advanceTimersByTimeAsync(50)
    expect(await result).toBe('sidebar')
  })

  it('stops waiting immediately if the target view fails to render', async () => {
    vi.useFakeTimers()
    const views = new Map([['sidebar', { visible: () => true, composerReady: false, failed: true }]])
    const result = resolveInsertTarget(views, undefined, async () => {}, () => 'sidebar')
    expect(await result).toBeUndefined()
  })

  it('stops waiting if no composer mounts before timeout', async () => {
    vi.useFakeTimers()
    const views = new Map([['sidebar', { visible: () => true, composerReady: false }]])
    const result = resolveInsertTarget(views, undefined, async () => {}, () => 'sidebar')
    await vi.advanceTimersByTimeAsync(10000)
    expect(await result).toBeUndefined()
  })
})
