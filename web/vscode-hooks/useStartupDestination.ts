import * as React from 'react'
import { useSessionStore } from '@/stores/session-store'
import { useHasHydratedWorkspaces } from '@/stores/session-store-hooks'
import { folders } from '@/vscode/bootstrap'
import { startupDestination } from '@/vscode/projects'

export function useStartupDestination(anyOnlineHostServerId: string | null) {
  const hydrated = useHasHydratedWorkspaces(anyOnlineHostServerId)
  const [selection, setSelection] = React.useState<{
    serverId: string
    target: Awaited<ReturnType<typeof startupDestination>>
  }>()
  React.useEffect(() => {
    const serverId = anyOnlineHostServerId
    if (!serverId || !hydrated || !folders.length)
      return
    let active = true
    const session = useSessionStore.getState().sessions[serverId]
    void startupDestination(session).then((target) => {
      if (active)
        setSelection({ serverId, target })
    })
    return () => {
      active = false
    }
  }, [anyOnlineHostServerId, hydrated])
  return { hydrated, selection }
}
