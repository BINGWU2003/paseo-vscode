import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { counts, replaceOnce, required } from '../scripts/patch-audit.mjs'
import { withRollback } from '../scripts/upgrade.mjs'

it('requires each registered patch and a unique anchor', () => {
  expect(Object.keys(counts).sort()).toEqual(Object.keys(required).sort())
  for (const text of ['missing', 'targettarget'])
    expect(() => replaceOnce(text, 'target', 'replacement', 'file')).toThrow()
  expect(replaceOnce('target', 'target', '$&', 'file')).toBe('$&')
})
it('restores build artifacts and metadata on a failed upgrade', () => {
  const dir = mkdtempSync(join(tmpdir(), 'paseo-upgrade-'))
  try {
    const docs = ['.paseo-release.json', 'README.md', 'README.zh-CN.md']
    for (const name of docs) writeFileSync(join(dir, name), 'before')
    const dist = join(dir, 'dist')
    mkdirSync(dist)
    writeFileSync(join(dist, 'host'), 'old')
    let restored = false
    expect(() =>
      withRollback(
        dir,
        () => {
          for (const name of docs) writeFileSync(join(dir, name), 'changed')
          mkdirSync(dist)
          writeFileSync(join(dist, 'host'), 'new')
          throw new Error('failed build')
        },
        () => {
          restored = true
        },
      ),
    ).toThrow('failed build')
    expect(restored).toBe(true)
    expect(readFileSync(join(dist, 'host'), 'utf8')).toBe('old')
    for (const name of docs) expect(readFileSync(join(dir, name), 'utf8')).toBe('before')
  }
  finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
