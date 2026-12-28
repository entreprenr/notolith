import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { invoke, isTauri, Resource } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import {
  branches,
  childBranches,
  defaults,
  inDotFolder,
  join,
  key,
  name,
  parent,
  parseNote,
  recent,
  renameTags,
  reordered,
  title,
  validFilename,
  type PathRename,
  type Snapshot,
  type Preferences,
  type Provider,
  type Note,
  type Info,
} from './model'
import { referenceIndex, rewrite, type Link } from './links'
import { languageFor, quantity, translate } from './languages'
import type { TranslationRequest } from './translation'
import { draftsFile, loadSettings, settings, type Drafts, type General } from './settingsStorage'

export const native = isTauri()
export const mac = /Mac/.test(navigator.platform)
export const narrow = matchMedia('(max-width: 680px)')
export const preferences = (root: string): Preferences => settings.value.preferences[root] ?? defaults()
type Target = { path?: string; tag?: string; directory?: string; chip?: boolean; section?: string }
export type PdfRequest = { note: Note; controller: AbortController }
export type Dialog = Target & {
  kind: string
  wikilink?: { source: Note; link: Link; offset: number }
  tab?: string
  paths?: string[]
  revision?: string
  releaseKey?: string
  leaving?: 'close' | 'restart'
  page?: number
  origin?: HTMLElement
  pdf?: PdfRequest
  translation?: TranslationRequest
  restoreFocus?: () => void
  position?: { x: number; y: number }
  openedByPointer?: boolean
}
const empty: Snapshot = { revision: '', notes: {}, attachments: {}, folders: {}, errors: [] }
type State = {
  roots: string[]
  root: string
  snapshot: Snapshot
  notes: Note[]
  prefs: Preferences
  general: General
  drafts: Drafts
  paused: Record<string, string>
  dialogs: Dialog[]
  section: string
  pagingAll: boolean
  active: string
  property: string
  clip: string
  files: boolean
  closed: boolean
  full: boolean
  wide: boolean
  notice: string
  recovery: string
  version: string
  ready: boolean
  finishRecovery?: () => void
  assistantAction: string
  clientDownload?: { provider: Provider; megabytes: number }
  accounts: Record<Provider, string>
  accountIssues: Partial<Record<Provider, string>>
}
export const useDesk = create<State>(() => ({
  roots: [],
  root: '',
  snapshot: empty,
  notes: [],
  prefs: defaults(),
  drafts: {},
  paused: {},
  dialogs: [],
  section: 'all',
  pagingAll: false,
  active: '',
  property: '',
  clip: '',
  files: false,
  closed: narrow.matches,
  full: false,
  wide: false,
  notice: '',
  recovery: '',
  version: '',
  ready: false,
  assistantAction: '',
  accounts: { Codex: '', Mistral: '', Claude: '', Ollama: '' },
  accountIssues: {},
  general: settings.value.general,
}))
export const state = useDesk.getState
export const patch = useDesk.setState
export const activeProvider = (desk: State) => desk.prefs.provider || desk.general.provider
export function lang() {
  const { language } = state().general
  return languageFor(language === 'system' ? navigator.language : language)
}
export const t = (text: string) => translate(lang(), text)
export function errorText(error: unknown) {
  return t(error instanceof Error ? error.message : String(error))
}
export function countLabel(count: number, singular: string, plural: string) {
  return quantity(lang(), count, singular, plural)
}
export function date(value?: number | null) {
  return value == null
    ? t('Unavailable')
    : new Date(value).toLocaleString(lang(), { dateStyle: 'medium', timeStyle: 'short' })
}
export function noteDates(path: string) {
  const info = state().snapshot.notes[path]
  return [
    [t('Created'), date(info?.created)],
    [t('Modified'), date(info?.modified)],
  ] as const
}
export function general(update: Partial<General>) {
  const general = { ...state().general, ...update }
  settings.value.general = general
  settings.changed(notice)
  patch({ general })
}
export function preference(update: Partial<Preferences>, root = state().root) {
  if (!root) return
  const prefs = { ...(root === state().root ? state().prefs : preferences(root)), ...update }
  settings.value.preferences[root] = prefs
  settings.changed(notice)
  if (root === state().root) patch({ prefs })
  else patch({ roots: [...state().roots] })
}
let timer: number
export function notice(message: unknown) {
  clearTimeout(timer)
  patch({ notice: errorText(message) })
  timer = window.setTimeout(() => patch({ notice: '' }), 5000)
}
export function dialog(kind: string, options: Partial<Dialog> = {}) {
  const dialogs = state().dialogs.filter((item) => item.kind !== 'cycleNotes')
  patch({
    dialogs: [...dialogs, { kind, origin: document.activeElement as HTMLElement, ...options }],
  })
}
export function dismiss() {
  const previous = state().dialogs.at(-1)
  patch({ dialogs: state().dialogs.slice(0, -1) })
  requestAnimationFrame(() => {
    if (previous?.restoreFocus) previous.restoreFocus()
    else previous?.origin?.focus({ preventScroll: true })
  })
}
export const current = (path = state().active) => state().notes.find((note) => note.path === path)
export const paths = () => state().notes.map((note) => note.path)
export const files = () => [...paths(), ...Object.keys(state().snapshot.attachments)]
let previousUsage:
  | {
      notes: Note[]
      attachments: Snapshot['attachments']
      references: Map<string, Note[]>
      unused: string[]
    }
  | undefined
