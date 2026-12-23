import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'

async function freePort() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address()
  server.close()
  await once(server, 'close')
  return port
}

const exe = process.env.VSCODE_TEST_EXE
if (!exe)
  throw new Error('Set VSCODE_TEST_EXE to the VS Code executable.')
const temp = mkdtempSync(join(tmpdir(), 'paseo-extension-'))
const home = join(temp, 'daemon')
const project = join(temp, 'work')
const endpoint = `127.0.0.1:${await freePort()}`
const debug = `http://127.0.0.1:${await freePort()}`
function cli(...args) {
  return execFileSync('paseo', ['daemon', ...args, '--home', 'daemon'], {
    cwd: temp,
    shell: process.platform === 'win32',
    windowsHide: true,
    stdio: 'inherit',
  })
}
let child
let browser
try {
  mkdirSync(project)
  mkdirSync(home)
  writeFileSync(join(home, 'config.json'), JSON.stringify({ version: 1, daemon: { listen: endpoint, relay: { enabled: false } } }))
  cli('start', '--timeout', '60')
  const { serverId } = await fetch(`http://${endpoint}/api/status`).then(r => r.json())
  if (!serverId)
    throw new Error('Daemon did not report a server ID')
  execFileSync('paseo', ['workspace', 'create', '--home', 'daemon', '--isolation', 'local', '--path', 'work'], {
    cwd: temp,
    shell: process.platform === 'win32',
    windowsHide: true,
    stdio: 'inherit',
  })
  const env = { ...process.env, PASEO_VSCODE_ENDPOINT: endpoint }
  delete env.ELECTRON_RUN_AS_NODE
  child = spawn(exe, [
    `--user-data-dir=${join(temp, 'profile')}`,
    `--extensions-dir=${join(temp, 'extensions')}`,
    `--extensionDevelopmentPath=${process.cwd()}`,
    '--disable-extensions',
    '--disable-workspace-trust',
    '--disable-updates',
    '--skip-welcome',
    '--skip-release-notes',
    `--remote-debugging-port=${new URL(debug).port}`,
    project,
  ], { env, windowsHide: true, stdio: 'ignore' })
  child.on('error', error => console.error(error.message))
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null)
      throw new Error('VS Code exited before loading the extension')
    if (await fetch(`${debug}/json/version`).then(r => r.ok, () => false))
      break
    await delay(500)
  }
  browser = await chromium.connectOverCDP(debug)
  const context = browser.contexts()[0]
  let page
  for (let i = 0; i < 60 && !page; i++) {
    page = context.pages().find(p => p.url().includes('workbench'))
    if (!page)
      await delay(500)
  }
  if (!page)
    throw new Error('No VS Code workbench')
  const failures = []
  page.on('console', (entry) => {
    if (/AsyncRequireError|\[HostRuntime\] initial connection hint probe failed|violates .*Content Security Policy/i.test(entry.text())) {
      failures.push(entry.text().slice(0, 400))
      console.log(failures.at(-1))
    }
  })
  page.on('pageerror', error => console.error(error.message.slice(0, 400)))
  await page.locator('.monaco-workbench').waitFor()
  async function command(name) {
    await page.keyboard.press('F1')
    const input = page.locator('.quick-input-widget input').first()
    await input.waitFor()
    await input.fill(`>${name}`)
    await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: name }).first().click()
  }
  await command('Paseo: Open Sidebar')
  await command('Paseo: Open in Editor')
  const connected = new Set()
  for (let i = 0; i < 120; i++) {
    for (const frame of page.frames()) {
      if (!await frame.locator('meta[name=paseo-host]').count().catch(() => 0))
        continue
      const route = new URL(frame.url()).pathname
      const content = await frame.locator('#root').textContent({ timeout: 3000 }).catch(() => '') ?? ''
      if (i % 10 === 0)
        console.log('Paseo route', route, content.slice(0, 150))
      if (route.startsWith(`/h/${encodeURIComponent(serverId)}/workspace/`) && content.trim())
        connected.add(frame)
    }
    if (connected.size >= 2)
      break
    await delay(500)
  }
  if (connected.size < 2)
    throw new Error('Expected the editor and sidebar to open the existing workspace')
  console.log('Both Paseo views opened the existing workspace.')
  if (failures.length)
    throw new Error('Paseo failed to load a module or connect to the test daemon')
}
finally {
  if (browser) {
    const session = await browser.newBrowserCDPSession()
    await session.send('Browser.close').catch(() => {})
    await browser.close()
  }
  if (child && child.exitCode === null) {
    await Promise.race([once(child, 'exit'), delay(2500)])
    if (child.exitCode === null)
      child.kill()
  }
  cli('stop')
  rmSync(temp, { force: true, recursive: true, maxRetries: 6, retryDelay: 500 })
}
