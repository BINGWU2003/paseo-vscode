import type { ExtensionContext, WebviewViewProvider } from 'vscode'
import { once } from 'node:events'
import { resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import { WebSocketServer } from 'ws'
import { activate } from '../src/index'

import { generateDeviceKeypair, serializeDeviceKeypairJson } from '../upstream/paseo/packages/client/src/device-auth'

vi.mock('../src/pairing', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/pairing')>()
  return { ...actual, dial: vi.fn(async (_endpoint, _signal, _identity, saved) => saved ?? { serverId: 'local', daemonPublicKeyB64: 'daemon' }) }
})
const api = vi.hoisted(() => ({
  provider: vi.fn(),
  command: vi.fn(),
  pick: vi.fn(),
  quickPick: vi.fn(),
  warning: vi.fn(),
  endpoint: '127.0.0.1:6767',
  fileOpenMode: 'vscode' as string,
  execute: vi.fn(),
  information: vi.fn(),
  copy: vi.fn(),
  foldersChanged: vi.fn(),
  configChanged: vi.fn(),
  folders: [{ uri: { scheme: 'file', fsPath: '/repo' } }],
  error: vi.fn(),
  editors: [] as { document: { uri: URL }, viewColumn: number }[],
  activeEditor: undefined as object | undefined,
  show: vi.fn(),
}))

vi.mock('vscode', () => ({
  commands: { registerCommand: api.command, executeCommand: api.execute },
  env: { language: 'en', clipboard: { writeText: api.copy } },
  Uri: class {
    static joinPath(...parts: string[]) { return parts.join('/') }
    static file(path: string) { return pathToFileURL(path) }
  },
  ViewColumn: { Active: -1, Beside: -2 },
  Range: class {
    constructor(public start: object, public end: object) {}
  },
  Selection: class {
    constructor(public start: object, public end: object) {}
  },
  window: {
    createStatusBarItem: () => ({ show: vi.fn(), dispose: vi.fn() }),
    registerWebviewViewProvider: api.provider,
    showErrorMessage: api.error,
    showInformationMessage: api.information,
    showWarningMessage: api.warning,
    get activeTextEditor() {
      return api.activeEditor ?? {
        document: { uri: { scheme: 'file', fsPath: '/repo/a.ts' } },
        selection: { isEmpty: true },
      }
    },
    showTextDocument: api.show,
    showOpenDialog: api.pick,
    showQuickPick: api.quickPick,
    visibleTextEditors: api.editors,
  },
  workspace: {
    workspaceFolders: api.folders,
    getWorkspaceFolder: () => api.folders[0],
    onDidChangeWorkspaceFolders: api.foldersChanged,
    onDidChangeConfiguration: api.configChanged,
    getConfiguration: () => ({ get: (key: string) => key === 'endpoint' ? api.endpoint : key === 'fileOpenMode' ? api.fileOpenMode : 'always' }),
    fs: { readFile: async (path: string) => new TextEncoder().encode(path.endsWith('upstream.json')
      ? JSON.stringify({ tag: 'v0.22.4', commit: `${'0123456789abcdef'.repeat(2)}abcdef12`, channel: 'stable' })
      : '<head></head><body></body>') },
  },
}))

afterEach(() => {
  api.endpoint = '127.0.0.1:6767'
  api.fileOpenMode = 'vscode'
  vi.unstubAllGlobals()
  api.folders.splice(0, api.folders.length, { uri: { scheme: 'file', fsPath: '/repo' } })
  api.editors.length = 0
  api.activeEditor = undefined
  vi.clearAllMocks()
  vi.useRealTimers()
})

function online() {
  return Response.json({ status: 'ok', timestamp: new Date().toISOString() })
}

