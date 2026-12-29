import { useRouter } from 'expo-router'
import { useEffect } from 'react'
import { useOpenProject } from '@/hooks/use-open-project'
import { useRouteLocationSelector } from '@/navigation/route-location'
import { getHostRuntimeStore } from '@/runtime/host-runtime'
import { generateDraftId } from '@/stores/draft-keys'
import { navigateToWorkspace } from '@/stores/navigation-active-workspace-store'
import { usePanelStore } from '@/stores/panel-store'
import { useSessionStore } from '@/stores/session-store'
import { useHasHydratedWorkspaces } from '@/stores/session-store-hooks'
import { buildNewWorkspaceRoute } from '@/utils/host-routes'
import { onHostMessage } from '@/vscode/bootstrap'
import { listenForProjects } from '@/vscode/projects'

export function useWorkspaceSync(serverId: string | null) {
  useEffect(
    () =>
      onHostMessage((message) => {
        if (message.type === 'retryConnection')
          getHostRuntimeStore().ensureConnectedAll({ verify: true })
      }),
    [],
  )
  const hydrated = useHasHydratedWorkspaces(serverId)
  const open = useOpenProject(serverId)
  const router = useRouter()
  const pathname = useRouteLocationSelector(location => location.pathname)
  const starting = pathname === '/'
  const canNavigate = pathname !== '/new' && !pathname.includes('/workspace/')
  useEffect(() => {
    if (!serverId || !hydrated || starting)
      return
    return listenForProjects({
      serverId,
      open,
      canNavigate,
      session: () => useSessionStore.getState().sessions[serverId],
      showWorkspace(id) {
        navigateToWorkspace({ serverId, workspaceId: id })
      },
      showProject(project, forReference) {
        usePanelStore.getState().showMobileAgent()
        router.navigate(
          buildNewWorkspaceRoute({
            serverId,
            projectId: project.projectId,
            sourceDirectory: project.projectRootPath,
            displayName: project.projectDisplayName,
            draftId: forReference ? generateDraftId() : undefined,
          }),
        )
      },
    })
  }, [serverId, hydrated, starting, canNavigate, open, router])
}
