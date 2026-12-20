import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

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
