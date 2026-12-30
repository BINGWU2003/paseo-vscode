import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'

function workflow(name) {
  return parse(readFileSync(`.github/workflows/${name}.yml`, 'utf8'))
}

const ci = workflow('ci')
const upstream = workflow('upstream')
const release = workflow('release')
const { linux: extension } = ci.jobs
const { release: publish, marketplace, 'open-vsx': openVsx } = release.jobs

it('runs CI once on main and gates both markets on the entire workflow', () => {
  expect(ci.on).not.toHaveProperty('push')
  expect(ci.on.pull_request.branches).toContain('main')
  expect(release.on.push.branches).toContain('main')
  expect(release.jobs.checks.uses).toBe('./.github/workflows/ci.yml')
  expect(ci.jobs.check.strategy.matrix.os).toMatch(/windows-latest.*macos-15-intel/)
  expect(release.jobs.checks.needs).toBe('detect')
  expect(release.on.workflow_dispatch.inputs.commit.required).toBe(true)
  for (const key of ['commit', 'original'])
    expect(release.jobs.checks.with[key]).toContain(`needs.detect.outputs.${key}`)
  for (const job of [extension, ci.jobs.check])
    expect(job.steps[0].with.ref).toContain('inputs.commit || github.sha')
  expect(release.jobs.detect.steps.at(-1).run).toBe('node scripts/release.mjs detect')
  expect(publish.needs).toEqual(['detect', 'checks'])
  expect(publish.if).toContain('github.ref == \'refs/heads/main\'')
  expect(publish.if).toContain('needs.detect.outputs.version != \'\'')
  for (const market of [marketplace, openVsx])
    expect(market.needs).toBe('release')
})

it('uploads the package after desktop verification and publishes it without rebuilding', () => {
  const steps = extension.steps
  const pack = steps.findIndex(step => step.run?.includes('pnpm ext:package'))
  const integration = steps.findIndex(step => step.run?.includes('pnpm test:integration'))
  const upload = steps.findIndex(step => step.uses?.startsWith('actions/upload-artifact@'))
  expect(pack).toBeGreaterThanOrEqual(0)
  expect(integration).toBeGreaterThan(pack)
  expect(upload).toBeGreaterThan(integration)
  expect(steps[integration].run).toContain('pnpm test:daemon')
  expect(steps[upload].with.path).toBe(steps[integration].env.VSIX)

  const download = publish.steps.find(step => step.uses?.startsWith('actions/download-artifact@'))
  expect(download.with['artifact-ids']).toContain('needs.checks.outputs.artifact-id')
  expect(publish.steps.some(step => step.run?.includes('pnpm ext:package'))).toBe(false)
  const verify = publish.steps.findIndex(step => step.run?.includes('sha256sum --check'))
  expect(verify).toBeGreaterThan(publish.steps.indexOf(download))
  expect(publish.env.SHA256).toContain('needs.checks.outputs.sha256')
  expect(publish.steps.findIndex(step => step.run?.includes('gh release create'))).toBeGreaterThan(verify)
  expect(publish.steps[verify].run).toContain('pnpm check:vsix')
  expect(steps[integration].run).toContain('PASEO_TEST_EXTENSION_PATH')
  expect(steps[upload].with.name).toContain('github.run_attempt')
  expect(download.if).toContain('steps.original.outputs.create')
  expect(publish.steps.find(step => step.run?.includes('gh release create')).if).toBe(download.if)
  expect(publish.outputs.sha256).toBe(publish.env.SHA256)
  expect(publish.env.ORIGINAL).toContain('needs.detect.outputs.original')
  expect(steps[pack].if).toBe('inputs.original == \'\'')
  const recover = steps.findIndex(step => step.run?.includes('gh release download'))
  expect(recover).toBeGreaterThan(pack)
  expect(recover).toBeLessThan(integration)
  expect(steps[recover].if).toBe('inputs.original != \'\'')
  expect(steps[recover].run).toContain('sha256sum --check')
  expect(steps[integration].run).toContain('sha256sum --check')
  expect(publish.steps.at(-2).run).toContain('RELEASE_SCRIPT" verify')
})

