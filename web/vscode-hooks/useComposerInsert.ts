import type { useAgentInputDraft } from '@/composer/draft/input-draft'
import { useLayoutEffect } from 'react'
import { appendWorkspaceFileAttachment, createWorkspaceFileAttachment } from '@/attachments/workspace-file'
import { resolveFocusedChatTarget } from '@/composer/focused-chat-target'
import { getWorkspaceDirectory } from '@/screens/workspace/workspace-selectors'
import { buildDraftStoreKey, generateDraftId } from '@/stores/draft-keys'
import { useDraftStore } from '@/stores/draft-store'
import { useWorkspace } from '@/stores/session-store-hooks'
import { collectAllTabs, useWorkspaceLayoutStore } from '@/stores/workspace-layout-store'
import { registerComposerInsert } from '@/vscode/insert'
import { useWorkspaceRef, useWorkspaceScreenModel } from '@/workspace/context'

export function useNewDraftInsert(
  draftKey: string,
  enabled: boolean,
  workingDirectory: string | null,
  chatDraft: ReturnType<typeof useAgentInputDraft>,
  composerFocusRef: { current: { focus: () => void } | null },
) {
  const { isHydrated, setAttachments } = chatDraft
  useLayoutEffect(() => {
    if (!enabled || !isHydrated)
      return
    return registerComposerInsert(workingDirectory, async (items) => {
      setAttachments(current =>
        items.reduce(
          (attachments, item) => appendWorkspaceFileAttachment(attachments, createWorkspaceFileAttachment(item)),
          current,
        ),
      )
      composerFocusRef.current?.focus()
      return true
    })
  }, [enabled, draftKey, isHydrated, composerFocusRef, workingDirectory, setAttachments])
}
export function useWorkspaceInsert(isFocused: boolean, activeTabId: string | null | undefined) {
  const { serverId: normalizedServerId, workspaceId, key: workspaceKey } = useWorkspaceRef()
  const { commands } = useWorkspaceScreenModel()
  const workspaceDirectory = getWorkspaceDirectory(useWorkspace(normalizedServerId, workspaceId))
  const focusedDraft = useWorkspaceLayoutStore(
    state =>
      resolveFocusedChatTarget({ serverId: normalizedServerId, layout: state.layoutByWorkspace[workspaceKey] })
        ?.draftKey,
  )
  useLayoutEffect(() => {
    if (!isFocused || !workspaceDirectory)
      return
    return registerComposerInsert(workspaceDirectory, async (attachments) => {
      const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey]
      let target = resolveFocusedChatTarget({ serverId: normalizedServerId, layout })
      if (focusedDraft !== target?.draftKey)
        return false
      if (!target && layout) {
        for (const tab of collectAllTabs(layout.root)) {
          if (tab.target.kind === 'agent') {
            target = {
              tabId: tab.tabId,
              draftKey: buildDraftStoreKey({ serverId: normalizedServerId, agentId: tab.target.agentId }),
            }
            break
          }
          if (tab.target.kind === 'draft') {
            target = {
              tabId: tab.tabId,
              draftKey: buildDraftStoreKey({
                serverId: normalizedServerId,
                agentId: tab.tabId,
                draftId: tab.target.draftId,
              }),
            }
            break
          }
        }
      }
      if (!target) {
        const draftId = generateDraftId()
        const tabId = commands.tabs.create({ kind: 'draft', draftId })
        if (!tabId)
          return false
        target = { tabId, draftKey: buildDraftStoreKey({ serverId: normalizedServerId, agentId: tabId, draftId }) }
      }
      for (const item of attachments) {
        await useDraftStore.getState().attachWorkspaceFile({
          draftKey: target.draftKey,
          attachment: createWorkspaceFileAttachment(item),
        })
      }
      commands.tabs.reveal(target.tabId)
      return true
    })
  }, [isFocused, activeTabId, focusedDraft, normalizedServerId, workspaceDirectory, workspaceKey, commands])
}
