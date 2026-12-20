import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { parse } from 'yaml'

it('drafts releases with only the staged Notolith packages and updater files', () => {
  const workflow = parse(readFileSync('.github/workflows/desktop.yml', 'utf8'))
  const commands = workflow.jobs.draft.steps.map((step: { run?: string }) => step.run).join('\n')
  expect(commands).not.toContain('client-assets.mjs')
  expect(commands).toMatch(/gh release create[^]*--notes-file docs\/release-notes\.md packages\/\*\s*$/)
})

it.skipIf(process.platform !== 'linux')(
  'Release all stops before pushing a duplicate version',
  ({ onTestFinished }) => {
    const project = mkdtempSync(join(tmpdir(), 'Notolith release '))
    onTestFinished(() => rmSync(project, { recursive: true, force: true }))
    mkdirSync(join(project, 'scripts'))
    mkdirSync(join(project, 'src-tauri'))
    cpSync('scripts/release.sh', join(project, 'scripts/release.sh'))
    writeFileSync(join(project, 'src-tauri/Cargo.toml'), '[package]\nversion = "2.3.4"\n')
    writeFileSync(join(project, 'gh'), '#!/bin/bash\necho v2.3.4\n', { mode: 0o755 })
    writeFileSync(join(project, 'git'), '#!/bin/bash\nexit 1\n', { mode: 0o755 })
    expect(() =>
      execFileSync('bash', ['scripts/release.sh'], {
        cwd: project,
        stdio: 'pipe',
        env: { ...process.env, PATH: project + ':' + process.env.PATH },
      }),
    ).toThrow('Release v2.3.4 already exists')
  },
)
