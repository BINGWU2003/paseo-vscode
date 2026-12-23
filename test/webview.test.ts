import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('routes socket events by ID and serializes just the selected bytes of a binary frame', async () => {
  const postMessage = vi.fn()
  const host = new EventTarget()
  const load = vi.fn()
  vi.stubGlobal('__loadBundleAsync', load)
  const config = { assetBase: 'https://resource/web', endpoint: '127.0.0.1:6789', folders: [], windows: false }
  vi.stubGlobal('window', host)
  vi.stubGlobal('acquireVsCodeApi', () => ({ postMessage }))
  vi.stubGlobal('document', { querySelector: () => ({ content: JSON.stringify(config) }) })
  vi.stubGlobal('history', { replaceState: vi.fn() })
  vi.stubGlobal('location', { search: '', hash: '' })
  vi.stubGlobal('__PASEO_INITIAL_DAEMON_CONNECTION__', undefined)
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
