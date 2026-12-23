import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

function stubWebview() {
  const postMessage = vi.fn()
  const config = { assetBase: 'https://resource/web', endpoint: '127.0.0.1:6789', folders: [], windows: false }
  const document = Object.assign(new EventTarget(), { querySelector: () => ({ content: JSON.stringify(config) }) })
  vi.stubGlobal('document', document)
  vi.stubGlobal('acquireVsCodeApi', () => ({ postMessage }))
  vi.stubGlobal('history', { replaceState: vi.fn() })
  vi.stubGlobal('location', { search: '', hash: '' })
  vi.stubGlobal('__PASEO_INITIAL_DAEMON_CONNECTION__', undefined)
  return postMessage
}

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
