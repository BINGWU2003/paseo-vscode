import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { adapt } from './adapt.mjs'
import { release, source, verify } from './upstream.mjs'

verify()
const cache = resolve('.cache', release.commit)
const app = join(cache, 'packages/app')
const hash = createHash('sha256').update(release.commit)
for (const path of [
  'scripts/adapt.mjs',
  'scripts/build-web.mjs',
  'scripts/patch-audit.mjs',
  ...['scripts/patches', 'web', 'shared']
    .flatMap(dir => readdirSync(dir, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .sort(),
])
  hash.update(path).update(readFileSync(path))
const version = hash.digest('hex')
const output = 'dist/web'
const stamp = join(cache, '.vscode-deps')
const env = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !/^npm_config_(?:globalconfig|ignore_workspace_root_check|node_linker|npm_globalconfig|overrides|shell_emulator|store_dir|trust_policy|verify_deps_before_run|_jsr_registry)$/i.test(
          key,
        ),
    ),
  ),
  CI: '1',
  EXPO_NO_TELEMETRY: '1',
  ELECTRON_SKIP_BINARY_DOWNLOAD: '1',
  ONNXRUNTIME_NODE_INSTALL: 'skip',
  PASEO_WEB_PLATFORM: 'vscode',
}
function npm(...args) {
  return execFileSync('npm', args, { cwd: cache, stdio: 'inherit', shell: process.platform === 'win32', env })
}

const check = process.argv.includes('--check')
const prepare = process.argv.includes('--prepare-only')
if (
  !check
  && !prepare
  && !process.argv.includes('--force')
  && existsSync('dist/web/index.html')
  && existsSync('dist/paseo-build')
  && readFileSync('dist/paseo-build', 'utf8') === version
) {
  console.log(`Using cached Paseo Web ${release.tag}`)
}
else {
  mkdirSync(cache, { recursive: true })
  const archive = join(cache, 'source.tar')
  execFileSync('git', [
    '-C',
    source,
    '-c',
    'core.autocrlf=false',
    'archive',
    '--format=tar',
    '-o',
    archive,
    release.commit,
  ])
  execFileSync('tar', ['-xf', archive, '-C', cache])
  rmSync(archive)
  for (const dir of ['src/vscode', 'src/vscode-hooks', 'shared'])
    rmSync(join(app, dir), { recursive: true, force: true })
  adapt(app)

  if (!existsSync(stamp) || !existsSync(join(cache, 'node_modules/expo'))) {
    npm(
      'ci',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--prefer-offline',
      '--include-workspace-root',
      ...[
        'app',
        'client',
        'protocol',
        'relay',
        'plugin',
        'highlight',
        'expo-two-way-audio',
        'react-native-enriched-markdown',
      ].map(name => `--workspace=packages/${name}`),
    )
    // Run Paseo's patches explicitly, without installing Git hooks or Electron binaries.
    npm('run', 'postinstall')
    npm('run', 'build:app-deps')
    writeFileSync(stamp, release.commit)
  }
  if (check || prepare) {
    if (check)
      (await import('./check-web.mjs')).checkWeb(app)
    process.exit(0)
  }
  execFileSync(
    process.execPath,
    [join(cache, 'node_modules/expo/bin/cli'), 'export', '--platform', 'web', '--max-workers', '4'],
    {
      cwd: app,
      stdio: 'inherit',
      env,
    },
  )
  if (!existsSync(join(app, 'dist/index.html')))
    throw new Error('No index.html in Expo export')
  rmSync(output, { recursive: true, force: true })
  cpSync(join(app, 'dist'), output, { recursive: true })
  copyFileSync(join(cache, 'LICENSE'), 'dist/LICENSE.paseo')
  copyFileSync('node_modules/ws/LICENSE', 'dist/LICENSE.ws')
  writeFileSync('dist/paseo-build', version)
}

// A new extension version can reuse the same cached Paseo Web bundle.
const upstream = {
  ...release,
  repository: 'getpaseo/paseo',
  channel: 'stable',
  extensionVersion: JSON.parse(readFileSync('package.json', 'utf8')).version,
}
writeFileSync(join(output, 'upstream.json'), `${JSON.stringify(upstream, null, 2)}\n`)
