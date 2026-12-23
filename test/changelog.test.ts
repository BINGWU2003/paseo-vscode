import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { extractReleaseNotes, readReleaseNotes } from '../scripts/changelog.mjs'

const sampleChangelog = `# paseo-for-vscode

## 0.2.0

### Minor Changes

- [#12](https://github.com/BINGWU2003/paseo-vscode/pull/12) [\`abc1234\`](https://github.com/BINGWU2003/paseo-vscode/commit/abc1234) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 支持快捷键快速引用文件

## 0.2.0-beta.1

### Patch Changes

- 预发布测试

## 0.1.1

### Patch Changes

- 修复外部链接跳转问题
`

it('extracts the exact section for the requested version', () => {
  expect(extractReleaseNotes(sampleChangelog, '0.2.0')).toBe([
    '### Minor Changes',
    '',
    '- [#12](https://github.com/BINGWU2003/paseo-vscode/pull/12) [`abc1234`](https://github.com/BINGWU2003/paseo-vscode/commit/abc1234) Thanks [@BINGWU2003](https://github.com/BINGWU2003)! - 支持快捷键快速引用文件',
  ].join('\n'))
})

it('distinguishes prerelease versions from stable versions', () => {
  expect(extractReleaseNotes(sampleChangelog, '0.2.0-beta.1')).toBe([
    '### Patch Changes',
    '',
    '- 预发布测试',
  ].join('\n'))
  expect(extractReleaseNotes(sampleChangelog, '0.1.1')).toBe([
    '### Patch Changes',
    '',
    '- 修复外部链接跳转问题',
  ].join('\n'))
})

it('handles CRLF line endings and returns null when version is missing', () => {
  const crlf = sampleChangelog.replace(/\n/g, '\r\n')
  expect(extractReleaseNotes(crlf, '0.1.1')).toBe('### Patch Changes\n\n- 修复外部链接跳转问题')
  expect(extractReleaseNotes(sampleChangelog, '0.1.0')).toBeNull()
})

it('returns null from readReleaseNotes when CHANGELOG.md does not exist', () => {
  const missingFile = join(tmpdir(), 'paseo-vscode-nonexistent-changelog.md')
  expect(readReleaseNotes('0.1.0', missingFile)).toBeNull()
})