export function attachmentUsage() {
  const {
    notes,
    snapshot: { attachments },
  } = state()
  if (previousUsage?.notes !== notes || previousUsage.attachments !== attachments) {
    const references = referenceIndex(notes, files())
    const unused = Object.keys(attachments).filter((path) => !references.has(path))
    previousUsage = { notes, attachments, references, unused }
  }
  return previousUsage
}
let previousTree:
  { notes: Note[]; folders: Snapshot['folders']; branches: ReturnType<typeof branches> } | undefined
export function tree() {
  const {
    notes,
    snapshot: { folders },
  } = state()
  if (previousTree?.notes !== notes || previousTree.folders !== folders) {
    previousTree = { notes, folders, branches: branches(notes, Object.keys(folders)) }
  }
  return previousTree.branches
}
export function useDeskLayout() {
  return useDesk(useShallow(({ notes, drafts, ...layout }) => ({ ...layout, branches: tree() })))
}
export function listing(section = state().section) {
  if (section === 'bookmarks' || section === 'recent') return state().prefs[section]
  if (section === 'all') return paths()
  return tree().get(key(section.slice(1)))?.directNotes ?? []
}
function readingPosition(section: string, index = 0): Pick<State, 'section' | 'active'> {
  const list = listing(section)
  if (section.startsWith('#') && !list.length) {
    const firstChild = childBranches(tree(), section.slice(1))[0]
    if (firstChild) return readingPosition('#' + firstChild.path)
  }
  return { section, active: list[Math.max(0, Math.min(index, list.length - 1))] ?? '' }
}
export function select(section: string, path?: string) {
  const position = path ? { section, active: path } : readingPosition(section)
  patch({ ...position, pagingAll: false, files: false, property: '' })
}
function noteSection(path: string) {
  if (state().prefs.bookmarks.includes(path)) return 'bookmarks'
  const folder = parent(path)
  const branch = folder && tree().get(key(folder))
  return branch ? '#' + branch.path : 'all'
}
export function sidebarSection() {
  const { active, section, pagingAll } = state()
  return pagingAll && active ? noteSection(active) : section
}
export function openNote(path: string, section = noteSection(path)) {
  if (!current(path)) return
  select(section, path)
  if (section !== 'recent') preference({ recent: recent([path, ...state().prefs.recent], paths()) })
  if (narrow.matches) patch({ closed: true })
  if (!state().wide && state().clip === 'chat') patch({ clip: '' })
}
export function turn(delta: number) {
  const list = listing()
  const { active, section } = state()
  const path = list[list.indexOf(active) + delta]
  if (!path) return
  openNote(path, section)
  if (section === 'all') patch({ pagingAll: true })
}
export function membership(field: 'recent' | 'bookmarks', values: string[], home = state().prefs.home) {
  const { active, section, prefs } = state()
  preference({ [field]: values, home: field === 'bookmarks' && !values.includes(home) ? '' : home })
  if (section === field && !values.includes(active))
    patch({ active: values[Math.min(prefs[field].indexOf(active), values.length - 1)] ?? '' })
}
export function moveBookmark(path: string, destination: string) {
  const { bookmarks } = state().prefs
  const from = bookmarks.indexOf(path)
  const to = bookmarks.indexOf(destination)
  if (from < 0 || to < 0 || from === to) return
  membership('bookmarks', reordered(bookmarks, from, to))
}

