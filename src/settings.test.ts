import { invoke } from '@tauri-apps/api/core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { draftsFile, JsonFile, loadSettings, settings } from './settingsStorage'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => false }))

beforeEach(() => {
  vi.stubGlobal('window', globalThis)
  vi.mocked(invoke).mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps saved palettes and falls back to green for older or invalid library preferences', async () => {
  const preferences = {
    '/Old': { mode: 'dark' },
    '/Unknown': { palette: 'pink' },
    '/Invalid': { palette: null },
    '/Other': { theme: 'medieval', palette: 'purple' },
  }
  vi.mocked(invoke)
    .mockResolvedValueOnce({ value: { ...settings.value, preferences }, revision: '1' })
    .mockResolvedValueOnce({ value: {}, revision: '1' })
  await loadSettings()
  expect(settings.value.preferences).toMatchObject({
    '/Old': { mode: 'dark', palette: 'green' },
    '/Unknown': { palette: 'green' },
    '/Invalid': { palette: 'green' },
    '/Other': { theme: 'medieval', palette: 'purple' },
  })
})

it('fills missing PDF options while keeping saved choices', async () => {
  const value = { ...settings.value, general: { pdf: { title: false, tableOfContents: true } } }
  vi.mocked(invoke)
    .mockResolvedValueOnce({ value, revision: '1' })
    .mockResolvedValueOnce({ value: {}, revision: '1' })
  await loadSettings()
  expect(settings.value.general.pdfDirectory).toBe('')
  expect(settings.value.general.pdf).toEqual({
    title: false,
    folderAndTags: true,
    tableOfContents: true,
    properties: false,
    pageNumbers: true,
  })
})

it('rejects a malformed PDF directory without overwriting settings', async () => {
  const value = { ...settings.value, general: { pdfDirectory: 123 } }
  vi.mocked(invoke).mockResolvedValueOnce({ value, revision: '1' })
  await expect(loadSettings()).rejects.toThrow('Invalid settings.json')
  expect(invoke).toHaveBeenCalledTimes(1)
})

it.each([null, [], { pageNumbers: 'false' }])(
  'rejects invalid PDF options %j without overwriting settings',
  async (pdf) => {
    const value = { ...settings.value, general: { pdf } }
    vi.mocked(invoke).mockResolvedValueOnce({ value, revision: '1' })
    await expect(loadSettings()).rejects.toThrow('Invalid PDF options')
    expect(invoke).toHaveBeenCalledTimes(1)
  },
)

it('rejects invalid zoom levels without overwriting the settings file', async () => {
  const value = structuredClone(settings.value)
  value.general.zoom = 0
  vi.mocked(invoke).mockResolvedValueOnce({ value, revision: '1' })
  await expect(loadSettings()).rejects.toThrow('Invalid settings.json')
  expect(invoke).toHaveBeenCalledTimes(1)
})

it.each([
  [{}, 260],
  [{ sidebarWidth: 202 }, 202],
  [{ sidebarWidth: 360 }, 360],
  [{ sidebarWidth: 600 }, 600],
])('loads the sidebar width from %j, using the default for older settings', async (general, width) => {
  const value = { ...settings.value, general }
  vi.mocked(invoke)
    .mockResolvedValueOnce({ value, revision: '1' })
    .mockResolvedValueOnce({ value: {}, revision: '1' })
  await loadSettings()
  expect(settings.value.general.sidebarWidth).toBe(width)
})

it.each([201, 601, 260.5, '260', null])(
  'rejects invalid sidebar width %j without overwriting settings',
  async (sidebarWidth) => {
    const value = { ...settings.value, general: { sidebarWidth } }
    vi.mocked(invoke).mockResolvedValueOnce({ value, revision: '1' })
    await expect(loadSettings()).rejects.toThrow('Invalid settings.json')
    expect(invoke).toHaveBeenCalledTimes(1)
  },
)

it.each([{ enabled: 'false' }, { oauth: 'true' }, { reconnect: 1 }])(
  'rejects malformed MCP permissions %j without overwriting settings',
  async (invalid) => {
    const server = { name: 'Test', url: 'https://example.org/', enabled: true, ...invalid }
    const value = { ...settings.value, preferences: { '/Notes': { servers: [server] } } }
    vi.mocked(invoke).mockResolvedValueOnce({ value, revision: '1' })
    await expect(loadSettings()).rejects.toThrow('Invalid preference: servers')
    expect(invoke).toHaveBeenCalledTimes(1)
  },
)

