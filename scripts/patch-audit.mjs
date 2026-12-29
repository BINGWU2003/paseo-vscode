export const required = {
  'bootstrap.index': 'index.ts',
  'bootstrap.open-external-url': 'src/utils/open-external-url.ts',
  'attachments.types': 'src/attachments/types.ts',
  'attachments.workspace-file': 'src/attachments/workspace-file.ts',
  'attachments.compact-tray': 'src/composer/attachments/compact-tray.tsx',
  'attachments.actions': 'src/composer/actions.ts',
  'attachments.message-attachments': 'src/components/message-attachments.tsx',
  'navigation.files-commands': 'src/workspace/screen-model/internal/files-commands.ts',
  'composer.new-workspace-screen': 'src/screens/new-workspace-screen.tsx',
  'composer.workspace-screen': 'src/screens/workspace/workspace-screen.tsx',
  'workspace._layout': 'src/app/_layout.tsx',
  'workspace.index': 'src/app/index.tsx',
}

export const counts = {
  'bootstrap.index': 1,
  'bootstrap.open-external-url': 2,
  'attachments.types': 1,
  'attachments.workspace-file': 1,
  'attachments.compact-tray': 2,
  'attachments.actions': 2,
  'attachments.message-attachments': 2,
  'navigation.files-commands': 3,
  'composer.new-workspace-screen': 2,
  'composer.workspace-screen': 2,
  'workspace._layout': 2,
  'workspace.index': 3,
}
export function replaceOnce(source, before, after, file) {
  const first = source.indexOf(before)
  if (first === -1 || source.includes(before, first + 1))
    throw new Error(`Paseo adaptation no longer matches ${file}: ${before}`)
  return source.replace(before, () => after)
}
