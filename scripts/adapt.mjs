import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { counts, replaceOnce, required } from './patch-audit.mjs'
import { attachments } from './patches/attachments.mjs'
import { bootstrap } from './patches/bootstrap.mjs'
import { composer } from './patches/composer.mjs'
import { navigation } from './patches/navigation.mjs'
import { workspace } from './patches/workspace.mjs'

export function adapt(app) {
  const missing = new Set(Object.keys(required))
  const patchedFiles = []
  const patch = (id, name, changes) => {
    if (!missing.delete(id) || required[id] !== name || changes.length !== counts[id])
      throw new Error(`Unexpected patch ${id}`)
    const path = join(app, name)
    let content = readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
    for (const [before, after] of changes)
      content = replaceOnce(content, before, after, name)
    writeFileSync(path, `// Modified for Paseo for VS Code.\n${content}`)
    patchedFiles.push(path)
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
  cpSync('web', join(app, 'src'), { recursive: true })
  cpSync('shared', join(app, 'shared'), { recursive: true })
  bootstrap(patch)
  attachments(patch)
  navigation(patch)
  composer(patch)
  workspace(patch)
  if (missing.size)
    throw new Error(`Missing patches: ${[...missing]}`)
  return patchedFiles
}
