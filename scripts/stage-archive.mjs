import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const archiveDirectory = process.env.NOTOLITH_ARCHIVE_DIR ?? 'target/sidecars'

export async function stageArchive(path, url, digest) {
  const matches = (bytes) => createHash('sha256').update(bytes).digest('hex') === digest
  if (existsSync(path) && matches(readFileSync(path))) return
  const response = await fetch(url)
  if (!response.ok) throw Error(`Could not download ${url} (HTTP ${response.status})`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!matches(bytes)) throw Error('Unexpected checksum for ' + url)
  mkdirSync(dirname(path), { recursive: true })
  const temporary = path + '.' + process.pid
  writeFileSync(temporary, bytes)
  renameSync(temporary, path)
}