async function sidebar(probe = vi.fn(async () => online())) {
  vi.stubGlobal('fetch', probe)
  activate({ extensionUri: '/extension', extension: { packageJSON: { version: '0.3.4' } }, subscriptions: [], secrets: { get: vi.fn(async () => JSON.stringify({ keys: serializeDeviceKeypairJson(generateDeviceKeypair()), serverId: 'local', daemonPublicKeyB64: 'daemon', credentialId: 'cred' })) } } as unknown as ExtensionContext)
  const provider: WebviewViewProvider = api.provider.mock.calls[0][1]
  const webview = {
    html: '',
    asWebviewUri: () => 'https://resource',
    cspSource: 'https://resource',
    onDidReceiveMessage: vi.fn((_handler: (data: unknown) => Promise<void>) => ({ dispose: vi.fn() })),
    postMessage: vi.fn(async (_data: Record<string, unknown>) => true),
  }
  const onDidDispose = vi.fn((_dispose: () => void) => ({ dispose: vi.fn() }))
  const view = { webview, visible: true, onDidDispose, onDidChangeVisibility: vi.fn() }
  await (provider.resolveWebviewView as (owner: unknown) => void)(view)
  const channel = webview.html.match(/&quot;channel&quot;:&quot;([^&]+)/)![1]
  const receive = webview.onDidReceiveMessage.mock.calls[0][0]
  const send = (data: object) => receive({ channel, serverId: 'local', ...data })
  const run = (command: string) => api.command.mock.calls.find(([name]) => command === name)![1]()
  return { webview, send, channel, run, dispose: onDidDispose.mock.calls[0][0] }
}

it('shows an actionable invalid-address page and only accepts actions from its own channel', async () => {
  api.endpoint = 'https://example.org/private'
  const probe = vi.fn(async () => online())
  const { webview, send } = await sidebar(probe)
  expect(webview.html).toContain('id="paseo-connection" data-state="invalid"')
  expect(webview.html).not.toContain('example.org')
  expect(probe).not.toHaveBeenCalled()
  await send({ type: 'connectionAction', action: 'settings', channel: 'old' })
  await send({ type: 'connectionAction', action: 'unknown' })
  expect(api.execute).not.toHaveBeenCalled()
  await send({ type: 'connectionAction', action: 'settings' })
  expect(api.execute).toHaveBeenCalledExactlyOnceWith('workbench.action.openSettings', 'paseo.endpoint')
  api.endpoint = '127.0.0.1:6767'
  await send({ type: 'connectionAction', action: 'retry' })
  expect(webview.html).toContain('paseo-host')
  expect(probe).toHaveBeenCalledOnce()
})

it('offers a fresh retry when the web bundle never starts a session', async () => {
  vi.useFakeTimers()
  const { webview, send, dispose } = await sidebar()
  await vi.advanceTimersByTimeAsync(45000)
  expect(webview.html).toContain('id="paseo-connection" data-state="error"')
  await send({ type: 'connectionAction', action: 'retry' })
  expect(webview.html).not.toContain('paseo-host')
  const channel = webview.html.match(/&quot;channel&quot;:&quot;([^&]+)/)![1]
  await send({ type: 'connectionAction', action: 'retry', channel })
  expect(webview.html).toContain('paseo-host')
  dispose()
  expect(vi.getTimerCount()).toBe(0)
})

it('discards a late probe after a manual retry and aborts the superseded request', async () => {
  let release!: (value: Response) => void
  const pending = new Promise<Response>((resolve) => {
    release = resolve
  })
  const probe = vi.fn(async (_url?: string, _options?: RequestInit) => online()).mockReturnValueOnce(pending)
  const first = sidebar(probe)
  await vi.waitFor(() => expect(probe).toHaveBeenCalledOnce())
  api.endpoint = '127.0.0.1:7002'
  await api.command.mock.calls.find(([name]) => name === 'paseo.refresh')![1]()
  expect(probe.mock.calls[0][1]?.signal?.aborted).toBe(true)
  release(online())
  const { webview } = await first
  expect(webview.html).toContain('&quot;endpoint&quot;:&quot;127.0.0.1:7002&quot;')
})

it('probes the public health route without credentials and copies only diagnostic metadata after confirmation', async () => {
  api.folders[0].uri.fsPath = '/private/path'
  const probe = vi.fn(async () => online())
  const { send, run } = await sidebar(probe)
  expect(probe).toHaveBeenCalledWith('http://127.0.0.1:6767/api/health', expect.objectContaining({ redirect: 'error', credentials: 'omit' }))
  await send({ type: 'connectionAction', action: 'diagnostics', channel: 'stale' })
  expect(api.information).not.toHaveBeenCalled()
  await run('paseo.diagnostics')
  expect(api.copy).not.toHaveBeenCalled()
  api.information.mockResolvedValueOnce('Copy')
  await send({ type: 'connectionAction', action: 'diagnostics' })
  const report = api.copy.mock.calls[0][0]
  expect(report).toContain('0.3.4')
  expect(report).toContain('v0.22.4')
  expect(report).toContain('01234567')
  expect(report).toContain('127.0.0.1:6767')
  expect(report).toContain('connecting')
  expect(report).not.toContain('private')
})

