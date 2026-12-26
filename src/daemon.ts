import type { SocketEvent } from '../webview/vscode/protocol'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import WebSocket from 'ws'

export function parseEndpoint(value: string) {
  const match = /^(127\.0\.0\.1|localhost|\[::1\]|0\.0\.0\.0|\[::\]):(\d{1,5})$/i.exec(value.trim())
  if (!match || !Number(match[2]) || Number(match[2]) > 65535)
    throw new Error('Paseo requires a workspace-local TCP address such as 127.0.0.1:6767.')
  const host = match[1] === '0.0.0.0' ? '127.0.0.1' : match[1] === '[::]' ? '[::1]' : match[1].toLowerCase()
  return `${host}:${Number(match[2])}`
}

export async function discoverEndpoint(setting: string) {
  const override = setting.trim() || process.env.PASEO_VSCODE_ENDPOINT
  if (override)
    return parseEndpoint(override)
  const home = process.env.PASEO_HOME || join(homedir(), '.paseo')
  const config = await readFile(join(home, 'config.json'), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT')
      throw error
    return '{}'
  })
  return parseEndpoint(JSON.parse(config).daemon?.listen ?? '127.0.0.1:6767')
}

export function authenticateHello(data: string, password?: string) {
  const hello = JSON.parse(data)
  if (hello?.type !== 'hello' || hello.protocolVersion !== 1)
    throw new Error('Unsupported Paseo handshake')
  if (password)
    hello.auth = { kind: 'password', password }
  return JSON.stringify(hello)
}

// One bridge per webview. A page can only dial the endpoint chosen by the host.
export function createBridge(endpoint: string, password: string | undefined, post: (event: SocketEvent) => void) {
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
        ws.on('message', (frame, binary) => post({ id, type: 'message', data: binary ? frame as ArrayBuffer : frame.toString() }))
        ws.on('error', () => post({ id, type: 'error' }))
        ws.on('close', (code, reason) => {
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
        if (!authenticated.has(socket)) {
          if (typeof data !== 'string')
            throw new TypeError('Expected hello')
          socket.send(authenticateHello(data, password))
          authenticated.add(socket)
        }
        else {
          socket.send(data)
        }
      }
      catch {
        socket.close(1008, 'Invalid Paseo handshake')
      }
    },
    dispose() {
      for (const ws of sockets.values())
        ws.terminate()
      sockets.clear()
    },
  }
}
