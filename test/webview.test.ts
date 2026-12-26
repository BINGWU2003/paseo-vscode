import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetModules()
})

function stubWebview(folders: string[] = [], windows = false, fileOpenMode?: string) {
  vi.stubGlobal('window', new EventTarget())
  const postMessage = vi.fn()
  const config = { assetBase: 'https://resource/web', endpoint: '127.0.0.1:6789', folders, windows, channel: 'test', ...(fileOpenMode ? { fileOpenMode } : {}) }
  const document = Object.assign(new EventTarget(), { getElementById: () => null, querySelector: () => ({ content: JSON.stringify(config) }) })
  vi.stubGlobal('document', document)
  vi.stubGlobal('acquireVsCodeApi', () => ({ postMessage }))
  vi.stubGlobal('history', { replaceState: vi.fn() })
  vi.stubGlobal('location', { search: '', hash: '' })
  vi.stubGlobal('__PASEO_INITIAL_DAEMON_CONNECTION__', undefined)
  return postMessage
}

it('shows connection status only for the current channel and forwards recovery actions', async () => {
  const send = stubWebview()
  const panel = Object.assign(new EventTarget(), { dataset: { state: 'connecting' } })
  vi.stubGlobal('document', Object.assign(document, { getElementById: () => panel }))
  await import('../webview/vscode/bootstrap')
  const update = (state: string, channel = 'test') => window.dispatchEvent(new MessageEvent('message', {
    data: { type: 'connectionState', state, channel },
  }))
  update('online', 'old')
  expect(panel.dataset.state).toBe('connecting')
  update('online')
  expect(panel.dataset.state).toBe('online')
  update('incorrect')
  expect(panel.dataset.state).toBe('incorrect')
  Object.assign(panel, { closest: () => ({ dataset: { action: 'password' } }) })
  panel.dispatchEvent(new Event('click'))
  expect(send).toHaveBeenLastCalledWith({ type: 'connectionAction', action: 'password', channel: 'test' })
})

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
      data: { type: 'addProject', serverId: 'local', channel, automatic, folder, navigate: true, id: folder },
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

it('rechecks changed folders without navigating and uses the new root for attachments', async () => {
  const send = stubWebview(['/old'])
  vi.stubGlobal('window', new EventTarget())
  const { listenForProjects } = await import('../webview/vscode/projects')
  const { openWorkspaceFile } = await import('../webview/vscode/editor')
  const showProject = vi.fn()
  const open = vi.fn(async () => ({ ok: true as const, project: { projectId: 'p', projectRootPath: '/new', projectDisplayName: 'new' } }))
  const stop = listenForProjects({
    serverId: 'local',
    session: () => ({ workspaces: new Map(), projects: new Map() }),
    open,
    showProject,
    showWorkspace: vi.fn(),
  })
  const post = (data: object) => window.dispatchEvent(new MessageEvent('message', {
    data: { channel: 'test', serverId: 'local', ...data },
  }))
  post({ type: 'checkProjects', folders: ['/new'] })
  post({ type: 'checkProjects', channel: 'stale', folders: ['/old'] })
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'projectsReady', folders: ['/new'], unmatched: ['/new'] }))
  post({ type: 'addProject', automatic: true, folder: '/old', id: 'late', navigate: true })
  post({ type: 'addProject', automatic: true, folder: '/new', id: 'current', navigate: false })
  await vi.waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith('/new'))
  expect(showProject).not.toHaveBeenCalled()
  openWorkspaceFile({ path: 'file.ts' })
  const request = send.mock.lastCall![0]
  expect(request.root).toBe('/new')
  post({ type: 'editorResult', id: request.id, opened: true, cancelled: false })
  stop()
})

it('does not let an earlier automatic add take over the view after folders change', async () => {
  const send = stubWebview(['/repo'])
  vi.stubGlobal('window', new EventTarget())
  const { listenForProjects } = await import('../webview/vscode/projects')
  const post = (data: object) => window.dispatchEvent(new MessageEvent('message', {
    data: { channel: 'test', serverId: 'local', ...data },
  }))
  const showProject = vi.fn()
  const stop = listenForProjects({
    serverId: 'local',
    session: () => ({ workspaces: new Map(), projects: new Map() }),
    open: async () => {
      post({ type: 'checkProjects', folders: ['/repo', '/other'] })
      return { ok: true, project: { projectId: 'p', projectRootPath: '/repo', projectDisplayName: 'repo' } }
    },
    showProject,
    showWorkspace: vi.fn(),
  })
  post({ type: 'addProject', automatic: true, folder: '/repo', id: 'first', navigate: true })
  await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'addProjectResult', ok: true })))
  expect(showProject).not.toHaveBeenCalled()
  stop()
})