it('serializes rapid changes and drains the last write before closing', async () => {
  const file = new JsonFile('settings', { language: 'en' })
  let finish: (revision: string) => void
  const firstWrite = new Promise<string>((resolve) => {
    finish = resolve
  })
  vi.mocked(invoke).mockReturnValueOnce(firstWrite).mockResolvedValueOnce('second')
  file.changed(vi.fn())
  const writing = file.flush()
  file.value = { language: 'de' }
  file.changed(vi.fn())
  const closing = file.flush()
  expect(invoke).toHaveBeenCalledTimes(1)
  finish!('first')
  await closing
  await writing
  expect(invoke).toHaveBeenCalledTimes(2)
  expect(invoke).toHaveBeenLastCalledWith('save_document', {
    document: 'settings',
    value: { language: 'de' },
    expected: 'first',
  })
})

it('retains unsaved drafts after a write failure for the next flush', async () => {
  const file = new JsonFile('drafts', { '/Notes': { 'A.md': { text: 'edited', base: 'old' } } })
  vi.mocked(invoke).mockRejectedValueOnce(Error('Disk full')).mockResolvedValueOnce('saved')
  file.changed(vi.fn())
  await expect(file.flush()).rejects.toThrow('Disk full')
  await file.flush()
  expect(invoke).toHaveBeenCalledTimes(2)
  expect(invoke).toHaveBeenLastCalledWith('save_document', {
    document: 'drafts',
    value: file.value,
    expected: null,
  })
})

it('debounces recovery writes and saves the latest text during continuous typing', async () => {
  vi.useFakeTimers()
  vi.mocked(invoke).mockResolvedValue('saved')
  const file = new JsonFile('drafts', { text: '' })
  const type = (text: string) => {
    file.value = { text }
    file.changed(vi.fn())
  }
  type('first')
  await vi.advanceTimersByTimeAsync(80)
  type('second')
  await vi.advanceTimersByTimeAsync(119)
  expect(invoke).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(invoke).toHaveBeenCalledExactlyOnceWith('save_document', {
    document: 'drafts',
    value: { text: 'second' },
    expected: null,
  })
  for (let index = 0; index < 5; index++) {
    type(String(index))
    await vi.advanceTimersByTimeAsync(100)
  }
  expect(invoke).toHaveBeenCalledTimes(2)
  expect(invoke).toHaveBeenLastCalledWith('save_document', {
    document: 'drafts',
    value: { text: '4' },
    expected: 'saved',
  })
  type('closing')
  await file.flush()
  await vi.advanceTimersByTimeAsync(1000)
  expect(invoke).toHaveBeenCalledTimes(3)
  expect(invoke).toHaveBeenLastCalledWith('save_document', {
    document: 'drafts',
    value: { text: 'closing' },
    expected: 'saved',
  })
})

it('serializes library moves against the last saved order and drains them before closing', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const { patch, reorderLibraries, state, flush } = await import('./store')
  const roots = ['/Notes', '/Archive', '/Other']
  const first = ['/Archive', '/Notes', '/Other']
  const second = ['/Other', '/Archive', '/Notes']
  patch({ roots, root: '/Notes', active: 'A.md' })
  let finish: () => void
  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })
  vi.mocked(invoke).mockReturnValueOnce(pending).mockResolvedValueOnce(undefined)
  const moving = reorderLibraries(first)
  const movingAgain = reorderLibraries(second)
  const closing = flush()
  await Promise.resolve()
  expect(invoke).toHaveBeenCalledExactlyOnceWith('reorder_libraries', { roots, order: first })
  expect(state().roots).toEqual(roots)
  finish!()
  await closing
  expect(invoke).toHaveBeenLastCalledWith('reorder_libraries', { roots: first, order: second })
  expect(state()).toMatchObject({ roots: second, root: '/Notes', active: 'A.md' })
  await Promise.all([moving, movingAgain])
})

