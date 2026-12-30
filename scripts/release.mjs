import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { execFileSync } from 'node:child_process'
import { appendFileSync, readFileSync } from 'node:fs'
import process from 'node:process'
import { extractReleaseNotes } from './changelog.mjs'

const stable = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/
const sha256 = /^[a-f0-9]{64}$/
const commit = /^[a-f0-9]{40}$/

export function isVersionBump(previous, current) {
  for (const pkg of [previous, current]) {
    assert.equal(pkg.name, 'paseo-for-vscode')
    assert.equal(pkg.publisher, 'BINGWU2003')
    assert.match(pkg.version, stable)
  }
  const before = previous.version.split('.').map(BigInt)
  const after = current.version.split('.').map(BigInt)
  const index = after.findIndex((n, i) => n !== before[i])
  if (index === -1)
    return false
  assert(after[index] > before[index], 'Refusing a version rollback')
  return true
}

export function checkSource(pulls, repository, sha, files) {
  const merged = pulls.some(pr => pr.merged_at && pr.merge_commit_sha === sha
    && pr.base.ref === 'main' && pr.base.repo?.full_name === repository
    && pr.head.ref === 'changeset-release/main' && pr.head.repo?.full_name === repository)
  assert(merged, 'Expected the exact merge commit of a same-repository Changesets PR')
  assert(!files.some(name => name !== 'README.md' && /(?:\.md|\/changes\.json)$/i.test(name)), 'Unconsumed changesets')
}