it('reports the daemon result for each automatic add, including a retry', async () => {
  const send = stubWebview(['/repo'])
  vi.stubGlobal('window', new EventTarget())
  const { listenForProjects } = await import('../webview/vscode/projects')
  const project = { projectId: 'p', projectRootPath: '/repo', projectDisplayName: 'repo' }
  let offline = true
  const stop = listenForProjects({
    serverId: 'local',
    session: () => ({ projects: new Map(), workspaces: new Map() }),
    open: async () => {
      if (!offline)
        return { ok: true, project }
      offline = false
      return { ok: false, error: 'offline' }
    },
    showProject: vi.fn(),
    showWorkspace: vi.fn(),
  })
  for (const id of ['first', 'retry']) {
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'addProject', serverId: 'local', channel: 'test', automatic: true, navigate: false, folder: '/repo', id },
    }))
  }
  const result = { type: 'addProjectResult', channel: 'test', serverId: 'local', folder: '/repo' }
  await vi.waitFor(() => expect(send).toHaveBeenCalledWith({ ...result, id: 'retry', ok: true }))
  expect(send).toHaveBeenCalledWith({ ...result, id: 'first', ok: false, message: 'offline' })
  stop()
})

it('acknowledges a successful project switch before navigation unmounts the listener', async () => {
  const send = stubWebview(['/repo'])
  const { listenForProjects } = await import('../webview/vscode/projects')
  const stop = listenForProjects({
    serverId: 'local',
    session: () => ({ workspaces: new Map(), projects: new Map() }),
    open: async () => ({ ok: true, project: { projectId: 'p', projectRootPath: '/repo', projectDisplayName: 'repo' } }),
    showProject: () => stop(),
    showWorkspace: vi.fn(),
  })
  window.dispatchEvent(new MessageEvent('message', {
    data: { type: 'addProject', id: 'manual', channel: 'test', serverId: 'local', folder: '/repo', automatic: false, navigate: true },
  }))
  await vi.waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'projectsOffline' })))
  expect(send).toHaveBeenNthCalledWith(2, expect.objectContaining({ type: 'addProjectResult', id: 'manual', ok: true }))
})

it('keeps processing project requests after a navigation error without replying twice', async () => {
  const send = stubWebview()
  const { listenForProjects } = await import('../webview/vscode/projects')
  const stop = listenForProjects({
    serverId: 'local',
    session: () => ({ workspaces: new Map(), projects: new Map() }),
    open: async folder => ({ ok: true, project: { projectId: folder, projectRootPath: folder, projectDisplayName: folder } }),
    showProject: vi.fn().mockImplementationOnce(() => {
      throw new Error('Navigation failed')
    }),
    showWorkspace: vi.fn(),
  })
  for (const folder of ['/a', '/b']) {
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'addProject', id: folder, channel: 'test', serverId: 'local', folder, automatic: false, navigate: true },
    }))
  }
  await vi.waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'addProjectResult', id: '/b', ok: true })))
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'projectNavigationError', folder: '/a', message: 'Navigation failed' }))
  expect(send.mock.calls.filter(([message]) => message.type === 'addProjectResult')).toHaveLength(2)
  stop()
})

it('waits for a native choice between equally deep checkouts and respects cancellation', async () => {
  const send = stubWebview(['/repo/src'])
  const { listenForProjects } = await import('../webview/vscode/projects')
  const session = {
    projects: new Map(),
    workspaces: new Map(['one', 'two'].map(id => [id, { id, name: id, workspaceDirectory: '/repo' }])),
  }
  const open = vi.fn()
  const showWorkspace = vi.fn()
  const stop = listenForProjects({ serverId: 'local', session: () => session, open, showWorkspace, showProject: vi.fn() })
  const receive = (data: object) => window.dispatchEvent(new MessageEvent('message', { data: { channel: 'test', ...data } }))
  for (const [id, index] of [['cancel', null], ['choose', 1]] as const) {
    receive({ type: 'addProject', id, serverId: 'local', folder: '/repo/src', automatic: false, navigate: true })
    await vi.waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'pickWorkspace', requestId: id })))
    const pick = send.mock.lastCall![0]
    expect(pick.choices).toHaveLength(2)
    receive({ type: 'workspacePicked', id: 'old', index: 0 })
    expect(showWorkspace).not.toHaveBeenCalled()
    receive({ type: 'workspacePicked', id: pick.id, index })
    await vi.waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'addProjectResult', id, ok: index !== null })))
  }
  expect(showWorkspace).toHaveBeenCalledExactlyOnceWith('two')
  expect(open).not.toHaveBeenCalled()
  stop()
})

