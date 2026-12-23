import { invoke } from '@tauri-apps/api/core'
import { defaults, palettes, providers, type Preferences, type Provider } from './model'

export const pageZoom = { minimum: 60, maximum: 200, step: 10, initial: 100 }
export const sidebarWidth = { minimum: 202, maximum: 600, initial: 260 }

const defaultPdfOptions = {
  title: true,
  folderAndTags: true,
  tableOfContents: false,
  properties: false,
  pageNumbers: true,
}
export type PdfOptions = typeof defaultPdfOptions

export type General = {
  pdf: PdfOptions
  pdfDirectory: string
  language: string
  automatic: boolean
  bindings: Record<string, string>
  model: string
  effort: string
  mistralModel: string
  claudeModel: string
  ollamaModel: string
  ollamaUrl: string
  provider: Provider
  zoom: number
  sidebarWidth: number
}
export type Latest = { version: string; time: number; tag: string }
export type Drafts = Record<string, { base: string; text: string; review?: boolean }>
type Settings = {
  general: General
  lastLibrary: string
  preferences: Record<string, Preferences>
  codex: boolean
  mistral: boolean
  claude: boolean
  ollama: boolean
  release: Latest | null
}

function defaultSettings(): Settings {
  return {
    general: {
      pdf: { ...defaultPdfOptions },
      pdfDirectory: '',
      language: 'system',
      automatic: true,
      bindings: {},
      model: '',
      effort: '',
      mistralModel: '',
      claudeModel: '',
      ollamaModel: '',
      ollamaUrl: 'http://127.0.0.1:11434',
      provider: 'Codex',
      zoom: pageZoom.initial,
      sidebarWidth: sidebarWidth.initial,
    },
    lastLibrary: '',
    preferences: {},
    codex: false,
    mistral: false,
    claude: false,
    ollama: false,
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

function renameSetting(settings: Record<string, unknown>, previous: string, current: string) {
  if (!(previous in settings)) return
  if (!(current in settings)) settings[current] = settings[previous]
  delete settings[previous]
}

function validateSettings(value: Settings) {
  if (!isRecord(value) || !isRecord(value.general) || !isRecord(value.preferences))
    throw Error('Invalid settings.json')
  value.general = { ...defaultSettings().general, ...value.general }
  if (value.mistral === undefined) value.mistral = false
  if (value.claude === undefined) value.claude = false
  if (value.ollama === undefined) value.ollama = false
  const { language, automatic, bindings, provider, zoom, pdf } = value.general
  if (!isRecord(pdf) || Object.values(pdf).some((option) => typeof option !== 'boolean'))
    throw Error('Invalid PDF options in settings.json')
  value.general.pdf = { ...defaultPdfOptions, ...pdf }
  if (
    typeof language !== 'string' ||
    typeof value.general.pdfDirectory !== 'string' ||
    typeof automatic !== 'boolean' ||
    !isRecord(bindings) ||
    Object.values(bindings).some((binding) => typeof binding !== 'string') ||
    typeof value.general.model !== 'string' ||
    typeof value.general.effort !== 'string' ||
    typeof value.general.mistralModel !== 'string' ||
    typeof value.general.claudeModel !== 'string' ||
    typeof value.general.ollamaModel !== 'string' ||
    typeof value.general.ollamaUrl !== 'string' ||
    !providers.includes(provider) ||
    !Number.isInteger(zoom) ||
    zoom < pageZoom.minimum ||
    zoom > pageZoom.maximum ||
    !Number.isInteger(value.general.sidebarWidth) ||
    value.general.sidebarWidth < sidebarWidth.minimum ||
    value.general.sidebarWidth > sidebarWidth.maximum ||
    typeof value.lastLibrary !== 'string' ||
    typeof value.codex !== 'boolean' ||
    typeof value.mistral !== 'boolean' ||
    typeof value.claude !== 'boolean' ||
    typeof value.ollama !== 'boolean'
  )
    throw Error('Invalid settings.json')
  renameSetting(bindings, 'mark', 'bookmark')
  renameSetting(bindings, 'marks', 'bookmarks')
  if (bindings.sidebar === 'Ctrl+Tab' && !('cycleNotes' in bindings)) delete bindings.sidebar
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
    renameSetting(preferences, 'marks', 'bookmarks')
    if ('savedTags' in preferences) delete preferences.savedTags
    const merged = { ...defaults(), ...preferences }
    if (!palettes.includes(merged.palette)) merged.palette = fallback.palette
    for (const key of Object.keys(fallback) as (keyof Preferences)[]) {
      if (!matchesDefault(merged[key], fallback[key])) throw Error('Invalid preference: ' + key)
    }
    if (merged.provider && !providers.includes(merged.provider))
      throw Error('Invalid preference: provider')
    for (const server of merged.servers) {
      if (
        !isRecord(server) ||
        typeof server.name !== 'string' ||
        typeof server.url !== 'string' ||
        typeof server.enabled !== 'boolean' ||
        ('oauth' in server && typeof server.oauth !== 'boolean') ||
        ('reconnect' in server && typeof server.reconnect !== 'boolean')
      )
        throw Error('Invalid preference: servers')
      if ('tools' in server) delete server.tools
    }
    value.preferences[root] = merged
  }
}

function validateDrafts(value: Record<string, Drafts>) {
  if (!isRecord(value)) throw Error('Invalid drafts.json')
  for (const drafts of Object.values(value)) {
    if (!isRecord(drafts)) throw Error('Invalid drafts.json')
    for (const draft of Object.values(drafts)) {
      if (
        !isRecord(draft) ||
        typeof draft.base !== 'string' ||
        typeof draft.text !== 'string' ||
        (draft.review !== undefined && typeof draft.review !== 'boolean')
      )
        throw Error('Invalid draft in drafts.json')
    }
  }
}

type Stored<T> = { value: T; revision: string }

export class JsonFile<T> {
  private revision: string | null = null
  private pending?: Promise<void>
  private dirty = false
  private timer?: number
  private deadline?: number

  constructor(
    readonly document: 'settings' | 'drafts',
    public value: T,
  ) {}

  async load(validate: (value: T) => void) {
    const stored = await invoke<Stored<T> | null>('load_document', { document: this.document })
    if (stored) {
      validate(stored.value)
      this.value = stored.value
      this.revision = stored.revision
      return
    }
    this.dirty = true
    await this.flush()
  }

  changed(report: (error: unknown) => void) {
    this.dirty = true
    const write = () => void this.flush().catch(report)
    if (this.document === 'drafts') {
      this.deadline ??= window.setTimeout(write, 500)
      clearTimeout(this.timer)
      this.timer = window.setTimeout(write, 120)
    } else this.timer ??= window.setTimeout(write, 100)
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
      clearTimeout(this.deadline)
      this.timer = this.deadline = undefined
      this.pending ??= this.save()
      await this.pending
    }
  }
}

export const settings = new JsonFile('settings', defaultSettings())
export const draftsFile = new JsonFile<Record<string, Drafts>>('drafts', {})

export async function loadSettings() {
  await settings.load(validateSettings)
  await draftsFile.load(validateDrafts)
}
