import type { ExtensionContext, Webview } from 'vscode'
import type { ViewEntry } from './view'
import process from 'node:process'
import { env, Uri, window, workspace } from 'vscode'
import { t } from '../shared/i18n'

export async function diagnosticReport(context: ExtensionContext, views: Map<Webview, ViewEntry>, sidebar?: Webview) {
  const lines = [
    `Paseo for VS Code  ${context.extension.packageJSON.version}`,
    `${t('Host', '宿主')}  ${process.platform} / ${process.arch}`,
  ]
  try {
    const file = Uri.joinPath(context.extensionUri, 'dist', 'web', 'upstream.json')
    const build = JSON.parse(new TextDecoder().decode(await workspace.fs.readFile(file)))
    lines.push(`Paseo Web  ${build.tag} · ${build.commit.slice(0, 8)} · ${build.channel}`)
  }
  catch {
    lines.push(t('Paseo Web  unavailable', 'Paseo Web  不可用'))
  }
  const labels = {
    online: '在线',
    connecting: '连接中',
    offline: '离线',
    reconnecting: '重连中',
    unpaired: '未配对',
    pairing: '配对中',
    revoked: '设备授权失效',
    identity: '主机身份变化',
    storage: '凭据存储不可用',
    invalidInvite: '邀请无效',
    expired: '邀请过期',
    used: '邀请已使用',
    mismatch: '主机不匹配',
    invalid: '无效地址',
    error: '加载失败',
    incompatible: '版本不兼容',
  }
  for (const [view, { connection }] of views) {
    const { state, endpoint, version, retrySeconds } = connection
    lines.push('', `${view === sidebar ? t('Sidebar', '侧栏') : t('Editor', '编辑器')}  ${t(state, labels[state])}`)
    if (state === 'online')
      lines.push(t('Device key verified', '设备密钥已验证'))
    if (endpoint)
      lines.push(`${t('Endpoint', '地址')}  ${endpoint}`)
    if (version)
      lines.push(`Daemon  ${version}`)
    if (retrySeconds)
      lines.push(`${t('Retry interval', '重试间隔')}  ${retrySeconds}s`)
  }
  if (!views.size)
    lines.push('', t('No active Paseo views', '未打开 Paseo 视图'))
  return lines.join('\n')
}
export async function showDiagnostics(detail: string) {
  const zh = env.language.startsWith('zh')
  const copy = zh ? '复制' : 'Copy'
  const result = await window.showInformationMessage(
    zh ? 'Paseo 诊断信息' : 'Paseo Diagnostics',
    { modal: true, detail },
    copy,
  )
  if (result === copy)
    await env.clipboard.writeText(detail)
}