export function bookmark(path: string, pin = false) {
  const { bookmarks, home } = state().prefs
  const next = bookmarks.includes(path)
    ? pin
      ? bookmarks
      : bookmarks.filter((item) => item !== path)
    : [...bookmarks, path]
  membership('bookmarks', next, pin ? (home === path ? '' : path) : home)
}
export function keepVisible() {
  if (!listing().includes(state().active) && current()) patch({ section: 'all' })
}
function storedDrafts(root: string, hidden: boolean): Drafts {
  return Object.fromEntries(
    Object.entries(draftsFile.value[root] ?? {}).filter(([path]) => inDotFolder(path) === hidden),
  )
}
function persistDrafts(drafts: State['drafts']) {
  patch({ drafts })
  const { root } = state()
  const saved = { ...storedDrafts(root, true), ...drafts }
  if (Object.keys(saved).length) draftsFile.value[root] = saved
  else delete draftsFile.value[root]
  draftsFile.changed(notice)
}
function dropDraft(path: string) {
  cancelSave(path)
  const drafts = { ...state().drafts }
  delete drafts[path]
  resume(path)
  persistDrafts(drafts)
}
function resume(path: string) {
  if (!state().paused[path]) return
  const paused = { ...state().paused }
  delete paused[path]
  patch({ paused })
}
function pause(path: string, reason: string) {
  cancelSave(path)
  const { paused, dialogs } = state()
  if (paused[path] === reason) return
  patch({ paused: { ...paused, [path]: reason } })
  if (reason === 'conflict') {
    if (!dialogs.length) dialog('conflict', { path })
  } else showUnsaved()
}
export function showUnsaved(leaving?: Dialog['leaving']) {
  const { dialogs } = state()
  const existing = dialogs.find((item) => item.kind === 'unsaved')
  if (!existing) dialog('unsaved', { leaving })
  else if (leaving)
    patch({ dialogs: dialogs.map((item) => (item === existing ? { ...item, leaving } : item)) })
}
let pending = Promise.resolve()
function serial<T>(operation: () => Promise<T>): Promise<T> {
  const next = pending.then(operation)
  pending = next.then(
    () => {},
    () => {},
  )
  return next
}
export function change(path: string, change: Record<string, unknown>) {
  return invoke<Info>('change', { root: state().root, path, change })
}
type PasteResult = { Ok: { path: string; retained: boolean } } | { Err: string }

async function uploadAttachments(root: string, files: File[]) {
  const results: PasteResult[] = []
  for (const file of files) {
    try {
      const headers = { root: encodeURIComponent(root), name: encodeURIComponent(file.name) }
      const path = await invoke<string>('paste_attachment', await file.arrayBuffer(), { headers })
      results.push({ Ok: { path, retained: false } })
    } catch (error) {
      results.push({ Err: errorText(error) })
    }
  }
  return results
}

export type FileDrop = { x: number; y: number; selection: number }

