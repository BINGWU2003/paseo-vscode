import { expect, it } from 'vitest'
import { canCreate, checkSource, detect, inspectRelease, isVersionBump, releaseNotes } from '../scripts/release.mjs'
import { verifyRemoteTag } from '../scripts/upstream.mjs'

const version = '1.10.0'
const manifest = { publisher: 'BINGWU2003', name: 'paseo-for-vscode', version }
const repository = 'BINGWU2003/paseo-vscode'
const repo = { full_name: repository }
const sha = 'a'.repeat(40)
const digest = 'b'.repeat(64)
const pin = { tag: 'v0.23.0', commit: 'c'.repeat(40) }
const pr = {
  merged_at: '2026-01-01T00:00:00Z',
  merge_commit_sha: sha,
  base: { ref: 'main', repo },
  head: { ref: 'changeset-release/main', repo },
}
const notes = value => releaseNotes('## 1.10.0\r\n\r\n- Update\n## 1.9.0\nOld', version, pin, sha, value)

it('requires stable increasing versions and the same extension identity', () => {
  expect(isVersionBump(manifest, manifest)).toBe(false)
  expect(isVersionBump({ ...manifest, version: '1.9.9' }, manifest)).toBe(true)
  for (const next of ['1.9.99', '1.10.0-beta', '2.01.0', 'v2.0.0', '2.0.0+build'])
    expect(() => isVersionBump(manifest, { ...manifest, version: next })).toThrow()
  expect(() => isVersionBump({ ...manifest, name: 'other' }, manifest)).toThrow()
})

it('requires the exact merged main PR from this repository with no pending changesets', () => {
  checkSource([pr], repository, sha, ['config.json', 'README.md'])
  expect(() => checkSource([pr], repository, sha, ['pending.md'])).toThrow(/Unconsumed/)
  for (const change of [
    { merged_at: null },
    { merge_commit_sha: pin.commit },
    { base: { ...pr.base, ref: 'other' } },
    { head: { ...pr.head, ref: 'other' } },
    { head: { ...pr.head, repo: null } },
    { head: { ...pr.head, repo: { full_name: 'fork/paseo-vscode' } } },
  ]) {
    expect(() => checkSource([{ ...pr, ...change }], repository, sha, [])).toThrow(/merge commit/)
  }
})

it('binds the latest nonempty notes to the locked source, merge commit and tested digest', () => {
  expect(notes(digest)).toContain(`Commit: ${sha}\n\nSHA-256: ${digest}`)
  expect(notes(digest)).toContain(`getpaseo/paseo/commit/${pin.commit}`)
  expect(notes(digest)).not.toContain('Old')
  for (const text of ['## 1.10.0\n### Patch Changes', '## 1.10.0\n\n## 1.9.0\nOld', '## 2.0.0\nNew\n## 1.10.0\nOld', '## 1.10.0-beta\nBeta'])
    expect(() => releaseNotes(text, version, pin, sha, digest)).toThrow()
  expect(() => notes('')).toThrow()
})

const tag = { object: { type: 'commit', sha } }
const asset = { name: `paseo-for-vscode-${version}.vsix`, state: 'uploaded', digest: `sha256:${digest}` }
const published = {
  tag_name: `v${version}`,
  target_commitish: sha,
  draft: false,
  prerelease: false,
  published_at: pr.merged_at,
  assets: [asset],
  body: notes(digest),
}

function inspect(ref, release, releases = []) {
  const responses = {
    'git/ref/tags/v1.10.0': ref,
    'git/tags/annotated': tag,
    'releases/tags/v1.10.0': release,
    'releases?per_page=100&page=1': releases,
  }
  return inspectRelease(version, sha, notes, async path => responses[path])
}

it('creates only when neither tag nor release exists and fails closed on API errors', async () => {
  await expect(inspect(null, null)).resolves.toBeNull()
  await expect(inspect(null, null, [{ ...published, draft: true }])).rejects.toThrow()
  await expect(inspect(tag, null)).rejects.toThrow()
  await expect(inspect(null, published)).rejects.toThrow()
  await expect(inspectRelease(version, sha, notes, async () => {
    throw new Error('HTTP 403')
  })).rejects.toThrow('403')
})

it('recovers the original digest from lightweight and annotated tags on retry', async () => {
  await expect(inspect(tag, published)).resolves.toBe(digest)
  await expect(inspect({ object: { type: 'tag', sha: 'annotated' } }, published)).resolves.toBe(digest)
})