it('resolves startup destinations for subfolders, prefers checkouts over projects, and handles empty sessions', async () => {
  const send = stubWebview(['/repo/apps/admin'])
  const { startupDestination } = await import('../webview/vscode/projects')
  expect(await startupDestination(undefined)).toBeUndefined()

  const project = { projectId: 'p1', projectRootPath: '/repo', projectDisplayName: 'repo' }
  const workspace = { id: 'w1', workspaceDirectory: '/repo', projectRootPath: '/repo' }
  const appsProject = { projectId: 'p2', projectRootPath: '/repo/apps', projectDisplayName: 'apps' }
  expect(await startupDestination({
    projects: new Map([['p1', project]]),
    workspaces: new Map([['w1', workspace]]),
  })).toEqual({ root: '/repo', workspace })
  expect(await startupDestination({
    projects: new Map([['p1', project], ['p2', appsProject]]),
    workspaces: new Map([['w1', workspace]]),
  })).toEqual({ root: '/repo/apps', project: appsProject })

  const tied = startupDestination({
    projects: new Map(),
    workspaces: new Map([
      ['w1', { id: 'w1', name: 'one', workspaceDirectory: '/repo' }],
      ['w2', { id: 'w2', name: 'two', workspaceDirectory: '/repo' }],
    ]),
  })
  await vi.waitFor(() => expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'pickWorkspace' })))
  const pick = send.mock.lastCall![0]
  window.dispatchEvent(new MessageEvent('message', { data: { channel: 'test', type: 'workspacePicked', id: pick.id, index: 0 } }))
  expect(await tied).toEqual({ root: '/repo', workspace: { id: 'w1', name: 'one', workspaceDirectory: '/repo' } })
})

it('routes references and sync to the closest checkout or project without registering subfolders', async () => {
  const send = stubWebview(['/repo/apps/a', '/repo/topic/src', '/repo-new'])
  const { listenForProjects } = await import('../webview/vscode/projects')
  const project = { projectId: 'apps', projectRootPath: '/repo/apps', projectDisplayName: 'apps' }
  const session = {
    projects: new Map([['apps', project]]),
    workspaces: new Map([
      ['main', { id: 'main', workspaceDirectory: '/repo' }],
      ['topic', { id: 'topic', workspaceDirectory: '/repo/topic', projectRootPath: '/repo' }],
    ]),
  }
  const open = vi.fn()
  const showWorkspace = vi.fn()
  const showProject = vi.fn()
  const stop = listenForProjects({ serverId: 'local', session: () => session, open, showWorkspace, showProject })
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ unmatched: ['/repo-new'], hasWorkspace: true }))
  for (const folder of ['/repo/apps/a', '/repo/topic/src']) {
    window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'addProject', channel: 'test', serverId: 'local', folder, id: folder, automatic: false, navigate: true, forReference: true },
    }))
  }
  await vi.waitFor(() => expect(showWorkspace).toHaveBeenCalledExactlyOnceWith('topic'))
  expect(showProject).toHaveBeenCalledExactlyOnceWith(project, true)
  expect(open).not.toHaveBeenCalled()
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'addProjectResult', ok: true, root: '/repo/topic' }))
  stop()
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
      data: { type: 'addProject', channel: 'test', serverId: 'local', id: folder, folder, automatic: false, navigate: true, forReference: true },
    }))
  }
  switchTo('d:\\repo')
  switchTo('D:/Fresh')
  await vi.waitFor(() => expect(showProject).toHaveBeenCalledExactlyOnceWith(project, true))
  expect(open).toHaveBeenCalledExactlyOnceWith('D:/Fresh')
  expect(showWorkspace).toHaveBeenCalledExactlyOnceWith('old')
  expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'addProjectResult', id: 'D:/Fresh', ok: true }))
  stop()
})

