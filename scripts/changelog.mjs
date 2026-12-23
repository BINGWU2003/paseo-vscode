import { readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function extractReleaseNotes(markdown, version) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const headingPattern = new RegExp(`^##\\s+${escapeRegExp(version)}(?:\\s|$)`)
  const startIndex = lines.findIndex(line => headingPattern.test(line))
  if (startIndex === -1)
    return null

  const body = []
  for (let i = startIndex + 1; i < lines.length; i++) {
    if (/^##\s/.test(lines[i]))
      break
    body.push(lines[i])
  }

  return body.join('\n').trim()
}

export function readReleaseNotes(version, filePath = 'CHANGELOG.md') {
  try {
    const content = readFileSync(filePath, 'utf8')
    return extractReleaseNotes(content, version)
  }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT')
      return null
    throw error
  }
}

function main() {
  const [command, version, filePath = 'CHANGELOG.md'] = process.argv.slice(2)
  if (!['has', 'extract'].includes(command) || !version) {
    console.error('Usage: changelog.mjs <has|extract> <version> [file]')
    process.exit(1)
  }

  const notes = readReleaseNotes(version, filePath)
  if (notes === null || notes.length === 0) {
    if (command === 'extract')
      console.error(`No changelog section found for version ${version} in ${filePath}`)
    process.exit(1)
  }

  if (command === 'extract')
    process.stdout.write(`${notes}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  main()
