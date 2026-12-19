import { execFileSync } from 'node:child_process'
import { chmodSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { archiveDirectory, stageArchive } from './stage-archive.mjs'

const version = '2.22.0'
const digests = {
  linux_amd64: '7a00bcb6e93889183791327e43d07fa81f8590ab738adfa15b2ee825d2289c1c',
  linux_arm64: 'ab6065318c9ac7f85aa33521952191637dc595cca9bad250a5067478623eeb0c',
  macos_amd64: '530c93aedac6cf7dbfe2c33b006b1f961da351cc704d840aaa392946a934a33f',
  macos_arm64: 'd0598da4803043b6e12e3fbfb39cf6eef3fab8c68d8c4ada68f86d61d59cc9a6',
  windows_amd64: '4d729b79dc409859f4e72a3dfbdf8bd0a78a176e8ef5d764ce91979f6d2b5084',
  windows_arm64: '7fe84c1a4ff1548e0f66bcdafb04bc862fda50ff2cdd78a65bae31dce83a3435',
}
const platform = process.env.CARGO_CFG_TARGET_OS
const architecture = { x86_64: 'amd64', aarch64: 'arm64' }[process.env.CARGO_CFG_TARGET_ARCH]
const target = platform + '_' + architecture
const digest = digests[target]
if (!digest) throw Error('Unsupported Anthropic CLI target ' + target)

const extension = platform === 'linux' ? 'tar.gz' : 'zip'
const file = `ant_${version}_${target}.${extension}`
const archive = join(archiveDirectory, 'ant.' + extension)
const url = `https://github.com/anthropics/anthropic-cli/releases/download/v${version}/${file}`
await stageArchive(archive, url, digest)

const binary = platform === 'windows' ? 'ant.exe' : 'ant'
const directory = mkdtempSync('target/sidecars/ant-')
try {
  if (process.platform === 'linux' && extension === 'zip')
    execFileSync('unzip', [archive, binary, '-d', directory])
  else execFileSync('tar', ['-xf', archive, '-C', directory, binary])
  const path = join(directory, binary)
  chmodSync(path, 0o755)
  const suffix = platform === 'linux' ? '' : '-' + process.env.TARGET
  renameSync(path, 'target/sidecars/' + binary.replace('ant', 'ant' + suffix))
} finally {
  rmSync(directory, { recursive: true, force: true })
}
console.log('cargo:rerun-if-changed=' + archive)
