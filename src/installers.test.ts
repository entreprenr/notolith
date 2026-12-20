import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32 } from 'node:zlib'
import { expect, it } from 'vitest'

const actions = [
  ['Build Windows Installer', 'windows'],
  ['Build macOS Installer', 'macos'],
  ['Build all', 'all'],
]

it('keeps the per-user Windows upgrade identity and shared build actions', () => {
  const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'))
  const windows = JSON.parse(readFileSync('src-tauri/tauri.windows.conf.json', 'utf8'))
  expect(config.bundle.externalBin).toBeUndefined()
  expect(config.bundle.resources).toEqual(['licenses/codex/*', 'licenses/ant/*'])
  expect(config.identifier).toBe('com.entreprenr.notolith')
  expect(config.productName).toBe('Notolith')
  expect(windows.bundle.windows.nsis.installMode).toBe('currentUser')
  for (const [name, mode] of actions) {
    const action = readFileSync(`.run/${name}.run.xml`, 'utf8')
    expect(action).toContain(`name="${name}"`)
    expect(action).toContain('value="$PROJECT_DIR$/scripts/installers.sh"')
    expect(action).toContain(`name="SCRIPT_OPTIONS" value="${mode}"`)
  }
})

function installerProject() {
  const project = mkdtempSync(join(tmpdir(), 'Notolith packages '))
  const output = join(project, 'src-tauri/target/release/bundle')
  const tools = join(project, '.build-tools/bin')
  mkdirSync(tools, { recursive: true })
  for (const path of [
    'scripts/installers.sh',
    'scripts/macos',
    'src-tauri/tauri.conf.json',
    'src-tauri/icons/icon.icns',
    'src-tauri/licenses',
  ]) {
    cpSync(path, join(project, path), { recursive: true })
  }
  writeFileSync(join(project, 'src-tauri/Cargo.toml'), '[package]\nversion = "1.2.3"\n')
  writeFileSync(
    join(project, 'scripts/appimage.sh'),
    'test "$1" = build && touch src-tauri/target/release/bundle/linux.AppImage\n',
  )
  mkdirSync(output, { recursive: true })
  writeFileSync(join(tools, 'rcodesign'), '#!/bin/bash\ntest "$1" = sign\n', { mode: 0o755 })
  writeFileSync(
    join(tools, 'pnpm'),
    `#!/bin/bash
set -eu
if [[ $1 != tauri ]]; then exit 0; fi
target=$4
[[ "$*" != *sidecars* && "$*" == *--locked* ]]
release="src-tauri/target/$target/release"
if [[ $target == *windows* ]]; then
  [[ "$*" == *nsis* && "$*" != *--no-bundle* ]]
  mkdir -p "$release/bundle/nsis"
  echo "$target" > "$release/bundle/nsis/Notolith_1.2.3_x64-setup.exe"
else
  [[ "$*" == *--no-bundle* ]]
  mkdir -p "$release"
  echo "$target" > "$release/notolith"
fi
`,
    { mode: 0o755 },
  )
  writeFileSync(
    join(tools, 'dmg-packer'),
    `#!/usr/bin/env python3
import plistlib, struct, sys
from pathlib import Path
contents = Path(sys.argv[sys.argv.index("-app") + 1]) / "Contents"
info = plistlib.loads((contents / "Info.plist").read_bytes())
assert info["CFBundleIdentifier"] == "com.entreprenr.notolith"
assert info["CFBundleVersion"] == "1.2.3"
assert not (contents / "Resources/target").exists()
binary = contents / "MacOS" / info["CFBundleExecutable"]
assert list(binary.parent.iterdir()) == [binary] and binary.stat().st_mode & 0o111
data = binary.read_bytes()
footer = bytearray(512)
footer[:4] = b"koly"
struct.pack_into(">Q", footer, 32, len(data))
struct.pack_into(">II", footer, 80, 2, 32)
Path(sys.argv[sys.argv.index("-out") + 1]).write_bytes(data + footer)
`,
    { mode: 0o755 },
  )
  const run = (mode: string) =>
    execFileSync('bash', [join(project, 'scripts/installers.sh'), mode], {
      env: { ...process.env, SDKROOT: project },
      stdio: 'pipe',
    })
  return { project, output, tools, run }
}

const linuxTest = it.skipIf(process.platform !== 'linux')

linuxTest.each(actions)('%s builds only the selected packages', (_name, mode) => {
  const { project, output, run } = installerProject()
  try {
    run(mode)
    const files = readdirSync(output, { recursive: true, encoding: 'utf8' }).filter((name) =>
      /\.(AppImage|exe|dmg)$/.test(name),
    )
    const expected: string[] = []
    if (mode === 'all') expected.push('linux.AppImage')
    if (mode !== 'macos') expected.push('nsis/Notolith_1.2.3_x64-setup.exe')
    if (mode !== 'windows') {
      for (const [suffix, cpu] of [
        ['aarch64', 'aarch64'],
        ['x64', 'x86_64'],
      ]) {
        const path = `dmg/Notolith_1.2.3_${suffix}.dmg`
        expected.push(path)
        const image = readFileSync(join(output, path))
        const data = image.subarray(0, -512)
        expect(data.toString().trim()).toBe(cpu + '-apple-darwin')
        expect(image.readUInt32BE(data.length + 88)).toBe(crc32(data))
      }
    }
    expect(files.sort()).toEqual(expected.sort())
  } finally {
    rmSync(project, { recursive: true, force: true })
  }
})

linuxTest('an invalid disk image cannot replace a good build', ({ onTestFinished }) => {
  const { project, output, tools, run } = installerProject()
  onTestFinished(() => rmSync(project, { recursive: true, force: true }))
  const folder = join(output, 'dmg')
  mkdirSync(folder)
  const previous = join(folder, 'Notolith_1.2.3_aarch64.dmg')
  writeFileSync(previous, 'previous')
  writeFileSync(join(tools, 'dmg-packer'), '#!/bin/bash\necho damaged > "$6"\n')
  expect(() => run('macos')).toThrow()
  expect(readFileSync(previous, 'utf8')).toBe('previous')
})

it('pins a unique release fallback for every client and platform', () => {
  const clients = JSON.parse(readFileSync('src-tauri/clients.json', 'utf8'))
  const archives = new Set<string>()
  for (const platform of ['linux', 'windows', 'macos']) {
    for (const architecture of ['x86_64', 'aarch64']) {
      const packages = clients[platform + '-' + architecture]
      for (const provider of ['Codex', 'Mistral', 'Claude']) {
        const { url, digest } = packages[provider]
        const source = new URL(url)
        expect(source.protocol).toBe('https:')
        expect(source.hostname).toBe(provider === 'Codex' ? 'registry.npmjs.org' : 'github.com')
        expect(digest).toMatch(provider === 'Codex' ? /^[a-f0-9]{128}$/ : /^[a-f0-9]{64}$/)
        const filename = source.pathname.split('/').pop()!
        expect(filename).toMatch(/^[a-zA-Z0-9_.-]+$/)
        expect(archives.has(filename)).toBe(false)
        archives.add(filename)
      }
    }
  }
})
