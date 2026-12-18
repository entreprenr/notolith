import { invoke } from '@tauri-apps/api/core'
import { defaults, type Preferences } from './model'

export type General = {
  language: string
  automatic: boolean
  bindings: Record<string, string>
  provider: string
}
export type Latest = { version: string; time: number; tag: string }
export type Drafts = Record<string, { base: string; text: string }>
type Settings = {
  general: General
  lastLibrary: string
  preferences: Record<string, Preferences>
  codex: boolean
  release: Latest | null
}

function defaultSettings(): Settings {
  return {
    general: { language: 'system', automatic: true, bindings: {}, provider: 'Codex' },
    lastLibrary: '',
    preferences: {},
    codex: false,
    release: null,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function matchesDefault(field: unknown, fallback: unknown) {
  if (Array.isArray(fallback)) return Array.isArray(field)
  if (isRecord(fallback)) return isRecord(field)
  return typeof field === typeof fallback
}

function validateSettings(value: Settings) {
  if (!isRecord(value) || !isRecord(value.general) || !isRecord(value.preferences))
    throw Error('Invalid settings.json')
  value.general = { ...defaultSettings().general, ...value.general }
  const { language, automatic, bindings, provider } = value.general
  if (
    typeof language !== 'string' ||
    typeof automatic !== 'boolean' ||
    !isRecord(bindings) ||
    Object.values(bindings).some((binding) => typeof binding !== 'string') ||
    typeof provider !== 'string' ||
    typeof value.lastLibrary !== 'string' ||
    typeof value.codex !== 'boolean'
  )
    throw Error('Invalid settings.json')
  const { release } = value
  if (
    release !== null &&
    (!isRecord(release) ||
      typeof release.version !== 'string' ||
      typeof release.tag !== 'string' ||
      typeof release.time !== 'number')
  )
    throw Error('Invalid release in settings.json')
  const fallback = defaults()
  for (const [root, preferences] of Object.entries(value.preferences)) {
    if (!isRecord(preferences)) throw Error('Invalid preferences: ' + root)
    const merged = { ...defaults(), ...preferences }
    for (const key of Object.keys(fallback) as (keyof Preferences)[]) {
      if (!matchesDefault(merged[key], fallback[key])) throw Error('Invalid preference: ' + key)
    }
    value.preferences[root] = merged
  }
}

function validateDrafts(value: Record<string, Drafts>) {
  if (!isRecord(value)) throw Error('Invalid drafts.json')
  for (const drafts of Object.values(value)) {
    if (!isRecord(drafts)) throw Error('Invalid drafts.json')
    for (const draft of Object.values(drafts)) {
      if (!isRecord(draft) || typeof draft.base !== 'string' || typeof draft.text !== 'string')
        throw Error('Invalid draft in drafts.json')
    }
  }
}

function legacyValue(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '')
  } catch {
    throw Error('Invalid localStorage entry: ' + key)
  }
}

function legacySettings(keys: string[]): Settings {
  const settings = defaultSettings()
  for (const key of keys) {
    if (key === 'general') settings.general = legacyValue(key)
    if (key === 'last') settings.lastLibrary = localStorage.getItem(key) ?? ''
    if (key === 'codex') settings.codex = localStorage.getItem(key) === '1'
    if (key === 'release') settings.release = legacyValue(key)
    if (key.startsWith('preferences:'))
      settings.preferences[key.slice('preferences:'.length)] = legacyValue(key)
  }
  return settings
}

type Stored<T> = { value: T; revision: string }

export class JsonFile<T> {
  private revision: string | null = null
  private pending?: Promise<void>
  private dirty = false
  private timer?: number

  constructor(
    readonly document: 'settings' | 'drafts',
    public value: T,
  ) {}

  async load(
    validate: (value: T) => void,
    migrate: (keys: string[]) => T,
    matches: (key: string) => boolean,
  ) {
    const stored = await invoke<Stored<T> | null>('load_document', { document: this.document })
    if (stored) {
      validate(stored.value)
      this.value = stored.value
      this.revision = stored.revision
      return
    }
    const keys = Object.keys(localStorage).filter(matches)
    const imported = migrate(keys)
    validate(imported)
    this.value = imported
    this.dirty = true
    await this.flush()
    for (const key of keys) localStorage.removeItem(key)
  }

  changed(report: (error: unknown) => void) {
    this.dirty = true
    if (this.timer !== undefined) return
    this.timer = window.setTimeout(
      () => void this.flush().catch(report),
      this.document === 'drafts' ? 0 : 100,
    )
  }

  private async save() {
    this.dirty = false
    try {
      this.revision = await invoke<string>('save_document', {
        document: this.document,
        value: this.value,
        expected: this.revision,
      })
    } catch (error) {
      this.dirty = true
      throw error
    } finally {
      this.pending = undefined
    }
  }

  async flush() {
    while (this.pending || this.dirty) {
      clearTimeout(this.timer)
      this.timer = undefined
      this.pending ??= this.save()
      await this.pending
    }
  }
}

export const settings = new JsonFile('settings', defaultSettings())
export const draftsFile = new JsonFile<Record<string, Drafts>>('drafts', {})

export async function loadSettings() {
  await settings.load(
    validateSettings,
    legacySettings,
    (key) => ['general', 'last', 'codex', 'release'].includes(key) || key.startsWith('preferences:'),
  )
  await draftsFile.load(
    validateDrafts,
    (keys) => Object.fromEntries(keys.map((key) => [key.slice('drafts:'.length), legacyValue(key)])),
    (key) => key.startsWith('drafts:'),
  )
}
