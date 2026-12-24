import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

function stubWebview(folders: string[] = [], windows = false) {
  const postMessage = vi.fn()
  const config = { assetBase: 'https://resource/web', endpoint: '127.0.0.1:6789', folders, windows, channel: 'test' }
  const document = Object.assign(new EventTarget(), { querySelector: () => ({ content: JSON.stringify(config) }) })
  vi.stubGlobal('document', document)
  vi.stubGlobal('acquireVsCodeApi', () => ({ postMessage }))
  vi.stubGlobal('history', { replaceState: vi.fn() })
  vi.stubGlobal('location', { search: '', hash: '' })
  vi.stubGlobal('__PASEO_INITIAL_DAEMON_CONNECTION__', undefined)
  return postMessage
}

it('reports only unknown directories and handles manual selection and stale project requests', async () => {
  const send = stubWebview(['D:/Repo/', 'D:/checkout', 'D:/tree', 'D:/new'], true)
  vi.stubGlobal('window', new EventTarget())
  const { listenForProjects } = await import('../webview/vscode/projects')
  const project = { projectId: 'id', projectRootPath: 'd:\\repo', projectDisplayName: 'repo' }
  const session = {
    projects: new Map([['id', project]]),
    workspaces: new Map([['w', { id: 'w', workspaceDirectory: 'd:/tree', projectRootPath: 'd:/checkout' }]]),
  }
  const open = vi.fn(async (folder: string) => ({ ok: true as const, project: { ...project, projectRootPath: folder } }))
  const showProject = vi.fn()
  const showWorkspace = vi.fn()
  const stop = listenForProjects({ serverId: 'local', session: () => session, open, showProject, showWorkspace })
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'projectsReady', unmatched: ['D:/new'], hasWorkspace: true }))
  function add(folder: string, automatic = false, channel = 'test') {
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'addProject', serverId: 'local', channel, automatic, folder, navigate: true },
    }))
  }
  add('D:/old', false, 'stale')
  add('D:/Repo/', true)
  add('D:/outside', true)
  add('D:/tree')
  add('D:/Repo/')
  add('D:/manual')
  await vi.waitFor(() => expect(showProject).toHaveBeenCalledTimes(2))
  expect(showProject).toHaveBeenNthCalledWith(1, project, false)
  expect(showWorkspace).toHaveBeenCalledExactlyOnceWith('w')
  expect(open).toHaveBeenCalledExactlyOnceWith('D:/manual')
  stop()
  expect(send).toHaveBeenLastCalledWith({ type: 'projectsOffline', channel: 'test', serverId: 'local' })
})

it('opens the file project for a reference without creating a workspace', async () => {
  const send = stubWebview(['/repo'], true)
  vi.stubGlobal('window', new EventTarget())
  const { listenForProjects } = await import('../webview/vscode/projects')
  const project = { projectId: 'p', projectRootPath: 'D:/Fresh', projectDisplayName: 'Fresh' }
  const open = vi.fn(async () => ({ ok: true as const, project }))
  const showWorkspace = vi.fn()
  const showProject = vi.fn()
  const session = {
    projects: new Map(),
    workspaces: new Map([['old', { id: 'old', workspaceDirectory: 'D:/Repo' }]]),
  }
  const stop = listenForProjects({ serverId: 'local', session: () => session, open, showProject, showWorkspace })
  function switchTo(folder: string) {
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'addProject', channel: 'test', serverId: 'local', folder, navigate: true, forReference: true },
    }))
  }
  switchTo('d:\\repo')
  switchTo('D:/Fresh')
  await vi.waitFor(() => expect(showProject).toHaveBeenCalledExactlyOnceWith(project, true))
  expect(open).toHaveBeenCalledExactlyOnceWith('D:/Fresh')
  expect(showWorkspace).toHaveBeenCalledExactlyOnceWith('old')
  expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'projectError' }))
  stop()
})

