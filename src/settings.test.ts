import { invoke } from '@tauri-apps/api/core'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { JsonFile, loadSettings, settings } from './settingsStorage'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

beforeEach(() => {
  vi.stubGlobal('window', globalThis)
  vi.mocked(invoke).mockReset()
})

afterEach(() => vi.unstubAllGlobals())

it('rejects invalid zoom levels without overwriting the settings file', async () => {
  const value = structuredClone(settings.value)
  value.general.zoom = 0
  vi.mocked(invoke).mockResolvedValueOnce({ value, revision: '1' })
  await expect(loadSettings()).rejects.toThrow('Invalid settings.json')
  expect(invoke).toHaveBeenCalledTimes(1)
})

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