it('asks the host to open web links without launching other protocols', async () => {
  const postMessage = stubWebview()
  const { openExternal } = await import('../webview/vscode/bootstrap')
  const url = 'https://github.com/getpaseo/paseo'
  openExternal(url)
  openExternal('command:workbench.action.closeWindow')
  openExternal('file:///tmp/foo')
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'openExternal', channel: 'test', url })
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

it('rejects stale or malformed host messages before a draft or socket changes', async () => {
  const send = stubWebview()
  const { registerComposerInsert } = await import('../webview/vscode/insert')
  const { createAppWebSocketFactory } = await import('../webview/runtime/websocket-factory.vscode')
  const insert = vi.fn(async () => true)
  const stop = registerComposerInsert('/repo', insert)
  const { targetId } = send.mock.lastCall![0]
  const socket = createAppWebSocketFactory()('ws://127.0.0.1:6789/ws')
  const post = (data: object) => window.dispatchEvent(new MessageEvent('message', { data }))
  const request = { type: 'insertReference', id: 'request', targetId, items: [{ fsPath: '/repo/a', relativePath: 'a' }] }
  post({ ...request, channel: 'old' })
  post({ ...request, channel: 'test', items: [...request.items, { fsPath: 1 }] })
  post({ type: 'open', id: socket.id, channel: 'old' })
  expect(insert).not.toHaveBeenCalled()
  expect(socket.readyState).toBe(0)
  post({ ...request, channel: 'test' })
  expect(insert).toHaveBeenCalledOnce()
  stop()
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
    data: { channel: 'test', id: socket.id, type, data, code: 1000, reason: '' },
  }))
  expect(postMessage).toHaveBeenCalledWith({ type: 'connect', channel: 'test', id: socket.id, data: url })
  notify('open')
  expect(socket.readyState).toBe(1)
  expect(other.readyState).toBe(0)
  socket.send(Uint8Array.of(0, 1, 2, 3).subarray(1, 3))
  expect(postMessage).toHaveBeenCalledWith({ type: 'send', channel: 'test', id: socket.id, data: Uint8Array.of(1, 2).buffer })
  const receive = vi.fn()
  socket.addEventListener('message', receive)
  notify('message', 'ping')
  expect(receive.mock.calls[0][0].data).toBe('ping')
  socket.close()
  expect(postMessage).toHaveBeenCalledWith({ type: 'close', channel: 'test', id: socket.id })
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
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'composerReady', channel: 'test', ready: true, root: '/repo', targetId: expect.any(String) })

  host.dispatchEvent(new MessageEvent('message', {
    data: {
      type: 'insertReference',
      channel: 'test',
      targetId,
      id: 'req-1',
      items: [{ fsPath: '/repo/src/index.ts', relativePath: 'src/index.ts', startLine: 3, endLine: 8 }],
    },
  }))
  await expect.poll(() => postMessage.mock.calls.at(-1)?.[0]).toEqual({ type: 'insertResult', channel: 'test', id: 'req-1', inserted: true })
  expect(received).toEqual([[{ path: 'src/index.ts', selection: { kind: 'line_range', startLine: 3, endLine: 8 } }]])

  const stop = registerComposerInsert('/other', async () => {
    throw new Error('Stale reference reached another project')
  })
  unregister()
  host.dispatchEvent(new MessageEvent('message', {
    data: { type: 'insertReference', channel: 'test', id: 'stale', targetId, items: [{ fsPath: '/repo/a.ts', relativePath: 'a.ts' }] },
  }))
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'insertResult', channel: 'test', id: 'stale', inserted: false })
  stop()
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'composerReady', channel: 'test', ready: false })
  host.dispatchEvent(new MessageEvent('message', {
    data: { type: 'insertReference', channel: 'test', id: 'req-2', targetId, items: [{ fsPath: '/repo/src/index.ts', relativePath: 'src/index.ts' }] },
  }))
  expect(postMessage).toHaveBeenLastCalledWith({ type: 'insertResult', channel: 'test', id: 'req-2', inserted: false })
})

