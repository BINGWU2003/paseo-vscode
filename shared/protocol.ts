// This module runs in both the extension host and the Expo bundle.
const states = [
  'connecting',
  'online',
  'offline',
  'reconnecting',
  'unpaired',
  'pairing',
  'revoked',
  'identity',
  'storage',
  'invalidInvite',
  'expired',
  'used',
  'mismatch',
  'invalid',
  'error',
  'incompatible',
] as const
const actions = ['retry', 'copyInvite', 'copyAccounts', 'retrySave', 'settings', 'diagnostics', 'copyStart'] as const
const fileOpenModes = ['vscode', 'auto', 'preview'] as const
export type ConnectionState = (typeof states)[number]
export type ConnectionAction = (typeof actions)[number]
export type FileOpenMode = (typeof fileOpenModes)[number]
export function isConnectionAction(action: unknown): action is ConnectionAction {
  return (actions as readonly unknown[]).includes(action)
}
export function isFileOpenMode(mode: unknown): mode is FileOpenMode {
  return (fileOpenModes as readonly unknown[]).includes(mode)
}

export interface ReferenceItem {
  readonly referenceId?: string
  readonly fsPath: string
  readonly relativePath: string
  readonly startLine?: number
  readonly endLine?: number
}

export interface OpenFile {
  referenceId?: string
  source?: 'chat' | 'attachment'
  type: 'openFile'
  id: string
  path: string
  root: string | null
  line?: number
  endLine?: number
}

export interface ProjectsReady {
  type: 'projectsReady'
  serverId: string
  folders: string[]
  unmatched: string[]
  hasWorkspace: boolean
  canNavigate?: boolean
}

export type SocketCommand
  = | { type: 'connect', id: string, data: string }
    | { type: 'send', id: string, data: string | ArrayBuffer }
    | { type: 'close', id: string }

export type SocketEvent
  = | { type: 'open' | 'error', id: string }
    | { type: 'message', id: string, data: string | ArrayBuffer }
    | { type: 'close', id: string, code: number, reason: string }

export type ViewMessage
  = | SocketCommand
    | { type: 'activity' }
    | {
      type: 'pickWorkspace'
      id: string
      requestId?: string
      choices: { label: string, description: string, detail: string }[]
    }
    | { type: 'connectionAction', action: ConnectionAction }
    | OpenFile
    | ProjectsReady
    | { type: 'projectsOffline', serverId: string }
    | { type: 'projectNavigationError', serverId: string, folder: string, message: string }
    | {
      type: 'addProjectResult'
      id: string
      serverId: string
      folder: string
      ok: boolean
      message?: string
      root?: string
    }
    | { type: 'composerReady', ready: true, root: string | null, targetId: string }
    | { type: 'composerReady', ready: false }
    | { type: 'insertResult', id: string, inserted: boolean }
    | { type: 'openExternal', url: string }

export type HostMessage
  = | SocketEvent
    | { type: 'workspacePicked', id: string, index: number | null }
    | { type: 'connectionState', state: ConnectionState }
    | { type: 'retryConnection' }
    | { type: 'settingsChanged', fileOpenMode: FileOpenMode }
    | { type: 'editorPending', id: string }
    | { type: 'editorResult', id: string, opened: boolean, cancelled: boolean }
    | { type: 'insertReference', id: string, targetId: string, items: ReferenceItem[] }
    | { type: 'checkProjects', serverId: string, folders: string[] }
    | {
      type: 'addProject'
      id: string
      serverId: string
      folder: string
      automatic: boolean
      navigate: boolean
      forReference?: boolean
    }

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function paths(value: unknown) {
  return Array.isArray(value) && value.every(text)
}

function frame(value: unknown) {
  return typeof value === 'string' || value instanceof ArrayBuffer
}

function lineRange(start: unknown, end: unknown) {
  if (start === undefined)
    return end === undefined
  return (
    typeof start === 'number'
    && Number.isSafeInteger(start)
    && start > 0
    && (end === undefined || (typeof end === 'number' && Number.isSafeInteger(end) && end >= start))
  )
}

