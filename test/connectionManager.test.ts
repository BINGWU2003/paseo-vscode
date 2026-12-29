import { afterEach, expect, it, vi } from 'vitest'
import { createConnectionManager } from '../src/connectionManager'
import { generateDeviceKeypair } from '../upstream/paseo/packages/client/src/device-auth'

const dial = vi.hoisted(() => vi.fn())
vi.mock('../src/pairing', async load => ({ ...(await load<typeof import('../src/pairing')>()), dial }))
const identity = { serverId: 'srv', daemonPublicKeyB64: 'daemon' }
const device = { ...identity, key: generateDeviceKeypair(), credentialId: 'cred' }
const endpoint = 'localhost:6767'
function setup() {
  const secrets = { get: vi.fn(), store: vi.fn(), delete: vi.fn(), onDidChange: () => ({ dispose() {} }) }
  const refresh = vi.fn(async () => {})
  const display = vi.fn()
  const manager = createConnectionManager(secrets, display, refresh)
  dial.mockReset().mockResolvedValue(identity)
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ status: 'ok' })),
  )
  return { secrets, display, manager, refresh }
}
afterEach(() => vi.unstubAllGlobals())
it('shares discovery, consumes one invitation, retries storage without reusing it and forgets locally', async () => {
  const { manager, secrets, display, refresh } = setup()
  const signal = new AbortController().signal
  await Promise.all([1, 2].map(() => expect(manager.connect(endpoint, signal)).rejects.toThrow('unpaired')))
  expect(fetch).toHaveBeenCalledOnce()
  expect(dial).toHaveBeenCalledOnce()
  dial.mockResolvedValueOnce(identity).mockResolvedValueOnce(device)
  secrets.store.mockRejectedValueOnce(new Error('no storage'))
  await Promise.all([manager.pair(endpoint, 'sample'), manager.pair(endpoint, 'ignored')])
  expect(display).toHaveBeenLastCalledWith('storage', endpoint)
  expect(manager.pendingSave).toBe(true)
  await manager.pair(endpoint)
  expect(refresh).toHaveBeenCalledOnce()
  expect(dial).toHaveBeenCalledTimes(3)
  expect(secrets.store.mock.calls[0][1]).not.toContain('sample')
  await manager.forget()
  expect(secrets.delete).toHaveBeenCalledWith('paseo.device.v1.srv')
  expect(display).toHaveBeenLastCalledWith('unpaired', endpoint)
})
it('does not store results after changing endpoints', async () => {
  const { manager, secrets } = setup()
  await expect(manager.connect(endpoint, new AbortController().signal)).rejects.toThrow('unpaired')
  dial.mockResolvedValueOnce(identity).mockImplementationOnce(async () => {
    manager.reset()
    return device
  })
  await manager.pair(endpoint, 'sample')
  expect(secrets.store).not.toHaveBeenCalled()
})
