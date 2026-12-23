# Paseo for VS Code

**English** · [简体中文](README.zh-CN.md)

Use the official [Paseo](https://github.com/getpaseo/paseo) web client in the VS Code sidebar or an editor tab. This unofficial community extension requires VS Code 1.97 or later, a trusted workspace, and a separately running Paseo daemon.

## Quick start

Search for `BINGWU2003.paseo-for-vscode` in the Extensions view and install it. With WSL or Remote SSH, install the extension and run the daemon in the environment that hosts your workspace.

If the daemon is not running yet, you can install and start it from a terminal on the workspace host.

```sh
npm install -g @getpaseo/cli
paseo daemon start
```

Select **Paseo** in the Activity Bar or run `Paseo: Open in Editor` from the Command Palette. If your daemon requires a password, run `Paseo: Set Daemon Password`. VS Code stores the password in SecretStorage for that address. Run `Paseo: Forget Daemon Password` to remove it.

## Add a project

Click the folder-plus icon in the Paseo sidebar title or run `Paseo: Add Project`. Pick a folder on the workspace host without changing the folders open in VS Code. Paseo opens a matching workspace if one exists. For a new project, it opens the New workspace screen with the project selected.

When Paseo connects, it checks each VS Code workspace folder against registered projects, workspaces and worktrees. Set `paseo.autoOpenWorkspace` to `prompt` (default) to ask before adding unmatched folders, `always` to add them automatically, or `never` for manual additions only. Adding a project does not start an agent.

## Connections and workspaces

The extension uses the first available address in this order.

1. The `paseo.endpoint` VS Code setting
2. The `PASEO_VSCODE_ENDPOINT` environment variable
3. The `daemon.listen` field in the Paseo home directory's `config.json`
4. The default address `127.0.0.1:6767`

Only TCP loopback addresses on the workspace host are supported. Wildcard listeners map to loopback. Other hosts, Relay, Unix sockets, and Windows named pipes are unsupported. If the connection drops, check the daemon and port on the workspace host, then run `Paseo: Reconnect`.

- **Workspace selection.** Paseo opens the first folder that exactly matches an existing workspace or Git worktree. It checks folders in VS Code workspace order and uses its usual startup flow if none match.
- **File and selection references.** Press `Ctrl+Alt+M` in a local file editor, or right-click in the editor or Explorer and select **Paseo: Reference File or Selection**, to attach the file or selected lines directly to the active Paseo chat input. Clicking a workspace file attachment jumps back to the file and selected lines in VS Code.
- **File links.** Chat links open workspace files in VS Code when possible. Files outside the workspace and inaccessible files fall back to Paseo's preview.
- **Web links.** VS Code opens HTTP and HTTPS links, including GitHub pull requests and documentation, in your browser.

## Build and test

Use Node.js 24, npm 11, pnpm 10.27, Git, and tar.

```sh
git submodule update --init --depth 1
pnpm install --frozen-lockfile
pnpm build
pnpm lint
pnpm typecheck
pnpm test
pnpm ext:package
```

Press **F5** to launch the Extension Development Host. Run `pnpm dev` to watch host code. After changing the web integration, run `pnpm build:web` and then `Paseo: Reconnect`. The first build installs upstream dependencies and compiles the Expo web app. Later builds reuse the output when the pinned commit and integration code are unchanged.

To run the integration test, set `VSCODE_TEST_EXE` to the VS Code executable and make sure a graphical desktop and the `paseo` CLI are available. After building, run `pnpm test:integration`. The test uses a temporary daemon and VS Code profile with Relay disabled. It sends no agent messages.

Maintainers can follow the [publishing guide (Chinese)](docs/publishing.md) to publish the same VSIX to [GitHub Releases](https://github.com/BINGWU2003/paseo-vscode/releases), Visual Studio Marketplace, and Eclipse Open VSX.

## Update the upstream client

```sh
pnpm upstream:check
pnpm upstream:update
# Or select a specific release
pnpm upstream:update --tag v0.22.4
pnpm build
pnpm test
```

Commit the `upstream/paseo` submodule pointer and `.paseo-release.json` together. Scheduled CI checks the latest stable release daily in a temporary environment without updating the branch.

- `scripts/build-web.mjs` exports the pinned commit to `.cache/<commit>` and uses the upstream npm lockfile. It leaves the submodule untouched.
- `scripts/adapt.mjs` adapts startup, workspace matching, file opening, and web links in the build copy. The build fails if a replacement target is missing or ambiguous.
- Metro loads `webview/runtime/websocket-factory.vscode.ts` when `PASEO_WEB_PLATFORM=vscode`. The official client handles the Paseo protocol and session updates.
- `src/` manages VS Code views, commands, workspace path checks, browser requests, WebSocket connections, and SecretStorage. Generated sources and build output stay out of version control.

## License

The extension template and this repository's extension code use the [MIT license](LICENSE.md). The bundled [Paseo](https://github.com/getpaseo/paseo) client is distributed under Apache-2.0 and applicable third-party licenses. The build notes above describe the changes made to the client.
