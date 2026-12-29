export function navigation(patch) {
  patch('navigation.files-commands', 'src/workspace/screen-model/internal/files-commands.ts', [
    ['import { FOCUSED_PANE_PLACEMENT }', 'import { openEditor } from "@/vscode/editor";\nimport { FOCUSED_PANE_PLACEMENT }'],
    ['      host.openTarget.preferred({', '      openEditor(screen.directory, input.location, () => host.openTarget.preferred({'],
    ['        parentTabId: input.parentTabId,\n      });', '        parentTabId: input.parentTabId,\n      }));'],
  ])
}
