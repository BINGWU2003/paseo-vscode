# Paseo for VS Code

> This extension is independently developed by the community and is not affiliated with, endorsed by, or maintained by the Paseo project.

**English** · [简体中文](https://github.com/BINGWU2003/paseo-vscode/blob/main/README.zh-CN.md)

[![Paseo v0.23.1 Stable](https://img.shields.io/badge/Paseo-v0.23.1_Stable-27864a)](https://github.com/getpaseo/paseo/releases/tag/v0.23.1)

Use the official [Paseo](https://github.com/getpaseo/paseo) web client in the VS Code sidebar or an editor tab. Press **Ctrl+L** to attach the current file or selection to your active chat input, and click a workspace file attachment to jump back to the original file and lines in VS Code.

![Select code in VS Code and press Ctrl+L to ask Paseo](docs/media/selection-en.png)

[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) · [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) · [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases/latest)

## Get started

Runs on your workspace host — locally, in WSL, or over Remote SSH (the keyboard shortcut is `Ctrl+L` across platforms). Requires VS Code 1.97 or later, a trusted workspace, and a separately running Paseo daemon on the workspace host with at least one coding agent CLI configured.

1. **Install** from [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=BINGWU2003.paseo-for-vscode) or [Open VSX](https://open-vsx.org/extension/BINGWU2003/paseo-for-vscode) (`BINGWU2003.paseo-for-vscode`), or download a VSIX from [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases/latest) and run `Extensions: Install from VSIX...`. In WSL or Remote SSH, install the extension in the remote workspace environment.
2. **Start the daemon** from a terminal on the workspace host if it is not running yet:

```sh
npm install -g @getpaseo/cli
paseo daemon start
```

3. **Pair your device.** Open **Paseo** from the Activity Bar. Paste a single-use invite token or a complete invitation link. In Paseo settings, select your host, then **Devices → Connect another device**. Alternatively, run these commands in the workspace terminal. Replace `ACCOUNT_ID` with your own account ID from the first command.

```sh
paseo access ls
paseo access invite --add-device ACCOUNT_ID --expires 10m
```

**Upgrading from a previous version** also requires pairing. The extension requires a device key even on an open daemon. It leaves old passwords untouched and unused. Keep invitations private. The extension only connects over workspace loopback and never enables relay or switches to an external address from a link. Upgrade the daemon if it cannot report device credentials.

## Working with projects and code

- **Projects and workspaces** — On startup, Paseo checks VS Code workspace folders in order and opens the deepest matching existing Paseo workspace, Git worktree, or registered project—including when VS Code is opened inside a subfolder (preferring an existing checkout over a project at the same path, and prompting with a QuickPick when multiple equally deep checkouts match). If none match, it falls back to Paseo's normal startup flow. Run `Paseo: Add Project` (or click the folder-plus button in the sidebar title bar) to pick a folder on the workspace host without switching VS Code workspaces; existing workspaces open directly, while new projects open the New workspace screen with that project selected. Unmatched workspace folders follow `paseo.autoOpenWorkspace`. Adding a project does not start an agent.
- **Sidebar and editor views** — Open Paseo in the sidebar, an editor tab, or both at the same time. Each view maintains its own connection to the daemon.
- **Code references** — In a local file editor, press `Ctrl+L` or choose **Reference in Paseo** from the context menu or Command Palette (opening the Paseo sidebar automatically if no view is visible). Paseo attaches the selected lines to the active chat, or the entire file if nothing is selected, and focuses the composer in new chat drafts. Click a workspace file attachment in the composer to restore the exact selected range (including columns) while the referenced text is unchanged—or warn and jump to the original line if it has changed. Sent message attachments continue jumping to the file and line range in VS Code.
- **Choosing a chat** — `Ctrl+L` and the context menu add files directly to the current chat or draft. Files in the current project use relative paths, while files outside it use absolute paths. With no active project, Paseo resolves the first selected file’s VS Code workspace folder (or parent directory for a standalone file) to the closest matching existing workspace, worktree, or project instead of registering a subfolder. New workspaces are created only when you send the first message.
- **Explorer references** — Select one or more local files in the Explorer, right-click, and choose **Reference in Paseo** to attach them to the active chat input.
- **File and web links** — Click a chat file link to open it according to `paseo.fileOpenMode` (`vscode` by default: workspace and referenced files open directly in VS Code and other local files ask once; `auto`: workspace files open in VS Code and other files open in Paseo preview; `preview`: always open chat file links in Paseo preview). Code reference attachments always jump back to VS Code. HTTP and HTTPS links open in your default browser.

## Commands and shortcuts

| Command | Shortcut / Entry | Description |
| --- | --- | --- |
| `Paseo: Open Sidebar` | Activity Bar | Focus the Paseo sidebar view |
| `Paseo: Open in Editor` | Sidebar title bar | Open Paseo in an editor tab |
| `Paseo: Add Project` | Sidebar title bar | Pick and add a folder on the workspace host to Paseo |
| `Paseo: Reconnect` | Sidebar title bar | Reload active Paseo views and reconnect to the daemon |
| `Paseo: Show Diagnostics` | Command Palette / sidebar menu | Inspect versions, host platform and connection status for each view, with an option to copy the report |
| `Reference in Paseo` | `Ctrl+L` / Editor & Explorer context menu (**Reference in Paseo**) | Attach the active file, selection, or Explorer files to the active Paseo chat input |
| `Paseo: Pair Device` | Command Palette | Pair or replace the device identity for this host |
| `Paseo: Forget Pairing` | Command Palette | Remove the local key and disconnect both views. Remove the device in Paseo to revoke it on the daemon |
| `Paseo: Connection Status` | Command Palette | Inspect versions, device authentication and connectivity |
| `Paseo: Copy Diagnostics` | Command Palette | Copy a report without invitations or keys |

## Settings

| Setting | Scope | Default | Description |
| --- | --- | --- | --- |
| `paseo.endpoint` | User / Machine | `""` | Loopback TCP address of the Paseo daemon on the workspace host (for example, `127.0.0.1:6767`). Leave empty to auto-detect from environment or daemon config. |
| `paseo.autoOpenWorkspace` | User / Machine | `prompt` | Controls adding unmatched VS Code workspace folders to Paseo on the workspace host: `prompt` asks first, `always` adds automatically, and `never` requires manual addition. |
| `paseo.fileOpenMode` | User / Workspace | `vscode` | Controls chat file links: `vscode` opens workspace and approved local files in VS Code, `auto` opens workspace files in VS Code and other files in Paseo preview, and `preview` always uses Paseo preview. Code reference attachments always open in VS Code. |

When resolving the daemon address, the extension uses the first available value in this order:

1. The `paseo.endpoint` VS Code setting
2. The `PASEO_VSCODE_ENDPOINT` environment variable
3. The `daemon.listen` field in Paseo's `config.json` (`$PASEO_HOME/config.json` or `~/.paseo/config.json`)
4. The default address `127.0.0.1:6767`

## Connection, security, and notes

- **Loopback-only TCP** — Only TCP loopback addresses on the workspace host (`127.0.0.1`, `localhost`, `[::1]`) are supported. Wildcard listeners (`0.0.0.0`, `[::]`) map to loopback. Remote hosts, Relay, Unix sockets, and Windows named pipes are not supported.
- **First connection** — If the daemon is offline, run `paseo daemon start` in the workspace terminal. The extension checks the address again after 2, 4, 8, 16 and 30 seconds, then every 30 seconds. Select **Retry now** to skip the wait.
- **Reconnecting** — When the daemon comes back at the same address, Paseo reconnects in place. **Retry now** requests an immediate reconnect. Changing the endpoint or running `Paseo: Reconnect` reloads the affected views.
- **Diagnostics** — `Paseo: Show Diagnostics` lists the loopback endpoint and state of each view. The report excludes passwords, hostnames and project paths. You can also copy it from the status bar.
- **Device keys** — Both views share a per-daemon identity in VS Code SecretStorage. Obtain another invite after revocation. Pairing leaves the daemon’s access policy unchanged.
- **Workspace file checks** — Paseo checks the real path after resolving symbolic links. It remembers referenced and approved files for the current window session only. In `auto` mode, chat links outside open workspace folders fall back directly to Paseo's built-in preview without prompting. In `vscode` mode, cancelling a confirmation prompt leaves the file closed. If VS Code cannot open the file, Paseo shows a warning and chat links fall back to the built-in preview.

## More information

The pinned upstream Paseo release is tracked in [`.paseo-release.json`](https://github.com/BINGWU2003/paseo-vscode/blob/main/.paseo-release.json), and each [GitHub Release](https://github.com/BINGWU2003/paseo-vscode/releases) notes the bundled Paseo Web tag and commit included in the VSIX.

[Changelog](https://github.com/BINGWU2003/paseo-vscode/blob/main/CHANGELOG.md) · [Maintenance guide (Chinese)](https://github.com/BINGWU2003/paseo-vscode/blob/main/docs/maintenance.md) · [Web adaptations (Chinese)](https://github.com/BINGWU2003/paseo-vscode/blob/main/docs/web-diff-summary.md) · [Extension license](https://github.com/BINGWU2003/paseo-vscode/blob/main/LICENSE.md) · [Paseo license](https://github.com/getpaseo/paseo/blob/main/LICENSE)
