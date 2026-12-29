import type { ConnectionState } from '../shared/protocol'
import type { ConnectionInfo } from './connection'
import { randomUUID } from 'node:crypto'
import { env } from 'vscode'

export function canPair(state: ConnectionState) {
  return ['unpaired', 'identity', 'revoked', 'invalidInvite', 'mismatch', 'used', 'expired'].includes(state)
}
export function connectionPanel(info: ConnectionInfo, pendingSave = false) {
  const zh = env.language?.startsWith('zh')
  const t = (en: string, cn: string) => (zh ? cn : en)
  const messages = {
    connecting: [
      t('Connecting to Paseo', '正在连接 Paseo'),
      t('Waiting for the workspace daemon…', '正在等待工作区宿主上的 Daemon 响应…'),
    ],
    offline: [
      t('Daemon unavailable', '无法连接 Daemon'),
      t(
        'Start Paseo in the workspace terminal or check the configured address.',
        '请在工作区终端启动 Paseo，或检查配置的地址。',
      ),
    ],
    reconnecting: [
      t('Reconnecting', '正在重新连接'),
      t('Your conversation will stay open while Paseo reconnects.', '连接中断，Paseo 正在重试。当前对话将保持打开。'),
    ],
    unpaired: [
      t('Pair this device', '配对此设备'),
      t('Use a single-use invitation from this workspace host.', '请使用工作区主机生成的一次性邀请。'),
    ],
    pairing: [
      t('Pairing device…', '正在配对设备…'),
      t('Both views will connect automatically.', '配对完成后两个视图都会自动连接。'),
    ],
    storage: [
      t('Device storage unavailable', '设备凭据存储不可用'),
      pendingSave
        ? t('Retry saving before closing this window. The invite was used.', '邀请已使用，请在关闭窗口前重试保存。')
        : t('Check VS Code secret storage and retry.', '请检查 VS Code 凭据存储后重试。'),
    ],
    revoked: [
      t('Pair again', '请重新配对'),
      t('The daemon no longer accepts this device.', '主机已不再接受此设备凭据。'),
    ],
    identity: [
      t('Daemon identity changed', '主机身份变化'),
      t('Verify the host before pairing again.', '重新配对前请确认主机身份。'),
    ],
    invalidInvite: [
      t('Invalid invitation', '邀请无效'),
      t('Paste the full link with an invitation or a single-use token.', '请粘贴含邀请的完整链接或一次性令牌。'),
    ],
    expired: [t('Invitation expired', '邀请已过期'), t('Create a new invitation.', '请生成新邀请。')],
    used: [t('Invitation already used', '邀请已使用'), t('Create a new invitation.', '请生成新邀请。')],
    mismatch: [t('Wrong host', '邀请主机不匹配'), t('Use an invitation for this daemon.', '请使用当前主机的邀请。')],
    invalid: [
      t('Check the daemon address', '请检查 Daemon 地址'),
      t(
        'Use a loopback address such as 127.0.0.1:6767. Also check the daemon configuration file.',
        '请使用 127.0.0.1:6767 等回环地址，并检查 Daemon 配置文件。',
      ),
    ],
    incompatible: [
      t('Incompatible daemon', 'Daemon 协议不兼容'),
      t('Upgrade the daemon to a version supporting device credentials.', '请升级到支持设备凭据的 Daemon。'),
    ],
    error: [
      t('Paseo could not load', 'Paseo 加载失败'),
      t(
        'Reload the view. If this continues, check the extension installation.',
        '请重新加载视图。如果问题仍然存在，请检查扩展安装。',
      ),
    ],
  }
  const cards = Object.entries(messages)
    .map(([key, [title, detail]]) => `<div class="pc-${key}"><h2>${title}</h2><p>${detail}</p></div>`)
    .join('')
  const rules = Object.keys(messages)
    .map(key => `#paseo-connection[data-state="${key}"] .pc-${key}{display:block}`)
    .join('')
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
#paseo-connection input{width:100%;box-sizing:border-box;margin:6px 0;padding:7px;border:1px solid var(--vscode-input-border,transparent);background:var(--vscode-input-background);color:var(--vscode-input-foreground);font:inherit}
#paseo-connection input:focus{outline:1px solid var(--vscode-focusBorder)}
#paseo-connection summary{cursor:pointer;color:var(--vscode-textLink-foreground);margin:12px 0}
#paseo-connection details button{background:var(--vscode-button-secondaryBackground);color:var(--vscode-button-secondaryForeground)}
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
<button class="pc-reconnecting" data-action="retry">${t('Retry now', '立即重试')}</button>
<code>paseo daemon start</code>
<button data-action="copyStart">${t('Copy start command', '复制启动命令')}</button>
<p class="pc-offline">${t('Paseo will retry automatically.', 'Paseo 会自动重试。')}</p>
</div>
${
  canPair(info.state)
    ? `<label for="invite">${t('Invitation token or link', '邀请令牌或链接')}</label>
<input type="password" id="invite" autocomplete="off" maxlength="8192" spellcheck="false">
<button id="pair">${t('Pair device', '配对设备')}</button>
<details><summary>${t('How do I get an invitation?', '如何获取邀请？')}</summary>
<p>${t('In Paseo settings, select this host, then Devices → Connect another device. Or use the workspace terminal. Replace ACCOUNT_ID with your account ID.', '在 Paseo 设置中选择当前主机，进入「设备 → 连接其他设备」。也可在工作区终端执行以下命令，将 ACCOUNT_ID 替换为你的账户 ID。')}</p>
<code>paseo access ls</code><button data-action="copyAccounts">${t('Copy list command', '复制查询命令')}</button>
<code>paseo access invite --add-device ACCOUNT_ID --expires 10m</code><button data-action="copyInvite">${t('Copy invitation command', '复制邀请命令')}</button></details>`
    : ''
}
${pendingSave ? `<button data-action="retrySave">${t('Retry saving', '重试保存')}</button>` : ''}
${info.state !== 'pairing' && info.state !== 'connecting' && !pendingSave ? `<button data-action="retry">${t('Retry', '重新检测')}</button>` : ''}
<footer><button data-action="settings">${t('Endpoint settings', '地址设置')}</button>
<button data-action="diagnostics">${t('Diagnostics', '诊断信息')}</button></footer>
</article></section>`
}

// Startup errors must be actionable even if the Expo bundle cannot load.
export function connectPage(info: ConnectionInfo, channel: string, pendingSave = false) {
  const nonce = randomUUID()
  return `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'">
<meta name="paseo-connection" content="{&quot;channel&quot;:&quot;${channel}&quot;}">
</head><body>${connectionPanel(info, pendingSave)}
<script nonce="${nonce}">
const api = acquireVsCodeApi()
const field=document.getElementById('invite')
function submit(){
 if(!field?.value.trim())return
 api.postMessage({type:'pair',channel:'${channel}',invite:field.value})
 field.value=''
}
document.getElementById('pair')?.addEventListener('click',submit)
field?.addEventListener('keydown',e=>{if(e.key==='Enter')submit()})
document.addEventListener('click', event => {
  const action = event.target.closest('button')?.dataset.action
  if (action) api.postMessage({type:'connectionAction',channel:'${channel}',action})
})
</script></body></html>`
}
