import { invoke } from '@tauri-apps/api/core'
import { beforeEach, expect, it, vi } from 'vitest'
import { libraryTools } from './libraryTools'
import type { Snapshot } from './model'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
beforeEach(() => vi.mocked(invoke).mockReset())

const path = 'Deep/Folder/Plan.md'
const attachment = 'Attachments/Sub/Plan.md'
const snapshot: Snapshot = {
  revision: '1',
  notes: {},
  folders: { Empty: { notes: 0, folders: 0, others: 0, revision: '1' } },
  attachments: { [attachment]: { size: 12, modified: null, created: null } },
  errors: [],
}
const notes = [
  ...Array.from({ length: 60 }, (_, index) => ({ path: index + '.md', text: 'Other' })),
  { path, text: 'A'.repeat(15999) + '🌲 Project Cedar' },
]

it('pages through the entire library and reads past the first page of a long note', async () => {
  const { execute, sources } = libraryTools('/Books', notes, snapshot)
  const search = (query = '', offset = 0) =>
    execute({ callId: '1', tool: 'library_search', arguments: { query, offset } })
  const read = (offset = 0) =>
    execute({ callId: '2', tool: 'library_read', arguments: { path, offset } })

  expect(JSON.stringify(await search())).toContain('nextOffset')
  const remaining = JSON.stringify(await search('', 50))
  for (const file of [path, attachment, 'Empty/']) expect(remaining).toContain(file)
  expect(JSON.stringify(await search('cEdAr'))).toContain(path)
  expect(await read()).toMatchObject({
    contentItems: [{ text: JSON.stringify({ text: 'A'.repeat(15999), nextOffset: 15999 }) }],
  })
  expect(JSON.stringify(await read(15999))).toContain('🌲 Project Cedar')
  expect([...sources]).toEqual([path])
  expect(invoke).not.toHaveBeenCalled()
})

it('only requests attachments found in this library by their exact path', async () => {
  const { execute, sources } = libraryTools('/Books', notes, snapshot)
  const read = (path: string) => execute({ callId: '3', tool: 'library_read', arguments: { path } })
  for (const name of ['../Secrets.md', '/Other/A.md', 'Attachments/../A.md', '__proto__'])
    expect((await read(name)).success).toBe(false)
  expect(invoke).not.toHaveBeenCalled()
  vi.mocked(invoke).mockResolvedValueOnce(new TextEncoder().encode('Attached text').buffer)
  expect(JSON.stringify(await read(attachment))).toContain('Attached text')
  expect(invoke).toHaveBeenCalledWith('attachment', { root: '/Books', path: attachment })
  expect([...sources]).toEqual([attachment])
})

it('restricts both search and direct reads to the current note', async () => {
  const { execute } = libraryTools('/Books', notes, snapshot, '1.md')
  const result = await execute({ callId: '4', tool: 'library_search', arguments: {} })
  expect(result.contentItems).toEqual([
    { type: 'inputText', text: JSON.stringify({ matches: [{ path: '1.md' }] }) },
  ])
  for (const name of [path, attachment]) {
    const result = await execute({ callId: '5', tool: 'library_read', arguments: { path: name } })
    expect(result.success).toBe(false)
  }
  expect(invoke).not.toHaveBeenCalled()
})

it('gives local models without tools bounded, scoped excerpts and records their sources', async () => {
  const call = {
    callId: 'context',
    tool: 'note_excerpts',
    arguments: { path: '1.md', query: 'Where is Cedar?' },
  }
  const library = libraryTools('/Books', notes, snapshot)
  const context = JSON.stringify(await library.execute(call))
  expect(context).toContain('Project Cedar')
  expect(context.length).toBeLessThan(6500)
  expect([...library.sources]).toEqual(['1.md', path])
  const current = libraryTools('/Books', notes, snapshot, '1.md')
  expect(JSON.stringify(await current.execute(call))).not.toContain('Cedar')
  expect([...current.sources]).toEqual(['1.md'])
  expect(invoke).not.toHaveBeenCalled()
})