it('refuses conflicting tags, unpublished releases, changed notes and missing or replaced assets', async () => {
  await expect(inspect({ object: { type: 'commit', sha: pin.commit } }, published)).rejects.toThrow()
  for (const change of [
    { target_commitish: 'main' },
    { tag_name: 'v1.9.0' },
    { draft: true },
    { prerelease: true },
    { published_at: null },
    { body: notes('d'.repeat(64)) },
    { assets: [] },
    { assets: [asset, asset] },
    { assets: [{ ...asset, state: 'starter' }] },
    { assets: [{ ...asset, digest: null }] },
    { assets: [{ ...asset, digest: `sha256:${'d'.repeat(64)}` }] },
  ]) {
    await expect(inspect(tag, { ...published, ...change })).rejects.toThrow()
  }
})

it('compares the peeled remote tag before skipping an unchanged upstream build', () => {
  const ref = `refs/tags/${pin.tag}`
  verifyRemoteTag(`${pin.commit}\t${ref}`, pin)
  verifyRemoteTag(`${sha}\t${ref}\n${pin.commit}\t${ref}^{}\n`, pin)
  for (const listing of ['', `${sha}\t${ref}`, `${pin.commit}\t${ref}\n${sha}\t${ref}^{}`])
    expect(() => verifyRemoteTag(listing, pin)).toThrow(/Remote Paseo tag/)
})

it('binds manual recovery and push retries to the historical merge and its original asset', async () => {
  const before = 'e'.repeat(40)
  const env = { GITHUB_SHA: sha, GITHUB_REPOSITORY: repository, GITHUB_EVENT_NAME: 'push', BEFORE: before }
  const manual = { ...env, GITHUB_SHA: 'f'.repeat(40), GITHUB_EVENT_NAME: 'workflow_dispatch', RELEASE_COMMIT: sha }
  const files = `ls-tree -rz --name-only ${sha}:.changeset`
  const commands = {
    [`show ${sha}:package.json`]: JSON.stringify(manifest),
    [`show ${sha}^1:package.json`]: JSON.stringify({ ...manifest, version: '1.9.0' }),
    [`rev-parse ${sha}^1`]: before,
    [`merge-base --is-ancestor ${sha} ${manual.GITHUB_SHA}`]: '',
    [files]: 'README.md\0',
    [`show ${sha}:.paseo-release.json`]: JSON.stringify(pin),
    [`rev-parse ${sha}:upstream/paseo`]: pin.commit,
    [`show ${sha}:CHANGELOG.md`]: '## 1.10.0\n- Update',
  }
  const exec = (...args) => {
    expect(commands[args.join(' ')]).toBeDefined()
    return commands[args.join(' ')]
  }
  const responses = {
    [`commits/${sha}/pulls`]: [pr],
    'git/ref/tags/v1.10.0': null,
    'releases/tags/v1.10.0': null,
    'releases?per_page=100&page=1': [],
  }
  const check = event => detect(event, exec, async path => responses[path])
  await expect(check(env)).resolves.toEqual({ commit: sha, version, original: '' })
  await expect(check(manual)).rejects.toThrow(/published release/)
  responses['git/ref/tags/v1.10.0'] = tag
  responses['releases/tags/v1.10.0'] = published
  for (const event of [manual, env])
    await expect(check(event)).resolves.toEqual({ commit: sha, version, original: digest })
  commands[files] += 'pre/待发布.md\0'
  await expect(check(manual)).rejects.toThrow(/Unconsumed/)
  await expect(check({ ...manual, RELEASE_COMMIT: 'main' })).rejects.toThrow()
})

it('forbids manual creation, deleted originals and different bytes appearing during CI', () => {
  expect(canCreate('push', '', null, digest)).toBe(true)
  expect(canCreate('push', '', digest, digest)).toBe(false)
  expect(() => canCreate('workflow_dispatch', '', null, digest)).toThrow()
  for (const event of ['workflow_dispatch', 'push']) {
    expect(canCreate(event, digest, digest, digest)).toBe(false)
    expect(() => canCreate(event, digest, null, digest)).toThrow()
    expect(() => canCreate(event, '', digest, 'd'.repeat(64))).toThrow()
    expect(() => canCreate(event, digest, digest, 'd'.repeat(64))).toThrow()
    expect(() => canCreate(event, 'd'.repeat(64), digest, digest)).toThrow()
  }
})
