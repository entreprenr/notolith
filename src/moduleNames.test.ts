import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it('keeps extensionless imports unambiguous on case-insensitive filesystems', () => {
  const modules = new Map<string, string[]>()
  const extension = /\.(?:[cm]?[jt]s|[jt]sx|json)$/i
  for (const entry of readdirSync('src', { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !extension.test(entry.name)) continue
    const path = join(entry.parentPath, entry.name)
    const key = path.replace(extension, '').normalize().toLowerCase()
    const matches = modules.get(key) ?? []
    matches.push(path)
    modules.set(key, matches)
  }

  const collisions = [...modules.values()].filter((paths) => paths.length > 1)
  expect(collisions).toEqual([])
})