function reference(value: unknown) {
  return (
    record(value)
    && text(value.fsPath)
    && text(value.relativePath)
    && (value.referenceId === undefined || (text(value.referenceId) && value.startLine !== undefined))
    && (value.startLine === undefined) === (value.endLine === undefined)
    && lineRange(value.startLine, value.endLine)
  )
}

export function isHostMessage(m: unknown, channel: string): m is HostMessage {
  if (!record(m) || !channel || m.channel !== channel)
    return false
  switch (m.type) {
    case 'workspacePicked':
      return (
        text(m.id)
        && (m.index === null || (typeof m.index === 'number' && Number.isSafeInteger(m.index) && m.index >= 0))
      )
    case 'connectionState':
      return (states as readonly unknown[]).includes(m.state)
    case 'retryConnection':
      return true
    case 'settingsChanged':
      return isFileOpenMode(m.fileOpenMode)
    case 'checkProjects':
      return text(m.serverId) && paths(m.folders)
    case 'addProject':
      return (
        text(m.serverId)
        && text(m.folder)
        && typeof m.navigate === 'boolean'
        && typeof m.automatic === 'boolean'
        && text(m.id)
        && (m.forReference === undefined || typeof m.forReference === 'boolean')
      )
    case 'editorPending':
      return text(m.id)
    case 'editorResult':
      return text(m.id) && typeof m.opened === 'boolean' && typeof m.cancelled === 'boolean'
    case 'insertReference':
      return text(m.id) && text(m.targetId) && Array.isArray(m.items) && m.items.length > 0 && m.items.every(reference)
    case 'open':
    case 'error':
      return text(m.id)
    case 'message':
      return text(m.id) && frame(m.data)
    case 'close':
      return text(m.id) && Number.isSafeInteger(m.code) && typeof m.reason === 'string'
    default:
      return false
  }
}

export function isViewMessage(m: unknown, channel: string): m is ViewMessage {
  if (!record(m) || !channel || m.channel !== channel)
    return false
  switch (m.type) {
    case 'activity':
      return true
    case 'connectionAction':
      return isConnectionAction(m.action)
    case 'pickWorkspace':
      return (
        text(m.id)
        && (m.requestId === undefined || text(m.requestId))
        && Array.isArray(m.choices)
        && m.choices.length > 1
        && m.choices.every(c => record(c) && text(c.label) && text(c.description) && text(c.detail))
      )
    case 'composerReady':
      return m.ready === false || (m.ready === true && text(m.targetId) && (m.root === null || text(m.root)))
    case 'insertResult':
      return text(m.id) && typeof m.inserted === 'boolean'
    case 'openExternal':
      return text(m.url)
    case 'openFile':
      return (
        text(m.id)
        && text(m.path)
        && (m.root === null || text(m.root))
        && lineRange(m.line, m.endLine)
        && (m.source === undefined || m.source === 'chat' || m.source === 'attachment')
        && (m.referenceId === undefined || (text(m.referenceId) && m.endLine !== undefined))
      )
    case 'projectsReady':
      return (
        text(m.serverId)
        && paths(m.folders)
        && paths(m.unmatched)
        && typeof m.hasWorkspace === 'boolean'
        && (m.canNavigate === undefined || typeof m.canNavigate === 'boolean')
      )
    case 'projectsOffline':
      return text(m.serverId)
    case 'projectNavigationError':
      return text(m.serverId) && text(m.folder) && text(m.message)
    case 'addProjectResult':
      return (
        text(m.id)
        && text(m.serverId)
        && text(m.folder)
        && typeof m.ok === 'boolean'
        && (m.root === undefined || text(m.root))
        && (m.message === undefined || typeof m.message === 'string')
      )
    case 'connect':
      return text(m.id) && text(m.data)
    case 'send':
      return text(m.id) && frame(m.data)
    case 'close':
      return text(m.id)
    default:
      return false
  }
}