it('ignores stale editor replies and releases outstanding file requests when the page closes', async () => {
  vi.useFakeTimers()
  const send = stubWebview()
  const { openEditor } = await import('../webview/vscode/editor')
  const fallback = vi.fn()
  openEditor('/repo', { path: 'a.ts' }, fallback)
  const { id } = send.mock.lastCall![0]
  window.dispatchEvent(new MessageEvent('message', { data: { channel: 'old', type: 'editorPending', id } }))
  await vi.advanceTimersByTimeAsync(5001)
  expect(fallback).toHaveBeenCalledOnce()
  openEditor('/repo', { path: 'b.ts' }, fallback)
  window.dispatchEvent(new Event('pagehide'))
  await vi.advanceTimersByTimeAsync(5001)
  expect(fallback).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('waits for file confirmation and skips preview on cancellation but falls back on errors', async () => {
  vi.useFakeTimers()
  const postMessage = stubWebview()
  vi.stubGlobal('window', new EventTarget())
  const { openEditor } = await import('../webview/vscode/editor')
  const preview = vi.fn()
  openEditor(null, { path: '/other/app.ts' }, preview)
  const { id } = postMessage.mock.lastCall![0]
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'editorPending', channel: 'test', id } }))
  vi.advanceTimersByTime(10000)
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'editorResult', channel: 'test', id, opened: false, cancelled: true } }))
  await Promise.resolve()
  expect(preview).not.toHaveBeenCalled()

  openEditor('/repo', { path: 'missing.ts' }, preview)
  const next = postMessage.mock.lastCall![0]
  window.dispatchEvent(new MessageEvent('message', { data: { type: 'editorResult', channel: 'test', id: next.id, opened: false, cancelled: false } }))
  await Promise.resolve()
  expect(preview).toHaveBeenCalledOnce()
})

it('applies fileOpenMode updates in place for chat links while keeping attachments in VS Code', async () => {
  const send = stubWebview(['/repo'], false, 'preview')
  const { openEditor, openWorkspaceFile } = await import('../webview/vscode/editor')
  const preview = vi.fn()
  openEditor('/repo', { path: 'a.ts' }, preview)
  expect(preview).toHaveBeenCalledOnce()
  expect(send).not.toHaveBeenCalled()

  openWorkspaceFile({ path: 'a.ts', lineStart: 2, lineEnd: 4 })
  expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'openFile', source: 'attachment', path: 'a.ts', line: 2, endLine: 4 }))

  // Stale or invalid updates must not leave preview mode.
  window.dispatchEvent(new MessageEvent('message', { data: { channel: 'old', type: 'settingsChanged', fileOpenMode: 'vscode' } }))
  window.dispatchEvent(new MessageEvent('message', { data: { channel: 'test', type: 'settingsChanged', fileOpenMode: 'invalid' } }))
  openEditor('/repo', { path: 'b.ts' }, preview)
  expect(preview).toHaveBeenCalledTimes(2)
  expect(send).toHaveBeenCalledTimes(1)

  window.dispatchEvent(new MessageEvent('message', { data: { channel: 'test', type: 'settingsChanged', fileOpenMode: 'auto' } }))
  openEditor('/repo', { path: 'c.ts' }, preview)
  const request = send.mock.lastCall![0]
  expect(request).toMatchObject({ type: 'openFile', source: 'chat', root: '/repo', path: 'c.ts' })
  window.dispatchEvent(new MessageEvent('message', { data: { channel: 'test', type: 'editorResult', id: request.id, opened: false, cancelled: false } }))
  await Promise.resolve()
  expect(preview).toHaveBeenCalledTimes(3)
  window.dispatchEvent(new Event('pagehide'))
})

it('round trips draft selection IDs without assigning them to sent attachments', async () => {
  const send = stubWebview()
  const { toAttachments } = await import('../webview/vscode/insert')
  const { openWorkspaceFile, parseWorkspaceFileSubtitle } = await import('../webview/vscode/editor')
  const [attachment] = toAttachments([{ fsPath: '/repo/a.ts', relativePath: 'a.ts', startLine: 3, endLine: 3, referenceId: 'ref' }], '/repo')
  expect(attachment.selection).toEqual({ kind: 'line_range', startLine: 3, endLine: 3, referenceId: 'ref' })
  openWorkspaceFile({ path: attachment.path, lineStart: 3, lineEnd: 3, referenceId: 'ref' })
  expect(send.mock.lastCall![0].referenceId).toBe('ref')
  openWorkspaceFile(parseWorkspaceFileSubtitle('a.ts · 3-3'))
  expect(send.mock.lastCall![0].referenceId).toBeUndefined()
  window.dispatchEvent(new Event('pagehide'))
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
