import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export const source = 'upstream/paseo'
const lock = '.paseo-release.json'
export const release = JSON.parse(readFileSync(lock, 'utf8'))
const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' }).trim()

export function verify() {
  if (!/^v\d+\.\d+\.\d+$/.test(release.tag) || !/^[a-f0-9]{40}$/.test(release.commit))
    throw new Error('Invalid Paseo release lock')
  if (git('rev-parse', 'HEAD') !== release.commit || `v${JSON.parse(git('show', 'HEAD:package.json')).version}` !== release.tag)
    throw new Error('Paseo checkout does not match the lock. Run git submodule update --init.')
}

async function main() {
  const [command, flag, version] = process.argv.slice(2)
  if (!['check', 'update'].includes(command) || (flag && (flag !== '--tag' || !version)))
    throw new Error('Usage: upstream.mjs check|update [--tag vX.Y.Z]')
  verify()
  const api = 'https://api.github.com/repos/getpaseo/paseo/releases/'
  const response = await fetch(api + (version ? `tags/${encodeURIComponent(version)}` : 'latest'), {
    signal: AbortSignal.timeout(30000),
    headers: process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {},
  })
  if (!response.ok)
    throw new Error(`Paseo release lookup failed: HTTP ${response.status}`)
  const { tag_name: tag, draft, prerelease } = await response.json()
  if (draft || prerelease || !/^v\d+\.\d+\.\d+$/.test(tag) || (version && tag !== version))
    throw new Error('Expected a stable Paseo release')
  console.log(`Paseo: ${release.tag} -> ${tag}`)
  if (command === 'check' || tag === release.tag)
    return
  if (git('status', '--porcelain'))
    throw new Error('Upstream has local edits')
  git('fetch', '--no-tags', '--depth=1', 'https://github.com/getpaseo/paseo.git', `refs/tags/${tag}`)
  const commit = git('rev-parse', 'FETCH_HEAD^{commit}')
  if (`v${JSON.parse(git('show', `${commit}:package.json`)).version}` !== tag)
    throw new Error('Unexpected package version')
  git('checkout', '--detach', commit)
  try {
    writeFileSync(lock, `${JSON.stringify({ tag, commit }, null, 2)}\n`)
  }
  catch (error) {
    git('checkout', '--detach', release.commit)
    throw error
  }
  console.log('Run pnpm build and pnpm test before committing the submodule and release lock together.')
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await main()
