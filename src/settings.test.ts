import { invoke } from '@tauri-apps/api/core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { JsonFile, loadSettings, settings } from './settingsStorage'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), isTauri: () => false }))

beforeEach(() => {
  vi.stubGlobal('window', globalThis)
  vi.mocked(invoke).mockReset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('rejects invalid zoom levels without overwriting the settings file', async () => {
  const value = structuredClone(settings.value)
  value.general.zoom = 0
  vi.mocked(invoke).mockResolvedValueOnce({ value, revision: '1' })
  await expect(loadSettings()).rejects.toThrow('Invalid settings.json')
  expect(invoke).toHaveBeenCalledTimes(1)
})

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
