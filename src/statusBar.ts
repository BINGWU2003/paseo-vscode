import type { Webview } from 'vscode'
import type { ViewEntry } from './view'
import { commands, window } from 'vscode'
import { t } from '../shared/i18n'

export function createStatusBar(views: Map<Webview, ViewEntry>, active: () => Webview | undefined) {
  const bar = window.createStatusBarItem()
  bar.command = 'paseo.status'
  function update() {
    const view = active()
    const state = ((view && views.get(view)) || views.values().next().value)?.connection.state
    const [icon, label] = !state
      ? ['plug', t('Open Paseo', '打开 Paseo')]
      : state === 'online'
        ? ['check', t('Device authenticated', '设备已认证')]
        : state === 'connecting' || state === 'reconnecting' || state === 'pairing'
          ? ['sync~spin', t('Connecting', '正在连接')]
          : state === 'unpaired'
            ? ['key', t('Pair device', '配对设备')]
            : ['warning', t('Check connection', '检查连接')]
    bar.text = `$(${icon}) Paseo`
    bar.tooltip = label
    bar.show()
  }
  update()
  async function show(detail: string) {
    const actions = [
      ['open', t('Open sidebar', '打开侧栏')],
      ['refresh', t('Reconnect', '重新连接')],
      ['pair', t('Pair device', '配对设备')],
      ['forgetPairing', t('Forget pairing', '忘记配对')],
      ['copyDiagnostics', t('Copy diagnostics', '复制诊断信息')],
      ['settings', t('Settings', '设置')],
    ].map(([id, label]) => ({ id, label }))
    const summary = detail.split('\n').filter(Boolean)
    const selection = await window.showQuickPick(
      [
        { id: 'diagnostics', label: summary[0], description: summary[2], detail: summary.slice(3).join(' · ') },
        ...actions,
      ],
      { title: t('Paseo connection status', 'Paseo 连接状态') },
    )
    if (selection?.id === 'settings')
      return commands.executeCommand('workbench.action.openSettings', 'paseo')
    if (selection)
      return commands.executeCommand(`paseo.${selection.id}`)
  }
  return { update, show, dispose: () => bar.dispose() }
}
