import type { ConnectionInfo } from './connection'
import { randomUUID } from 'node:crypto'
import { env } from 'vscode'

export function connectionPanel(info: ConnectionInfo) {
  const zh = env.language?.startsWith('zh')
  const t = (en: string, cn: string) => zh ? cn : en
  const messages = {
    connecting: [t('Connecting to Paseo', '正在连接 Paseo'), t('Waiting for the workspace daemon…', '正在等待工作区宿主上的 Daemon 响应…')],
    offline: [t('Daemon unavailable', '无法连接 Daemon'), t('Start Paseo in the workspace terminal or check the configured address.', '请在工作区终端启动 Paseo，或检查配置的地址。')],
    reconnecting: [t('Reconnecting', '正在重新连接'), t('Your conversation will stay open while Paseo reconnects.', '连接中断，Paseo 正在重试。当前对话将保持打开。')],
    password: [t('Password required', '需要 Daemon 密码'), t('Save the password for this address in VS Code.', '请在 VS Code 中为此地址保存密码。')],
    incorrect: [t('Incorrect password', 'Daemon 密码错误'), t('Update the saved password for this address.', '请更新此地址在 VS Code 中保存的密码。')],
    invalid: [t('Check the daemon address', '请检查 Daemon 地址'), t('Use a loopback address such as 127.0.0.1:6767. Also check the daemon configuration file.', '请使用 127.0.0.1:6767 等回环地址，并检查 Daemon 配置文件。')],
    incompatible: [t('Incompatible daemon', 'Daemon 协议不兼容'), t('Check the installed Paseo versions in diagnostics.', '请在诊断信息中核对 Paseo 版本。')],
    error: [t('Paseo could not load', 'Paseo 加载失败'), t('Reload the view. If this continues, check the extension installation.', '请重新加载视图。如果问题仍然存在，请检查扩展安装。')],
  }
  const cards = Object.entries(messages).map(([key, [title, detail]]) =>
    `<div class="pc-${key}"><h2>${title}</h2><p>${detail}</p></div>`).join('')
  const rules = Object.keys(messages).map(key => `#paseo-connection[data-state="${key}"] .pc-${key}{display:block}`).join('')
  return `<style>
#paseo-connection{position:fixed;inset:0;z-index:2147483647;overflow:auto;display:flex;padding:20px;box-sizing:border-box;
 background:var(--vscode-sideBar-background,var(--vscode-editor-background));color:var(--vscode-foreground);font:var(--vscode-font-size) var(--vscode-font-family)}
#paseo-connection[data-state=online]{display:none}
#paseo-connection article{margin:auto;width:100%;max-width:330px;min-width:0}
#paseo-connection [class^=pc-]{display:none}
${rules}
#paseo-connection header{display:flex;align-items:center;gap:8px;font-weight:600;letter-spacing:.04em}
#paseo-connection svg{color:var(--vscode-textLink-foreground)}
#paseo-connection h2{font-size:1.4em;font-weight:600;margin:18px 0 8px;line-height:1.3}
#paseo-connection p{color:var(--vscode-descriptionForeground);line-height:1.6;margin:6px 0 14px}
#paseo-connection code{font:12px var(--vscode-editor-font-family);overflow-wrap:anywhere}
#paseo-connection button{font:inherit;cursor:pointer;border:1px solid var(--vscode-button-border,transparent);border-radius:4px;padding:7px 10px;
 width:100%;margin:5px 0;background:var(--vscode-button-background);color:var(--vscode-button-foreground)}
#paseo-connection button:hover{background:var(--vscode-button-hoverBackground)}
#paseo-connection button:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:2px}
#paseo-connection footer{display:flex;flex-wrap:wrap;gap:12px;margin-top:8px}
#paseo-connection footer button{color:var(--vscode-textLink-foreground);background:none;width:auto;padding:0;border:none}
#paseo-connection footer button:hover{text-decoration:underline}
#paseo-connection [data-action=copyStart]{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
@media(prefers-reduced-motion:no-preference){#paseo-connection:is([data-state=connecting],[data-state=reconnecting]) svg{animation:pc-pulse 1.4s ease-in-out infinite alternate}}
@keyframes pc-pulse{from{opacity:.35}to{opacity:1}}
</style>
<section id="paseo-connection" data-state="${info.state}" aria-live="polite">
<article><header><svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 16a10 10 0 1 1 18 0M7 14a5.5 5.5 0 1 1 10 0M12 12v9"/></svg>
Paseo ${info.endpoint ? `<code>${info.endpoint}</code>` : ''}</header>
${cards}
<div class="pc-offline pc-reconnecting">
<code>paseo daemon start</code>
<button data-action="copyStart">${t('Copy start command', '复制启动命令')}</button>
<p class="pc-offline">${t('Paseo will retry automatically.', 'Paseo 会自动重试。')}</p>
</div>
<button class="pc-password pc-incorrect" data-action="password">${t('Set password', '设置密码')}</button>
<button class="pc-invalid pc-offline pc-reconnecting pc-incompatible pc-error" data-action="retry">${t('Retry now', '立即重试')}</button>
<footer><button data-action="settings">${t('Endpoint settings', '地址设置')}</button>
<button data-action="diagnostics">${t('Diagnostics', '诊断信息')}</button></footer>
</article></section>`
}

// Startup errors must be actionable even if the Expo bundle cannot load.
export function connectPage(info: ConnectionInfo, channel: string) {
  const nonce = randomUUID()
  return `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<meta name="paseo-connection" content="{&quot;channel&quot;:&quot;${channel}&quot;}">
</head><body>${connectionPanel(info)}
<script nonce="${nonce}">
const api = acquireVsCodeApi()
document.addEventListener('click', event => {
  const action = event.target.closest('button')?.dataset.action
  if (action) api.postMessage({type:'connectionAction',channel:'${channel}',action})
})
</script></body></html>`
}
