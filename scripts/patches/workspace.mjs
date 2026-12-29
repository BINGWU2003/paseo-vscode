export function workspace(patch) {
  patch('workspace._layout', 'src/app/_layout.tsx', [
    ['function OpenProjectListener() {', [
      'import { useWorkspaceSync } from "@/vscode-hooks/useWorkspaceSync";',
      'function VSCodeProjects() {',
      '  useWorkspaceSync(useEarliestOnlineHostServerId());',
      '  return null;',
      '}',
      'function OpenProjectListener() {',
    ].join('\n')],
    ['<OpenProjectListener />', '<OpenProjectListener />\n          <VSCodeProjects />'],
  ])
  patch('workspace.index', 'src/app/index.tsx', [
    ['const isDesktop =', [
      'import { useStartupDestination } from "@/vscode-hooks/useStartupDestination";',
      'import { folders } from "@/vscode/bootstrap";',
      'import { buildHostWorkspaceRoute, buildNewWorkspaceRoute } from "@/utils/host-routes";',
      'const isDesktop =',
    ].join('\n')],
    ['  const startupRoute =', [
      '  const {hydrated, selection} = useStartupDestination(anyOnlineHostServerId);',
      '  const startupRoute =',
    ].join('\n')],
    ['  if (startupRoute.kind === "redirect") {', [
      '  if (startupRoute.kind === "redirect") {',
      '    if (folders.length && anyOnlineHostServerId) {',
      '      if (!hydrated || selection?.serverId !== anyOnlineHostServerId) return splash;',
      '      const { target, serverId } = selection;',
      '      if (target && "workspace" in target) return <>{splash}<Redirect href={buildHostWorkspaceRoute(serverId, target.workspace.id)} /></>;',
      '      if (target) return <>{splash}<Redirect href={buildNewWorkspaceRoute({ serverId, projectId: target.project.projectId, sourceDirectory: target.root, displayName: target.project.projectDisplayName })} /></>;',
      '    }',
    ].join('\n')],
  ])
}
