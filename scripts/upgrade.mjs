import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

export function withRollback(root, apply, restore) {
  const original = new Map(
    ['.paseo-release.json', 'README.md', 'README.zh-CN.md'].map((name) => {
      const path = join(root, name)
      return [path, readFileSync(path)]
    }),
  )
  const dist = join(root, 'dist')
  const cache = join(root, '.cache')
  mkdirSync(cache, { recursive: true })
  const backup = mkdtempSync(join(cache, 'upgrade-'))
  const saved = join(backup, 'dist')
  if (existsSync(dist))
    renameSync(dist, saved)
  try {
    apply()
  }
  catch (error) {
    for (const [file, bytes] of original) writeFileSync(file, bytes)
    rmSync(dist, { recursive: true, force: true })
    if (existsSync(saved))
      renameSync(saved, dist)
    restore()
    throw error
  }
  finally {
    if (!existsSync(saved))
      rmSync(backup, { recursive: true, force: true })
  }
  rmSync(backup, { recursive: true, force: true })
}

export function upgrade(git, current, next, { packageVsix = false } = {}) {
  const original = git('rev-parse', '--abbrev-ref', 'HEAD')
  const checkout = commit => git('checkout', '--detach', commit)
  withRollback(
    process.cwd(),
    () => {
      checkout(next.commit)
      writeFileSync('.paseo-release.json', `${JSON.stringify(next, null, 2)}\n`)
      for (const doc of ['README.md', 'README.zh-CN.md']) {
        const content = readFileSync(doc, 'utf8')
        const badge = content.replace(/^\[!\[Paseo v[^\n]+$/m, line => line.replaceAll(current.tag, next.tag))
        if (badge === content)
          throw new Error(`Missing Paseo badge in ${doc}`)
        writeFileSync(doc, badge)
      }
      for (const task of ['typecheck', 'test', packageVsix ? 'ext:package' : 'build']) {
        execFileSync('pnpm', [task], { stdio: 'inherit', shell: process.platform === 'win32' })
      }
    },
    () => (original === 'HEAD' ? checkout(current.commit) : git('checkout', original)),
  )
}
