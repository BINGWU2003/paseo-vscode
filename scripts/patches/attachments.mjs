export function attachments(patch) {
  // Before the first message, the new workspace screen owns a draft outside the tab layout.
  // Keep the opaque ID on the draft only. The upstream serializer sends path and lines.
  patch('attachments.types', 'src/attachments/types.ts', [
    ['{ kind: "line_range"; startLine: number; endLine: number };', '{ kind: "line_range"; startLine: number; endLine: number; referenceId?: string };'],
  ])
  patch('attachments.workspace-file', 'src/attachments/workspace-file.ts', [
    ['  return alreadyAttached ? current : [...current, attachment];', [
      '  if (alreadyAttached && attachment.selection.kind === "line_range" && attachment.selection.referenceId) {',
      '    return current.map(candidate => candidate.kind === "workspace_file" && getWorkspaceFileAttachmentKey(candidate) === attachmentKey ? attachment : candidate);',
      '  }',
      '  return alreadyAttached ? current : [...current, attachment];',
    ].join('\n')],
  ])
  patch('attachments.compact-tray', 'src/composer/attachments/compact-tray.tsx', [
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
  patch('attachments.actions', 'src/composer/actions.ts', [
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
  patch('attachments.message-attachments', 'src/components/message-attachments.tsx', [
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
}
