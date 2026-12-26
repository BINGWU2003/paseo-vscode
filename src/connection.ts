import type { ConnectionState, SocketEvent } from '../webview/vscode/protocol'

export interface ConnectionInfo {
  state: ConnectionState
  endpoint?: string
  version?: string
  retrySeconds?: number
}

// Only the workspace extension host may probe the validated loopback address.
// Don't follow redirects or attach any credentials to this public status check.
export async function probeDaemon(endpoint: string, signal: AbortSignal) {
  const response = await fetch(`http://${endpoint}/api/health`, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
    redirect: 'error',
    credentials: 'omit',
  })
  if (!response.ok)
    throw new Error('Daemon unavailable')
  const status = await response.json()
  if (status?.status !== 'ok')
    throw new Error('Invalid daemon health response')
}

export function createRetry() {
  let timer: ReturnType<typeof setTimeout> | undefined
  let seconds = 2
  return {
    schedule(retry: () => void) {
      clearTimeout(timer)
      const delay = seconds
      seconds = Math.min(30, seconds * 2)
      timer = setTimeout(retry, delay * 1000)
      return delay
    },
    reset() {
      clearTimeout(timer)
      seconds = 2
    },
  }
}

// The initial discovery socket is briefly replaced by the session socket.
// Track accepted sessions, not TCP opens or individual probe closures.
export function watchSessions(update: (state: ConnectionState, version?: string) => void) {
  const online = new Set<string>()
  let closed: ReturnType<typeof setTimeout> | undefined
  let rejected = false
  function reject(state: ConnectionState) {
    if (online.size || rejected)
      return
    rejected = true
    clearTimeout(closed)
    update(state)
  }
  return {
    receive(event: SocketEvent) {
      if (event.type === 'close') {
        online.delete(event.id)
        if (event.code === 4003) {
          if (event.reason === 'Password required')
            reject('password')
          else if (event.reason === 'Incorrect password')
            reject('incorrect')
          else
            reject('incompatible')
        }
        if (!online.size && !rejected && !closed && event.code !== 1008) {
          closed = setTimeout(() => {
            closed = undefined
            update('reconnecting')
          }, 1200)
        }
      }
      if (event.type !== 'message' || online.has(event.id) || typeof event.data !== 'string')
        return
      let frame
      try {
        frame = JSON.parse(event.data)
      }
      catch {
        return
      }
      if (frame?.type === 'hello.rejected') {
        reject(frame.reason === 'incorrect_password' ? 'incorrect' : frame.reason === 'password_required' ? 'password' : 'incompatible')
      }
      else if (frame?.type === 'session' && frame.message?.type === 'status' && frame.message.payload?.status === 'server_info') {
        clearTimeout(closed)
        closed = undefined
        online.add(event.id)
        rejected = false
        const version = frame.message.payload.version
        update('online', typeof version === 'string' && /^\d+\.\d+\.\d+[\w.+-]{0,48}$/.test(version) ? version : undefined)
      }
    },
    dispose: () => clearTimeout(closed),
  }
}
