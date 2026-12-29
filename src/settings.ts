import type { FileOpenMode } from '../shared/protocol'
import type { AutoOpenWorkspace } from './projects'
import { workspace } from 'vscode'
import { isFileOpenMode } from '../shared/protocol'
import { discoverEndpoint } from './daemon'
import { hostFolder } from './projects'

export const endpoint = () => discoverEndpoint(workspace.getConfiguration('paseo').get('endpoint', ''))
export const autoOpen = () => workspace.getConfiguration('paseo').get<AutoOpenWorkspace>('autoOpenWorkspace', 'prompt')
export function fileOpenMode(): FileOpenMode {
  const value = workspace.getConfiguration('paseo').get<unknown>('fileOpenMode', 'vscode')
  return isFileOpenMode(value) ? value : 'vscode'
}
export const remoteAuthority = () => workspace.workspaceFolders?.find(folder => folder.uri.scheme === 'vscode-remote')?.uri.authority
export function workspacePaths() {
  const authority = remoteAuthority()
  return (workspace.workspaceFolders ?? []).map(folder => hostFolder(folder.uri, authority)).filter((path): path is string => !!path)
}
