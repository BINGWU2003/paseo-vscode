import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, realpath, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WebSocketServer } from 'ws'
import { closestRoots } from '../shared/paths'
import { parseEndpoint } from '../src/daemon'
import { createEditorAccess } from '../src/editor'
import { renderHtml } from '../src/html'
import { deviceHello } from '../src/pairing'
import { createBridge } from '../src/transport'
import { generateDeviceKeypair } from '../upstream/paseo/packages/client/src/device-auth'

describe('workspace daemon', () => {
  const key = generateDeviceKeypair()
  const device = { key, serverId: 'test', daemonPublicKeyB64: 'daemon', credentialId: 'cred' }
  it('maps wildcard listeners to loopback and rejects remote addresses and URL components', () => {
    expect(parseEndpoint('0.0.0.0:6767')).toBe('127.0.0.1:6767')
    expect(parseEndpoint('[::]:6767')).toBe('[::1]:6767')
    for (const value of ['10.0.0.1:6767', '127.0.0.1:0', 'localhost:65536', 'localhost:1/x', 'localhost@evil:22', 'pipe:foo'])
      expect(() => parseEndpoint(value)).toThrow()
  })

  it('authenticates only a Paseo hello', () => {
    expect(() => deviceHello('{}', key)).toThrow()
    const hello = JSON.parse(deviceHello(JSON.stringify({ type: 'hello', protocolVersion: 1, invite: 'ignored', auth: { kind: 'password' } }), key))
    expect(hello.device.publicKeyB64).toBe(key.publicKeyB64)
    expect(hello.auth).toBeUndefined()
    expect(hello.invite).toBeUndefined()
  })

  it('pins connections, injects host credentials and passes binary frames both ways', async () => {
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0, path: '/ws' })
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string')
      throw new Error('missing test port')
    const endpoint = `127.0.0.1:${address.port}`
    const id = randomUUID()
    const events: object[] = []
    const bridge = createBridge(endpoint, device, event => events.push(event), vi.fn())
    try {
      bridge.receive({ type: 'connect', id, data: 'ws://localhost:1/ws' })
      expect(events.pop()).toMatchObject({ type: 'close', code: 1008 })
      const ready = once(server, 'connection')
      bridge.receive({ type: 'connect', id, data: `ws://localhost:${address.port}/ws` })
      const [peer] = await ready
      await expect.poll(() => events[0]).toEqual({ id, type: 'open' })
      const hello = once(peer, 'message')
      bridge.receive({ id, type: 'send', data: '{"type":"hello","protocolVersion":1}' })
      expect(JSON.parse(String((await hello)[0])).device.publicKeyB64).toBe(key.publicKeyB64)
      peer.send(JSON.stringify({ type: 'hello.challenge', nonce: 'nonce', serverId: 'test', daemonPublicKeyB64: 'daemon' }))
      await once(peer, 'message')
      peer.send(JSON.stringify({ type: 'session', message: { type: 'status', payload: { status: 'server_info', serverId: 'test', currentCredentialId: 'cred' } } }))
      await expect.poll(() => events.length).toBe(2)
      events.pop()
      const binary = once(peer, 'message')
      const payload = Uint8Array.of(7, 0, 255)
      bridge.receive({ id, type: 'send', data: payload.buffer })
      expect([...(await binary)[0]]).toEqual([...payload])
      peer.send(payload)
      await expect.poll(() => events[1]).toEqual({ id, type: 'message', data: payload.buffer })
      expect(JSON.stringify(events)).not.toContain('privateKeyBytes')
      bridge.receive({ id, type: 'close' })
      await expect.poll(() => events[2]).toMatchObject({ type: 'close' })
    }
    finally {
      bridge.dispose()
      server.close()
    }
  })
})

it('rewrites Expo root URLs and safely encodes the workspace config', () => {
  const html = renderHtml('<head><link href="/assets/asset.css"></head><script src="/_expo/main.js"></script>', 'https://local/web', 'https://local', {
    endpoint: '127.0.0.1:6767',
    folders: ['"><script>bad</script>'],
    windows: false,
  })
  expect(html).toContain('src="https://local/web/_expo/main.js"')
  expect(html).not.toContain('<base ')
  expect(html).toContain('href="https://local/web/assets/asset.css"')
  expect(html).not.toContain('<script>bad')
  expect(html).toContain('Content-Security-Policy')
})

function matchWorkspace(folders: string[], entries: { id: string, workspaceDirectory: string }[], windows: boolean) {
  return closestRoots(folders, entries, w => w.workspaceDirectory, windows)[0]?.id ?? null
}

it('matches exact workspace and worktree roots using the workspace host OS', () => {
  const entries = [{ id: 'main', workspaceDirectory: 'D:/Code' }, { id: 'worktree', workspaceDirectory: 'D:/Code/topic' }]
  expect(matchWorkspace(['d:\\code\\topic\\'], entries, true)).toBe('worktree')
  expect(matchWorkspace(['D:/code/topic'], entries, false)).toBeNull()
  expect(matchWorkspace(['D:/Code/a'], entries, true)).toBe('main')
})