function deliverDrop({ payload }: { payload: FileDrop }) {
  const target = document.elementFromPoint(payload.x, payload.y)
  const event = new CustomEvent('attachment-drop', { detail: payload, bubbles: true, cancelable: true })
  if (!target || target.dispatchEvent(event)) void new Resource(payload.selection).close().catch(notice)
}

export type FileSource = { clipboard: File[]; moveFiles: boolean } | { drop: File[] | number }

export function importFiles(note: string, source: FileSource) {
  const { root } = state()
  const captured =
    'drop' in source
      ? source.drop
      : invoke<number | null>('clipboard_files', { moveFiles: source.moveFiles })
          .then((selection) => selection ?? source.clipboard)
          .catch(notice)
  return serial(async () => {
    const selection = await captured
    if (selection === undefined) return []
    const results = Array.isArray(selection)
      ? await uploadAttachments(root, selection)
      : await invoke<PasteResult[]>('paste_files', { root, note, selection })
    if (!results.length) return
    const paths: string[] = []
    const errors: string[] = []
    for (const result of results) {
      if ('Err' in result) errors.push(t(result.Err))
      else {
        paths.push(result.Ok.path)
        if (result.Ok.retained)
          errors.push(result.Ok.path + ' — ' + t('File copied. The original could not be removed.'))
      }
    }
    if (paths.length) await reload().catch(notice)
    if (errors.length) notice(errors.join('\n'))
    return paths
  })
}
const retryLimit = 10
const retryInterval = 5000
const scheduledSaves = new Map<string, { timer: number; retry: number }>()
function cancelSave(path: string) {
  clearTimeout(scheduledSaves.get(path)?.timer)
  scheduledSaves.delete(path)
}
function scheduleSave(path: string, retry = 0) {
  cancelSave(path)
  const timer = window.setTimeout(
    () => {
      void serial(async () => {
        if (scheduledSaves.get(path)?.timer !== timer) return
        scheduledSaves.delete(path)
        await save(path, retry)
      })
    },
    retry ? retryInterval : 450,
  )
  scheduledSaves.set(path, { timer, retry })
}
export function edit(path: string, text: string) {
  const { drafts, notes, snapshot } = state()
  const note = current(path)
  if (!note || note.text === text) return
  const base = drafts[path]?.base ?? snapshot.notes[path]?.text
  if (base === undefined) throw Error('Missing file')
  const updated = parseNote(path, text)
  const next = notes.map((item) => (item === note ? updated : item))
  if (previousTree?.notes === notes && updated.prefix === note.prefix) previousTree.notes = next
  patch({ notes: next })
  persistDrafts({ ...drafts, [path]: { ...drafts[path], base, text } })
  if (!state().paused[path] && !scheduledSaves.get(path)?.retry) scheduleSave(path)
}
async function writeDraft(path: string, draft: Drafts[string], before: string) {
  if (parseNote(path, before).invalid) throw Error('Invalid YAML')
  if (before === draft.text) {
    await reload()
    if (!state().snapshot.notes[path]) throw Error('Missing file')
    return
  }
  const info = await change(path, { kind: 'save', before, after: draft.text })
  const { snapshot, drafts } = state()
  patch({
    snapshot: {
      ...snapshot,
      revision: '',
      notes: { ...snapshot.notes, [path]: { ...info, text: draft.text } },
    },
  })
  if (drafts[path]?.text === draft.text) dropDraft(path)
  else if (drafts[path]) {
    persistDrafts({ ...drafts, [path]: { text: drafts[path].text, base: draft.text } })
    resume(path)
    scheduleSave(path)
  }
}
async function save(path: string, retry: number | 'manual' = 0) {
  const { drafts, paused } = state()
  const draft = drafts[path]
  if (!draft) return true
  if (draft.review) return false
  if (paused[path] && (retry !== 'manual' || paused[path] === 'conflict')) return false
  try {
    await writeDraft(path, draft, draft.base)
    return !state().drafts[path]
  } catch (error) {
    let reason = error instanceof Error ? error.message : String(error)
    if (reason.endsWith('File changed on disk')) {
      try {
        await reload()
        if (!state().drafts[path]) return true
        if (state().paused[path] === 'conflict') return false
      } catch (scanError) {
        reason = String(scanError)
      }
    }
    if (reason === 'Invalid YAML' || retry === 'manual' || retry >= retryLimit) pause(path, reason)
    else if (!scheduledSaves.get(path)?.retry) scheduleSave(path, retry + 1)
    return false
  }
}
export function retrySave(path: string) {
  return serial(async () => {
    if (!state().drafts[path]) return
    try {
      await reload()
      const { drafts, snapshot, paused } = state()
      if (!drafts[path] || paused[path] === 'conflict') return
      if (!snapshot.notes[path]) return pause(path, 'Missing file')
      await save(path, 'manual')
    } catch (error) {
      pause(path, String(error))
    }
  })
}
export function flush() {
  return serial(async () => {
    for (const path of Object.keys(state().drafts)) await save(path)
    await Promise.all([settings.flush(), draftsFile.flush()])
    return !Object.keys(state().drafts).length
  })
}
export async function closeWindow(keepDrafts = false) {
  try {
    if (!(await flush()) && !keepDrafts) return showUnsaved('close')
  } catch (error) {
    if (!keepDrafts && Object.keys(state().drafts).length) {
      showUnsaved('close')
      throw error
    }
    await draftsFile.flush()
    if (!globalThis.confirm(errorText(error) + '\n\n' + t('Close without saving settings?'))) return
  }
  await getCurrentWindow().destroy()
}
function reconcile(snapshot: Snapshot, initial = false) {
  const { active, section, prefs, drafts, paused, clip } = state()
  const oldIndex = listing().indexOf(active)
  const notes: Note[] = []
  const previous = new Map(state().notes.map((note) => [note.path, note]))
  for (const path of new Set([...Object.keys(snapshot.notes), ...Object.keys(drafts)])) {
    const draft = drafts[path],
      disk = snapshot.notes[path]?.text
    if (draft) {
      if (disk === draft.text || (draft.base === draft.text && disk !== undefined)) dropDraft(path)
      else if (disk === undefined) {
        if (draft.review || paused[path] === 'conflict') pause(path, 'Missing file')
      } else if (draft.review || disk !== draft.base) pause(path, 'conflict')
      else if (paused[path] === 'conflict') {
        resume(path)
        scheduleSave(path)
      }
    }
    const text = state().drafts[path]?.text ?? disk
    const existing = previous.get(path)
    if (text !== undefined) notes.push(existing?.text === text ? existing : parseNote(path, text))
  }
  notes.sort(
    (a, b) => title(a.path).localeCompare(title(b.path), lang()) || a.path.localeCompare(b.path),
  )
  patch({
    snapshot,
    notes,
    clip: clip === 'chat' || notes.some((note) => note.path === clip) ? clip : '',
  })
  const available = paths()
  const bookmarks = [...new Set(prefs.bookmarks)].filter((path) => available.includes(path))
  const history = recent(prefs.recent, available)
  const home = bookmarks.includes(prefs.home) ? prefs.home : ''
  preference({ bookmarks, home, recent: history })
  if (initial) {
    const section = bookmarks.length ? 'bookmarks' : history.length ? 'recent' : 'all'
    patch({ section, active: home || listing(section)[0] || '' })
  } else {
    if (section.startsWith('#') && !tree().has(key(section))) {
      let closest = section
      while (closest.includes('/') && !tree().has(key(closest)))
        closest = closest.slice(0, closest.lastIndexOf('/'))
      patch({ section: tree().has(key(closest)) ? closest : 'all' })
    }
    if (current(active)) keepVisible()
    else patch(readingPosition(state().section, oldIndex))
  }
  const errors = snapshot.errors.filter((error) => !drafts[error.split(': ', 1)[0]])
  if (errors.length) notice(errors.join('\n'))
}
async function reload(activate = false) {
  const { root } = state()
  if (!root) return
  const snapshot = await invoke<Snapshot>('scan', { root, activate })
  if (root !== state().root) return
  reconcile(snapshot, activate)
}
let rescan: number
export function scheduleScan() {
  clearTimeout(rescan)
  rescan = window.setTimeout(() => serial(() => reload()).catch(notice), 400)
}
export async function switchLibrary(root: string) {
  await flush()
  await serial(async () => {
    for (const path of scheduledSaves.keys()) cancelSave(path)
    previousUsage = undefined
    patch({
      root,
      clip: '',
      property: '',
      drafts: storedDrafts(root, false),
      paused: {},
      prefs: preferences(root),
      active: '',
      section: 'all',
      pagingAll: false,
      snapshot: empty,
      notes: [],
      dialogs: [],
      recovery: '',
    })
    if (settings.value.lastLibrary !== root) {
      settings.value.lastLibrary = root
      settings.changed(notice)
    }
    await reload(true)
  })
  await flush()
}
export function reorderLibraries(order: string[]) {
  return serial(async () => {
    await invoke('reorder_libraries', { roots: state().roots, order })
    patch({ roots: order })
  })
}
export async function configure(remove?: string) {
  await flush()
  const roots = await invoke<string[]>('configure', { remove: remove ?? null })
  const added = roots.find((root) => !state().roots.includes(root))
  patch({ roots })
  if (added || !roots.includes(state().root)) await switchLibrary(added ?? roots[0] ?? '')
}
export async function resolveConflict(path: string, disk: string, keep: boolean) {
  await serial(async () => {
    const { root, drafts } = state()
    const draft = drafts[path]
    if (!draft) return
    const latest = await invoke<Snapshot>('scan', { root, activate: false })
    if (latest.notes[path]?.text !== disk) {
      reconcile(latest)
      throw Error('File changed on disk')
    }
    const recovery = await invoke<string>('recover', { text: keep ? disk : draft.text })
    if (keep) {
      await writeDraft(path, draft, disk)
    } else {
      await change(path, { kind: 'save', before: disk, after: disk })
      dropDraft(path)
    }
    patch({ recovery })
    await reload()
  })
}
export function perform(operation: () => Promise<void>) {
  return serial(async () => {
    for (const path of Object.keys(state().drafts)) await save(path)
    try {
      await operation()
    } finally {
      await reload()
    }
  })
}
export function ensureSaved(path: string) {
  if (state().drafts[path]) throw Error(path + ': ' + t('Autosave paused'))
}
export function reviewAttachments() {
  const { root } = state()
  return serial(async () => {
    if (root !== state().root) throw Error('Library changed')
    for (const path of Object.keys(state().drafts)) {
      await save(path)
      ensureSaved(path)
    }
    if (!state().snapshot.revision) await reload()
    const { snapshot } = state()
    if (snapshot.errors.length) throw Error('Could not check all notes for attachment links.')
    return { revision: snapshot.revision, ...attachmentUsage() }
  })
}

