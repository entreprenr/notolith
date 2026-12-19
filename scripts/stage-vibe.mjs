import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

const version = '3.2.7'
const digests = {
  'darwin-aarch64': 'df10f37c32832ec110e5f847746255107977b87f4a32ce62255c7378f4683f7d',
  'darwin-x86_64': '8a7b094ef618561071f0d1b2b43204f98541fc904b6425bf46447eb2f82380d2',
  'linux-aarch64': '1d50577725e996fcc426f6a0c6a8b2d3e2701a394801ede52bf0a98905148cb9',
  'linux-x86_64': 'cfc5def63f9c29ac0835f213f1cc9bcfc6d280049d91845a3608043f680d8811',
  'windows-aarch64': '0be1744361078f81fdf764a35eda5ef21ac3e73dbb475ad9f21f3574602a4edd',
  'windows-x86_64': 'ea9021931c27c484e9a59d4697d4ff4ea589ed98358eaceefee6e161306f21ae',
}
const platform = process.env.CARGO_CFG_TARGET_OS
const target = (platform === 'macos' ? 'darwin' : platform) + '-' + process.env.CARGO_CFG_TARGET_ARCH
const expected = digests[target]
if (!expected) throw Error('Unsupported Vibe target ' + target)
const directory = 'target/sidecars'
const path = directory + '/vibe.zip'
const matches = (bytes) => createHash('sha256').update(bytes).digest('hex') === expected

if (!existsSync(path) || !matches(readFileSync(path))) {
  const file = `vibe-app-server-${target}-${version}.zip`
  const url = `https://github.com/mistralai/mistral-vibe/releases/download/v${version}/${file}`
  const response = await fetch(url)
  if (!response.ok) throw Error(`Could not download ${url} (HTTP ${response.status})`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!matches(bytes)) throw Error('Unexpected checksum for ' + file)
  mkdirSync(directory, { recursive: true })
  const temporary = path + '.' + process.pid
  writeFileSync(temporary, bytes)
  renameSync(temporary, path)
}
console.log('cargo:rustc-env=VIBE_SHA256=' + expected)
