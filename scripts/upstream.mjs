import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { upgrade } from './upgrade.mjs'

export const source = 'upstream/paseo'
const lock = '.paseo-release.json'
export const release = JSON.parse(readFileSync(lock, 'utf8'))
const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' }).trim()

function checkLock() {
  if (!/^v\d+\.\d+\.\d+$/.test(release.tag) || !/^[a-f0-9]{40}$/.test(release.commit))
    throw new Error('Invalid Paseo release lock')
}

export function verifyRemoteTag(listing, pin) {
  const ref = `refs/tags/${pin.tag}`
  const refs = new Map(listing.trim().split(/\r?\n/).map(line => line.split('\t').reverse()))
  if (!refs.has(ref) || (refs.get(`${ref}^{}`) ?? refs.get(ref)) !== pin.commit)
    throw new Error('Remote Paseo tag does not match locked commit')
}

export function verify() {
  checkLock()
  if (git('rev-parse', 'HEAD') !== release.commit || `v${JSON.parse(git('show', 'HEAD:package.json')).version}` !== release.tag)
    throw new Error('Paseo checkout does not match the lock. Run git submodule update --init.')
}

async function main() {
  const args = process.argv.slice(2).filter(arg => arg !== '--')
  const [command, flag, version] = args.filter(arg => arg !== '--check' && arg !== '--package')
  if (!['probe', 'check', 'update'].includes(command) || (flag && (flag !== '--tag' || !version)))
    throw new Error('Usage: upstream.mjs probe|check|update [--tag vX.Y.Z] [--package]')
  if (command === 'probe') {
    checkLock()
    if (execFileSync('git', ['rev-parse', `HEAD:${source}`], { encoding: 'utf8' }).trim() !== release.commit)
      throw new Error('Gitlink does not match locked commit')
  }
  else {
    verify()
  }
  const ref = `refs/tags/${release.tag}`
  verifyRemoteTag(execFileSync('git', ['ls-remote', '--exit-code', 'https://github.com/getpaseo/paseo.git', ref, `${ref}^{}`], {
    encoding: 'utf8',
    timeout: 30000,
  }), release)
  const api = 'https://api.github.com/repos/getpaseo/paseo/releases/'
  const response = await fetch(api + (version ? `tags/${encodeURIComponent(version)}` : 'latest'), {
    signal: AbortSignal.timeout(30000),
    headers: process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {},
  })
  if (!response.ok)
    throw new Error(`Paseo release lookup failed: HTTP ${response.status}`)
  const { tag_name: tag, draft, prerelease } = await response.json()
  if (draft !== false || prerelease !== false || !/^v\d+\.\d+\.\d+$/.test(tag) || (version && tag !== version))
    throw new Error('Expected a stable Paseo release')
  console.log(`Paseo: ${release.tag} -> ${tag}`)
  if (command === 'probe') {
    appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\nchanged=${tag !== release.tag}\n`)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `Paseo — locked: ${release.tag} (${release.commit}) · selected: [${tag}](https://github.com/getpaseo/paseo/releases/tag/${tag})\n`)
    return
  }
  if (command === 'check' || args.includes('--check') || tag === release.tag)
    return
  if (git('status', '--porcelain'))
    throw new Error('Upstream has local edits')
  git('fetch', '--no-tags', '--depth=1', 'https://github.com/getpaseo/paseo.git', `refs/tags/${tag}`)
  const commit = git('rev-parse', 'FETCH_HEAD^{commit}')
  if (`v${JSON.parse(git('show', `${commit}:package.json`)).version}` !== tag)
    throw new Error('Unexpected package version')
  delete process.env.GITHUB_TOKEN
  upgrade(git, release, { tag, commit }, { packageVsix: args.includes('--package') })
  console.log('Verified Paseo upgrade. Review the submodule, release lock and README changes.')
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await main()
