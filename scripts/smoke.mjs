import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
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
const workspace = join(temp, 'test.code-workspace')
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
  const extra = join(temp, 'extra-project')
  mkdirSync(extra)
  const manual = join(temp, 'manual-project')
  mkdirSync(manual)
  const source = join(manual, 'ref.ts')
  writeFileSync(source, 'const a = 1\nconst b = 2\nconst c = 3\n')
  writeFileSync(join(project, 'existing.ts'), 'const existing = 1\n')
  writeFileSync(join(extra, 'fresh.ts'), 'const fresh = 1\n')
  mkdirSync(join(temp, 'profile', 'User'), { recursive: true })
  writeFileSync(join(temp, 'profile', 'User', 'settings.json'), JSON.stringify({ 'files.simpleDialog.enable': true }))
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: 'work' }, { path: 'extra-project' }] }))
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
    workspace,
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
  await page.locator('.activitybar [aria-label^="Paseo"]').first().click()
  await page.locator('.sidebar .codicon-open-preview').first().click({ timeout: 12000 })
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
  const prompt = page.locator('.notification-list-item').filter({ hasText: 'Add this workspace folder to Paseo?' })
  await prompt.first().waitFor({ timeout: 10000 })
  if (await prompt.count() !== 1 || !(await prompt.textContent()).includes('extra-project'))
    throw new Error('Expected a single prompt for the unmatched workspace folder')
  await prompt.getByRole('button', { name: 'Add', exact: true }).click()
  for (let i = 0; i < 12; i++) {
    const projects = execFileSync('paseo', ['project', 'ls', '--home', 'daemon', '--json'], {
      cwd: temp,
      shell: process.platform === 'win32',
      windowsHide: true,
      encoding: 'utf8',
    })
    if (projects.includes('extra-project'))
      break
    if (i === 11)
      throw new Error('The daemon did not register the additional project')
    await delay(500)
  }
  console.log('Added the unmatched folder to Paseo.')
  if ([...connected].some(frame => !new URL(frame.url()).pathname.includes('/workspace/')))
    throw new Error('Adding the second folder displaced an existing workspace')
  await page.locator('.sidebar .codicon-new-folder').first().click({ timeout: 5000 })
  const input = page.locator('.quick-input-widget input').first()
  await input.fill(manual, { timeout: 5000 })
  await delay(600)
  await input.press('Enter')
  await delay(600)
  if (await input.isVisible())
    await input.press('Enter')
  let draft
  for (let i = 0; i < 30; i++) {
    draft = [...connected].find(frame => new URL(frame.url()).searchParams.get('dir')?.includes('manual-project'))
    if (draft)
      break
    if (i === 29)
      throw new Error(`Manual project did not open: ${[...connected].map(frame => frame.url()).join(', ')}`)
    await delay(300)
  }
  console.log('The native picker opened the new project in Paseo.')
  await draft.getByTestId('workspace-create-submit').waitFor({ timeout: 15000 })
  async function referenceFile(path, text) {
    // A newly mounted chat may grab focus while Quick Open is opening.
    for (let i = 0; i < 3; i++) {
      await page.locator('.activitybar [aria-label^="Paseo"]').first().press('ControlOrMeta+p')
      if (await input.waitFor({ timeout: 1500 }).then(() => true, () => false))
        break
    }
    await input.fill(path, { timeout: 5000 })
    await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: basename(path) }).first().click({ timeout: 5000 })
    const editor = page.locator('.monaco-editor .view-lines').filter({ hasText: text })
    await editor.click({ timeout: 10000 })
    await page.keyboard.press('Control+l')
    return editor
  }
  const editor = await referenceFile(source, 'const a')
  const attachment = draft.getByTestId('composer-workspace-file-attachment-pill').filter({ hasText: 'ref.ts' })
  await attachment.waitFor({ timeout: 12000 })
  if (/L\d/.test(await attachment.textContent()))
    throw new Error('Expected a whole-file reference without line numbers')
  await attachment.getByRole('button').last().click()
  await attachment.waitFor({ state: 'hidden' })
  await editor.click()
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Control+l')
  await attachment.filter({ hasText: 'L1-2' }).waitFor({ timeout: 12000 })
  console.log('Ctrl+L attached a file and a line range before the first message.')
  const switchProject = page.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'Open File Project' })
  const existing = await referenceFile(join(project, 'existing.ts'), 'const existing')
  await switchProject.waitFor({ timeout: 10000 })
  await input.press('Escape')
  await input.waitFor({ state: 'hidden' })
  await attachment.filter({ hasText: 'L1-2' }).waitFor()
  await existing.click()
  await page.keyboard.press('Control+l')
  await switchProject.click({ timeout: 10000 })
  const pills = draft.getByTestId('composer-workspace-file-attachment-pill')
  const inWorkspace = pills.filter({ hasText: 'existing.ts' })
  await inWorkspace.waitFor({ timeout: 15000 })
  if (!new URL(draft.url()).pathname.includes('/workspace/'))
    throw new Error('Expected a draft in the existing workspace')
  await inWorkspace.getByRole('button').last().click()
  await inWorkspace.waitFor({ state: 'hidden' })
  await existing.click()
  await page.keyboard.press('ControlOrMeta+Home')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Control+l')
  await inWorkspace.filter({ hasText: 'L1' }).waitFor({ timeout: 10000 })
  console.log('Ctrl+L switched to a workspace without a chat and opened a draft.')
  await referenceFile(join(extra, 'fresh.ts'), 'const fresh')
  await switchProject.click({ timeout: 10000 })
  await pills.filter({ hasText: 'fresh.ts' }).waitFor({ timeout: 15000 })
  if (!new URL(draft.url()).searchParams.get('dir')?.includes('extra-project') || await attachment.count())
    throw new Error('The new project should have a separate preselected draft')
  const workspaces = execFileSync('paseo', ['workspace', 'ls', '--home', 'daemon', '--json'], {
    cwd: temp,
    shell: process.platform === 'win32',
    windowsHide: true,
    encoding: 'utf8',
  })
  if (workspaces.includes('extra-project') || workspaces.includes('manual-project'))
    throw new Error('Referencing a file created a workspace before submission')
  console.log('Ctrl+L preselected the new project without creating a workspace.')
  if (failures.length)
    throw new Error('Paseo failed to load a module or connect to the test daemon')
}
finally {
  if (browser?.isConnected()) {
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
