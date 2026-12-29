import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { expect, it } from 'vitest'
import { createCredentials } from '../src/credentials'
import { dial } from '../src/pairing'

it('enrolls on an isolated daemon and never accepts anonymous fallback', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'paseo-device-'))
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('no test port')
  const endpoint = `127.0.0.1:${address.port}`
  server.close()
  await once(server, 'close')
  writeFileSync(
    join(dir, 'config.json'),
    JSON.stringify({ version: 1, daemon: { listen: endpoint, relay: { enabled: false } } }),
  )
  const cli = (...args: string[]) =>
    execFileSync('paseo', [...args, '--home', '.'], {
      cwd: dir,
      env: { ...process.env, PASEO_HOME: dir },
      shell: process.platform === 'win32',
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  function invite(ttl = '10m') {
    const data = JSON.parse(cli('access', 'invite', '--add-device', 'owner', '--expires', ttl, '--json'))
    const token = data.token ?? data.data?.token
    if (!token)
      throw new Error('Missing test invite')
    return token
  }
  const signal = AbortSignal.timeout(150000)
  try {
    cli('daemon', 'start', '--timeout', '120')
    const identity = await dial(endpoint, signal)
    const token = invite()
    const device = await dial(endpoint, signal, identity, undefined, token)
    expect(Boolean(device.credentialId)).toBe(true)
    const map = new Map<string, string>()
    const secrets = {
      store: async (k: string, v: string) => {
        map.set(k, v)
      },
      get: async (k: string) => map.get(k),
      delete: async (k: string) => {
        map.delete(k)
      },
      onDidChange: () => ({ dispose() {} }),
    }
    await createCredentials(secrets).save(device)
    const saved = await createCredentials(secrets).get(identity.serverId)
    const reconnect = () => dial(endpoint, signal, identity, saved)
    expect((await reconnect()).credentialId).toBe(device.credentialId)
    await expect(dial(endpoint, signal, identity, undefined, token)).rejects.toMatchObject({ state: 'used' })
    const short = invite('1s')
    await new Promise(resolve => setTimeout(resolve, 1200))
    await expect(dial(endpoint, signal, identity, undefined, short)).rejects.toMatchObject({ state: 'expired' })
    cli('access', 'revoke', device.credentialId)
    await expect(reconnect()).rejects.toMatchObject({ state: 'revoked' })
    cli('access', 'enable')
    const next = await dial(endpoint, signal, identity, undefined, invite())
    expect((await dial(endpoint, signal, identity, next)).credentialId).toBe(next.credentialId)
  }
  finally {
    cli('daemon', 'stop')
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
  }
}, 180000)
