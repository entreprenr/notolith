import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it.skipIf(process.platform !== 'linux')(
  'copies only the requested version and makes it executable',
  () => {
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

    try {
      mkdirSync(join(project, 'scripts'))
      mkdirSync(build, { recursive: true })
      writeFileSync(script, readFileSync('scripts/appimage.sh'))
      for (const [version, expected] of [
        ['0.1.0', '0.1'],
        ['0.1.1', '0.1.1'],
        ['0.2.0-rc.1', '0.2.0-rc.1'],
      ]) {
        writeFileSync(join(project, 'src-tauri/Cargo.toml'), `[package]\nversion = "${version}"\n`)
        const filename = `Notolith-${expected}.AppImage`
        expect(run('name')).toBe(filename)
        expect(() => run('copy')).toThrow('Build ' + filename + ' first')
        writeFileSync(join(build, filename), version)
        run('copy')
        expect(readFileSync(join(destination, filename), 'utf8')).toBe(version)
        expect(statSync(join(destination, filename)).mode & 0o100).toBeTruthy()
      }
      expect(readFileSync(join(destination, 'Notolith-0.1.AppImage'), 'utf8')).toBe('0.1.0')
    } finally {
      rmSync(project, { recursive: true, force: true })
    }
  },
)
