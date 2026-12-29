import type { ConnectionState, SocketEvent } from '../shared/protocol'
import type { Device } from './credentials'
import WebSocket from 'ws'
import { parseEndpoint } from './daemon'
import { deviceHello, handshake, PairError } from './pairing'
// One bridge per webview. A page can only dial the endpoint chosen by the host.
export function createBridge(
  endpoint: string,
  device: Device,
  post: (event: SocketEvent) => void,
  rejected: (state: ConnectionState) => void,
) {
  const started = new WeakSet<WebSocket>()
  const authenticated = new WeakSet<WebSocket>()
  const sockets = new Map<string, WebSocket>()
  const target = new URL(`ws://${parseEndpoint(endpoint)}/ws`)
  const url = target.href
  // Paseo normalizes both IPv4 and IPv6 loopback hosts to localhost.
  target.hostname = 'localhost'
  return {
    receive(message: unknown) {
      if (!message || typeof message !== 'object')
        return
      const { id, type, data } = message as Record<string, unknown>
      if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id))
        return
      const socket = sockets.get(id)
      if (type === 'connect' && !socket) {
        if ((data !== url && data !== target.href) || sockets.size >= 8) {
          post({ id, type: 'close', code: 1008, reason: 'Only the configured workspace daemon is available.' })
          return
        }
        const ws = new WebSocket(url, { handshakeTimeout: 6000, perMessageDeflate: false })
        sockets.set(id, ws)
        ws.binaryType = 'arraybuffer'
        ws.on('open', () => post({ id, type: 'open' }))
        const receive = handshake(device, device.key, device.credentialId)
        const timeout = setTimeout(() => ws.terminate(), 15000)
        ws.once('close', () => clearTimeout(timeout))
        ws.on('message', (frame, binary) => {
          if (!sockets.has(id))
            return
          if (!authenticated.has(ws)) {
            try {
              if (binary || !started.has(ws))
                throw new PairError('incompatible')
              if (!receive(frame.toString(), proof => ws.send(proof)))
                return
              clearTimeout(timeout)
              authenticated.add(ws)
            }
            catch (e) {
              ws.terminate()
              rejected(e instanceof PairError ? e.state : 'incompatible')
              return
            }
          }
          post({ id, type: 'message', data: binary ? (frame as ArrayBuffer) : frame.toString() })
        })
        ws.on('error', () => post({ id, type: 'error' }))
        ws.on('close', (code, reason) => {
          if (code === 4003 && sockets.has(id))
            rejected('revoked')
          if (sockets.delete(id))
            post({ id, type: 'close', code, reason: reason.toString() })
        })
        return
      }
      if (!socket)
        return
      if (type === 'close') {
        socket.close()
        return
      }
      if (type !== 'send' || socket.readyState !== WebSocket.OPEN)
        return
      if (typeof data !== 'string' && !(data instanceof ArrayBuffer))
        return
      try {
        if (!started.has(socket)) {
          if (typeof data !== 'string')
            throw new TypeError('Expected hello')
          socket.send(deviceHello(data, device.key))
          started.add(socket)
        }
        else if (authenticated.has(socket)) {
          socket.send(data)
        }
      }
      catch {
        socket.close(1008, 'Invalid Paseo handshake')
      }
    },
    dispose() {
      for (const ws of sockets.values()) ws.terminate()
      sockets.clear()
    },
  }
}
