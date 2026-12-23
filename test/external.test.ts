import { beforeEach, expect, it, vi } from 'vitest'
import { openExternal } from '../src/external'

const { open, warn } = vi.hoisted(() => ({
  open: vi.fn(async (_uri: URL) => true),
  warn: vi.fn(),
}))

vi.mock('vscode', () => ({
  env: { openExternal: open },
  Uri: { parse: (value: string) => new URL(value) },
  window: { showWarningMessage: warn },
}))

beforeEach(() => {
  vi.clearAllMocks()
})

it('opens a GitHub review link with its query and comment anchor in VS Code', async () => {
  const url = 'https://github.com/getpaseo/paseo/pull/42?diff=split#discussion_r123'
  await openExternal(url)
  expect(open).toHaveBeenCalledExactlyOnceWith(new URL(url))
})

it('rejects malformed or non-web messages even if sent directly to the host', async () => {
  for (const value of [null, {}, 'command:test', 'javascript:alert(1)', 'file:///tmp/foo', 'vscode://foo', 'https://', 'https://host:99999', '//example.com'])
    await openExternal(value)
  expect(open).not.toHaveBeenCalled()
})

it('notifies the user when VS Code declines or fails to open a link', async () => {
  open.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('unavailable'))
  await openExternal('http://localhost:3000/')
  await openExternal('https://discord.gg/jz8T2uahpH')
  expect(warn).toHaveBeenCalledTimes(2)
})
