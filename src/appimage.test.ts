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
      env: { ...process.env, HOME: home, XDG_CACHE_HOME: join(home, '.cache') },
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim()

  mkdirSync(join(project, 'scripts'))
  mkdirSync(build, { recursive: true })
  writeFileSync(script, readFileSync('scripts/appimage.sh'))
  const manifest = join(project, 'src-tauri/Cargo.toml')
  return { project, build, destination, manifest, run }
}

function mockBuild(project: string) {
  for (const directory of [
    'src',
    'tests',
    'public',
    'src-tauri/icons',
    'src-tauri/licenses',
    '.build-tools/bin',
  ]) {
    mkdirSync(join(project, directory), { recursive: true })
  }
  for (const file of ['index.html', 'package.json', 'pnpm-lock.yaml', 'src-tauri/tauri.conf.json']) {
    writeFileSync(join(project, file), '')
  }
  writeFileSync(join(project, 'src-tauri/Cargo.toml'), '[package]\nversion = "0.1.0"\n')
  writeFileSync(join(project, 'src/page.ts'), 'fresh')
  writeFileSync(join(project, 'src-tauri/backend.rs'), '')
  const pnpm = join(project, '.build-tools/bin/pnpm')
  writeFileSync(
    pnpm,
    `#!/bin/bash
set -eu
case "$1" in
  install) exit 0 ;;
  build)
    mkdir -p dist
    cp src/page.ts dist/index.html
    echo "Frontend built" ;;
  tauri)
    if [[ "$2" == build ]]; then
      test "$CARGO_PROFILE_RELEASE_INCREMENTAL" = true
      bash scripts/appimage.sh frontend
      cat dist/index.html src-tauri/backend.rs > src-tauri/target/release/notolith
    elif [[ "$2" == bundle ]]; then
      cp src-tauri/target/release/notolith src-tauri/target/release/bundle/appimage/Notolith_0.1.0_amd64.AppImage
      echo "AppImage packaged"
    fi ;;
esac
`,
    { mode: 0o755 },
  )
  return pnpm
}

linuxTest('copies only the requested version and makes it executable', ({ onTestFinished }) => {
  const { project, build, destination, manifest, run } = appImageProject()
  onTestFinished(() => rmSync(project, { recursive: true, force: true }))
  for (const [version, expected] of [
    ['1.0.0', '1.0.0'],
    ['0.1.1', '0.1.1'],
    ['0.2.0-rc.1', '0.2.0-rc.1'],
  ]) {
    writeFileSync(manifest, `[package]\nversion = "${version}"\n`)
    const filename = `Notolith-${expected}-x64.AppImage`
    expect(run('name')).toBe(filename)
    expect(() => run('copy')).toThrow('Build ' + filename + ' first')
    writeFileSync(join(build, filename), version)
    run('copy')
    expect(readFileSync(join(destination, filename), 'utf8')).toBe(version)
    expect(statSync(join(destination, filename)).mode & 0o100).toBeTruthy()
  }
  expect(readFileSync(join(destination, 'Notolith-1.0.0-x64.AppImage'), 'utf8')).toBe('1.0.0')
})

linuxTest(
  'install copies a fresh build and preserves it if the next build fails',
  ({ onTestFinished }) => {
    const { project, build, destination, run } = appImageProject()
    onTestFinished(() => rmSync(project, { recursive: true, force: true }))
    const pnpm = mockBuild(project)
    const filename = 'Notolith-0.1.0-x64.AppImage'
    writeFileSync(join(build, filename), 'stale')
    run('install')
    expect(readFileSync(join(destination, filename), 'utf8').trim()).toBe('fresh')

    writeFileSync(join(build, filename), 'stale')
    writeFileSync(pnpm, '#!/bin/bash\nexit 1\n')
    expect(() => run('install')).toThrow()
    expect(readFileSync(join(destination, filename), 'utf8').trim()).toBe('fresh')
  },
)

linuxTest('only repeats the affected build steps and repairs damaged outputs', ({ onTestFinished }) => {
  const { project, build, destination, run } = appImageProject()
  onTestFinished(() => rmSync(project, { recursive: true, force: true }))
  mockBuild(project)
  const filename = run('name')
  const installed = () => readFileSync(join(destination, filename), 'utf8')
  run('install')
  const repeat = run('install')
  expect(repeat).not.toMatch(/Frontend built|AppImage packaged/)
  expect(repeat).toContain('Already installed')

  writeFileSync(join(project, 'src-tauri/backend.rs'), ' backend')
  expect(run('install')).not.toContain('Frontend built')
  expect(installed()).toBe('fresh backend')
  writeFileSync(join(project, 'src/page.ts'), 'updated')
  expect(run('install')).toContain('Frontend built')
  expect(installed()).toBe('updated backend')

  writeFileSync(join(project, 'src-tauri/icons/icon.png'), 'new icon')
  expect(run('build')).toContain('AppImage packaged')
  writeFileSync(join(project, 'dist/index.html'), 'damaged')
  expect(run('build')).toContain('Frontend built')
  writeFileSync(join(build, filename), 'damaged')
  expect(run('install')).toContain('AppImage packaged')
  expect(installed()).toBe('updated backend')
})

linuxTest('matches exact library paths and delegates other package queries', ({ onTestFinished }) => {
  const directory = mkdtempSync(join(tmpdir(), 'Notolith owners '))
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }))
  const owners = join(directory, 'owners')
  writeFileSync(owners, 'first:amd64: /usr/lib/test.so.1\nsecond: /usr/lib/test.so.10\n')
  const query = (...args: string[]) =>
    execFileSync('scripts/appimage-tools/dpkg-query', args, {
      env: { ...process.env, NOTOLITH_LIBRARY_OWNERS: owners, NOTOLITH_DPKG_QUERY: '/bin/echo' },
      encoding: 'utf8',
    }).trim()
  expect(query('-S', '/usr/lib/test.so.1')).toBe('first:amd64: /usr/lib/test.so.1')
  expect(() => query('-S', '/usr/lib/missing.so')).toThrow()
  expect(query('-S', '*.so*')).toBe('-S *.so*')
})

linuxTest(
  'release packaging uses the isolated Ubuntu build and stops on a container failure',
  ({ onTestFinished }) => {
    const { project, build, run } = appImageProject()
    onTestFinished(() => rmSync(project, { recursive: true, force: true }))
    mockBuild(project)
    const filename = run('name')
    const path = join(build, filename)
    const podman = join(project, '.build-tools/bin/podman')
    writeFileSync(
      podman,
      `#!/bin/bash
set -eu
[[ "$*" == *localhost/notolith-appimage:24.04* ]]
case "$1" in
  build) [[ "$*" == *scripts/appimage-tools ]] ;;
  run)
    [[ "$*" == *:/build/src-tauri:ro* && "$*" == *:/build/src-tauri/target* ]]
    root=("$HOME"/.cache/notolith-builds/*/ubuntu-24.04)
    folder="$root/target/release/bundle/appimage"
    mkdir -p "$folder"
    echo isolated > "$folder/${filename}" ;;
  *) exit 1 ;;
esac`,
      { mode: 0o755 },
    )
    writeFileSync(path, 'host')
    run('release')
    expect(readFileSync(path, 'utf8').trim()).toBe('isolated')
    expect(statSync(path).mode & 0o100).toBeTruthy()
    writeFileSync(podman, '#!/bin/bash\nexit 1\n')
    expect(() => run('release')).toThrow()
  },
)
