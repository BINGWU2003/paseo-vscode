import { realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'

export async function resolveEditorFile(roots: string[], root: unknown, path: unknown) {
  if (typeof root !== 'string' || typeof path !== 'string' || !path || !isAbsolute(root) || !roots.some(folder => relative(folder, root) === ''))
    return
  const target = resolve(root, path)
  const rel = relative(root, target)
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))
    return
  const [base, file] = await Promise.all([realpath(root), realpath(target)])
  const actual = relative(base, file)
  if (actual && actual !== '..' && !actual.startsWith(`..${sep}`) && !isAbsolute(actual))
    return target
}
