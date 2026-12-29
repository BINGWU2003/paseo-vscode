let zh = false
export function setLanguage(language: string) {
  zh = language.startsWith('zh')
}
export function t(en: string, cn: string) {
  return zh ? cn : en
}
