import type { QuickPickItem, Webview } from 'vscode'
import type { Events } from './events'
import type { ViewEntry } from './view'
import { env, window } from 'vscode'
import { t } from '../shared/i18n'
import { hostFolder } from './projects'
import { remoteAuthority } from './settings'
import { resolveViewTarget } from './target'

export function workspaceController(
  views: Map<Webview, ViewEntry>,
  sidebar: () => Webview | undefined,
  open: () => PromiseLike<unknown>,
  events: Events,
) {
  const picks = new Map<string, Promise<number | null>>()
  function pickWorkspace(choices: QuickPickItem[]) {
    const key = JSON.stringify(choices)
    const pending = picks.get(key)
    if (pending)
      return pending
    const items = choices.map(({ label, description, detail }, index) => ({ label, description, detail, index }))
    const pick = Promise.resolve(
      window.showQuickPick(items, {
        title: env.language.startsWith('zh') ? '选择 Paseo 工作区' : 'Choose a Paseo workspace',
        matchOnDescription: true,
        matchOnDetail: true,
      }),
    )
      .then(
        item => item?.index ?? null,
        () => null,
      )
      .finally(() => picks.delete(key))
    picks.set(key, pick)
    return pick
  }
  async function addProject() {
    const view = await resolveViewTarget(views, sidebar(), open, sidebar, entry => !!entry.projects, events)
    const target = view && views.get(view)?.projects
    if (!view || !target) {
      void window.showInformationMessage(
        t('Wait for Paseo to connect and load projects, then try again.', '请等待 Paseo 连接并加载项目后重试。'),
      )
      return
    }
    const [uri]
      = (await window.showOpenDialog({
        title: t('Add Project to Paseo', '添加项目到 Paseo'),
        openLabel: t('Add Project', '添加项目'),
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
      })) ?? []
    if (!uri)
      return
    const folder = hostFolder(uri, remoteAuthority())
    if (!folder) {
      void window.showWarningMessage(t('Select a folder on the Paseo workspace host.', '请选择工作区主机上的目录。'))
      return
    }
    if (views.get(view)?.projects !== target) {
      void window.showWarningMessage(
        t('The Paseo connection changed. Select the project again.', '连接已变更，请重新选择项目。'),
      )
      return
    }
    await target.add(folder, false, true)
  }
  return { pickWorkspace, addProject }
}
