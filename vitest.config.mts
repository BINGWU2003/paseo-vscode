import { resolve } from 'node:path'
import process from 'node:process'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@getpaseo/protocol/device-auth-transcript': resolve('upstream/paseo/packages/protocol/src/device-auth-transcript.ts') } },
  test: { include: process.env.PASEO_TEST_DAEMON ? ['test/daemon.integration.ts'] : ['test/**/*.test.{ts,mjs}'] },
})
