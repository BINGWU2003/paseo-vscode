import type { ExtensionContext, Webview } from 'vscode'
import type { ViewEntry } from './view'
import process from 'node:process'
import { env, Uri, window, workspace } from 'vscode'

export async function showDiagnostics(context: ExtensionContext, views: Map<Webview, ViewEntry>, sidebar?: Webview) {
  const lines = [
    `Paseo for VS Code  ${context.extension.packageJSON.version}`,
    `Host  ${process.platform} / ${process.arch}`,
  ]
  try {
    const file = Uri.joinPath(context.extensionUri, 'dist', 'web', 'upstream.json')
    const build = JSON.parse(new TextDecoder().decode(await workspace.fs.readFile(file)))
    lines.push(`Paseo Web  ${build.tag} · ${build.commit.slice(0, 8)} · ${build.channel}`)
  }
  catch {
    lines.push('Paseo Web  unavailable')
  }
  for (const [view, { connection }] of views) {
    const { state, endpoint, version, retrySeconds } = connection
    lines.push('', `${view === sidebar ? 'Sidebar' : 'Editor'}  ${state}`)
    if (endpoint)
      lines.push(`Endpoint  ${endpoint}`)
    if (version)
      lines.push(`Daemon  ${version}`)
    if (retrySeconds)
      lines.push(`Retry interval  ${retrySeconds}s`)
  }
  if (!views.size)
    lines.push('', 'No active Paseo views')
  const detail = lines.join('\n')
  const zh = env.language.startsWith('zh')
  const copy = zh ? '复制' : 'Copy'
  const result = await window.showInformationMessage(zh ? 'Paseo 诊断信息' : 'Paseo Diagnostics', { modal: true, detail }, copy)
  if (result === copy)
    await env.clipboard.writeText(detail)
}
