export function composer(patch) {
  patch('composer.new-workspace-screen', 'src/screens/new-workspace-screen.tsx', [
    ['import { useAgentInputDraft }', [
      'import { useNewDraftInsert } from "@/vscode-hooks/useComposerInsert";',
      'import { useAgentInputDraft }',
    ].join('\n')],
    ['  const composerFocusRef = useRef<{ focus: () => void } | null>(null);', [
      '  const composerFocusRef = useRef<{ focus: () => void } | null>(null);',
      '  useNewDraftInsert(draftKey, isScreenFocused && !isTerminalLaunch && !isPending && !isSubmissionInFlight, workingDirectory, chatDraft, composerFocusRef);',
    ].join('\n')],
  ])
  patch('composer.workspace-screen', 'src/screens/workspace/workspace-screen.tsx', [
    ['import { WorkspaceActions }', [
      'import { useWorkspaceInsert } from "@/vscode-hooks/useComposerInsert";',
      'import { WorkspaceActions }',
    ].join('\n')],
    ['  const markdownPaths = useWorkspaceMarkdownPathOpener({', [
      '  useWorkspaceInsert(isFocused && gate.isContentMounted, focusedPane.activeTabId);',
      '  const markdownPaths = useWorkspaceMarkdownPathOpener({',
    ].join('\n')],
  ])
}