it('uses the first matching folder and its deepest checkout on a directory boundary', () => {
  const entries = [
    { id: 'repo', workspaceDirectory: '/repo/' },
    { id: 'nested', workspaceDirectory: '/repo/.trees/one' },
    { id: 'linked', workspaceDirectory: '/repo-topic' },
  ]
  expect(matchWorkspace(['/other', '/repo/.trees/one/src', '/repo'], entries, false)).toBe('nested')
  expect(matchWorkspace(['/repo-topic/apps'], entries, false)).toBe('linked')
  expect(matchWorkspace(['/repo-other'], entries, false)).toBeNull()
  expect(matchWorkspace(['/Repo/src'], entries, false)).toBeNull()
  expect(matchWorkspace(['/tmp'], [{ id: 'root', workspaceDirectory: '/' }], false)).toBe('root')
})

describe('editor access', () => {
  let base: string
  let root: string
  let other: string
  let outside: string
  const confirm = vi.fn(async (_file: string) => false)

  beforeEach(async () => {
    confirm.mockClear()
    base = await mkdtemp(join(tmpdir(), 'paseo-vscode-'))
    root = join(base, 'root')
    other = join(base, 'other')
    outside = join(base, 'outside')
    await mkdir(root)
    await mkdir(other)
    await writeFile(join(root, 'inside'), '')
    await writeFile(join(other, 'inside'), '')
    await writeFile(outside, '')
    return () => rm(base, { recursive: true, force: true })
  })

  it('opens files across workspace folders regardless of the Paseo project', async () => {
    const { resolveEditorFile } = createEditorAccess(confirm)
    expect(await resolveEditorFile([root], root, 'inside')).toBe(join(root, 'inside'))
    const target = join(other, 'inside')
    expect(await resolveEditorFile([root, other], root, target)).toBe(target)
    expect(await resolveEditorFile([root, other], base, 'other/inside')).toBe(target)
    expect(confirm).not.toHaveBeenCalled()
  })

  it('remembers only the referenced file, even in an empty VS Code window', async () => {
    const { remember, resolveEditorFile } = createEditorAccess(confirm)
    await remember([outside])
    expect(await resolveEditorFile([], null, outside.replaceAll('\\', '/'))).toBe(await realpath(outside))
    expect(await resolveEditorFile([], base, 'outside')).toBe(await realpath(outside))
    expect(confirm).not.toHaveBeenCalled()
    expect(await resolveEditorFile([], root, 'inside')).toBeUndefined()
    expect(confirm).toHaveBeenCalledOnce()
  })

  it('prompts for traversal and symlinks, remembering only approvals for this session', async () => {
    const { resolveEditorFile } = createEditorAccess(confirm)
    await symlink(base, join(root, 'escape'), 'junction')
    const file = await realpath(outside)
    expect(await resolveEditorFile([root], root, '../outside')).toBeUndefined()
    confirm.mockResolvedValueOnce(true)
    expect(await resolveEditorFile([root], root, 'escape/outside')).toBe(file)
    expect(confirm).toHaveBeenLastCalledWith(file)
    expect(await resolveEditorFile([root], base, 'outside')).toBe(file)
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(await createEditorAccess(confirm).resolveEditorFile([root], root, outside)).toBeUndefined()
  })

  it('limits workspace-only opens to files whose real path stays inside a workspace folder', async () => {
    const { remember, resolveEditorFile } = createEditorAccess(confirm)
    await remember([outside])
    await symlink(base, join(root, 'escape'), 'junction')
    expect(await resolveEditorFile([root, other], root, 'inside', { workspaceOnly: true })).toBe(join(root, 'inside'))
    expect(await resolveEditorFile([root, other], root, join(other, 'inside'), { workspaceOnly: true })).toBe(join(other, 'inside'))
    expect(await resolveEditorFile([root], root, outside, { workspaceOnly: true })).toBeUndefined()
    expect(await resolveEditorFile([root], root, '../outside', { workspaceOnly: true })).toBeUndefined()
    expect(await resolveEditorFile([root], root, 'escape/outside', { workspaceOnly: true })).toBeUndefined()
    expect(await resolveEditorFile([root], base, 'missing-outside', { workspaceOnly: true })).toBeUndefined()
    expect(confirm).not.toHaveBeenCalled()
  })

  it('reports deleted files and invalid targets without prompting', async () => {
    const { remember, resolveEditorFile } = createEditorAccess(confirm)
    await remember([outside])
    await rm(outside)
    await expect(resolveEditorFile([root], root, outside)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(resolveEditorFile([root], null, 'inside')).rejects.toThrow('Missing project')
    await expect(resolveEditorFile([root], root, '.')).rejects.toThrow('regular file')
    expect(confirm).not.toHaveBeenCalled()
  })

  it('does not grant access if a link changes during confirmation', async () => {
    const link = join(root, 'link')
    await symlink(other, link, 'junction')
    const { resolveEditorFile } = createEditorAccess(async () => {
      await unlink(link)
      await symlink(root, link, 'junction')
      return true
    })
    await expect(resolveEditorFile([root], root, 'link/inside')).rejects.toThrow('File target changed')
  })
})
