import type { SecretStorage } from 'vscode'
import type { ConnectionState } from '../shared/protocol'
import type { Device, Identity } from './credentials'
import { probeDaemon } from './connection'
import { createCredentials } from './credentials'
import { dial, invitation, PairError } from './pairing'

export type ConnectionManager = ReturnType<typeof createConnectionManager>
export function createConnectionManager(
  secrets: SecretStorage,
  display: (state: ConnectionState, endpoint?: string) => void,
  refresh: () => Promise<unknown>,
) {
  const store = createCredentials(secrets)
  let target: { endpoint: string, identity: Identity } | undefined
  let unsaved: Device | undefined
  let busy = false
  let blocked: ConnectionState | undefined
  let generation = new AbortController()
  const probes = new Map<string, { controller: AbortController, task: Promise<Device>, users: number }>()
  function reset() {
    generation.abort()
    generation = new AbortController()
    for (const item of probes.values()) item.controller.abort()
    probes.clear()
    busy = false
    blocked = undefined
    unsaved = undefined
    target = undefined
  }
  function show(state: ConnectionState) {
    blocked = state
    display(state, target?.endpoint)
  }
  async function inspect(endpoint: string, signal: AbortSignal) {
    await probeDaemon(endpoint, signal)
    signal.throwIfAborted()
    const identity = await dial(endpoint, signal)
    signal.throwIfAborted()
    const changed = target?.endpoint === endpoint && target.identity.serverId !== identity.serverId
    target = { endpoint, identity }
    if (changed)
      throw new PairError('identity')
    const device = await store.get(identity.serverId).catch(() => {
      throw new PairError('storage')
    })
    signal.throwIfAborted()
    if (!device)
      throw new PairError('unpaired')
    if (device.daemonPublicKeyB64 !== identity.daemonPublicKeyB64)
      throw new PairError('identity')
    return dial(endpoint, signal, identity, device)
  }
  async function connect(endpoint: string, signal: AbortSignal) {
    if (blocked && target?.endpoint === endpoint)
      throw new PairError(blocked)
    let probe = probes.get(endpoint)
    if (!probe) {
      const controller = new AbortController()
      probe = { controller, task: inspect(endpoint, controller.signal), users: 0 }
      probes.set(endpoint, probe)
    }
    const item = probe
    item.users++
    const leave = () => {
      signal.removeEventListener('abort', leave)
      if (--item.users === 0) {
        item.controller.abort()
        if (probes.get(endpoint) === item)
          probes.delete(endpoint)
      }
    }
    signal.addEventListener('abort', leave, { once: true })
    try {
      return await item.task
    }
    finally {
      if (!signal.aborted)
        leave()
    }
  }
  async function pair(endpoint: string, input?: string) {
    if (!target || target.endpoint !== endpoint || busy)
      return
    const { identity } = target
    const { signal } = generation
    busy = true
    show('pairing')
    try {
      let device = unsaved
      if (input !== undefined) {
        const token = invitation(input, endpoint, identity)
        const now = await dial(endpoint, signal)
        if (now.serverId !== identity.serverId || now.daemonPublicKeyB64 !== identity.daemonPublicKeyB64)
          throw new PairError('identity')
        device = await dial(endpoint, signal, identity, undefined, token)
      }
      if (signal.aborted)
        return
      if (!device)
        throw new PairError('unpaired')
      unsaved = device
      await store.save(device).catch(() => {
        throw new PairError('storage')
      })
      if (signal.aborted)
        return
      unsaved = undefined
      blocked = undefined
      await refresh()
    }
    catch (e) {
      if (!signal.aborted)
        show(e instanceof PairError ? e.state : 'error')
    }
    finally {
      if (!signal.aborted)
        busy = false
    }
  }
  return {
    connect,
    pair,
    reset,
    dispose: reset,
    get target() {
      return target
    },
    get busy() {
      return busy
    },
    get pendingSave() {
      return !!unsaved
    },
    retry() {
      if (!busy)
        blocked = undefined
    },
    reject(state: ConnectionState) {
      if (!busy)
        show(state)
    },
    async forget() {
      if (!target || busy)
        return
      const { signal } = generation
      busy = true
      show('unpaired')
      unsaved = undefined
      try {
        await store.forget(target.identity.serverId)
      }
      catch {
        if (!signal.aborted)
          show('storage')
      }
      finally {
        if (!signal.aborted)
          busy = false
      }
    },
  }
}
