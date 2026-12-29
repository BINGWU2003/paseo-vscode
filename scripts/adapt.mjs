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
    ['src/attachments/workspace-file.ts', 'createWorkspaceFileAttachment'],
    ['src/composer/focused-chat-target.ts', 'resolveFocusedChatTarget'],
    ['src/stores/draft-store/index.ts', 'attachWorkspaceFile'],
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
  // Before the first message, the new workspace screen owns a draft outside the tab layout.
  // Keep the opaque ID on the draft only. The upstream serializer sends path and lines.
  patch('src/attachments/types.ts', [
    ['{ kind: "line_range"; startLine: number; endLine: number };', '{ kind: "line_range"; startLine: number; endLine: number; referenceId?: string };'],
  ])
  patch('src/attachments/workspace-file.ts', [
    ['  return alreadyAttached ? current : [...current, attachment];', [
      '  if (alreadyAttached && attachment.selection.kind === "line_range" && attachment.selection.referenceId) {',
      '    return current.map(candidate => candidate.kind === "workspace_file" && getWorkspaceFileAttachmentKey(candidate) === attachmentKey ? attachment : candidate);',
      '  }',
      '  return alreadyAttached ? current : [...current, attachment];',
    ].join('\n')],
  ])
  patch('src/screens/new-workspace-screen.tsx', [
    ['import { useAgentInputDraft }', [
      'import { appendWorkspaceFileAttachment, createWorkspaceFileAttachment } from "@/attachments/workspace-file";',
      'import { registerComposerInsert } from "@/vscode/insert";',
      'import { useAgentInputDraft }',
    ].join('\n')],
    ['  const composerFocusRef = useRef<{ focus: () => void } | null>(null);', [
      '  const composerFocusRef = useRef<{ focus: () => void } | null>(null);',
      '  const { isHydrated, setAttachments } = chatDraft;',
      '  useEffect(() => {',
      '    if (!isScreenFocused || isTerminalLaunch || !isHydrated || isPending || isSubmissionInFlight) return;',
      '    return registerComposerInsert(workingDirectory, async (items) => {',
      '      setAttachments((current) => items.reduce(',
      '        (attachments, item) => appendWorkspaceFileAttachment(attachments, createWorkspaceFileAttachment(item)),',
      '        current,',
      '      ));',
      '      composerFocusRef.current?.focus();',
      '      return true;',
      '    });',
      '  }, [isScreenFocused, isTerminalLaunch, isHydrated, isPending, isSubmissionInFlight, workingDirectory, setAttachments]);',
    ].join('\n')],
  ])
  patch('src/screens/workspace/workspace-screen.tsx', [
    ['import { WorkspaceActions }', [
      'import { useWorkspaceRef, useWorkspaceScreenModel } from "@/workspace/context";',
      'import { useWorkspace } from "@/stores/session-store-hooks";',
      'import { getWorkspaceDirectory } from "./workspace-selectors";',
      'import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";',
      'import { createWorkspaceFileAttachment } from "@/attachments/workspace-file";',
      'import { resolveFocusedChatTarget } from "@/composer/focused-chat-target";',
      'import { buildDraftStoreKey, generateDraftId } from "@/stores/draft-keys";',
      'import { useDraftStore } from "@/stores/draft-store";',
      'import { registerComposerInsert } from "@/vscode/insert";',
      'import { WorkspaceActions }',
    ].join('\n')],
    ['  const markdownPaths = useWorkspaceMarkdownPathOpener({', [
      '  const { serverId: normalizedServerId, workspaceId, key: workspaceKey } = useWorkspaceRef();',
      '  const { commands } = useWorkspaceScreenModel();',
      '  const workspaceDirectory = getWorkspaceDirectory(useWorkspace(normalizedServerId, workspaceId));',
      '  useEffect(() => {',
      '    if (!isFocused || !gate.isContentMounted || !workspaceDirectory) return;',
      '    return registerComposerInsert(workspaceDirectory, async (attachments) => {',
      '      const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];',
      '      let target = resolveFocusedChatTarget({ serverId: normalizedServerId, layout });',
      '      if (!target && layout) {',
      '        for (const tab of collectAllTabs(layout.root)) {',
      '          if (tab.target.kind === "agent") {',
      '            target = { tabId: tab.tabId, draftKey: buildDraftStoreKey({ serverId: normalizedServerId, agentId: tab.target.agentId }) };',
      '            break;',
      '          }',
      '          if (tab.target.kind === "draft") {',
      '            target = { tabId: tab.tabId, draftKey: buildDraftStoreKey({ serverId: normalizedServerId, agentId: tab.tabId, draftId: tab.target.draftId }) };',
      '            break;',
      '          }',
      '        }',
      '      }',
      '      if (!target) {',
      '        const draftId = generateDraftId();',
      '        const tabId = commands.tabs.create({ kind: "draft", draftId });',
      '        if (!tabId) return false;',
      '        target = { tabId, draftKey: buildDraftStoreKey({ serverId: normalizedServerId, agentId: tabId, draftId }) };',
      '      }',
      '      for (const item of attachments) {',
      '        await useDraftStore.getState().attachWorkspaceFile({',
      '          draftKey: target.draftKey,',
      '          attachment: createWorkspaceFileAttachment(item),',
      '        });',
      '      }',
      '      commands.tabs.reveal(target.tabId);',
      '      return true;',
      '    });',
      '  }, [isFocused, gate.isContentMounted, normalizedServerId, workspaceDirectory, workspaceKey, commands]);',
      '  const markdownPaths = useWorkspaceMarkdownPathOpener({',
    ].join('\n')],
  ])
  patch('src/workspace/screen-model/internal/files-commands.ts', [
    ['import { FOCUSED_PANE_PLACEMENT }', 'import { openEditor } from "@/vscode/editor";\nimport { FOCUSED_PANE_PLACEMENT }'],
    ['      host.openTarget.preferred({', '      openEditor(screen.directory, input.location, () => host.openTarget.preferred({'],
    ['        parentTabId: input.parentTabId,\n      });', '        parentTabId: input.parentTabId,\n      }));'],
  ])
  patch('src/composer/attachments/compact-tray.tsx', [
    ['import { getWorkspaceFileAttachmentKey }', 'import { formatLineRange } from "@/vscode/editor";\nimport { getWorkspaceFileAttachmentKey }'],
    [[
      '      // The path is for the list; beside the name a chip shows only what kind of file it is.',
      '      type: kind.type === "file" ? kind.fileType : "",',
      '      kind,',
      '      open: null,',
    ].join('\n'), [
      '      type: (attachment.selection.kind === "line_range" ? formatLineRange(attachment.selection.startLine, attachment.selection.endLine) : "") || (kind.type === "file" ? kind.fileType : ""),',
      '      kind,',
      '      open: call,',
    ].join('\n')],
  ])
  patch('src/composer/actions.ts', [
    ['import type { SelectedFile }', 'import { openWorkspaceFile } from "@/vscode/editor";\nimport type { SelectedFile }'],
    ['  if (input.attachment.kind === "file" || input.attachment.kind === "workspace_file") {\n    return;\n  }', [
      '  if (input.attachment.kind === "workspace_file") {',
      '    const { path, selection } = input.attachment;',
      '    openWorkspaceFile(selection.kind === "line_range"',
      '      ? { path, lineStart: selection.startLine, lineEnd: selection.endLine, referenceId: selection.referenceId }',
      '      : { path });',
      '    return;',
      '  }',
      '  if (input.attachment.kind === "file") {',
      '    return;',
      '  }',
    ].join('\n')],
  ])
  patch('src/components/message-attachments.tsx', [
    ['import { getSentWorkspaceFileSubtitle }', 'import { formatLineRange, openWorkspaceFile, parseWorkspaceFileSubtitle } from "@/vscode/editor";\nimport { getSentWorkspaceFileSubtitle }'],
    [[
      '  if (path) {',
      '    const kind = fileKind(pill.title);',
      '    const type = kind.type === "file" ? kind.fileType : "";',
      '    return contentEntry({ key, content: { ...pill, subtitle: path }, type, kind, ...closed });',
      '  }',
    ].join('\n'), [
      '  if (path) {',
      '    const kind = fileKind(pill.title);',
      '    const parsed = parseWorkspaceFileSubtitle(path);',
      '    const type = formatLineRange(parsed.lineStart, parsed.lineEnd) || (kind.type === "file" ? kind.fileType : "");',
      '    return contentEntry({',
      '      key,',
      '      content: { ...pill, subtitle: path },',
      '      type,',
      '      kind,',
      '      ...closed,',
      '      open: { type: "call", run: () => openWorkspaceFile(parsed) },',
      '    });',
      '  }',
    ].join('\n')],
  ])
  patch('src/app/_layout.tsx', [
    ['function OpenProjectListener() {', [
      'import { listenForProjects } from "@/vscode/projects";',
      'import { onHostMessage } from "@/vscode/bootstrap";',
      'import { generateDraftId } from "@/stores/draft-keys";',
      'import { useHasHydratedWorkspaces } from "@/stores/session-store-hooks";',
      'import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";',
      'function VSCodeProjects() {',
      '  useEffect(() => onHostMessage(message => {',
      '    if (message.type === "retryConnection") getHostRuntimeStore().ensureConnectedAll({ verify: true });',
      '  }), []);',
      '  const serverId = useEarliestOnlineHostServerId();',
      '  const hydrated = useHasHydratedWorkspaces(serverId);',
      '  const open = useOpenProject(serverId);',
      '  const router = useRouter();',
      '  const pathname = usePathname();',
      '  const starting = pathname === "/";',
      '  const canNavigate = pathname !== "/new" && !pathname.includes("/workspace/");',
      '  useEffect(() => {',
      '    if (!serverId || !hydrated || starting) return;',
      '    return listenForProjects({',
      '      serverId, open, canNavigate,',
      '      session: () => useSessionStore.getState().sessions[serverId],',
      '      showWorkspace(id) {',
      '        navigateToWorkspace({ serverId, workspaceId: id });',
      '      },',
      '      showProject(project, forReference) {',
      '        usePanelStore.getState().showMobileAgent();',
      '        router.navigate(buildNewWorkspaceRoute({',
      '          serverId, projectId: project.projectId, sourceDirectory: project.projectRootPath,',
      '          displayName: project.projectDisplayName,',
      '          draftId: forReference ? generateDraftId() : undefined,',
      '        }));',
      '      },',
      '    });',
      '  }, [serverId, hydrated, starting, canNavigate, open, router]);',
      '  return null;',
      '}',
      'function OpenProjectListener() {',
    ].join('\n')],
    ['<OpenProjectListener />', '<OpenProjectListener />\n          <VSCodeProjects />'],
  ])
  patch('src/app/index.tsx', [
    ['const isDesktop =', [
      'import { useSessionStore } from "@/stores/session-store";',
      'import { folders } from "@/vscode/bootstrap";',
      'import { startupDestination } from "@/vscode/projects";',
      'import { buildHostWorkspaceRoute, buildNewWorkspaceRoute } from "@/utils/host-routes";',
      'const isDesktop =',
    ].join('\n')],
    ['  const startupRoute =', [
      '  const hydrated = useHasHydratedWorkspaces(anyOnlineHostServerId);',
      '  const [selection, setSelection] = React.useState<{ serverId: string; target: Awaited<ReturnType<typeof startupDestination>> }>();',
      '  React.useEffect(() => {',
      '    const serverId = anyOnlineHostServerId;',
      '    if (!serverId || !hydrated || !folders.length) return;',
      '    let active = true;',
      '    const session = useSessionStore.getState().sessions[serverId];',
      '    void startupDestination(session).then(target => {',
      '      if (active) setSelection({ serverId, target });',
      '    });',
      '    return () => { active = false; };',
      '  }, [anyOnlineHostServerId, hydrated]);',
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