it('limits cancellation to PRs and keeps scheduled ARM64 checks off the daily matrix', () => {
  expect(ci.on).toHaveProperty('workflow_dispatch')
  expect(ci.concurrency.group).toContain('github.event.pull_request.number || github.run_id')
  expect(ci.concurrency['cancel-in-progress']).toContain('github.event_name == \'pull_request\'')
  expect(ci.on.schedule).toHaveLength(1)
  expect(ci.jobs.check.strategy.matrix.os).toMatch(/schedule.*macos-15"/)
  expect(ci.jobs.linux.if).toContain('!= \'schedule\'')
  expect(ci.jobs.check.steps.some(step => step.run === 'pnpm verify:host')).toBe(true)
  for (const workflowFile of [ci, release, workflow('upstream')]) {
    for (const job of Object.values(workflowFile.jobs)) {
      if (!job.uses)
        expect(job['timeout-minutes']).toBeGreaterThan(0)
    }
  }
})

it('checks main after CI and immediately before updating the Changesets PR', () => {
  const version = release.jobs.version
  expect(version.needs).toEqual(['detect', 'checks'])
  expect(version.if).toBe('github.event_name == \'push\' && needs.detect.outputs.version == \'\'')
  const index = version.steps.findIndex(step => step.uses?.startsWith('changesets/action@'))
  expect(version.steps[index - 1].run).toContain('commits/main')
  expect(version.steps[index - 1].run).toContain('sha=$current')
  expect(version.steps[index].if).toBe('steps.head.outputs.sha == github.sha')
})

it('serializes each release and verifies its original asset on every market retry', () => {
  expect(publish.concurrency).toContain('needs.detect.outputs.version')
  expect(marketplace.permissions['id-token']).toBe('write')
  expect(openVsx.permissions).toBeUndefined()
  expect(release.permissions).toEqual({ contents: 'read' })
  expect(marketplace.steps.at(-1).run).toContain('--oidc')
  expect(openVsx.steps.some(step => step.run?.includes('::notice::OVSX_PAT'))).toBe(true)
  expect(marketplace.concurrency).not.toBe(openVsx.concurrency)
  for (const market of [marketplace, openVsx]) {
    expect(market.concurrency).toContain('needs.release.outputs.version')
    expect(market.steps.find(step => step.uses?.startsWith('actions/checkout@')).with.ref).toContain('needs.release.outputs.commit')
    const download = market.steps.at(-2)
    expect(download.env.SHA256).toContain('needs.release.outputs.sha256')
    expect(download.run).toMatch(/RELEASE_SCRIPT" verify[\s\S]*gh release download[\s\S]*sha256sum --check[\s\S]*check:vsix/)
    expect(market.steps.at(-1).run).toContain('--skip-duplicate')
  }
  expect(JSON.stringify(release)).not.toMatch(/--clobber|--force|release upload|release edit/)
})

it('probes before building upstream and handles forced checks without changing the pin', () => {
  expect(upstream.permissions).toEqual({ contents: 'read' })
  expect(upstream.on.workflow_dispatch.inputs.force.default).toBe(false)
  expect(upstream.jobs.probe.steps.at(-1).run).toContain('upstream.mjs probe')
  const job = upstream.jobs.compatibility
  expect(job.needs).toBe('probe')
  expect(job.if).toBe('needs.probe.outputs.changed == \'true\' || inputs.force')
  expect(job.steps.find(step => step.run?.includes('upstream:update')).run).toContain('--package')
  expect(job.steps.find(step => step.if?.includes('\'false\'')).run).toContain('pnpm ext:package')
})

it('pins actions, limits artifact retention and only publishes to configured markets', () => {
  for (const file of [ci, release, upstream]) {
    for (const job of Object.values(file.jobs)) {
      for (const step of job.steps ?? []) {
        if (step.uses)
          assert.match(step.uses, /@[a-f0-9]{40}$/)
        if (step.uses?.startsWith('actions/upload-artifact@')) {
          assert.equal(step.with['compression-level'], 0)
          assert.equal(step.with['retention-days'], 7)
          assert.equal(step.with['if-no-files-found'], 'error')
        }
      }
    }
  }
  const open = release.jobs['open-vsx']
  assert.equal(open.steps.at(-1).if, 'steps.auth.outputs.enabled')
  assert.equal(open.steps[0].id, 'auth')
  assert.equal(ci.jobs.check.steps.find(step => step.run === 'pnpm verify:host').if, `inputs.original == ''`)
  assert(ci.jobs.check.steps.some(step => step.if === `inputs.original != ''` && step.run.includes('pnpm test')))
})

it('skips dependency setup until a changed or forced stable release is selected', () => {
  const { probe, compatibility } = upstream.jobs
  assert.equal(upstream.on.workflow_dispatch.inputs.tag.type, 'string')
  assert.equal(upstream.on.workflow_dispatch.inputs.force.default, false)
  assert.equal(probe.steps[0].with.submodules, undefined)
  assert.match(probe.steps.at(-1).run, /--tag "\$TAG"/)
  assert.equal(compatibility.needs, 'probe')
  assert.equal(compatibility.if, 'needs.probe.outputs.changed == \'true\' || inputs.force')
  const candidate = compatibility.steps.find(step => step.run?.includes('upstream:update'))
  assert.match(candidate.run, /--tag "\$TAG" --package/)
  assert.match(candidate.env.TAG, /needs.probe.outputs.tag/)
  assert.match(compatibility.steps.at(-1).uses, /^actions\/upload-artifact@/)
})