it('keeps rapid bookmark moves and the home pin through a failed settings save', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const { patch, moveBookmark, state, flush } = await import('./store')
  const root = '/Notes'
  const bookmarks = ['One/A.md', 'Two/A.md', 'Z.md']
  const prefs = { ...state().prefs, bookmarks, home: 'Z.md' }
  patch({ root, prefs, section: 'bookmarks', active: 'Two/A.md' })
  moveBookmark('One/A.md', 'Z.md')
  moveBookmark('Z.md', 'Two/A.md')
  moveBookmark('Missing.md', 'Z.md')
  moveBookmark('Z.md', 'Missing.md')
  const order = ['Z.md', 'Two/A.md', 'One/A.md']
  expect(state().prefs.bookmarks).toEqual(order)
  expect(state().active).toBe('Two/A.md')
  vi.mocked(invoke).mockRejectedValueOnce(Error('Disk full')).mockResolvedValueOnce('saved')
  await expect(flush()).rejects.toThrow('Disk full')
  await flush()
  expect(invoke).toHaveBeenCalledTimes(2)
  expect(settings.value.preferences[root]).toMatchObject({ bookmarks: order, home: 'Z.md' })
})

async function openAutosaveLibrary() {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('document', { activeElement: null })
  const desk = await import('./store')
  const disk: Record<string, string | undefined> = { '/Notes': 'Original', '/Other': 'Unrelated' }
  const write = vi.fn(async (root: string, before: string, after: string) => {
    if (disk[root] !== before) throw Error('File changed on disk')
    disk[root] = after
  })
  vi.mocked(invoke).mockImplementation(async (command, parameters) => {
    const { root, change } = parameters as { root: string; change: { before: string; after: string } }
    if (command === 'save_document') return 'saved'
    if (command === 'change') return write(root, change.before, change.after)
    if (command !== 'scan') throw Error(command)
    const text = disk[root]
    return {
      notes: text === undefined ? {} : { 'A.md': { text } },
      folders: {},
      attachments: {},
      errors: text === undefined ? ['A.md: Access is denied'] : [],
    }
  })
  await desk.switchLibrary('/Notes')
  return { desk, disk, write }
}

it('retries the latest draft on schedule through a failed scan and typing during a write', async () => {
  const { desk, disk, write } = await openAutosaveLibrary()
  write.mockRejectedValueOnce(Error('Access is denied'))
  desk.edit('A.md', 'First')
  await vi.advanceTimersByTimeAsync(450)
  disk['/Notes'] = undefined
  desk.scheduleScan()
  await vi.advanceTimersByTimeAsync(400)
  expect(desk.state().notice).not.toContain('Access is denied')
  expect(desk.state().paused).toEqual({})
  desk.edit('A.md', 'Second')
  await vi.advanceTimersByTimeAsync(4599)
  expect(write).toHaveBeenCalledTimes(1)
  expect(draftsFile.value['/Notes']['A.md']).toEqual({ base: 'Original', text: 'Second' })
  disk['/Notes'] = 'Original'
  write.mockImplementationOnce(async (root, _before, after) => {
    desk.edit('A.md', 'Third')
    disk[root] = after
  })
  await vi.advanceTimersByTimeAsync(1)
  expect(write).toHaveBeenLastCalledWith('/Notes', 'Original', 'Second')
  expect(desk.state().drafts['A.md']).toEqual({ base: 'Second', text: 'Third' })
  await vi.advanceTimersByTimeAsync(10000)
  expect(write).toHaveBeenCalledTimes(3)
  expect(disk['/Notes']).toBe('Third')
  expect(draftsFile.value['/Notes']).toBeUndefined()
  expect(desk.state().dialogs).toEqual([])
})

it('keeps a draft paused after restoring its original, even across libraries', async () => {
  const { desk, write, disk } = await openAutosaveLibrary()
  await desk.switchLibrary('/Other')
  draftsFile.value['/Notes'] = { 'A.md': { base: 'Original', text: 'Draft', review: true } }
  await desk.switchLibrary('/Notes')
  expect(desk.state().paused['A.md']).toBe('conflict')
  desk.edit('A.md', 'Revised draft')
  await desk.switchLibrary('/Other')
  await desk.switchLibrary('/Notes')
  expect(desk.state().paused['A.md']).toBe('conflict')
  expect(desk.current()?.text).toBe('Revised draft')
  expect(disk['/Notes']).toBe('Original')
  expect(write).not.toHaveBeenCalled()
  disk['/Notes'] = 'Revised draft'
  desk.scheduleScan()
  await vi.advanceTimersByTimeAsync(400)
  expect(desk.state().drafts).toEqual({})
})

