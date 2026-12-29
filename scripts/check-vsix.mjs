import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'

const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
export function check(file) {
  const zip = unzipSync(readFileSync(file))
  function entry(name) {
    const data = zip[`extension/${name}`]
    assert(data?.length, `Missing or empty entry ${name}`)
    return data
  }
  const manifest = JSON.parse(strFromU8(entry('package.json')))
  assert.equal(manifest.version, pkg.version)
  assert.equal(`${manifest.publisher}.${manifest.name}`, 'BINGWU2003.paseo-for-vscode')
  assert.equal(manifest.main, './dist/index.cjs')
  const pin = JSON.parse(readFileSync('.paseo-release.json', 'utf8'))
  assert.deepEqual(JSON.parse(strFromU8(entry('dist/web/upstream.json'))), {
    ...pin,
    extensionVersion: pkg.version,
    repository: 'getpaseo/paseo',
    channel: 'stable',
  })
  for (const path of [
    'dist/index.cjs',
    'LICENSE.md',
    'package.nls.json',
    'package.nls.zh-cn.json',
    manifest.icon,
    'res/icon.svg',
    'res/icon-light.svg',
    'res/icon-dark.svg',
    ...['ws', 'paseo', 'curves', 'hashes'].map(name => `dist/LICENSE.${name}`),
  ])
    entry(path)
  const html = strFromU8(entry('dist/web/index.html'))
  assert.match(html, /<script [^>]*src="\/_expo\//)
  for (const [, path] of html.matchAll(/(?:src|href)="\/([^"]+)"/g)) entry(`dist/web/${path}`)
  for (const name of Object.keys(zip)) {
    assert(
      !/^extension\/(?:src|test|shared|scripts|web|node_modules|upstream|\.cache)\/|\.map$|\/paseo-build$/.test(name),
      name,
    )
  }
  console.log('Verified', file, pin.tag)
}
if (process.argv[1] === fileURLToPath(import.meta.url))
  check(process.argv[2] ?? `${pkg.name}-${pkg.version}.vsix`)
