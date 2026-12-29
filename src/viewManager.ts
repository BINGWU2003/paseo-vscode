import type { ExtensionContext, Webview, WebviewPanel, WebviewView } from 'vscode'
import type { ConnectionManager } from './connectionManager'
import type { Events } from './events'
import type { HostServices } from './router'
import type { ViewEntry } from './view'
import { Uri, ViewColumn, window } from 'vscode'
import { endpoint } from './settings'
import { createView } from './view'

export function createViewManager(
  context: ExtensionContext,
  views: Map<Webview, ViewEntry>,
  manager: ConnectionManager,
  events: Events,
  changed: () => void,
  services: Omit<HostServices, 'activity' | 'column'>,
) {
  const root = Uri.joinPath(context.extensionUri, 'dist', 'web')
  let panel: WebviewPanel | undefined
  let sidebar: Webview | undefined
  let active: Webview | undefined
  function attach(owner: WebviewPanel | WebviewView) {
    const view = owner.webview
    if (owner !== panel)
      sidebar = view
    if (owner.visible)
      active = view
    const entry = createView(owner, {
      root,
      endpoint,
      manager,
      changed,
      events,
      activity() {
        active = view
        changed()
      },
      ...services,
      column: owner === panel ? ViewColumn.Beside : ViewColumn.Active,
      onVisible() {
        active = view
      },
      onDispose() {
        views.delete(view)
        if (sidebar === view)
          sidebar = undefined
        if (active === view)
          active = undefined
        if (owner === panel)
          panel = undefined
        changed()
      },
    })
    views.set(view, entry)
    return entry.render()
  }

  function openEditor() {
    if (panel)
      return panel.reveal()
    panel = window.createWebviewPanel('paseo.editor', 'Paseo', ViewColumn.Active, { retainContextWhenHidden: true })
    panel.iconPath = {
      light: Uri.joinPath(context.extensionUri, 'res', 'icon-light.svg'),
      dark: Uri.joinPath(context.extensionUri, 'res', 'icon-dark.svg'),
    }
    active = panel.webview
    return attach(panel)
  }
  return { attach, openEditor, sidebar: () => sidebar, active: () => active }
}
