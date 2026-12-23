import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function replaceOnce(source, before, after, file) {
  const first = source.indexOf(before)
  if (first === -1 || source.includes(before, first + 1))
    throw new Error(`Paseo adaptation no longer matches ${file}: ${before}`)
  return source.replace(before, () => after)
}

export function adapt(app) {
  const patch = (name, changes) => {
    const path = join(app, name)
    let content = readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
    for (const [before, after] of changes)
      content = replaceOnce(content, before, after, name)
    writeFileSync(path, `// Modified for Paseo for VS Code.\n${content}`)
  }
  for (const [file, marker] of [
    ['metro.config.cjs', 'process.env.PASEO_WEB_PLATFORM'],
    ['src/runtime/websocket-factory.web.ts', 'createAppWebSocketFactory'],
    ['src/runtime/host-runtime.ts', '__PASEO_INITIAL_DAEMON_CONNECTION__'],
  ]) {
    if (!readFileSync(join(app, file), 'utf8').includes(marker))
      throw new Error(`Missing upstream integration point: ${file}`)
  }
  cpSync('webview', join(app, 'src'), { recursive: true })
  patch('index.ts', [
    ['import "@expo/metro-runtime";', 'import "@expo/metro-runtime";\nimport "./src/vscode/bootstrap";'],
  ])
  patch('src/utils/open-external-url.ts', [
    ['import * as Linking', 'import { openExternal } from "@/vscode/bootstrap";\nimport * as Linking'],
    ['window.open(url, "_blank", "noopener,noreferrer");', 'openExternal(url);'],
  ])
  patch('src/screens/workspace/workspace-screen.tsx', [
    ['import { useWorkspaceFileActions }', 'import { openEditor } from "@/vscode/editor";\nimport { useWorkspaceFileActions }'],
    ['      openPreferredWorkspaceTarget({\n        workspaceKey,\n        target: createWorkspaceFileTabTarget(location),', '      openEditor(workspaceDirectory, location, () => openPreferredWorkspaceTarget({\n        workspaceKey,\n        target: createWorkspaceFileTabTarget(location),'],
    ['        parentTabId: input.parentTabId,\n      });\n    },\n    [openInSidePane, workspaceKey],', '        parentTabId: input.parentTabId,\n      }));\n    },\n    [openInSidePane, workspaceKey, workspaceDirectory],'],
  ])
  patch('src/app/index.tsx', [
    ['const isDesktop =', [
      'import { useSessionStore } from "@/stores/session-store";',
      'import { folders, windows } from "@/vscode/bootstrap";',
      'import { matchWorkspace } from "@/vscode/match";',
      'import { buildHostWorkspaceRoute } from "@/utils/host-routes";',
      'const isDesktop =',
    ].join('\n')],
    ['  const startupRoute =', [
      '  const hydrated = useHasHydratedWorkspaces(anyOnlineHostServerId);',
      '  const workspaceId = useSessionStore(state => anyOnlineHostServerId &&',
      '    matchWorkspace(folders, state.sessions[anyOnlineHostServerId]?.workspaces.values() ?? [], windows));',
      '  const startupRoute =',
    ].join('\n')],
    ['  if (startupRoute.kind === "redirect") {', [
      '  if (startupRoute.kind === "redirect") {',
      '    if (folders.length && anyOnlineHostServerId) {',
      '      if (!hydrated) return splash;',
      '      if (workspaceId) return <Redirect href={buildHostWorkspaceRoute(anyOnlineHostServerId, workspaceId)} />;',
      '    }',
    ].join('\n')],
  ])
}