it('cancels retries on a library switch and checks the original when the draft returns', async () => {
  const { desk, disk, write } = await openAutosaveLibrary()
  write.mockRejectedValueOnce(Error('Locked')).mockRejectedValueOnce(Error('Locked'))
  desk.edit('A.md', 'Local')
  await vi.advanceTimersByTimeAsync(450)
  await desk.switchLibrary('/Other')
  desk.edit('A.md', 'Other edit')
  await vi.advanceTimersByTimeAsync(6000)
  expect(write).toHaveBeenCalledTimes(3)
  expect(disk['/Other']).toBe('Other edit')
  expect(draftsFile.value['/Notes']['A.md'].text).toBe('Local')
  disk['/Notes'] = 'External'
  await desk.switchLibrary('/Notes')
  expect(desk.state().paused['A.md']).toBe('conflict')
  expect(desk.current()?.text).toBe('Local')
  expect(disk['/Notes']).toBe('External')
})

it('migrates bookmark order, home and shortcuts while preferring current settings', async () => {
  const value = {
    ...settings.value,
    general: { bindings: { mark: 'Alt+J', marks: 'Alt+4', bookmarks: 'Alt+9' } },
    preferences: {
      '/Notes': { marks: ['Z.md', 'A.md'], home: 'A.md' },
      '/Other': { marks: ['Private.md'], bookmarks: [] },
    },
  }
  vi.mocked(invoke)
    .mockResolvedValueOnce({ value, revision: '1' })
    .mockResolvedValueOnce({ value: {}, revision: '1' })
  await loadSettings()
  expect(settings.value.general.bindings).toEqual({ bookmark: 'Alt+J', bookmarks: 'Alt+9' })
  expect(settings.value.preferences['/Notes']).toMatchObject({
    bookmarks: ['Z.md', 'A.md'],
    home: 'A.md',
  })
  expect(settings.value.preferences['/Notes']).not.toHaveProperty('marks')
  expect(settings.value.preferences['/Other'].bookmarks).toEqual([])
})

it.each([
  [{ sidebar: 'Ctrl+Tab' }, {}],
  [{ sidebar: 'Alt+J' }, { sidebar: 'Alt+J' }],
  [
    { sidebar: 'Ctrl+Tab', cycleNotes: 'Alt+J' },
    { sidebar: 'Ctrl+Tab', cycleNotes: 'Alt+J' },
  ],
])('retires only the old sidebar default in %j', async (bindings, expected) => {
  const value = { ...settings.value, general: { bindings } }
  vi.mocked(invoke)
    .mockResolvedValueOnce({ value, revision: '1' })
    .mockResolvedValueOnce({ value: {}, revision: '1' })
  await loadSettings()
  expect(settings.value.general.bindings).toEqual(expected)
})

it('loads Codex-only settings without enabling new accounts or overriding a library', async () => {
  const value = {
    general: { model: 'main', effort: 'high' },
    preferences: { '/Archive': { ai: true }, '/Other': { ai: false, provider: 'Codex' } },
    codex: true,
    lastLibrary: '/Archive',
    release: null,
  }
  vi.mocked(invoke)
    .mockResolvedValueOnce({ value, revision: '1' })
    .mockResolvedValueOnce({ value: {}, revision: '1' })
  await loadSettings()
  expect(settings.value).toMatchObject({
    codex: true,
    mistral: false,
    claude: false,
    ollama: false,
    general: {
      provider: 'Codex',
      model: 'main',
      effort: 'high',
      mistralModel: '',
      claudeModel: '',
      ollamaModel: '',
      ollamaUrl: 'http://127.0.0.1:11434',
    },
    preferences: { '/Archive': { ai: true, provider: '' }, '/Other': { ai: false, provider: 'Codex' } },
  })
})

it.each([
  { mistral: 'true' },
  { claude: 'true' },
  { ollama: 'true' },
  { general: { ollamaUrl: 11434 } },
  { general: { ollamaModel: false } },
  { general: { claudeModel: 1 } },
  { general: { mistralModel: false } },
  { general: { provider: 'unknown' } },
  { preferences: { '/Notes': { provider: 'unknown' } } },
])(
  'rejects invalid assistant settings %j without switching providers or overwriting settings',
  async (invalid) => {
    const value = { ...settings.value, ...invalid }
    vi.mocked(invoke).mockResolvedValueOnce({ value, revision: '1' })
    await expect(loadSettings()).rejects.toThrow(/Invalid/)
    expect(invoke).toHaveBeenCalledTimes(1)
  },
)
