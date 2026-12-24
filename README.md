# Paseo for VS Code

> This extension is independently developed by the community and is not affiliated with, endorsed by, or maintained by the Paseo project.

**English** · [简体中文](https://github.com/BINGWU2003/paseo-vscode/blob/main/README.zh-CN.md)

[![Paseo v0.22.4 Stable](https://img.shields.io/badge/Paseo-v0.22.4_Stable-27864a)](https://github.com/getpaseo/paseo/releases/tag/v0.22.4)

Use the official [Paseo](https://github.com/getpaseo/paseo) web client in the VS Code sidebar or an editor tab. Press **Ctrl+L** to attach the current file or selection to your active chat input, and click a workspace file attachment to jump back to the original file and lines in VS Code.

[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) · [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) · [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases/latest)

## Get started

Runs on your workspace host — locally, in WSL, or over Remote SSH (the keyboard shortcut is `Ctrl+L` across platforms). Requires VS Code 1.97 or later, a trusted workspace, and a separately running Paseo daemon on the workspace host with at least one coding agent CLI configured.

1. **Install** from [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) or [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) (`BINGWU2003.paseo-for-vscode`), or download a VSIX from [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases/latest) and run `Extensions: Install from VSIX...`. In WSL or Remote SSH, install the extension in the remote workspace environment.
2. **Start the daemon** from a terminal on the workspace host if it is not running yet:

```sh
npm install -g @getpaseo/cli
paseo daemon start
```

3. **Open and connect** by selecting **Paseo** in the Activity Bar (`Paseo: Open Sidebar`) or running `Paseo: Open in Editor` from the Command Palette. If your daemon requires a password, run `Paseo: Set Daemon Password` to save it in VS Code SecretStorage for the current endpoint.

## Working with projects and code

- **Projects and workspaces** — On startup, Paseo opens the first VS Code workspace folder that exactly matches an existing Paseo workspace or Git worktree (checked in workspace order), falling back to Paseo's normal startup flow if none match. Run `Paseo: Add Project` (or click the folder-plus button in the sidebar title bar) to pick a folder on the workspace host without switching VS Code workspaces; existing workspaces open directly, while new projects open the New workspace screen with that project selected. Unmatched workspace folders follow `paseo.autoOpenWorkspace`. Adding a project does not start an agent.
- **Sidebar and editor views** — Open Paseo in the sidebar, an editor tab, or both at the same time. Each view maintains its own connection to the daemon.
- **Code references** — In a local file editor, press `Ctrl+L` or choose **Reference File or Selection** from the context menu or Command Palette (opening the Paseo sidebar automatically if no view is visible). Paseo attaches the selected lines to the active chat, or the entire file if nothing is selected, and focuses the composer in new chat drafts. Click a workspace file attachment in the composer or a sent message to jump back to the file and line range in VS Code.
- **Choosing a chat** — `Ctrl+L` and the context menu add files directly to the current chat or draft. Files in the current project use relative paths, while files outside it use absolute paths. With no active project, Paseo uses the first selected file’s VS Code workspace folder or its parent directory for a standalone file. New workspaces are created only when you send the first message.
- **Explorer references** — Select one or more local files in the Explorer, right-click, and choose **Reference File or Selection** to attach them to the active chat input.
- **File and web links** — Click an attachment or chat link to open the file in VS Code. Files in any open workspace folder and files you referenced through VS Code open directly. For other local files, VS Code asks before opening each file for the first time. HTTP and HTTPS links open in your default browser.

## Commands and shortcuts

| Command | Shortcut / Entry | Description |
| --- | --- | --- |
| `Paseo: Open Sidebar` | Activity Bar | Focus the Paseo sidebar view |
| `Paseo: Open in Editor` | Sidebar title bar | Open Paseo in an editor tab |
| `Paseo: Add Project` | Sidebar title bar | Pick and add a folder on the workspace host to Paseo |
| `Paseo: Reconnect` | Sidebar title bar | Reload active Paseo views and reconnect to the daemon |
| `Paseo: Reference File or Selection` | `Ctrl+L` / Editor & Explorer context menu (**Reference File or Selection**) | Attach the active file, selection, or Explorer files to the active Paseo chat input |
| `Paseo: Set Daemon Password` | Command Palette | Save the daemon password for the current endpoint in VS Code SecretStorage and reconnect |
| `Paseo: Forget Daemon Password` | Command Palette | Remove the saved daemon password for the current endpoint from VS Code SecretStorage and reconnect |

## Settings

| Setting | Scope | Default | Description |
| --- | --- | --- | --- |
| `paseo.endpoint` | User / Machine | `""` | Loopback TCP address of the Paseo daemon on the workspace host (for example, `127.0.0.1:6767`). Leave empty to auto-detect from environment or daemon config. |
| `paseo.autoOpenWorkspace` | User / Machine | `prompt` | Controls adding unmatched VS Code workspace folders to Paseo on the workspace host: `prompt` asks first, `always` adds automatically, and `never` requires manual addition. |

When resolving the daemon address, the extension uses the first available value in this order:

1. The `paseo.endpoint` VS Code setting
2. The `PASEO_VSCODE_ENDPOINT` environment variable
3. The `daemon.listen` field in Paseo's `config.json` (`$PASEO_HOME/config.json` or `~/.paseo/config.json`)
4. The default address `127.0.0.1:6767`

## Connection, security, and notes

- **Loopback-only TCP** — Only TCP loopback addresses on the workspace host (`127.0.0.1`, `localhost`, `[::1]`) are supported. Wildcard listeners (`0.0.0.0`, `[::]`) map to loopback. Remote hosts, Relay, Unix sockets, and Windows named pipes are not supported.
- **Reconnecting** — If the daemon restarts or the connection drops, verify that the daemon and port are reachable on the workspace host, then run `Paseo: Reconnect`.
- **Host-side password handling** — Daemon passwords are stored per endpoint in VS Code SecretStorage and injected by the extension host during the WebSocket `hello` handshake. Passwords are never sent to the webview.
- **Workspace file checks** — Paseo checks the real path after resolving symbolic links. It remembers referenced and approved files for the current window session only. Cancelling leaves the file closed. If VS Code cannot open the file, Paseo shows a warning and chat links fall back to the built-in preview.

## More information

The pinned upstream Paseo release is tracked in [`.paseo-release.json`](https://github.com/BINGWU2003/paseo-vscode/blob/main/.paseo-release.json), and each [GitHub Release](https://github.com/BINGWU2003/paseo-vscode/releases) notes the bundled Paseo Web tag and commit included in the VSIX.

[Changelog](https://github.com/BINGWU2003/paseo-vscode/blob/main/CHANGELOG.md) · [Maintenance guide (Chinese)](https://github.com/BINGWU2003/paseo-vscode/blob/main/docs/maintenance.md) · [Web adaptations (Chinese)](https://github.com/BINGWU2003/paseo-vscode/blob/main/docs/web-diff-summary.md) · [Extension license](https://github.com/BINGWU2003/paseo-vscode/blob/main/LICENSE.md) · [Paseo license](https://github.com/getpaseo/paseo/blob/main/LICENSE)