it('keeps the live page through connection loss and distinguishes a revoked key from an outage', async () => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('Missing address')
  api.endpoint = `127.0.0.1:${address.port}`
  const { webview, send, channel, dispose } = await sidebar()
  const original = webview.html
  const connect = async () => {
    const id = crypto.randomUUID()
    const ready = once(server, 'connection')
    await send({ type: 'connect', id, data: `ws://${api.endpoint}/ws` })
    const [peer] = await ready
    await vi.waitFor(() => expect(webview.postMessage).toHaveBeenCalledWith({ type: 'open', channel, id }))
    await send({ type: 'send', id, data: JSON.stringify({ type: 'hello', protocolVersion: 1 }) })
    await once(peer, 'message')
    peer.send(JSON.stringify({ type: 'hello.challenge', nonce: 'nonce', serverId: 'local', daemonPublicKeyB64: 'daemon' }))
    await once(peer, 'message')
    return peer
  }
  const states = () => webview.postMessage.mock.calls.filter(([m]) => m.type === 'connectionState').map(([m]) => m.state)
  try {
    const peer = await connect()
    const accepted = JSON.stringify({ type: 'session', message: { type: 'status', payload: { status: 'server_info', serverId: 'local', currentCredentialId: 'cred' } } })
    peer.send(accepted)
    await vi.waitFor(() => expect(states()).toEqual(['online']))
    peer.close()
    await vi.waitFor(() => expect(states().at(-1)).toBe('reconnecting'), { timeout: 3000 })
    await send({ type: 'connectionAction', action: 'retry' })
    expect(webview.postMessage).toHaveBeenCalledWith({ type: 'retryConnection', channel })
    expect(webview.html).toBe(original)
    const next = await connect()
    next.send(accepted)
    await vi.waitFor(() => expect(states().at(-1)).toBe('online'))
    expect(webview.html).toBe(original)
    next.close()
    const rejected = await connect()
    rejected.send(JSON.stringify({ type: 'hello.rejected', reason: 'credential_revoked' }))
    rejected.close(4003)
    await vi.waitFor(() => expect(webview.html).toContain('data-state="revoked"'))
  }
  finally {
    dispose()
    server.close()
  }
})

it('waits for an offline daemon with backoff, rediscovers its address and stops retrying on disposal', async () => {
  vi.useFakeTimers()
  const probe = vi.fn(async () => online()).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
  const { webview, dispose } = await sidebar(probe)
  expect(webview.html).toContain('id="paseo-connection" data-state="offline"')
  expect(webview.html).toContain('paseo daemon start')
  const offlinePage = webview.html
  await vi.advanceTimersByTimeAsync(2000)
  expect(probe).toHaveBeenCalledTimes(2)
  expect(webview.html).toBe(offlinePage)
  api.endpoint = '127.0.0.1:7001'
  await vi.advanceTimersByTimeAsync(3999)
  expect(probe).toHaveBeenCalledTimes(2)
  await vi.advanceTimersByTimeAsync(1)
  expect(probe.mock.lastCall).toContain('http://127.0.0.1:7001/api/health')
  expect(webview.html).toContain('127.0.0.1:7001')
  expect(webview.html).toContain('paseo-host')
  dispose()
  expect(vi.getTimerCount()).toBe(0)
})

it('does not jump to a file or post back after the requesting view closes during confirmation', async () => {
  const { webview, send, dispose } = await sidebar()
  let confirm!: (choice: string) => void
  api.warning.mockImplementationOnce(() => new Promise<string>((resolve) => {
    confirm = resolve
  }))
  const opening = send({ type: 'openFile', id: 'pending', root: null, path: resolve('src/index.ts') })
  await vi.waitFor(() => expect(api.warning).toHaveBeenCalledOnce())
  dispose()
  confirm('Open')
  await opening
  expect(api.show).not.toHaveBeenCalled()
  expect(webview.postMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'editorPending' }))
})