export function releaseNotes(changelog, version, pin, sha, digest) {
  assert.match(version, stable)
  assert.match(sha, commit)
  assert.match(digest, sha256)
  assert.match(pin.commit, commit)
  assert.match(pin.tag, /^v\d+\.\d+\.\d+$/)
  const notes = extractReleaseNotes(changelog, version)
  assert(changelog.match(/^##[ \t]+(\S+)/m)?.[1] === version && notes?.replace(/^[ \t]*#+[ \t].*$/gm, '').trim(), 'Expected current release notes first')
  const repo = 'https://github.com/getpaseo/paseo'
  return `${notes}\n\nExtension v${version} · [Paseo Web ${pin.tag}](${repo}/releases/tag/${pin.tag}) · [${pin.commit.slice(0, 8)}](${repo}/commit/${pin.commit}) · Stable\n\nCommit: ${sha}\n\nSHA-256: ${digest}\n`
}

async function api(path, optional = false) {
  const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/${path}`, {
    headers: { Authorization: `Bearer ${process.env.GH_TOKEN}` },
    signal: AbortSignal.timeout(30000),
  })
  if (optional && response.status === 404)
    return null
  assert(response.ok, `GitHub ${path} failed: HTTP ${response.status}`)
  return response.json()
}

// A missing tag alone is insufficient: draft releases may have no tag yet.
export async function inspectRelease(version, sha, notesFor, get = api) {
  const tag = `v${version}`
  const ref = await get(`git/ref/tags/${tag}`, true)
  const release = await get(`releases/tags/${tag}`, true)
  if (ref === null && release === null) {
    for (let page = 1; ; page++) {
      const releases = await get(`releases?per_page=100&page=${page}`)
      assert(!releases.some(item => item.tag_name === tag), 'Conflicting release or draft')
      if (releases.length < 100)
        return null
    }
  }
  assert(ref && release, 'Incomplete tag or release')
  let target = ref.object
  if (target.type === 'tag')
    target = (await get(`git/tags/${target.sha}`)).object
  assert(target.type === 'commit' && target.sha === sha, 'Tag points to a different commit')
  assert(release.tag_name === tag && release.target_commitish === sha
    && release.draft === false && release.prerelease === false && Number.isFinite(Date.parse(release.published_at)), 'Expected a published release for this commit')
  const assets = release.assets.filter(asset => asset.name === `paseo-for-vscode-${version}.vsix`)
  assert(assets.length === 1 && assets[0].state === 'uploaded', 'Expected one original VSIX')
  const digest = assets[0].digest?.match(/^sha256:([a-f0-9]{64})$/)?.[1]
  assert(digest && release.body?.replaceAll('\r\n', '\n').trim() === notesFor(digest).trim(), 'Release notes or original SHA-256 mismatch')
  return digest
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const read = file => readFileSync(file, 'utf8')
const output = (key, value) => appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`)

export function canCreate(event, expected, original, tested) {
  assert.match(tested, sha256)
  if (expected || event !== 'push')
    assert(expected && expected === original, 'Original release missing or changed')
  if (original)
    assert.equal(original, tested, 'Original SHA-256 differs from tested VSIX')
  return !original
}

export async function detect(env, exec = git, get = api) {
  const { BEFORE, GITHUB_EVENT_NAME: event, GITHUB_REPOSITORY, GITHUB_SHA: head } = env
  const manual = event === 'workflow_dispatch'
  assert(manual || event === 'push')
  const sha = manual ? env.RELEASE_COMMIT : head
  assert.match(sha, commit)
  if (manual)
    exec('merge-base', '--is-ancestor', sha, head)
  const show = path => exec('show', `${sha}:${path}`)
  const current = JSON.parse(show('package.json'))
  const { version } = current
  const bumped = isVersionBump(JSON.parse(exec('show', `${sha}^1:package.json`)), current)
  if (!manual) {
    assert.match(BEFORE, commit)
    if (exec('rev-parse', `${sha}^1`) !== BEFORE) {
      const file = await get(`contents/package.json?ref=${BEFORE}`)
      const changed = isVersionBump(JSON.parse(Buffer.from(file.content, 'base64').toString()), current)
      assert.equal(changed, bumped, 'Version change must be on the pushed merge commit')
    }
    if (!bumped)
      return { commit: sha, version: '', original: '' }
  }
  assert(bumped, 'Expected version bump on the merge itself')
  const files = exec('ls-tree', '-rz', '--name-only', `${sha}:.changeset`).split('\0')
  checkSource(await get(`commits/${sha}/pulls`), GITHUB_REPOSITORY, sha, files)
  const pin = JSON.parse(show('.paseo-release.json'))
  assert.equal(exec('rev-parse', `${sha}:upstream/paseo`), pin.commit)
  const changelog = show('CHANGELOG.md')
  const notesFor = digest => releaseNotes(changelog, version, pin, sha, digest)
  notesFor('0'.repeat(64))
  const original = await inspectRelease(version, sha, notesFor, get)
  assert(!manual || original, 'Manual recovery requires a published release')
  return { commit: sha, version, original: original ?? '' }
}

export async function runRelease(command) {
  const { GITHUB_EVENT_NAME, GITHUB_SHA, COMMIT: sha, ORIGINAL, SHA256 } = process.env
  assert.equal(process.env.GITHUB_REF, 'refs/heads/main')
  if (command === 'detect') {
    for (const [key, value] of Object.entries(await detect(process.env)))
      output(key, value)
    return
  }
  assert.match(sha, commit)
  if (GITHUB_EVENT_NAME === 'push')
    assert.equal(sha, GITHUB_SHA)
  assert.equal(git('rev-parse', 'HEAD'), sha)
  const { version } = JSON.parse(read('package.json'))
  assert.match(version, stable)
  assert.equal(version, process.env.VERSION)
  const pin = JSON.parse(read('.paseo-release.json'))
  const notesFor = digest => releaseNotes(read('CHANGELOG.md'), version, pin, sha, digest)
  if (command === 'notes') {
    process.stdout.write(notesFor(SHA256))
    return
  }
  assert(['inspect', 'verify'].includes(command))
  const original = await inspectRelease(version, sha, notesFor)
  if (command === 'verify')
    assert(original && original === SHA256, 'Missing release or changed original SHA-256')
  else if (canCreate(GITHUB_EVENT_NAME, ORIGINAL, original, SHA256))
    output('create', 'true')
}

if (import.meta.main)
  await runRelease(process.argv[2])
