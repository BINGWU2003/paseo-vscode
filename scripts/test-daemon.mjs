import { execFileSync } from 'node:child_process'
import process from 'node:process'

execFileSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run'], {
  stdio: 'inherit',
  env: { ...process.env, PASEO_TEST_DAEMON: '1' },
})