it('keeps inserts scoped to the live page and ignores mismatched or malformed replies', async () => {
  vi.useFakeTimers()
  const { webview, send, run, channel } = await sidebar()
  const startupTimers = vi.getTimerCount()
  const ready = { type: 'composerReady', root: '/repo', ready: true, targetId: 'draft' }
  await send(ready)
  await send({ ...ready, channel: 'old', targetId: 'wrong' })
  const inserting = run('paseo.insert')
  await vi.advanceTimersByTimeAsync(0)
  const request = webview.postMessage.mock.lastCall![0]
  expect(request).toMatchObject({ type: 'insertReference', channel, targetId: 'draft', id: expect.any(String) })
  const result = { type: 'insertResult', id: request.id, inserted: true }
  await send({ ...result, channel: 'old' })
  await send({ ...result, inserted: 'yes' })
  await send({ ...result, id: 'unknown' })
  expect(vi.getTimerCount()).toBe(startupTimers + 1)
  await send(result)
  await inserting
  expect(api.warning).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(startupTimers)
  webview.postMessage.mockRejectedValueOnce(new Error('closed'))
  await run('paseo.insert')
  expect(api.warning).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(startupTimers)
})

it('matches manual project replies to the requested folder and cancels the previous page on reload', async () => {
  vi.useFakeTimers()
  const { webview, send, run } = await sidebar()
  const startupTimers = vi.getTimerCount()
  const ready = { type: 'projectsReady', folders: ['/repo'], unmatched: [], hasWorkspace: true }
  await send(ready)
  api.pick.mockResolvedValue([{ scheme: 'file', fsPath: '/other' }])
  const add = run('paseo.addProject')
  await vi.advanceTimersByTimeAsync(0)
  const request = webview.postMessage.mock.lastCall![0]
  expect(request).toMatchObject({ type: 'addProject', id: expect.any(String), automatic: false })
  const error = { type: 'addProjectResult', id: request.id, folder: '/other', ok: false, message: 'offline' }
  await send({ ...error, folder: '/wrong' })
  await send({ ...error, serverId: 'other' })
  expect(api.error).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(1)
  await run('paseo.refresh')
  await add
  expect(vi.getTimerCount()).toBe(startupTimers)
  await send(ready)
  await send(error)
  expect(api.error).not.toHaveBeenCalled()
})

it('rejects stale, missing-channel and malformed requests before acting on a file or socket', async () => {
  api.folders[0].uri.fsPath = process.cwd()
  const { webview, send, channel } = await sidebar()
  const file = { type: 'openFile', id: 'f', root: process.cwd(), path: 'src/index.ts' }
  for (const invalid of [{ channel: 'previous' }, { channel: undefined }, { id: 23 }, { line: 0 }, { line: 3, endLine: 1 }, { source: 'other' }])
    await send({ ...file, ...invalid })
  const socket = { type: 'connect', id: crypto.randomUUID(), data: 'ws://localhost:1/ws' }
  await send({ ...socket, channel: 'previous' })
  expect(api.show).not.toHaveBeenCalled()
  expect(webview.postMessage).not.toHaveBeenCalled()
  await send(socket)
  expect(webview.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'close', id: socket.id, channel }))
  await send(file)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'editorResult', id: 'f', channel, opened: true, cancelled: false })
})

it('validates workspace choices and returns the native pick to the requesting page', async () => {
  const { webview, send, channel } = await sidebar()
  const choices = ['one', 'two'].map(description => ({ label: 'repo', description, detail: '/repo' }))
  const request = { type: 'pickWorkspace', id: 'pick', choices }
  await send({ ...request, choices: [{}, {}] })
  await send({ ...request, channel: 'old' })
  expect(api.quickPick).not.toHaveBeenCalled()
  api.quickPick.mockImplementationOnce(async items => items[1])
  await send(request)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'workspacePicked', id: 'pick', index: 1, channel })
  await send(request)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'workspacePicked', id: 'pick', index: null, channel })
})

