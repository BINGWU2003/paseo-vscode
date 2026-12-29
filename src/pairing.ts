import type { ConnectionState } from '../shared/protocol'
import type { DeviceKeypair } from '../upstream/paseo/packages/client/src/device-auth'
import type { Device, Identity } from './credentials'
import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'
import { generateDeviceKeypair, signDeviceAuthChallenge } from '../upstream/paseo/packages/client/src/device-auth'
import { parseConnectionOfferFromUrl } from '../upstream/paseo/packages/protocol/src/connection-offer-wire'
import { parseEndpoint } from './daemon'

export class PairError extends Error {
  constructor(readonly state: ConnectionState) {
    super(state)
  }
}

export function invitation(input: string, endpoint: string, identity: Identity) {
  const value = input.trim()
  if (!value || value.length > 8192)
    throw new PairError('invalidInvite')
  let token: string | undefined = value
  try {
    if (value.includes('://')) {
      const url = new URL(value)
      if (url.username || url.password || url.searchParams.has('password'))
        throw new PairError('invalidInvite')
      const offer
        = url.protocol === 'relay:'
          ? {
              serverId: decodeURIComponent(url.pathname.slice(1)),
              daemonPublicKeyB64: url.searchParams.get('key'),
              invite: url.searchParams.get('invite'),
            }
          : ['http:', 'https:'].includes(url.protocol)
              ? parseConnectionOfferFromUrl(value)
              : null
      if (offer) {
        if (offer.serverId !== identity.serverId || offer.daemonPublicKeyB64 !== identity.daemonPublicKeyB64)
          throw new PairError('mismatch')
        token = offer.invite ?? undefined
      }
      else {
        if (
          !['tcp:', 'ws:'].includes(url.protocol)
          || !['', '/', '/ws'].includes(url.pathname)
          || url.hash
          || url.searchParams.has('ssl')
        ) {
          throw new PairError('invalidInvite')
        }
        if (
          !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
          || url.port !== new URL(`ws://${endpoint}`).port
        ) {
          throw new PairError('mismatch')
        }
        token = url.searchParams.get('invite') ?? undefined
      }
      if (url.searchParams.getAll('invite').length > 1)
        throw new PairError('invalidInvite')
    }
  }
  catch (e) {
    throw e instanceof PairError ? e : new PairError('invalidInvite')
  }
  if (!token || !/^[-\w.~]{1,256}$/.test(token))
    throw new PairError('invalidInvite')
  return token
}

export function deviceHello(data: string, key: DeviceKeypair, invite?: string) {
  const hello = JSON.parse(data)
  if (hello?.type !== 'hello' || hello.protocolVersion !== 1)
    throw new PairError('incompatible')
  return JSON.stringify({
    type: 'hello',
    protocolVersion: 1,
    clientId: hello.clientId,
    clientType: hello.clientType,
    clientInfo: hello.clientInfo,
    appVersion: hello.appVersion,
    capabilities: { ...hello.capabilities, device_auth: true, hello_rejection: true, evolvable_hello_rejection: true },
    device: { alg: key.alg, publicKeyB64: key.publicKeyB64, label: 'Paseo for VS Code' },
    invite,
  })
}

export function handshake(expected?: Identity, key?: DeviceKeypair, credentialId?: string) {
  let signed = false
  return (data: string, send: (proof: string) => void): Identity | Device | undefined => {
    let frame
    try {
      frame = JSON.parse(data)
    }
    catch {
      throw new PairError('incompatible')
    }
    if (frame?.type === 'hello.rejected') {
      switch (frame.reason) {
        case 'invite_expired':
          throw new PairError('expired')
        case 'invite_used':
          throw new PairError('used')
        case 'invalid_invite':
          throw new PairError('invalidInvite')
        case 'incompatible_protocol':
          throw new PairError('incompatible')
        default:
          throw new PairError(credentialId ? 'revoked' : 'invalidInvite')
      }
    }
    if (!signed && frame?.type === 'hello.challenge') {
      const { serverId, daemonPublicKeyB64, nonce } = frame
      if (
        ![serverId, daemonPublicKeyB64, nonce].every(
          v => typeof v === 'string' && v.length > 0 && v.length <= 512 && !v.includes('\0'),
        )
      ) {
        throw new PairError('incompatible')
      }
      if (!expected || !key)
        return { serverId, daemonPublicKeyB64 }
      if (serverId !== expected.serverId || daemonPublicKeyB64 !== expected.daemonPublicKeyB64)
        throw new PairError('identity')
      signed = true
      send(
        JSON.stringify({
          type: 'hello.proof',
          alg: key.alg,
          signatureB64: signDeviceAuthChallenge({
            serverId,
            daemonPublicKeyB64,
            nonce,
            privateKeyBytes: key.privateKeyBytes,
          }),
        }),
      )
      return
    }
    const info = frame?.message?.payload
    if (
      !signed
      || !expected
      || !key
      || frame.type !== 'session'
      || frame.message?.type !== 'status'
      || info?.status !== 'server_info'
      || info.currentCredentialId === undefined
    ) {
      throw new PairError('incompatible')
    }
    if (info.serverId !== expected.serverId)
      throw new PairError('identity')
    if (
      typeof info.currentCredentialId !== 'string'
      || !info.currentCredentialId
      || (credentialId && info.currentCredentialId !== credentialId)
    ) {
      throw new PairError('revoked')
    }
    return { ...expected, key, credentialId: info.currentCredentialId }
  }
}

// Discovery stops at the challenge. Never open an anonymous session to read the daemon ID.
export function dial(endpoint: string, signal: AbortSignal): Promise<Identity>
export function dial(
  endpoint: string,
  signal: AbortSignal,
  identity: Identity,
  device?: Device,
  invite?: string,
): Promise<Device>
export function dial(endpoint: string, signal: AbortSignal, identity?: Identity, device?: Device, invite?: string) {
  return new Promise<Identity | Device>((resolve, reject) => {
    signal.throwIfAborted()
    const key = device?.key ?? generateDeviceKeypair()
    const receive = handshake(identity, key, device?.credentialId)
    const ws = new WebSocket(`ws://${parseEndpoint(endpoint)}/ws`, {
      handshakeTimeout: 5000,
      perMessageDeflate: false,
    })
    const timer = setTimeout(fail, 10000)
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', fail)
      ws.terminate()
    }
    function fail() {
      reject(new PairError('offline'))
      finish()
    }
    signal.addEventListener('abort', fail, { once: true })
    ws.once('error', fail)
    ws.once('close', fail)
    ws.once('open', () =>
      ws.send(
        deviceHello(
          JSON.stringify({ type: 'hello', protocolVersion: 1, clientType: 'cli', clientId: randomUUID() }),
          key,
          invite,
        ),
      ))
    ws.on('message', (data) => {
      try {
        const result = receive(data.toString(), proof => ws.send(proof))
        if (result) {
          resolve(result)
          finish()
        }
      }
      catch (e) {
        reject(e)
        finish()
      }
    })
  })
}
