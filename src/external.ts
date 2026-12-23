import { env, Uri, window } from 'vscode'

export async function openExternal(value: unknown) {
  // Webview messages can bypass the client's URL classifier.
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || !URL.canParse(value))
    return
  try {
    if (await env.openExternal(Uri.parse(new URL(value).href, true)))
      return
  }
  catch {
    // Some platforms reject the request instead of returning false.
  }
  void window.showWarningMessage('Paseo could not open the link in your browser.')
}
