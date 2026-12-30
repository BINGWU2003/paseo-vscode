import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parse } from 'yaml'

function workflow(name) {
  return parse(readFileSync(`.github/workflows/${name}.yml`, 'utf8'))
}

const ci = workflow('ci')
const release = workflow('release')
const { extension } = ci.jobs
const { release: publish, marketplace, 'open-vsx': openVsx } = release.jobs

it('runs CI once on main and gates both markets on the entire workflow', () => {
  expect(ci.on).not.toHaveProperty('push')
  expect(ci.on.pull_request.branches).toContain('main')
  expect(release.on.push.branches).toContain('main')
  expect(release.jobs.ci.uses).toBe('./.github/workflows/ci.yml')
  expect(ci.jobs['cross-platform'].strategy.matrix.os).toEqual(expect.arrayContaining(['windows-latest', 'macos-15-intel']))
  expect(release.jobs.ci.needs).toBe('source')
  expect(release.on.workflow_dispatch.inputs.commit.required).toBe(true)
  for (const key of ['commit', 'original'])
    expect(release.jobs.ci.with[key]).toContain(`needs.source.outputs.${key}`)
  for (const job of [extension, ci.jobs['cross-platform']])
    expect(job.steps[0].with.ref).toContain('inputs.commit || github.sha')
  expect(release.jobs.source.steps.at(-1).run).toBe('node scripts/release.mjs detect')
  expect(publish.needs).toEqual(['ci', 'source'])
  expect(publish.if).toContain('github.ref == \'refs/heads/main\'')
  expect(publish.if).toContain('needs.source.outputs.version != \'\'')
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
  expect(download.with['artifact-ids']).toContain('needs.ci.outputs.artifact-id')
  expect(publish.steps.some(step => step.run?.includes('pnpm ext:package'))).toBe(false)
  const verify = publish.steps.findIndex(step => step.run?.includes('sha256sum --check'))
  expect(verify).toBeGreaterThan(publish.steps.indexOf(download))
  expect(publish.env.SHA256).toContain('needs.ci.outputs.sha256')
  expect(publish.steps.findIndex(step => step.run?.includes('gh release create'))).toBeGreaterThan(verify)
  expect(publish.steps[verify].run).toContain('pnpm check:vsix')
  expect(steps[integration].run).toContain('PASEO_TEST_EXTENSION_PATH')
  expect(steps[upload].with.name).toContain('github.run_attempt')
  expect(download.if).toContain('steps.original.outputs.create')
  expect(publish.steps.find(step => step.run?.includes('gh release create')).if).toBe(download.if)
  expect(publish.outputs.sha256).toBe(publish.env.SHA256)
  expect(publish.env.ORIGINAL).toContain('needs.source.outputs.original')
  expect(steps[pack].if).toBe('inputs.original == \'\'')
  const recover = steps.findIndex(step => step.run?.includes('gh release download'))
  expect(recover).toBeGreaterThan(pack)
  expect(recover).toBeLessThan(integration)
  expect(steps[recover].if).toBe('inputs.original != \'\'')
  expect(steps[recover].run).toContain('sha256sum --check')
  expect(steps[integration].run).toContain('sha256sum --check')
  expect(publish.steps.at(-1).run).toContain('RELEASE_SCRIPT" verify')
})

it('limits cancellation to PRs and keeps scheduled ARM64 checks off the daily matrix', () => {
  expect(ci.on).toHaveProperty('workflow_dispatch')
  expect(ci.concurrency.group).toContain('github.event.pull_request.number || github.run_id')
  expect(ci.concurrency['cancel-in-progress']).toContain('github.event_name == \'pull_request\'')
  expect(ci.on.schedule).toHaveLength(1)
  expect(ci.jobs.arm64['runs-on']).toBe('macos-15')
  expect(ci.jobs.arm64.if).toContain('== \'schedule\'')
  expect(ci.jobs.arm64.steps).toEqual(ci.jobs['cross-platform'].steps)
  for (const workflowFile of [ci, release, workflow('upstream')]) {
    for (const job of Object.values(workflowFile.jobs)) {
      if (!job.uses)
        expect(job['timeout-minutes']).toBeGreaterThan(0)
    }
  }
})

it('checks main after CI and immediately before updating the Changesets PR', () => {
  const version = release.jobs.version
  expect(version.needs).toEqual(['ci', 'source'])
  expect(version.if).toBe('github.event_name == \'push\' && needs.source.outputs.version == \'\'')
  const index = version.steps.findIndex(step => step.uses?.startsWith('changesets/action@'))
  expect(version.steps[index - 1].run).toContain('git/ref/heads/main')
  expect(version.steps[index - 1].run).toContain('"$head" == "$GITHUB_SHA"')
  expect(version.steps[index].if).toBe('steps.head.outputs.current == \'true\'')
})

it('serializes each release and verifies its original asset on every market retry', () => {
  expect(publish.concurrency).toContain('needs.source.outputs.version')
  expect(marketplace.permissions['id-token']).toBe('write')
  expect(openVsx.permissions).toBeUndefined()
  expect(release.permissions).toEqual({ contents: 'read' })
  expect(marketplace.steps.at(-1).run).toContain('--oidc')
  expect(openVsx.steps.at(-1).run).toContain('OVSX_PAT:?')
  expect(marketplace.concurrency).not.toBe(openVsx.concurrency)
  for (const market of [marketplace, openVsx]) {
    expect(market.concurrency).toContain('needs.release.outputs.version')
    expect(market.steps[0].with.ref).toContain('needs.release.outputs.commit')
    const download = market.steps.at(-2)
    expect(download.env.SHA256).toContain('needs.release.outputs.sha256')
    expect(download.run).toMatch(/RELEASE_SCRIPT" verify[\s\S]*gh release download[\s\S]*sha256sum --check[\s\S]*check:vsix/)
    expect(market.steps.at(-1).run).toContain('--skip-duplicate')
  }
  expect(JSON.stringify(release)).not.toMatch(/--clobber|--force|release upload|release edit/)
})

it('probes before building upstream and handles forced checks without changing the pin', () => {
  const upstream = workflow('upstream')
  expect(upstream.permissions).toEqual({ contents: 'read' })
  expect(upstream.on.workflow_dispatch.inputs.force.default).toBe(false)
  expect(upstream.jobs.release.steps.at(-1).run).toContain('upstream.mjs probe')
  const job = upstream.jobs.compatibility
  expect(job.needs).toBe('release')
  expect(job.if).toBe('needs.release.outputs.changed == \'true\' || inputs.force')
  expect(job.steps.find(step => step.run?.includes('upstream:update')).run).toContain('--package')
  expect(job.steps.find(step => step.if?.includes('\'false\'')).run).toContain('pnpm ext:package')
})