it('restores an unchanged draft selection by ID without exposing its text or selecting stale lines', async () => {
  api.folders[0].uri.fsPath = process.cwd()
  const { send, webview, run } = await sidebar()
  const start = { line: 2, character: 8 }
  const end = { line: 3, character: 0 }
  const lineStart = { line: 2, character: 0 }
  const getText = vi.fn(() => 'unsaved selection\r\n')
  const document = {
    uri: { scheme: 'file', fsPath: resolve('src/index.ts') },
    lineAt: () => ({ range: { start: lineStart, end: { line: 2, character: 30 } } }),
    lineCount: 30,
    getText,
    validateRange: (range: object) => range,
  }
  api.activeEditor = { document, selection: { start, end, isEmpty: false } }
  await send({ type: 'composerReady', root: process.cwd(), ready: true, targetId: 'draft' })
  const inserting = run('paseo.insert')
  await vi.waitFor(() => expect(webview.postMessage).toHaveBeenCalledOnce())
  const request = webview.postMessage.mock.lastCall![0]
  await send({ type: 'insertResult', inserted: true, id: request.id })
  await inserting
  const [item] = request.items as { referenceId: string }[]
  expect(item).toMatchObject({ startLine: 3, endLine: 3, referenceId: expect.any(String) })
  expect(JSON.stringify(request)).not.toContain('unsaved selection')
  const click = { type: 'openFile', id: 'click', path: 'src/index.ts', root: process.cwd(), line: 3, endLine: 3, referenceId: item.referenceId }
  const editor = { document, revealRange: vi.fn(), selection: undefined }
  api.show.mockResolvedValueOnce(editor).mockResolvedValueOnce(editor)
  getText.mockReturnValueOnce('unsaved selection\n')
  await send(click)
  expect(editor.selection).toMatchObject({ start, end })
  expect(api.warning).not.toHaveBeenCalled()
  getText.mockReturnValueOnce('unrelated code')
  await send(click)
  expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('changed'))
  expect(editor.selection).toMatchObject({ start: lineStart, end: lineStart })
})

it('syncs fileOpenMode in place and enforces preview, auto, and vscode for chat links without affecting attachments', async () => {
  api.folders[0].uri.fsPath = resolve('src')
  const { webview, send, channel } = await sidebar()
  const original = webview.html
  expect(webview.html).toContain('&quot;fileOpenMode&quot;:&quot;vscode&quot;')

  const onConfig = api.configChanged.mock.calls[0][0]
  const trigger = (section: string) => onConfig({ affectsConfiguration: (key: string) => key === section })

  api.fileOpenMode = 'preview'
  trigger('paseo.fileOpenMode')
  expect(webview.html).toBe(original)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'settingsChanged', channel, fileOpenMode: 'preview' })

  await send({ type: 'openFile', id: 'chat-preview', source: 'chat', root: resolve('src'), path: 'index.ts' })
  expect(api.show).not.toHaveBeenCalled()
  expect(api.warning).not.toHaveBeenCalled()
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'editorResult', id: 'chat-preview', channel, opened: false, cancelled: false })

  await send({ type: 'openFile', id: 'att-preview', source: 'attachment', root: resolve('src'), path: 'index.ts' })
  expect(api.show).toHaveBeenCalledOnce()
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'editorResult', id: 'att-preview', channel, opened: true, cancelled: false })

  api.fileOpenMode = 'auto'
  trigger('paseo.fileOpenMode')
  expect(webview.html).toBe(original)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'settingsChanged', channel, fileOpenMode: 'auto' })

  await send({ type: 'openFile', id: 'chat-auto-in', source: 'chat', root: resolve('src'), path: 'index.ts' })
  expect(api.show).toHaveBeenCalledTimes(2)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'editorResult', id: 'chat-auto-in', channel, opened: true, cancelled: false })

  await send({ type: 'openFile', id: 'chat-auto-out', source: 'chat', root: process.cwd(), path: 'package.json' })
  expect(api.show).toHaveBeenCalledTimes(2)
  expect(api.warning).not.toHaveBeenCalled()
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'editorResult', id: 'chat-auto-out', channel, opened: false, cancelled: false })

  api.warning.mockResolvedValueOnce('Open')
  await send({ type: 'openFile', id: 'att-auto-out', source: 'attachment', root: process.cwd(), path: 'package.json' })
  expect(api.warning).toHaveBeenCalledOnce()
  expect(api.show).toHaveBeenCalledTimes(3)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'editorResult', id: 'att-auto-out', channel, opened: true, cancelled: false })

  api.fileOpenMode = 'bogus'
  trigger('paseo.fileOpenMode')
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'settingsChanged', channel, fileOpenMode: 'vscode' })
  api.warning.mockResolvedValueOnce(undefined)
  await send({ type: 'openFile', id: 'chat-vscode-out', source: 'chat', root: process.cwd(), path: 'README.md' })
  expect(api.warning).toHaveBeenCalledTimes(2)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'editorResult', id: 'chat-vscode-out', channel, opened: false, cancelled: true })
})

