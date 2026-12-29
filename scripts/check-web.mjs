import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { required } from './patch-audit.mjs'

export function checkWeb(app) {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(app, 'tsconfig.json'),
    { noEmit: true, skipLibCheck: true },
    ts.sys,
  )
  const targets = Object.values(required).map(name => join(app, name))
  for (const dir of ['web', 'shared']) {
    for (const file of readdirSync(dir, { recursive: true }).filter(file => file.endsWith('.ts')))
      targets.push(join(app, dir === 'web' ? 'src' : 'shared', file))
  }
  const program = ts.createProgram([...targets, ...config.fileNames.filter(f => f.endsWith('.d.ts'))], config.options)
  const errors = [...config.errors, ...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()]
  for (const name of targets) {
    const file = program.getSourceFile(name)
    if (!file)
      throw new Error(`Missing Web source ${name}`)
    errors.push(...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file))
  }
  if (errors.length)
    throw new Error(ts.formatDiagnostics(errors, { ...ts.sys, getCanonicalFileName: n => n, getNewLine: () => '\n' }))
  console.log('Checked Web adapter and patched sources:', targets.length)
}
