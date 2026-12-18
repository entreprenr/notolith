import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const linuxTest = it.skipIf(process.platform !== 'linux')

function appImageProject() {
  const project = mkdtempSync(join(tmpdir(), 'Notolith project '))
  const home = join(project, 'User Home')
  const build = join(project, 'src-tauri/target/release/bundle/appimage')
  const destination = join(home, 'Applications/Notolith')
  const script = join(project, 'scripts/appimage.sh')
  const run = (action: string) =>
    execFileSync('bash', [script, action], {
      env: { ...process.env, HOME: home },
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim()

  mkdirSync(join(project, 'scripts'))
  mkdirSync(build, { recursive: true })
  writeFileSync(script, readFileSync('scripts/appimage.sh'))
  const manifest = join(project, 'src-tauri/Cargo.toml')
  return { project, build, destination, manifest, run }
}

linuxTest('copies only the requested version and makes it executable', ({ onTestFinished }) => {
  const { project, build, destination, manifest, run } = appImageProject()
  onTestFinished(() => rmSync(project, { recursive: true, force: true }))
  for (const [version, expected] of [
    ['0.1.0', '0.1'],
    ['0.1.1', '0.1.1'],
    ['0.2.0-rc.1', '0.2.0-rc.1'],
  ]) {
    writeFileSync(manifest, `[package]\nversion = "${version}"\n`)
    const filename = `Notolith-${expected}.AppImage`
    expect(run('name')).toBe(filename)
    expect(() => run('copy')).toThrow('Build ' + filename + ' first')
    writeFileSync(join(build, filename), version)
    run('copy')
    expect(readFileSync(join(destination, filename), 'utf8')).toBe(version)
    expect(statSync(join(destination, filename)).mode & 0o100).toBeTruthy()
  }
  expect(readFileSync(join(destination, 'Notolith-0.1.AppImage'), 'utf8')).toBe('0.1.0')
})

linuxTest(
  'install copies a fresh build and preserves it if the next build fails',
  ({ onTestFinished }) => {
    const { project, build, destination, manifest, run } = appImageProject()
    onTestFinished(() => rmSync(project, { recursive: true, force: true }))
    writeFileSync(manifest, '[package]\nversion = "0.1.0"\n')
    const tools = join(project, '.build-tools/bin')
    mkdirSync(tools, { recursive: true })
    const pnpm = join(tools, 'pnpm')
    writeFileSync(
      pnpm,
      `#!/bin/bash
if [[ "$1" == "install" ]]; then exit 0; fi
echo fresh > src-tauri/target/release/bundle/appimage/Notolith_0.1.0_amd64.AppImage
`,
      { mode: 0o755 },
    )
    const filename = 'Notolith-0.1.AppImage'
    writeFileSync(join(build, filename), 'stale')
    run('install')
    expect(readFileSync(join(destination, filename), 'utf8').trim()).toBe('fresh')

    writeFileSync(join(build, filename), 'stale')
    writeFileSync(pnpm, '#!/bin/bash\nexit 1\n')
    expect(() => run('install')).toThrow()
    expect(readFileSync(join(destination, filename), 'utf8').trim()).toBe('fresh')
  },
)