it('reuses the visible file’s column and falls back to the active group for a new file', async () => {
  api.folders[0].uri.fsPath = process.cwd()
  const { send } = await sidebar()
  const uri = pathToFileURL(resolve('src/index.ts'))
  api.editors.push({ document: { uri }, viewColumn: 3 })
  await send({ type: 'openFile', id: 'visible', root: process.cwd(), path: 'src/index.ts' })
  expect(api.show).toHaveBeenCalledWith(uri, { viewColumn: 3 })
  await send({ type: 'openFile', id: 'new', root: process.cwd(), path: 'src/daemon.ts' })
  expect(api.show).toHaveBeenLastCalledWith(pathToFileURL(resolve('src/daemon.ts')), { viewColumn: -1 })
})

it('updates folders in place and adds new roots without navigating away from a draft', async () => {
  const { webview, send, channel } = await sidebar()
  const original = webview.html
  await send({ type: 'projectsReady', folders: ['/repo'], unmatched: [], hasWorkspace: false })
  const change = api.foldersChanged.mock.calls[0][0]
  api.folders.push({ uri: { scheme: 'file', fsPath: '/extra' } })
  await change()
  expect(webview.html).toBe(original)
  expect(webview.postMessage).toHaveBeenLastCalledWith({ type: 'checkProjects', channel, serverId: 'local', folders: ['/repo', '/extra'] })
  const sync = send({ type: 'projectsReady', folders: ['/repo', '/extra'], unmatched: ['/extra'], hasWorkspace: false })
  await vi.waitFor(() => expect(webview.postMessage).toHaveBeenCalledTimes(2))
  const request = webview.postMessage.mock.lastCall![0]
  expect(request).toMatchObject({ type: 'addProject', folder: '/extra', automatic: true, navigate: false })
  await send({ type: 'addProjectResult', folder: '/extra', id: request.id, ok: true })
  await sync
  api.folders.pop()
  await change()
  expect(webview.html).toBe(original)
  expect(webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'checkProjects', folders: ['/repo'] }))
})

it('resyncs folders changed while offline and releases pending adds on disconnect or timeout', async () => {
  vi.useFakeTimers()
  const { webview, send } = await sidebar()
  const ready = (folders: string[]) => send({ type: 'projectsReady', folders, unmatched: folders, hasWorkspace: false })
  const first = ready(['/repo'])
  await vi.advanceTimersByTimeAsync(0)
  await send({ type: 'projectsOffline' })
  await first
  api.folders[0].uri.fsPath = '/new'
  await api.foldersChanged.mock.calls[0][0]()
  await ready(['/repo'])
  expect(webview.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'checkProjects', folders: ['/new'] }))
  const pending = ready(['/new'])
  await vi.advanceTimersByTimeAsync(60001)
  await pending
  const retry = ready(['/new'])
  await vi.advanceTimersByTimeAsync(0)
  expect(webview.postMessage).toHaveBeenCalledTimes(4)
  await send({ type: 'projectsOffline' })
  await retry
  expect(vi.getTimerCount()).toBe(0)
})

it('retries failed daemon adds on the next sync and ignores stale acknowledgements', async () => {
  const { webview, send } = await sidebar()
  const ready = () => send({ type: 'projectsReady', folders: ['/repo'], unmatched: ['/repo'], hasWorkspace: false })
  const first = ready()
  await vi.waitFor(() => expect(webview.postMessage).toHaveBeenCalledOnce())
  const { id } = webview.postMessage.mock.calls[0][0]
  const result = { type: 'addProjectResult', folder: '/repo', id, ok: false, message: 'offline' }
  await send({ ...result, channel: 'old', ok: true })
  await send(result)
  await first
  expect(api.error).toHaveBeenCalledOnce()
  const retry = ready()
  await vi.waitFor(() => expect(webview.postMessage).toHaveBeenCalledTimes(2))
  const next = webview.postMessage.mock.calls[1][0]
  expect(next.id).not.toBe(id)
  await send(result)
  await send({ ...result, id: next.id, ok: true })
  await retry
  await ready()
  expect(webview.postMessage).toHaveBeenCalledTimes(2)
  expect(api.error).toHaveBeenCalledOnce()
})
