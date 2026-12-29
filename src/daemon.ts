import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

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
