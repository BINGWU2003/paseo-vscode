import { afterEach, expect, it, vi } from 'vitest'
import { createRequests } from '../shared/rpc'
import { handshake, invitation } from '../src/pairing'
import { generateDeviceKeypair } from '../upstream/paseo/packages/client/src/device-auth'
import { encodeConnectionOffer } from '../upstream/paseo/packages/protocol/src/connection-offer-wire'

const identity = { serverId: 'srv_test', daemonPublicKeyB64: 'daemon' }
const parse = (s: string) => invitation(s, '127.0.0.1:6767', identity)
it('extracts an invitation without dialing the supplied address', () => {
  const encoded = encodeConnectionOffer({ v: 2, ...identity, invite: 'single', relay: { endpoint: 'example.org:443' } })
  for (const value of [
    'single',
    'tcp://localhost:6767?invite=single',
    'relay://example.org:443/srv_test?key=daemon&invite=single',
    `https://example.org/#offer=${encoded}`,
  ])
    expect(parse(value)).toBe('single')
  for (const value of [
    '',
    'two tokens',
    'tcp://example.org:6767?invite=test',
    'tcp://localhost:7000?invite=test',
    'tcp://localhost:6767?invite=a&invite=b',
    'relay://example.org:443/other?key=daemon&invite=test',
    'https://example.org/#offer=broken',
  ])
    expect(() => parse(value)).toThrow()
})
it('rejects changed identities, missing proof, anonymous fallback and swapped credentials', () => {
  const challenge = JSON.stringify({ ...identity, type: 'hello.challenge', nonce: 'one' })
  const info = (id?: string | null) =>
    JSON.stringify({
      type: 'session',
      message: {
        type: 'status',
        payload: {
          status: 'server_info',
          serverId: identity.serverId,
          currentAccount: { id: 'owner' },
          currentCredentialId: id,
        },
      },
    })
  const start = () => handshake(identity, generateDeviceKeypair(), 'cred')
  const send = vi.fn()
  expect(() => start()(info('cred'), send)).toThrow('incompatible')
  expect(() => start()(challenge.replace('srv_test', 'other'), send)).toThrow('identity')
  expect(send).not.toHaveBeenCalled()
  for (const id of [null, undefined, 'other']) {
    const receive = start()
    receive(challenge, send)
    expect(() => receive(info(id), send)).toThrow(id === undefined ? 'incompatible' : 'revoked')
  }
})
afterEach(() => {
  vi.useRealTimers()
})
it('bounds user confirmation, ignores late replies and cleans up extended timers', async () => {
  vi.useFakeTimers()
  const queue = createRequests<{ id: string }>(() => 'test', 100)
  const pending = queue.request(() => {})
  queue.extend('test', 200)
  vi.advanceTimersByTime(120)
  queue.extend('test', 200)
  vi.advanceTimersByTime(81)
  queue.complete({ id: 'test' })
  expect(await pending).toBeUndefined()
  const next = queue.request(() => {})
  queue.extend('test')
  queue.cancel()
  expect(await next).toBeNull()
  expect(vi.getTimerCount()).toBe(0)
})
