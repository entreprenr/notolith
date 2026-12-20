import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import clients from '../src-tauri/clients.json' with { type: 'json' }

async function download(url, digest, filename) {
  const temporary = filename + '.partial'
  console.log('Verifying', url)
  const response = await fetch(url, { signal: AbortSignal.timeout(900_000) })
  if (!response.ok) throw Error('HTTP ' + response.status)
  const hash = createHash(digest.length === 128 ? 'sha512' : 'sha256')
  try {
    await pipeline(
      response.body,
      async function* (chunks) {
        for await (const chunk of chunks) {
          hash.update(chunk)
          yield chunk
        }
      },
      createWriteStream(temporary),
    )
    if (hash.digest('hex') !== digest) throw Error('Unexpected checksum for ' + url)
    await rename(temporary, filename)
  } finally {
    await rm(temporary, { force: true })
  }
}

const directory = process.argv[2]
if (!directory) throw Error('Specify the client asset output directory')
await mkdir(directory, { recursive: true })
const platform = { win32: 'windows', linux: 'linux', darwin: 'macos' }[process.platform]
const architecture = { x64: 'x86_64', arm64: 'aarch64' }[process.arch]
const targets = process.argv.length > 3 ? process.argv.slice(3) : Object.keys(clients)
for (const target of targets) {
  const packages = clients[target === 'native' ? platform + '-' + architecture : target]
  if (!packages) throw Error('Unsupported target ' + target)
  for (const { url, digest } of Object.values(packages)) {
    const filename = join(directory, basename(url))
    try {
      await download(url, digest, filename)
    } catch (error) {
      console.warn(error.message, 'Trying the most recent Notolith release.')
      await download(
        'https://github.com/entreprenr/notolith/releases/latest/download/' + basename(url),
        digest,
        filename,
      )
    }
  }
}