it('asks the host to open web links without launching other protocols', async () => {
  const postMessage = stubWebview()
  const { openExternal } = await import('../webview/vscode/bootstrap')
  const url = 'https://github.com/getpaseo/paseo'
  openExternal(url)
  openExternal('command:workbench.action.closeWindow')
  openExternal('file:///tmp/foo')
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'openExternal', url })
})

it('stops only anchor clicks already handled by Paseo from reaching the VS Code window', async () => {
  stubWebview()
  await import('../webview/vscode/bootstrap')
  class Target {
    constructor(readonly inLink: boolean) {}
    closest(selector: string) {
      return this.inLink && selector === 'a[href]' ? this : null
    }
  }
  vi.stubGlobal('Element', Target)
  function click(inLink: boolean, handled: boolean) {
    const event = new Event('click', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'target', { value: new Target(inLink) })
    if (handled)
      event.preventDefault()
    const stop = vi.spyOn(event, 'stopPropagation')
    document.dispatchEvent(event)
    return stop
  }
  expect(click(true, true)).toHaveBeenCalledOnce()
  expect(click(true, false)).not.toHaveBeenCalled()
  expect(click(false, true)).not.toHaveBeenCalled()
})

it('routes socket events by ID and serializes just the selected bytes of a binary frame', async () => {
  const postMessage = stubWebview()
  const host = new EventTarget()
  const load = vi.fn()
  vi.stubGlobal('__loadBundleAsync', load)
  vi.stubGlobal('window', host)
  const { createAppWebSocketFactory } = await import('../webview/runtime/websocket-factory.vscode')
  await Reflect.get(globalThis, '__loadBundleAsync')('/_expo/language.js')
  expect(load).toHaveBeenCalledWith('https://resource/web/_expo/language.js')
  const create = createAppWebSocketFactory()
  const url = 'ws://127.0.0.1:6789/ws'
  const socket = create(url)
  const other = create(url)
  const notify = (type: string, data?: unknown) => host.dispatchEvent(new MessageEvent('message', {
    data: { id: socket.id, type, data, code: 1000, reason: '' },
  }))
  expect(postMessage).toHaveBeenCalledWith({ type: 'connect', id: socket.id, data: url })
  notify('open')
  expect(socket.readyState).toBe(1)
  expect(other.readyState).toBe(0)
  socket.send(Uint8Array.of(0, 1, 2, 3).subarray(1, 3))
  expect(postMessage).toHaveBeenCalledWith({ type: 'send', id: socket.id, data: Uint8Array.of(1, 2).buffer })
  const receive = vi.fn()
  socket.addEventListener('message', receive)
  notify('message', 'ping')
  expect(receive.mock.calls[0][0].data).toBe('ping')
  socket.close()
  expect(postMessage).toHaveBeenCalledWith({ type: 'close', id: socket.id })
  notify('close')
  notify('message', 'late')
  expect(socket.readyState).toBe(3)
  expect(receive).toHaveBeenCalledTimes(1)
})

