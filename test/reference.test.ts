import type { Selection, TextDocument, TextEditor } from 'vscode'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEvents } from '../src/events'
import { buildEditorReferences, buildFileUriReferences, createSelectionHistory } from '../src/reference'
import { resolveInsertTarget } from '../src/target'

describe('reference extraction', () => {
  it('references the whole file without a selection even on a non-blank line', () => {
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
    expect(buildEditorReferences(editor, '/workspace')).toEqual([
      { fsPath: '/workspace/src/index.ts', relativePath: 'src/index.ts' },
    ])
  })

  it('references a single line when part of that line is selected', () => {
    const editor = {
      document: {
        uri: { scheme: 'file', fsPath: '/workspace/src/index.ts' },
      },
      selection: {
        start: { line: 2, character: 0 },
        end: { line: 2, character: 5 },
        isEmpty: false,
      },
    }
    expect(buildEditorReferences(editor, '/workspace')).toEqual([
      { fsPath: '/workspace/src/index.ts', relativePath: 'src/index.ts', startLine: 3, endLine: 3 },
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
    expect(buildEditorReferences(editor, '/workspace')).toEqual([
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

describe('selection history', () => {
  function editor(fsPath: string, selection: { start: { line: number, character: number }, end: { line: number, character: number }, isEmpty: boolean }, text: string) {
    return {
      document: {
        uri: { scheme: 'file', fsPath },
        getText: () => text,
      },
      selection,
    } as unknown as TextEditor
  }

  it('restores exact selections when validateRange returns an equal range and rejects clamped ranges', () => {
    const history = createSelectionHistory()
    const selection = { start: { line: 4, character: 2 }, end: { line: 4, character: 10 }, isEmpty: false }
    const [captured] = history.capture(editor('/repo/a.ts', selection, 'foo(bar)'), '/repo')
    const request = { type: 'openFile' as const, id: '1', path: 'a.ts', root: '/repo', line: 5, endLine: 5, referenceId: captured.referenceId }
    const same = {
      uri: { fsPath: '/repo/a.ts' },
      validateRange: (range: Selection) => ({ start: { ...range.start }, end: { ...range.end } }),
      getText: () => 'foo(bar)',
    } as unknown as TextDocument
    expect(history.restore(request, same)).toBe(selection)

    const clamped = {
      uri: { fsPath: '/repo/a.ts' },
      validateRange: () => ({ start: { line: 2, character: 0 }, end: { line: 2, character: 8 } }),
      getText: () => 'foo(bar)',
    } as unknown as TextDocument
    expect(history.restore(request, clamped)).toBeNull()
  })

  it('returns undefined for evicted IDs or mismatched files and line ranges', () => {
    const history = createSelectionHistory()
    const selection = { start: { line: 0, character: 0 }, end: { line: 0, character: 3 }, isEmpty: false }
    const [first] = history.capture(editor('/repo/a.ts', selection, 'abc'), '/repo')
    const doc = {
      uri: { fsPath: '/repo/b.ts' },
      validateRange: (range: Selection) => range,
      getText: () => 'abc',
    } as unknown as TextDocument
    expect(history.restore({ type: 'openFile', id: '1', path: 'b.ts', root: '/repo', line: 1, endLine: 1, referenceId: first.referenceId }, doc)).toBeUndefined()
    expect(history.restore({ type: 'openFile', id: '2', path: 'a.ts', root: '/repo', line: 2, endLine: 2, referenceId: first.referenceId }, { ...doc, uri: { fsPath: '/repo/a.ts' } } as unknown as TextDocument)).toBeUndefined()

    for (let i = 0; i < 256; i++)
      history.capture(editor('/repo/a.ts', selection, `v${i}`), '/repo')
    expect(history.restore({ type: 'openFile', id: '3', path: 'a.ts', root: '/repo', line: 1, endLine: 1, referenceId: first.referenceId }, { ...doc, uri: { fsPath: '/repo/a.ts' } } as unknown as TextDocument)).toBeUndefined()
  })
})

describe('resolveInsertTarget', () => {
  const events = createEvents()
  afterEach(() => {
    vi.useRealTimers()
  })

  it('reveals a retained hidden sidebar', async () => {
    let visible = false
    const views = new Map([['sidebar', { visible: () => visible, composer: { root: '/repo', targetId: 'id' } }]])
    const open = vi.fn(async () => {
      visible = true
    })
    expect(await resolveInsertTarget(views, undefined, open, () => 'sidebar', events)).toBe('sidebar')
    expect(open).toHaveBeenCalledOnce()
  })

  it('uses a visible editor panel without opening the sidebar', async () => {
    const views = new Map([
      ['sidebar', { visible: () => false, composer: { root: '/repo', targetId: 'id' } }],
      ['panel', { visible: () => true, composer: { root: '/repo', targetId: 'id' } }],
    ])
    const open = vi.fn(async () => {})
    expect(await resolveInsertTarget(views, 'sidebar', open, () => 'sidebar', events)).toBe('panel')
    expect(open).not.toHaveBeenCalled()
  })

  it('waits for sidebar attachment and composer readiness', async () => {
    vi.useFakeTimers()
    const state: { visible: () => boolean, composer?: { root: string, targetId: string } } = { visible: () => true }
    const views = new Map<string, typeof state>()
    const result = resolveInsertTarget(views, undefined, async () => {}, () => views.keys().next().value, events)
    await vi.advanceTimersByTimeAsync(100)
    views.set('sidebar', state)
    const done = vi.fn()
    void result.then(done)
    await vi.advanceTimersByTimeAsync(100)
    expect(done).not.toHaveBeenCalled()
    state.composer = { root: '/repo', targetId: 'id' }
    events.emit()
    await vi.advanceTimersByTimeAsync(50)
    expect(await result).toBe('sidebar')
  })

  it('stops waiting immediately if the target view fails to render', async () => {
    vi.useFakeTimers()
    const views = new Map([['sidebar', { visible: () => true, composer: undefined, failed: true }]])
    const result = resolveInsertTarget(views, undefined, async () => {}, () => 'sidebar', events)
    expect(await result).toBeUndefined()
  })

  it('stops waiting if no composer mounts before timeout', async () => {
    vi.useFakeTimers()
    const views = new Map([['sidebar', { visible: () => true, composer: undefined }]])
    const result = resolveInsertTarget(views, undefined, async () => {}, () => 'sidebar', events)
    await vi.advanceTimersByTimeAsync(10000)
    expect(await result).toBeUndefined()
  })
})