function changeAttachments(revision: string, operation: (root: string) => Promise<void>) {
  const { root } = state()
  return perform(async () => {
    if (root !== state().root || revision !== state().snapshot.revision)
      throw Error('Library changed. Review the attachments again.')
    for (const path of Object.keys(state().drafts)) ensureSaved(path)
    await operation(root)
  })
}
export function trashAttachments(paths: string[], revision: string) {
  return changeAttachments(revision, (root) => invoke('trash_attachments', { root, paths, revision }))
}
function linkUpdates(mapping: Map<string, string>, renames: PathRename[] = []) {
  const original = files()
  return state()
    .notes.map((note) => {
      const linked = rewrite(note, original, mapping)
      const after = renames.length ? renameTags(note, renames, linked) : linked
      return { path: note.path, before: note.text, after }
    })
    .filter((update) => update.before !== update.after)
}
export async function renameAttachment(path: string, value: string, revision: string) {
  const filename = value.trim()
  if (!validFilename(filename) || /[#\]`]/.test(filename)) throw Error('Invalid name')
  if (filename === name(path)) return
  await changeAttachments(revision, async (root) => {
    const updates = linkUpdates(new Map([[path, join(parent(path), filename)]]))
    await invoke('rename_attachment', { root, path, name: filename, revision, updates })
  })
}
export async function relocate(
  mapping: Map<string, string>,
  operation: () => Promise<unknown>,
  renames: PathRename[] = [],
) {
  const { notes, prefs, active, clip } = state()
  const next = (path: string) => mapping.get(path) ?? path
  const updates = linkUpdates(mapping, renames)
  for (const path of [...mapping.keys(), ...updates.map((item) => item.path)]) ensureSaved(path)
  await operation()
  patch({
    notes: notes.map((note) => (mapping.has(note.path) ? parseNote(next(note.path), note.text) : note)),
  })
  preference({
    bookmarks: prefs.bookmarks.map(next),
    recent: prefs.recent.map(next),
    home: next(prefs.home),
    positions: Object.fromEntries(
      Object.entries(prefs.positions).map(([path, value]) => [next(path), value]),
    ),
  })
  patch({ active: next(active), clip: next(clip) })
  const failures = []
  for (const update of updates)
    try {
      const path = next(update.path)
      await change(path, { kind: 'save', before: update.before, after: update.after })
      patch({
        notes: state().notes.map((item) => (item.path === path ? parseNote(path, update.after) : item)),
      })
    } catch (error) {
      failures.push(error)
    }
  if (failures.length) throw Error(failures.join('\n'))
}
export async function batch(updates: { path: string; before: string; after: string }[]) {
  return serial(async () => {
    const skipped: string[] = [],
      done: typeof updates = []
    for (const update of updates) {
      const { path, before, after } = update
      if (
        current(path)?.text !== before ||
        current(path)?.invalid ||
        state().paused[path] ||
        !(await save(path))
      ) {
        skipped.push(path)
        continue
      }
      try {
        await change(path, { kind: 'save', before, after })
        done.push(update)
      } catch {
        skipped.push(path)
      }
    }
    await reload()
    return { done, skipped }
  })
}
export async function startup() {
  let wasNarrow = narrow.matches
  let sidebarWasClosed = false
  narrow.onchange = () => {
    if (narrow.matches === wasNarrow) return
    wasNarrow = narrow.matches
    if (narrow.matches) sidebarWasClosed = state().closed
    patch({ closed: narrow.matches || sidebarWasClosed })
  }
  window.addEventListener('languagechange', () => patch({ general: { ...state().general } }))
  window.addEventListener('unhandledrejection', (event) => notice(event.reason))
  const desktop = native || import.meta.env.MODE === 'testdesk'
  if (desktop) {
    await loadSettings()
    const roots = await invoke<string[]>('libraries')
    const last = settings.value.lastLibrary
    patch({
      general: settings.value.general,
      roots,
      prefs: preferences(roots.includes(last) ? last : (roots[0] ?? '')),
    })
    await new Promise<void>((finishRecovery) => patch({ finishRecovery }))
    patch({ finishRecovery: undefined })
  }
  try {
    if (native) {
      const window = getCurrentWindow()
      await window.onCloseRequested(async (event) => {
        event.preventDefault()
        await closeWindow().catch(notice)
      })
      await listen('library-change', scheduleScan)
      await listen<FileDrop>('attachment-drop', deliverDrop)
      patch({ version: await (await import('@tauri-apps/api/app')).getVersion() })
      setInterval(scheduleScan, 60000)
    }
    const { roots } = state()
    const last = settings.value.lastLibrary
    if (roots.length) await switchLibrary(roots.includes(last) ? last : roots[0])
  } catch (error) {
    notice(error)
  }
}