it('resolves workspace paths and bridges composer file and selection attachments', async () => {
  const postMessage = stubWebview()
  const host = new EventTarget()
  vi.stubGlobal('window', host)
  const { registerComposerInsert, resolveWorkspacePath, toAttachments } = await import('../webview/vscode/insert')

  expect(resolveWorkspacePath({ fsPath: 'D:\\Code\\app\\src\\index.ts', relativePath: 'src/index.ts' }, 'd:/code/app/', true)).toBe('src/index.ts')
  expect(resolveWorkspacePath({ fsPath: '/Code/app/src/index.ts', relativePath: 'fallback.ts' }, '/code/app', false)).toBe('/Code/app/src/index.ts')
  expect(toAttachments([
    { fsPath: '/repo/src/a.ts', relativePath: 'src/a.ts' },
    { fsPath: '/repo/src/b.ts', relativePath: 'src/b.ts', startLine: 10, endLine: 20 },
    { fsPath: '/other/src/a.ts', relativePath: 'src/a.ts' },
  ], '/repo', false)).toEqual([
    { path: 'src/a.ts', selection: { kind: 'whole_file' } },
    { path: 'src/b.ts', selection: { kind: 'line_range', startLine: 10, endLine: 20 } },
    { path: '/other/src/a.ts', selection: { kind: 'whole_file' } },
  ])

  const received: unknown[] = []
  const unregister = registerComposerInsert('/repo', async (attachments) => {
    received.push(attachments)
    return true
  })
  const { targetId } = postMessage.mock.lastCall![0]
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'composerReady', ready: true, root: '/repo', targetId: expect.any(String) })

  host.dispatchEvent(new MessageEvent('message', {
    data: {
      type: 'insertReference',
      targetId,
      id: 'req-1',
      items: [{ fsPath: '/repo/src/index.ts', relativePath: 'src/index.ts', startLine: 3, endLine: 8 }],
    },
  }))
  await expect.poll(() => postMessage.mock.calls.at(-1)?.[0]).toEqual({ type: 'insertResult', id: 'req-1', inserted: true })
  expect(received).toEqual([[{ path: 'src/index.ts', selection: { kind: 'line_range', startLine: 3, endLine: 8 } }]])

  const stop = registerComposerInsert('/other', async () => {
    throw new Error('Stale reference reached another project')
  })
  unregister()
  host.dispatchEvent(new MessageEvent('message', {
    data: { type: 'insertReference', id: 'stale', targetId, items: [{ fsPath: '/repo/a.ts' }] },
  }))
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'insertResult', id: 'stale', inserted: false })
  stop()
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'composerReady', ready: false })
  host.dispatchEvent(new MessageEvent('message', {
    data: { type: 'insertReference', id: 'req-2', items: [{ fsPath: '/repo/src/index.ts', relativePath: 'src/index.ts' }] },
  }))
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'insertResult', id: 'req-2', inserted: false })
})

it('waits for file confirmation and skips preview on cancellation but falls back on errors', async () => {
  vi.useFakeTimers()
  const postMessage = stubWebview()
  vi.stubGlobal('window', new EventTarget())
  const { openEditor } = await import('../webview/vscode/editor')
  const preview = vi.fn()
  openEditor(null, { path: '/other/app.ts' }, preview)
  const { id } = postMessage.mock.lastCall![0]
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'editorPending', id } }))
  vi.advanceTimersByTime(10000)
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'editorResult', id, opened: false, cancelled: true } }))
  expect(preview).not.toHaveBeenCalled()

  openEditor('/repo', { path: 'missing.ts' }, preview)
  const next = postMessage.mock.lastCall![0]
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'editorResult', id: next.id, opened: false } }))
  expect(preview).toHaveBeenCalledOnce()
})

it('formats line ranges, parses sent subtitles, and opens workspace file chips with endLine', async () => {
  const postMessage = stubWebview()
  const host = new EventTarget()
  vi.stubGlobal('window', host)
  const { formatLineRange, openWorkspaceFile, parseWorkspaceFileSubtitle } = await import('../webview/vscode/editor')
  const { registerComposerInsert } = await import('../webview/vscode/insert')

  expect(formatLineRange(18, 27)).toBe('L18-27')
  expect(formatLineRange(18, 18)).toBe('L18')
  expect(formatLineRange(undefined, undefined)).toBe('')
  expect(parseWorkspaceFileSubtitle('src/reference.ts · 18-27')).toEqual({
    path: 'src/reference.ts',
    lineStart: 18,
    lineEnd: 27,
  })
  expect(parseWorkspaceFileSubtitle('src/reference.ts')).toEqual({ path: 'src/reference.ts' })

  const unregister = registerComposerInsert('/repo', async () => true)
  openWorkspaceFile({ path: 'src/reference.ts', lineStart: 18, lineEnd: 27 })
  expect(postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
    type: 'openFile',
    root: '/repo',
    path: 'src/reference.ts',
    line: 18,
    endLine: 27,
  }))
  unregister()
})
