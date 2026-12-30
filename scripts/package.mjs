import { execFileSync, execSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { check } from './check-vsix.mjs'

const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
const args = process.argv.slice(2).filter(arg => arg !== '--')
const out = args.indexOf('--out')
if (out >= 0 && !args[out + 1])
  throw new Error('Expected a VSIX path after --out')
const file = resolve(out >= 0 ? args[out + 1] : `${manifest.name}-${manifest.version}.vsix`)
if (out >= 0)
  args.splice(out, 2)

// Run the real prepublish once. Keep Expo workspaces and multiple npm caches
// out of VSCE's initial filesystem walk, which happens before files filtering.
execSync('pnpm run vscode:prepublish', { stdio: 'inherit' })
const stage = mkdtempSync(join(tmpdir(), 'paseo-package-'))
try {
  delete manifest.scripts
  delete manifest.devDependencies
  writeFileSync(join(stage, 'package.json'), JSON.stringify(manifest, null, 2))
  for (const pattern of manifest.files) {
    const path = pattern.replace(/\/\*\*$/, '')
    const name = path.split('dist/LICENSE.')[1]
    const source = name === 'curves' || name === 'hashes' ? `node_modules/@noble/${name}/LICENSE` : path
    cpSync(source, join(stage, path), { recursive: true })
  }
  execFileSync(process.execPath, [
    resolve('node_modules/@vscode/vsce/vsce'),
    'package',
    '--no-dependencies',
    '--githubBranch',
    'main',
    '--out',
    file,
    ...args,
  ], { cwd: stage, stdio: 'inherit' })
  check(file)
}
finally {
  rmSync(stage, { recursive: true, force: true })
}
