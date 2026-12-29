import { onHostMessage, send } from '../vscode/bootstrap'

const sockets = new Map<string, HostSocket>()

class HostSocket extends EventTarget {
  readonly id = crypto.randomUUID()
  readyState = 0
  binaryType = 'arraybuffer'
  constructor(url: string) {
    super()
    sockets.set(this.id, this)
    send({ type: 'connect', id: this.id, data: url })
  }

  send(frame: string | Uint8Array | ArrayBuffer) {
    const data = frame instanceof Uint8Array ? frame.slice().buffer : frame
    send({ type: 'send', id: this.id, data })
  }

  close() {
    if (this.readyState >= 2)
      return
    this.readyState = 2
    send({ type: 'close', id: this.id })
  }
}

onHostMessage((event) => {
  if (!('id' in event) || !event.id)
    return
  const socket = sockets.get(event.id)
  if (!socket)
    return
  switch (event.type) {
    case 'open':
      socket.readyState = 1
      socket.dispatchEvent(new Event('open'))
      break
    case 'error':
      socket.dispatchEvent(new Event('error'))
      break
    case 'message':
      socket.dispatchEvent(new MessageEvent('message', { data: event.data }))
      break
    case 'close':
      sockets.delete(socket.id)
      socket.readyState = 3
      socket.dispatchEvent(new CloseEvent('close', { code: event.code, reason: event.reason }))
  }
})

export function createAppWebSocketFactory() {
  return Object.assign((url: string) => new HostSocket(url), { supportsDrain: false })
}
