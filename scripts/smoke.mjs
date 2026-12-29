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
  mkdirSync(join(project, 'app'))
  const extra = join(temp, 'extra-project')
  mkdirSync(extra)
  const manual = join(temp, 'manual-project')
  mkdirSync(manual)
  const source = join(manual, 'ref.ts')
  writeFileSync(source, 'const a = 1\nconst b = 2\nconst c = 3\n')
  writeFileSync(join(project, 'existing.ts'), 'const existing = 1\n')
  const outside = join(temp, 'outside.ts')
  writeFileSync(outside, 'const outside = 1\n')
  mkdirSync(join(temp, 'profile', 'User'), { recursive: true })
  writeFileSync(join(temp, 'profile', 'User', 'settings.json'), JSON.stringify({ 'files.simpleDialog.enable': true }))
  writeFileSync(workspace, JSON.stringify({ folders: [{ path: 'work/app' }, { path: 'extra-project' }] }))
  mkdirSync(home)
  writeFileSync(join(home, 'config.json'), JSON.stringify({ version: 1, daemon: { listen: endpoint, relay: { enabled: false } } }))
  cli('start', '--timeout', '120')
  const { serverId } = await fetch(`http://${endpoint}/api/status`).then(r => r.json())
  if (!serverId)
    throw new Error('Daemon did not report a server ID')
  execFileSync('paseo', ['workspace', 'create', '--home', 'daemon', '--isolation', 'local', '--path', 'work'], {
    cwd: temp,
    shell: process.platform === 'win32',
    windowsHide: true,
    stdio: 'inherit',
  })
  cli('stop')
  const env = { ...process.env, PASEO_VSCODE_ENDPOINT: endpoint }
  delete env.ELECTRON_RUN_AS_NODE
  // The downloaded Electron build has no installed sandbox helper or desktop keyring on hosted Linux runners.
  const headlessLinux = process.platform === 'linux' && process.env.GITHUB_ACTIONS === 'true'
  child = spawn(exe, [
    ...(headlessLinux ? ['--no-sandbox', '--disable-gpu', '--password-store=basic'] : []),
    `--user-data-dir=${join(temp, 'profile')}`,
    `--extensions-dir=${join(temp, 'extensions')}`,
    `--extensionDevelopmentPath=${process.env.PASEO_TEST_EXTENSION_PATH || process.cwd()}`,
    '--locale=en',
    '--disable-extensions',
    '--disable-workspace-trust',
    '--disable-updates',
    '--skip-welcome',
    '--skip-release-notes',
    `--remote-debugging-port=${new URL(debug).port}`,
    workspace,
  ], { env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
  let startupLog = ''
  function captureStartup(chunk) {
    startupLog = (startupLog + chunk).slice(-4000)
  }
  child.stderr.on('data', captureStartup)
  await once(child, 'spawn')
  const deadline = Date.now() + 60000
  while (true) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error(`VS Code exited during startup (${child.signalCode ?? child.exitCode})\n${startupLog}`)
    if (Date.now() >= deadline)
      throw new Error(`VS Code debugging endpoint did not start within 60s\n${startupLog}`)
    if (await fetch(`${debug}/json/version`, { signal: AbortSignal.timeout(1500) }).then(r => r.ok, () => false))
      break
    await delay(500)
  }
  child.stderr.off('data', captureStartup)
  child.stderr.resume()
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
  async function waitForStatus(state) {
    for (let i = 0; i < 100; i++) {
      for (const frame of page.frames()) {
        if (await frame.locator(`#paseo-connection[data-state="${state}"]`).count().catch(() => 0))
          return frame
      }
      await delay(250)
    }
    throw new Error(`Missing Paseo connection state: ${state}`)
  }
  await waitForStatus('offline')
  cli('start', '--timeout', '120')
  const pairing = await waitForStatus('unpaired')
  const issued = JSON.parse(execFileSync('paseo', ['access', 'invite', '--add-device', 'owner', '--home', 'daemon', '--json'], { cwd: temp, shell: process.platform === 'win32', windowsHide: true, encoding: 'utf8' }))
  const token = issued.token ?? issued.data?.token
  if (!token)
    throw new Error('Missing test invitation')
  await pairing.locator('#invite').evaluate((field, value) => {
    field.value = value
  }, token)
  await pairing.locator('#pair').click()
  await waitForStatus('online')
  console.log('Paired using a single-use invitation.')
  console.log('Paseo detected the late daemon start without a manual reload.')
  await page.locator('.sidebar .codicon-open-preview').first().click({ timeout: 12000 })
  const connected = new Set()
  for (let i = 0; i < 120; i++) {
    for (const frame of page.frames()) {
      if (!await frame.locator('meta[name=paseo-host]').count().catch(() => 0))
        continue
      const route = new URL(frame.url()).pathname
      const content = await frame.locator('#root').textContent({ timeout: 3000 }).catch(() => '') ?? ''
      if (i % 10 === 0)
        console.log('Paseo view initializing', content.length)
      if (route.startsWith(`/h/${encodeURIComponent(serverId)}/workspace/`) && content.trim())
        connected.add(frame)
    }
    if (connected.size >= 2)
      break
    await delay(500)
  }
  if (connected.size < 2)
    throw new Error('Expected the editor and sidebar to open the existing workspace')
  console.log('Both Paseo views matched the parent workspace from a subfolder.')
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
  async function waitForComposerFocus() {
    await draft.waitForFunction(() => document.hasFocus() && document.activeElement?.matches('[data-prompt-editor]'), undefined, { timeout: 5000 })
  }
  async function referenceFile(path, text) {
    // A newly mounted chat may grab focus while Quick Open is opening.
    for (let i = 0; i < 3; i++) {
      await page.locator('.activitybar [aria-label^="Paseo"]').first().press('ControlOrMeta+p')
      try {
        await input.fill(path, { timeout: 2000 })
        await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: basename(path) }).first().click({ timeout: 5000 })
        break
      }
      catch (error) {
        if (i === 2)
          throw error
        await page.keyboard.press('Escape')
      }
    }
    const editor = page.locator('.monaco-editor .view-lines').filter({ hasText: text })
    await editor.click({ timeout: 10000 })
    // Quick Open and the workspace picker reuse VS Code's quick input widget.
    await input.waitFor({ state: 'hidden', timeout: 5000 })
    await page.keyboard.press('Control+l')
    return editor
  }
  const editor = await referenceFile(source, 'const a')
  const attachment = draft.getByTestId('composer-workspace-file-attachment-pill').filter({ hasText: 'ref.ts' })
  await attachment.waitFor({ timeout: 12000 })
  if (/L\d/.test(await attachment.textContent()))
    throw new Error('Expected a whole-file reference without line numbers')
  await waitForComposerFocus()
  await attachment.getByRole('button').last().click()
  await attachment.waitFor({ state: 'hidden' })
  await editor.click()
  await page.keyboard.press('ControlOrMeta+Home')
  for (let i = 0; i < 6; i++)
    await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Shift+ArrowLeft')
  await page.keyboard.press('Control+l')
  await attachment.filter({ hasText: 'L1-2' }).waitFor({ timeout: 12000 })
  await waitForComposerFocus()
  console.log('Ctrl+L attached a file and a line range and focused the composer before the first message.')
  const currentDraft = draft.url()
  async function assertDraftPreserved(kind) {
    const before = new URL(currentDraft)
    const after = new URL(draft.url())
    if (after.href !== before.href) {
      const changed = ['serverId', 'dir', 'name', 'projectId', 'draftId', 'noProject', 'launch']
        .filter(key => before.searchParams.get(key) !== after.searchParams.get(key))
      throw new Error(`${kind} changed the draft route (${before.pathname} -> ${after.pathname}, changed fields: ${changed.join(', ') || 'other'})`)
    }
    if (await input.isVisible())
      throw new Error(`${kind} opened a picker after Quick Open closed`)
  }
  await editor.click()
  await page.keyboard.press('ControlOrMeta+Home')
  const chip = attachment.getByText('ref.ts', { exact: true })
  await chip.click()
  await page.locator('.monaco-editor.focused .view-lines').filter({ hasText: 'const a' }).waitFor({ timeout: 5000 })
  await page.keyboard.type('Z')
  await page.locator('.monaco-editor .view-lines').filter({ hasText: /const\s+Z\s+b\s*=/ }).waitFor({ timeout: 5000 })
  await chip.click()
  await page.locator('.notification-list-item').filter({ hasText: /referenced code has changed|引用的代码已变化/ }).first().waitFor({ timeout: 5000 })
  await page.keyboard.press('ControlOrMeta+z')
  await editor.waitFor({ timeout: 5000 })
  console.log('Draft attachment restored exact columns and warned after the selected text changed.')
  await attachment.getByRole('button').last().click()
  await attachment.waitFor({ state: 'hidden' })
  await editor.click()
  const existing = await referenceFile(join(project, 'existing.ts'), 'const existing')
  const pills = draft.getByTestId('composer-workspace-file-attachment-pill')
  const inWorkspace = pills.filter({ hasText: 'existing.ts' })
  await inWorkspace.waitFor({ timeout: 10000 })
  await assertDraftPreserved('Cross-project reference')
  await inWorkspace.getByRole('button').last().click()
  await inWorkspace.waitFor({ state: 'hidden' })
  await existing.click()
  const external = await referenceFile(outside, 'const outside')
  const outsidePill = pills.filter({ hasText: 'outside.ts' })
  await outsidePill.waitFor({ timeout: 10000 })
  await assertDraftPreserved('External reference')
  console.log('Ctrl+L added cross-project and standalone files without switching projects or prompting.')
  await external.click()
  await page.keyboard.press('ControlOrMeta+w')
  await external.waitFor({ state: 'hidden', timeout: 5000 })
  await outsidePill.getByText('outside.ts', { exact: true }).click({ timeout: 5000 })
  await external.waitFor({ timeout: 10000 })
  console.log('Clicking an external file reference reopened the file in VS Code without a prompt.')
  const channel = () => draft.locator('meta[name=paseo-host]').getAttribute('content', { timeout: 3000 })
  const beforeRestart = await channel()
  cli('stop')
  await draft.locator('#paseo-connection[data-state="reconnecting"]').waitFor({ timeout: 12000 })
  cli('start', '--timeout', '120')
  await draft.locator('#paseo-connection[data-state="online"]').waitFor({ state: 'attached', timeout: 45000 })
  await outsidePill.waitFor({ timeout: 10000 })
  if (draft.url() !== currentDraft || await channel() !== beforeRestart)
    throw new Error('Restarting the daemon replaced the draft or its Webview')
  console.log('Paseo recovered in place after a daemon restart, preserving the draft and attachment.')
  const workspaces = execFileSync('paseo', ['workspace', 'ls', '--home', 'daemon', '--json'], {
    cwd: temp,
    shell: process.platform === 'win32',
    windowsHide: true,
    encoding: 'utf8',
  })
  if (workspaces.includes('extra-project') || workspaces.includes('manual-project'))
    throw new Error('Referencing a file created a workspace before submission')
  console.log('References left the workspace list unchanged.')
  // Restart the extension host so the second login must read SecretStorage.
  await page.keyboard.press('ControlOrMeta+Shift+p')
  await input.fill('>Developer: Reload Window')
  await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'Developer: Reload Window' }).first().click()
  for (let i = 0; i < 100 && !draft.isDetached(); i++) await delay(100)
  if (!draft.isDetached())
    throw new Error('VS Code kept the previous webview after reload')
  await page.locator('.monaco-workbench').waitFor()
  await page.keyboard.press('ControlOrMeta+Shift+p')
  await input.fill('>Paseo: Open Sidebar')
  await page.locator('.quick-input-list .monaco-list-row').filter({ hasText: 'Paseo: Open Sidebar' }).first().click()
  const restored = await waitForStatus('online')
  if (await restored.locator('meta[name=paseo-host]').getAttribute('content') === beforeRestart)
    throw new Error('The test window did not reload')
  console.log('Restored the paired device after reloading VS Code.')
  await page.locator('.sidebar .codicon-open-preview').first().click({ timeout: 12000 })
  for (let attempt = 0; attempt < 120; attempt++) {
    const online = await Promise.all(page.frames().map(frame => frame.locator('#paseo-connection[data-state="online"]').count().catch(() => 0)))
    if (online.filter(Boolean).length === 2)
      break
    if (attempt === 119)
      throw new Error('Expected both views to restore their pairing')
    await delay(250)
  }
  const accounts = JSON.parse(execFileSync('paseo', ['access', 'ls', '--home', 'daemon', '--json'], { cwd: temp, shell: process.platform === 'win32', windowsHide: true, encoding: 'utf8' }))
  const devices = (accounts.accounts ?? accounts.data?.accounts).flatMap(account => account.devices).filter(device => device.label === 'Paseo for VS Code')
  if (devices.length !== 1)
    throw new Error('Views did not share one enrollment')
  execFileSync('paseo', ['access', 'revoke', devices[0].id, '--home', 'daemon'], { cwd: temp, shell: process.platform === 'win32', windowsHide: true, stdio: 'pipe' })
  await waitForStatus('revoked')
  for (let attempt = 0; attempt < 50; attempt++) {
    const found = await Promise.all(page.frames().map(frame => frame.locator('#paseo-connection[data-state="revoked"]').count().catch(() => 0)))
    if (found.filter(Boolean).length === 2)
      break
    if (attempt === 49)
      throw new Error('Expected revocation in both views')
    await delay(100)
  }
  console.log('Both views shared one device and detected revocation.')
  if (failures.length)
    throw new Error('Paseo failed to load a module or connect to the test daemon')
}
finally {
  if (browser?.isConnected()) {
    const session = await browser.newBrowserCDPSession()
    await session.send('Browser.close').catch(() => {})
    await browser.close()
  }
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    await Promise.race([once(child, 'exit'), delay(2500)])
    if (child.exitCode === null && child.signalCode === null)
      child.kill()
  }
  cli('stop')
  rmSync(temp, { force: true, recursive: true, maxRetries: 6, retryDelay: 500 })
}
