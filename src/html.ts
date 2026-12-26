import type { FileOpenMode } from '../webview/vscode/protocol'

function escape(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function renderHtml(html: string, base: string, source: string, config: { endpoint: string, folders: string[], windows: boolean, channel?: string, fileOpenMode?: FileOpenMode }) {
  const csp = [
    'default-src \'none\'',
    'base-uri \'none\'',
    `script-src ${source} 'wasm-unsafe-eval'`,
    `style-src ${source} 'unsafe-inline'`,
    `font-src ${source} data:`,
    `img-src ${source} data: blob: https:`,
    `media-src ${source} blob: data:`,
    `connect-src ${source} blob: data:`,
    `worker-src ${source} blob:`,
  ].join('; ')
  if (!/<head[^>]*>/i.test(html))
    throw new Error('Invalid Paseo web export')
  const head = `<meta http-equiv="Content-Security-Policy" content="${escape(csp)}">`
    + `<meta name="paseo-host" content="${escape(JSON.stringify({ ...config, assetBase: base }))}">`
  // Preserve the document origin for history.pushState and Expo Router.
  return html.replace(/\b(src|href)=(["'])\/?(?=_expo\/|assets\/|apple-touch-icon|favicon|manifest\.json)/gi, (_, name, quote) => `${name}=${quote}${escape(base)}/`)
    .replace(/<head[^>]*>/i, tag => tag + head)
}
